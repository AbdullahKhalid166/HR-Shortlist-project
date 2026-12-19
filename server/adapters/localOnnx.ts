import fs from 'fs';
import {
  ENABLE_LOCAL_RERANKER,
  LOCAL_EMBED_MODEL,
  LOCAL_MODELS_CACHE,
  LOCAL_RERANK_MODEL,
} from '../config.ts';
import { getDb } from '../db.ts';
import type {
  AdapterCallStats,
  EmbedderAdapter,
  RerankCandidateInput,
  RerankerAdapter,
  RerankResult,
  RequirementItem,
} from './interfaces.ts';
import { LocalFallbackEmbedder, LocalFallbackReranker } from './retrieval.ts';
import { estimateTokens, maskPii, sha256 } from './safety.ts';

export const LOCAL_EMBED_INDEX_VERSION = 'onnx-bge-small-v1';
const ONNX_LOAD_TIMEOUT_MS = 60_000;

type FeatureExtractor = (
  inputs: string | string[],
  options?: { pooling?: 'mean' | 'cls' | 'none'; normalize?: boolean }
) => Promise<{ tolist(): number[][] | number[] }>;

type CrossEncoderPipeline = (
  input: string | { text: string; text_pair: string }[],
  options?: Record<string, unknown>
) => Promise<Array<{ label?: string; score?: number }> | { label?: string; score?: number }>;

let cachedEmbedPipelinePromise: Promise<FeatureExtractor> | null = null;
let cachedEmbedLoadError: string | null = null;
let cachedRerankPipelinePromise: Promise<CrossEncoderPipeline> | null = null;
let cachedRerankLoadError: string | null = null;

