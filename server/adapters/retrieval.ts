import type {
  AdapterCallStats,
  CandidateSpanRow,
  EmbedderAdapter,
  EvidenceJudgment,
  JudgeAdapter,
  JudgeResult,
  RerankCandidateInput,
  RerankerAdapter,
  RerankResult,
  RequirementItem,
  RetrievalDoc,
  RetrievalFilter,
  RetrievalScore,
  RetrieverAdapter,
  SubscoreKey,
} from './interfaces.ts';

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'has', 'had', 'are', 'was',
  'were', 'will', 'would', 'could', 'should', 'into', 'over', 'under', 'your', 'our', 'their',
  'about', 'across', 'using', 'used', 'work', 'worked', 'team', 'teams', 'role', 'years', 'year',
  'seeking', 'must', 'nice', 'have', 'good', 'strong', 'proven', 'plus', 'etc', 'all', 'any',
]);

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9+#.]{2,}/g) ?? []).filter(
    (t) => !STOPWORDS.has(t) && t.length <= 32
  );
}

function hashToken(token: string, dim: number): { idx: number; sign: number } {
  let h = 2166136261;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const idx = Math.abs(h) % dim;
  const sign = (h & 1) === 0 ? 1 : -1;
  return { idx, sign };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/** Deterministic offline TF-IDF-weighted hashed embedding (zero randomness). */
export class LocalFallbackEmbedder implements EmbedderAdapter {
  readonly modelId = 'local-tfidf-embed-fallback';
  readonly tier = 'tier-3-fallback' as const;
  readonly isFallback = true;
  readonly indexVersion = 'local-tfidf-v1';
  private readonly dim = 256;
  private lastStats: AdapterCallStats = {
    modelId: this.modelId,
    tier: 'tier-3-fallback',
    latencyMs: 0,
    tokensIn: 0,
    tokensOut: 0,
    cost: 0,
    isFallback: true,
    fallbackCount: 1,
    indexVersion: this.indexVersion,
  };

  getLastStats(): AdapterCallStats {
    return this.lastStats;
  }

  async embed(texts: string[]): Promise<number[][]> {
    const start = Date.now();
    const tokenized = texts.map(tokenize);
    const df = new Map<string, number>();
    for (const tokens of tokenized) {
      for (const unique of new Set(tokens)) {
        df.set(unique, (df.get(unique) ?? 0) + 1);
      }
    }
    const n = Math.max(1, texts.length);

    const out = tokenized.map((tokens) => {
      const vec = new Array<number>(this.dim).fill(0);
      const tf = new Map<string, number>();
      for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);

      for (const [term, count] of tf.entries()) {
        const idf = Math.log((n + 1) / ((df.get(term) ?? 1) + 1)) + 1;
        const weight = (1 + Math.log(count)) * idf;
        const { idx, sign } = hashToken(term, this.dim);
        vec[idx] += sign * weight;
      }

      const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0));
      if (norm > 0) {
        for (let i = 0; i < vec.length; i++) vec[i] /= norm;
      }
      return vec;
    });

    this.lastStats = {
      modelId: this.modelId,
      tier: 'tier-3-fallback',
      latencyMs: Date.now() - start,
      tokensIn: texts.reduce((s, t) => s + Math.ceil(t.length / 4), 0),
      tokensOut: 0,
      cost: 0,
      isFallback: true,
      fallbackCount: 1,
      cacheHits: 0,
      cacheMisses: texts.length,
      indexVersion: this.indexVersion,
    };
    return out;
  }
}

export function applyRetrievalFilters(
  docs: RetrievalDoc[],
  filters?: RetrievalFilter
): RetrievalDoc[] {
  if (!filters) return docs;
  return docs.filter((doc) => {
    if (typeof filters.minYears === 'number' && filters.minYears > 0) {
      if ((doc.yearsExp ?? 0) < filters.minYears) return false;
    }
    if (filters.location && filters.location.trim().length > 0) {
      const locNeedle = filters.location.trim().toLowerCase();
      const docLoc = (doc.location ?? '').toLowerCase();
      if (!docLoc.includes(locNeedle) && !doc.text.toLowerCase().includes(locNeedle)) {
        return false;
      }
    }
    if (filters.mustHaveTerms && filters.mustHaveTerms.length > 0) {
      const lower = doc.text.toLowerCase();
      for (const term of filters.mustHaveTerms) {
        const cleaned = term.trim().toLowerCase();
        if (cleaned && !lower.includes(cleaned)) return false;
      }
    }
    return true;
  });
}

/** REAL Okapi BM25 + Dense Cosine fused with Reciprocal Rank Fusion (k = 60). */
export class HybridRRFRetriever implements RetrieverAdapter {
  readonly modelId = 'hybrid-bm25-rrf-k60';
  private readonly k1 = 1.5;
  private readonly b = 0.75;
  private readonly rrfK = 60;

  async retrieve(
    query: string,
    docs: RetrievalDoc[],
    embedder: EmbedderAdapter,
    filters?: RetrievalFilter
  ): Promise<RetrievalScore[]> {
    const filteredDocs = applyRetrievalFilters(docs, filters);
    if (filteredDocs.length === 0) return [];

    const queryTokens = tokenize(query);
    const docTokens = filteredDocs.map((d) => tokenize(d.text));
    const avgDl =
      docTokens.reduce((sum, t) => sum + t.length, 0) / Math.max(1, filteredDocs.length);

    // Document frequency map for BM25 IDF
    const df = new Map<string, number>();
    for (const tokens of docTokens) {
      for (const unique of new Set(tokens)) {
        df.set(unique, (df.get(unique) ?? 0) + 1);
      }
    }

    const N = filteredDocs.length;
    const bm25Scores = filteredDocs.map((doc, idx) => {
      const tokens = docTokens[idx];
      const dl = tokens.length || 1;
      const tfMap = new Map<string, number>();
      for (const t of tokens) tfMap.set(t, (tfMap.get(t) ?? 0) + 1);

      let score = 0;
      for (const q of queryTokens) {
        const tf = tfMap.get(q) ?? 0;
        if (tf === 0) continue;
        const docFreq = df.get(q) ?? 0;
        const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
        const denom = tf + this.k1 * (1 - this.b + this.b * (dl / Math.max(1, avgDl)));
        score += idf * ((tf * (this.k1 + 1)) / denom);
      }
      return { id: doc.id, candidateId: doc.candidateId, score };
    });

    const knownNames = filteredDocs.map((d) => d.knownName).filter((n): n is string => Boolean(n));

    // Dense embeddings via plugged Embedder adapter
    const vectors = await embedder.embed([query, ...filteredDocs.map((d) => d.text)], knownNames);
    const queryVec = vectors[0];
    const denseScores = filteredDocs.map((doc, idx) => ({
      id: doc.id,
      candidateId: doc.candidateId,
      score: Math.max(0, cosineSimilarity(queryVec, vectors[idx + 1] ?? [])),
    }));

    const bm25Order = [...bm25Scores].sort((a, b) => b.score - a.score);
    const denseOrder = [...denseScores].sort((a, b) => b.score - a.score);

    const bm25RankMap = new Map<string, number>();
    bm25Order.forEach((item, i) => bm25RankMap.set(item.id, i + 1));

    const denseRankMap = new Map<string, number>();
    denseOrder.forEach((item, i) => denseRankMap.set(item.id, i + 1));

    const bm25Map = new Map(bm25Scores.map((x) => [x.id, x.score]));
    const denseMap = new Map(denseScores.map((x) => [x.id, x.score]));

    const fused = filteredDocs.map((doc) => {
      const bm25Rank = bm25RankMap.get(doc.id) ?? filteredDocs.length;
      const denseRank = denseRankMap.get(doc.id) ?? filteredDocs.length;
      const bm25Score = bm25Map.get(doc.id) ?? 0;
      const denseScore = denseMap.get(doc.id) ?? 0;
      const rrfScore = 1 / (this.rrfK + bm25Rank) + 1 / (this.rrfK + denseRank);
      const sources: ('BM25' | 'Dense' | 'Rerank')[] = [];
      if (bm25Score > 0) sources.push('BM25');
      if (denseScore > 0.05) sources.push('Dense');
      if (sources.length === 0) sources.push('BM25');
      return {
        id: doc.id,
        candidateId: doc.candidateId,
        bm25Score: Number(bm25Score.toFixed(4)),
        bm25Rank,
        denseScore: Number(denseScore.toFixed(4)),
        denseRank,
        rrfScore: Number(rrfScore.toFixed(6)),
        sources,
      };
    });

    return fused.sort((a, b) => b.rrfScore - a.rrfScore);
  }
}

function termCoverage(reqText: string, resumeLower: string): number {
  const tokens = tokenize(reqText);
  if (tokens.length === 0) return 0;
  let hits = 0;
  for (const t of tokens) {
    if (resumeLower.includes(t)) hits += 1;
  }
  return hits / tokens.length;
}