function ensureCacheDir(): void {
  if (!fs.existsSync(LOCAL_MODELS_CACHE)) {
    fs.mkdirSync(LOCAL_MODELS_CACHE, { recursive: true });
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function getTransformersModule() {
  ensureCacheDir();
  const mod = await import('@huggingface/transformers');
  if (mod.env) {
    mod.env.cacheDir = LOCAL_MODELS_CACHE;
    mod.env.allowLocalModels = true;
    mod.env.allowRemoteModels = true;
  }
  return mod;
}

async function getLocalEmbedPipeline(): Promise<FeatureExtractor> {
  if (cachedEmbedLoadError) {
    throw new Error(cachedEmbedLoadError);
  }
  if (!cachedEmbedPipelinePromise) {
    cachedEmbedPipelinePromise = (async () => {
      const { pipeline } = await getTransformersModule();
      const extractor = await withTimeout(
        pipeline('feature-extraction', LOCAL_EMBED_MODEL, {
          dtype: 'q8',
        }) as unknown as Promise<FeatureExtractor>,
        ONNX_LOAD_TIMEOUT_MS,
        `ONNX embedder load (${LOCAL_EMBED_MODEL})`
      );
      return extractor;
    })().catch((err) => {
      cachedEmbedLoadError = err instanceof Error ? err.message : String(err);
      cachedEmbedPipelinePromise = null;
      throw err;
    });
  }
  return cachedEmbedPipelinePromise;
}

async function getLocalRerankPipeline(): Promise<CrossEncoderPipeline> {
  if (cachedRerankLoadError) {
    throw new Error(cachedRerankLoadError);
  }
  if (!cachedRerankPipelinePromise) {
    cachedRerankPipelinePromise = (async () => {
      const { pipeline } = await getTransformersModule();
      const pipe = await withTimeout(
        pipeline('text-classification', LOCAL_RERANK_MODEL, {
          dtype: 'q8',
        }) as unknown as Promise<CrossEncoderPipeline>,
        ONNX_LOAD_TIMEOUT_MS,
        `ONNX reranker load (${LOCAL_RERANK_MODEL})`
      );
      return pipe;
    })().catch((err) => {
      cachedRerankLoadError = err instanceof Error ? err.message : String(err);
      cachedRerankPipelinePromise = null;
      throw err;
    });
  }
  return cachedRerankPipelinePromise;
}

/**
 * Reset sticky ONNX load errors (useful for diagnostics / doctor script).
 */
export function resetLocalOnnxState(): void {
  cachedEmbedLoadError = null;
  cachedRerankLoadError = null;
}

/**
 * Tier 2: Local open-source ONNX dense embeddings via @huggingface/transformers.
 * Default model: Xenova/bge-small-en-v1.5 (MIT license, ~33MB quantized, $0.00 cost, CPU).
 * Caches vectors in SQLite keyed by sha256(maskedText) + modelId so nothing is re-embedded.
 */
export class LocalOnnxEmbedderAdapter implements EmbedderAdapter {
  readonly modelId = LOCAL_EMBED_MODEL;
  readonly tier = 'tier-2-local-onnx' as const;
  readonly isFallback = false;
  readonly indexVersion = LOCAL_EMBED_INDEX_VERSION;
  private readonly fallback = new LocalFallbackEmbedder();
  private lastStats: AdapterCallStats = {
    modelId: this.modelId,
    tier: 'tier-2-local-onnx',
    latencyMs: 0,
    tokensIn: 0,
    tokensOut: 0,
    cost: 0,
    isFallback: false,
    fallbackCount: 0,
    cacheHits: 0,
    cacheMisses: 0,
    indexVersion: this.indexVersion,
  };

  getLastStats(): AdapterCallStats {
    return this.lastStats;
  }

  async embed(texts: string[], knownNames: string[] = []): Promise<number[][]> {
    const start = Date.now();
    if (texts.length === 0) return [];

    const db = getDb();
    const selectStmt = db.prepare(
      'SELECT vector_json FROM embedding_cache WHERE cache_key = ? AND model_id = ? AND index_version = ?'
    );
    const upsertStmt = db.prepare(`
      INSERT INTO embedding_cache (cache_key, model_id, index_version, vector_json, dim, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET
        vector_json = excluded.vector_json,
        dim = excluded.dim,
        index_version = excluded.index_version,
        created_at = excluded.created_at
    `);

    const results: (number[] | null)[] = new Array(texts.length).fill(null);
    const missing: { idx: number; key: string; masked: string }[] = [];
    let cacheHits = 0;

    for (let i = 0; i < texts.length; i++) {
      const masked = maskPii(texts[i].slice(0, 2000), knownNames);
      const cacheKey = `${sha256(masked)}:${this.modelId}`;
      const cached = selectStmt.get(cacheKey, this.modelId, this.indexVersion) as
        | { vector_json: string }
        | undefined;
      if (cached) {
        try {
          const parsed = JSON.parse(cached.vector_json) as number[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            results[i] = parsed;
            cacheHits += 1;
            continue;
          }
        } catch {
          // treat corrupt entry as cache miss
        }
      }
      missing.push({ idx: i, key: cacheKey, masked });
    }

    if (missing.length === 0) {
      this.lastStats = {
        modelId: this.modelId,
        tier: 'tier-2-local-onnx',
        latencyMs: Date.now() - start,
        tokensIn: 0,
        tokensOut: 0,
        cost: 0,
        isFallback: false,
        fallbackCount: 0,
        cacheHits,
        cacheMisses: 0,
        indexVersion: this.indexVersion,
      };
      return results as number[][];
    }

    try {
      const extractor = await getLocalEmbedPipeline();
      let tokensIn = 0;
      const BATCH_SIZE = 8;
      const now = new Date().toISOString();

      for (let i = 0; i < missing.length; i += BATCH_SIZE) {
        const batch = missing.slice(i, i + BATCH_SIZE);
        const batchTexts = batch.map((b) => b.masked);
        tokensIn += batchTexts.reduce((s, t) => s + estimateTokens(t), 0);

        const output = await extractor(batchTexts, { pooling: 'mean', normalize: true });
        const rawList = output.tolist();
        const vectors: number[][] =
          batch.length === 1 && typeof rawList[0] === 'number'
            ? [rawList as number[]]
            : (rawList as number[][]);

        if (vectors.length !== batch.length || vectors.some((v) => !Array.isArray(v) || v.length === 0)) {
          throw new Error('Unexpected ONNX embedding output shape');
        }

        const tx = db.transaction(() => {
          batch.forEach((entry, bi) => {
            const vec = vectors[bi].map((n) => Number(n.toFixed(6)));
            results[entry.idx] = vec;
            upsertStmt.run(
              entry.key,
              this.modelId,
              this.indexVersion,
              JSON.stringify(vec),
              vec.length,
              now
            );
          });
        });
        tx();
      }

      this.lastStats = {
        modelId: this.modelId,
        tier: 'tier-2-local-onnx',
        latencyMs: Date.now() - start,
        tokensIn,
        tokensOut: 0,
        cost: 0,
        isFallback: false,
        fallbackCount: 0,
        cacheHits,
        cacheMisses: missing.length,
        indexVersion: this.indexVersion,
      };
      return results as number[][];
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const fbVecs = await this.fallback.embed(texts);
      this.lastStats = {
        ...this.fallback.getLastStats(),
        latencyMs: Date.now() - start,
        cacheHits,
        cacheMisses: missing.length,
        fallbackReason: `Local ONNX unavailable (${reason}); using Tier 3 TF-IDF fallback.`,
      };
      return fbVecs;
    }
  }
}

/**
 * Tier 2 (optional): Local open-source ONNX cross-encoder reranker via @huggingface/transformers.
 * Default model: Xenova/bge-reranker-base (Apache-2.0, $0.00 cost, CPU).
 * Disabled by default (ENABLE_LOCAL_RERANKER=false) so initial setup stays fast and light.
 */
export class LocalOnnxRerankerAdapter implements RerankerAdapter {
  readonly modelId = LOCAL_RERANK_MODEL;
  readonly tier = 'tier-2-local-onnx' as const;
  readonly isFallback = false;
  private readonly fallback = new LocalFallbackReranker();
  private lastStats: AdapterCallStats = {
    modelId: this.modelId,
    tier: 'tier-2-local-onnx',
    latencyMs: 0,
    tokensIn: 0,
    tokensOut: 0,
    cost: 0,
    isFallback: false,
    fallbackCount: 0,
  };

  getLastStats(): AdapterCallStats {
    return this.lastStats;
  }

  async rerank(
    jdText: string,
    requirements: RequirementItem[],
    candidates: RerankCandidateInput[]
  ): Promise<RerankResult[]> {
    const start = Date.now();
    const baselineList = await this.fallback.rerank(jdText, requirements, candidates);

    if (!ENABLE_LOCAL_RERANKER) {
      this.lastStats = {
        ...this.fallback.getLastStats(),
        latencyMs: Date.now() - start,
        fallbackReason:
          'ENABLE_LOCAL_RERANKER is false; using Tier 3 local overlap reranker (set true to enable bge-reranker-base ONNX).',
      };
      return baselineList;
    }

    if (candidates.length === 0) return [];

    try {
      const pipe = await getLocalRerankPipeline();
      const baselineMap = new Map(baselineList.map((b) => [b.candidateId, b]));
      const ordered = [...candidates].sort((a, b) => b.rrfScore - a.rrfScore);
      const top50 = ordered.slice(0, 50);
      const tail = ordered.slice(50);

      const query = [
        jdText.slice(0, 600),
        ...requirements.filter((r) => r.type === 'must').map((r) => r.text),
      ]
        .filter(Boolean)
        .join(' | ');

      const topResults: RerankResult[] = [];
      let tokensIn = 0;

      for (const cand of top50) {
        const base = baselineMap.get(cand.candidateId)!;
        const masked = maskPii(
          cand.resumeText.slice(0, 1400),
          cand.candidateName ? [cand.candidateName] : []
        );
        tokensIn += estimateTokens(query) + estimateTokens(masked);
        const callStart = Date.now();
        const rawOut = await pipe([{ text: query, text_pair: masked }]);
        const item = Array.isArray(rawOut) ? rawOut[0] : rawOut;
        const rawScore = Number(item?.score ?? 0.5);
        // Normalize logit/sigmoid outputs cleanly to 0..1
        const relevance =
          rawScore >= 0 && rawScore <= 1 ? rawScore : 1 / (1 + Math.exp(-rawScore));
        const relPct = Math.round(relevance * 100);
        const blend = (v: number) => Math.max(0, Math.min(100, Math.round(relPct * 0.7 + v * 0.3)));

        topResults.push({
          candidateId: cand.candidateId,
          relevance: Number(relevance.toFixed(4)),
          rerankScore: Number((relevance * 100).toFixed(2)),
          reason: `Local ONNX cross-encoder (${LOCAL_RERANK_MODEL}) relevance ${relPct}%.`,
          subscores: {
            skills: blend(base.subscores.skills),
            experience: blend(base.subscores.experience),
            education: base.subscores.education,
            domain: blend(base.subscores.domain),
          },
          modelId: this.modelId,
          tier: 'tier-2-local-onnx',
          isFallback: false,
          latencyMs: Date.now() - callStart,
          tokensIn: estimateTokens(query) + estimateTokens(masked),
          tokensOut: 0,
          cost: 0,
        });
      }

      const tailResults = tail.map((c) => baselineMap.get(c.candidateId)!);
      const merged = [...topResults, ...tailResults].sort((a, b) => b.rerankScore - a.rerankScore);

      this.lastStats = {
        modelId: this.modelId,
        tier: 'tier-2-local-onnx',
        latencyMs: Date.now() - start,
        tokensIn,
        tokensOut: 0,
        cost: 0,
        isFallback: false,
        fallbackCount: 0,
      };
      return merged;
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      this.lastStats = {
        ...this.fallback.getLastStats(),
        latencyMs: Date.now() - start,
        fallbackReason: `Local ONNX reranker unavailable (${reason}); using Tier 3 overlap fallback.`,
      };
      return baselineList;
    }
  }
}