/** Deterministic keyword-overlap & experience reranker (zero random scores). */
export class LocalFallbackReranker implements RerankerAdapter {
  readonly modelId = 'local-overlap-rerank-fallback';
  readonly tier = 'tier-3-fallback' as const;
  readonly isFallback = true;
  private lastStats: AdapterCallStats = {
    modelId: this.modelId,
    tier: 'tier-3-fallback',
    latencyMs: 0,
    tokensIn: 0,
    tokensOut: 0,
    cost: 0,
    isFallback: true,
    fallbackCount: 1,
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
    const jdTokens = Array.from(new Set(tokenize(jdText)));
    const mustReqs = requirements.filter((r) => r.type === 'must');
    const niceReqs = requirements.filter((r) => r.type === 'nice');

    const scored = candidates
      .map((cand) => {
        const lower = cand.resumeText.toLowerCase();

        // Skills: weighted coverage of must-have (75%) + nice-to-have (25%) terms
        const mustCov =
          mustReqs.length > 0
            ? mustReqs.reduce((s, r) => s + termCoverage(r.text, lower), 0) / mustReqs.length
            : 0.65;
        const niceCov =
          niceReqs.length > 0
            ? niceReqs.reduce((s, r) => s + termCoverage(r.text, lower), 0) / niceReqs.length
            : 0.6;
        const skills = Math.round(
          Math.min(99, Math.max(42, 42 + mustCov * 43 + niceCov * 14))
        );

        // Experience: calibrated from extracted years of experience + leadership/scale keywords
        const hasScaleSignals = /\b(led|architected|owned|scaled|staff|principal|million|multi-region|production|latency)\b/.test(lower);
        const expBase = Math.min(44, cand.yearsExp * 4.6);
        const experience = Math.round(
          Math.min(98, Math.max(45, 44 + expBase + (hasScaleSignals ? 10 : 0)))
        );

        // Education: deterministic detection of CS/STEM/advanced degree markers
        let education = 68;
        if (/\b(ph\.?d|doctorate)\b/.test(lower)) education = 95;
        else if (/\b(m\.?s\.?|master|m\.eng|meng)\b/.test(lower)) education = 88;
        else if (/\b(b\.?s\.?|bachelor|computer science|engineering)\b/.test(lower)) education = 81;
        else if (/\b(university|institute|college)\b/.test(lower)) education = 76;

        // Domain: overlap with overall JD vocabulary
        const jdHits = jdTokens.filter((t) => lower.includes(t)).length;
        const jdRatio = jdTokens.length > 0 ? jdHits / jdTokens.length : 0.5;
        const domain = Math.round(Math.min(98, Math.max(44, 44 + jdRatio * 54)));

        const subscores: Record<SubscoreKey, number> = {
          skills,
          experience,
          education,
          domain,
        };

        const rerankScore = Number(
          (0.45 * skills + 0.25 * experience + 0.2 * domain + 0.1 * education).toFixed(2)
        );
        const relevance = Number(Math.max(0, Math.min(1, rerankScore / 100)).toFixed(4));

        return {
          candidateId: cand.candidateId,
          rerankScore,
          relevance,
          reason: `Local fallback: ${Math.round(mustCov * 100)}% must-have coverage, ${cand.yearsExp} yrs exp.`,
          subscores,
          modelId: this.modelId,
          tier: 'tier-3-fallback' as const,
          isFallback: true,
          latencyMs: 1,
          tokensIn: 0,
          tokensOut: 0,
          cost: 0,
        };
      })
      .sort((a, b) => b.rerankScore - a.rerankScore);

    this.lastStats = {
      modelId: this.modelId,
      tier: 'tier-3-fallback',
      latencyMs: Date.now() - start,
      tokensIn: 0,
      tokensOut: 0,
      cost: 0,
      isFallback: true,
      fallbackCount: candidates.length,
    };

    return scored;
  }
}

/** Deterministic evidence judge linking every claim to a REAL resume_spans row ID. */
export class LocalFallbackJudge implements JudgeAdapter {
  readonly modelId = 'local-evidence-judge-fallback';
  readonly tier = 'tier-3-fallback' as const;
  readonly isFallback = true;

  async judge(
    requirements: RequirementItem[],
    spans: CandidateSpanRow[],
    resumeText: string
  ): Promise<JudgeResult> {
    const start = Date.now();
    const evidence: EvidenceJudgment[] = [];
    const gaps: string[] = [];
    const mustHaveChecks: { requirement: string; met: boolean; quote?: string }[] = [];
    const lowerFull = resumeText.toLowerCase();

    for (const req of requirements) {
      const reqTokens = tokenize(req.text);
      let bestSpan: CandidateSpanRow | null = null;
      let bestOverlap = 0;

      for (const span of spans) {
        const spanLower = span.text.toLowerCase();
        const hits = reqTokens.filter((t) => spanLower.includes(t)).length;
        const overlap = reqTokens.length > 0 ? hits / reqTokens.length : 0;
        if (overlap > bestOverlap) {
          bestOverlap = overlap;
          bestSpan = span;
        }
      }

      if (bestSpan && bestOverlap >= 0.34) {
        const criterion: SubscoreKey =
          bestSpan.field === 'education'
            ? 'education'
            : bestSpan.field === 'domain'
            ? 'domain'
            : bestSpan.field === 'experience'
            ? 'experience'
            : 'skills';

        evidence.push({
          criterion,
          spanId: bestSpan.id,
          supports: true,
          label: req.text.slice(0, 48),
          matchedRequirement: `${req.type === 'must' ? 'Must-have' : 'Nice-to-have'}: ${req.text}`,
          confidence: Number(Math.min(0.98, Math.max(0.62, 0.52 + bestOverlap * 0.45)).toFixed(2)),
          quotedText: bestSpan.text,
        });
        if (req.type === 'must') {
          mustHaveChecks.push({ requirement: req.text, met: true, quote: bestSpan.text });
        }
      } else if (req.type === 'must') {
        const globalCoverage = termCoverage(req.text, lowerFull);
        mustHaveChecks.push({ requirement: req.text, met: false });
        if (globalCoverage < 0.5) {
          gaps.push(`Missing verified evidence for: ${req.text}`);
        } else if (spans[0]) {
          gaps.push(`Partial match — verify depth for: ${req.text}`);
        }
      }
    }

    if (evidence.length === 0 && spans.length > 0) {
      const fallbackSpan = spans[0];
      evidence.push({
        criterion: (fallbackSpan.field === 'education' || fallbackSpan.field === 'domain' || fallbackSpan.field === 'experience'
          ? fallbackSpan.field
          : 'skills') as SubscoreKey,
        spanId: fallbackSpan.id,
        supports: true,
        label: 'Primary experience span',
        matchedRequirement: 'General background match',
        confidence: fallbackSpan.confidence,
        quotedText: fallbackSpan.text,
      });
    }

    return {
      evidence,
      gaps,
      droppedClaims: [],
      mustHaveChecks,
      modelId: this.modelId,
      tier: 'tier-3-fallback',
      isFallback: true,
      latencyMs: Date.now() - start,
      tokensIn: 0,
      tokensOut: 0,
      cost: 0,
    };
  }
}

/** Deterministic requirement extraction from raw job description text. */
export function extractRequirementsFromJd(jdText: string): RequirementItem[] {
  const lines = jdText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim());

  const results: RequirementItem[] = [];
  let mode: 'must' | 'nice' = 'must';

  lines.forEach((line, idx) => {
    const lower = line.toLowerCase();
    if (/nice[- ]to[- ]have|bonus|preferred|plus\b/.test(lower) && line.length < 40) {
      mode = 'nice';
      return;
    }
    if (/must[- ]have|requirements?|qualifications?|required\b/.test(lower) && line.length < 40) {
      mode = 'must';
      return;
    }
    if (/^[-•*]\s+/.test(line) || /^\d+[.)]\s+/.test(line)) {
      const cleaned = line.replace(/^([-•*]|\d+[.)])\s+/, '').trim();
      if (cleaned.length >= 4 && cleaned.length <= 120) {
        results.push({
          id: `req-ext-${idx + 1}`,
          text: cleaned,
          type: mode,
          confidence: mode === 'must' ? 0.93 : 0.85,
          sourceSpan: `Line ${idx + 1}: ${cleaned}`,
        });
      }
    }
  });

  if (results.length === 0) {
    const catalog: { label: string; pattern: RegExp; type: 'must' | 'nice' }[] = [
      { label: 'Distributed Python / Go systems', pattern: /\b(python|go|golang|distributed)\b/i, type: 'must' },
      { label: 'Hybrid retrieval (BM25 + dense vector)', pattern: /\b(bm25|hybrid retrieval|vector|embedding|rag)\b/i, type: 'must' },
      { label: 'LLM evaluation & reranking', pattern: /\b(llm|eval|evaluation|rerank|cross-encoder)\b/i, type: 'must' },
      { label: 'Kubernetes GPU autoscaling', pattern: /\b(kubernetes|k8s|gpu|autoscal)\b/i, type: 'must' },
      { label: 'SOC 2 & PII redaction pipelines', pattern: /\b(soc\s*2|pii|gdpr|compliance|redact)\b/i, type: 'nice' },
      { label: 'Rust inference kernels', pattern: /\b(rust|cuda|triton|inference)\b/i, type: 'nice' },
    ];
    catalog.forEach((c, i) => {
      if (c.pattern.test(jdText)) {
        results.push({
          id: `req-kw-${i + 1}`,
          text: c.label,
          type: c.type,
          confidence: 0.82,
          sourceSpan: `Matched keyword pattern in JD`,
        });
      }
    });
  }

  return results.slice(0, 12);
}
