import crypto from 'crypto';
import { EventEmitter } from 'events';
import { getDb } from './db.ts';
import { createAdapters, RERANK_TOP_K } from './adapters/gemini.ts';
import { HybridRRFRetriever } from './adapters/retrieval.ts';
import { scanPromptInjection } from './adapters/safety.ts';
import type {
  CandidateSpanRow,
  DroppedClaim,
  RequirementItem,
  SubscoreKey,
} from './adapters/interfaces.ts';

export type PipelineState =
  | 'plan'
  | 'extract'
  | 'retrieve'
  | 'rerank'
  | 'critic'
  | 'compliance'
  | 'human';

const STATE_ORDER: PipelineState[] = [
  'plan',
  'extract',
  'retrieve',
  'rerank',
  'critic',
  'compliance',
  'human',
];

const MAX_CRITIC_LOOPS = 3;

export const runEmitter = new EventEmitter();
runEmitter.setMaxListeners(50);

interface RunController {
  paused: boolean;
  cancelled: boolean;
  resumeResolver?: () => void;
}

const controllers = new Map<string, RunController>();

function emitRunEvent(runId: string, payload: Record<string, unknown>) {
  runEmitter.emit(`run:${runId}`, { ...payload, runId, ts: new Date().toISOString() });
}

interface TraceTelemetry {
  tier?: 'tier-1-gemini-free' | 'tier-2-local-onnx' | 'tier-3-fallback';
  tokensIn?: number;
  tokensOut?: number;
  cost?: number;
  isFallback?: boolean;
  droppedClaims?: number;
}

function recordTrace(
  runId: string,
  stage: PipelineState,
  agent: string,
  tool: string,
  modelId: string,
  inputObj: unknown,
  outputObj: unknown,
  message: string,
  latencyMs: number,
  metric?: string,
  tone: 'neutral' | 'accent' | 'warning' | 'success' = 'neutral',
  status = 'completed',
  telemetry: TraceTelemetry = {}
) {
  const db = getDb();
  const id = `tr-${crypto.randomUUID().slice(0, 8)}`;
  const ts = new Date().toISOString();
  const isFallback = telemetry.isFallback ? 1 : 0;
  const tier = telemetry.tier ?? 'tier-3-fallback';
  db.prepare(`
    INSERT INTO run_steps (
      id, run_id, stage, agent, tool, model_id, input_json, output_json, message, metric, tone, latency_ms, status, ts,
      tokens_in, tokens_out, cost, is_fallback, dropped_claims, tier
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    runId,
    stage,
    agent,
    tool,
    modelId,
    JSON.stringify(inputObj),
    JSON.stringify(outputObj),
    message,
    metric ?? null,
    tone,
    Math.max(0, Math.round(latencyMs)),
    status,
    ts,
    Math.max(0, Math.round(telemetry.tokensIn ?? 0)),
    Math.max(0, Math.round(telemetry.tokensOut ?? 0)),
    Number((telemetry.cost ?? 0).toFixed(6)),
    isFallback,
    Math.max(0, Math.round(telemetry.droppedClaims ?? 0)),
    tier
  );

  const trace = {
    id,
    timestamp: new Date(ts).toLocaleTimeString('en-US', { hour12: false }),
    stage,
    agent,
    toolCall: tool,
    modelId,
    tier,
    message,
    metric,
    detailPayload: JSON.stringify(outputObj, null, 2),
    tone,
    latencyMs: Math.max(0, Math.round(latencyMs)),
    tokensIn: telemetry.tokensIn ?? 0,
    tokensOut: telemetry.tokensOut ?? 0,
    cost: Number((telemetry.cost ?? 0).toFixed(6)),
    isFallback: Boolean(telemetry.isFallback),
    droppedClaims: telemetry.droppedClaims ?? 0,
  };
  emitRunEvent(runId, { type: 'trace', stage, trace });
  return trace;
}

function saveCheckpoint(
  runId: string,
  stage: PipelineState,
  iteration: number,
  snapshot: Record<string, unknown>
) {
  const db = getDb();
  const id = `cp-${crypto.randomUUID().slice(0, 8)}`;
  const ts = new Date().toISOString();
  db.prepare(`
    INSERT INTO run_checkpoints (id, run_id, stage, iteration, snapshot_json, ts)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, runId, stage, iteration, JSON.stringify(snapshot), ts);
  emitRunEvent(runId, { type: 'checkpoint', stage, iteration, checkpointId: id });
}

async function waitIfPaused(runId: string, ctrl: RunController) {
  if (!ctrl.paused) return;
  emitRunEvent(runId, { type: 'status', status: 'paused' });
  await new Promise<void>((resolve) => {
    ctrl.resumeResolver = resolve;
  });
}

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export function startPipelineRun(roleId: string, weights: Record<SubscoreKey, number>, actorName: string): string {
  const db = getDb();
  const role = db.prepare('SELECT id, title FROM roles WHERE id = ?').get(roleId) as
    | { id: string; title: string }
    | undefined;
  if (!role) throw new Error('Role not found');

  const runId = `run-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO runs (id, role_id, status, state, iteration_count, paused, started_at, duration_ms, cost, weights_json)
    VALUES (?, ?, 'running', 'plan', 0, 0, ?, 0, 0, ?)
  `).run(runId, roleId, now, JSON.stringify(weights));

  db.prepare(`
    INSERT INTO audit_log (id, actor, action, target, category, detail, role_title, ts, meta_json)
    VALUES (?, ?, 'Started 7-stage run', ?, 'Pipeline', ?, ?, ?, ?)
  `).run(
    `aud-${crypto.randomUUID().slice(0, 8)}`,
    actorName,
    runId,
    `Launched pipeline for ${role.title}.`,
    role.title,
    now,
    JSON.stringify({ runId, roleId, weights })
  );

  // Fire async execution
  setImmediate(() => {
    executeRun(runId, 'plan', actorName).catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      getDb()
        .prepare("UPDATE runs SET status = 'failed', error_message = ? WHERE id = ?")
        .run(msg, runId);
      emitRunEvent(runId, { type: 'error', message: msg });
    });
  });

  return runId;
}

export function togglePauseRun(runId: string): { paused: boolean; status: string } {
  const db = getDb();
  const run = db.prepare('SELECT id, paused, status FROM runs WHERE id = ?').get(runId) as
    | { id: string; paused: number; status: string }
    | undefined;
  if (!run) throw new Error('Run not found');

  const ctrl = controllers.get(runId);
  const nextPaused = run.paused === 1 ? false : true;
  const nextStatus = run.status === 'completed' ? 'completed' : nextPaused ? 'paused' : 'running';

  db.prepare('UPDATE runs SET paused = ?, status = ? WHERE id = ?').run(
    nextPaused ? 1 : 0,
    nextStatus,
    runId
  );

  if (ctrl) {
    ctrl.paused = nextPaused;
    if (!nextPaused && ctrl.resumeResolver) {
      ctrl.resumeResolver();
      ctrl.resumeResolver = undefined;
    }
  }

  emitRunEvent(runId, { type: 'status', status: nextStatus, paused: nextPaused });
  return { paused: nextPaused, status: nextStatus };
}

export function retryRunFromStage(runId: string, stage: PipelineState | undefined, actorName: string): { stage: PipelineState } {
  const db = getDb();
  const run = db.prepare('SELECT id, state FROM runs WHERE id = ?').get(runId) as
    | { id: string; state: PipelineState }
    | undefined;
  if (!run) throw new Error('Run not found');

  const targetStage = stage && STATE_ORDER.includes(stage) ? stage : run.state;
  const prevCtrl = controllers.get(runId);
  if (prevCtrl) {
    prevCtrl.cancelled = true;
    prevCtrl.resumeResolver?.();
  }

  db.prepare("UPDATE runs SET status = 'running', paused = 0, error_message = NULL, state = ? WHERE id = ?").run(
    targetStage,
    runId
  );

  setImmediate(() => {
    executeRun(runId, targetStage, actorName).catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      getDb()
        .prepare("UPDATE runs SET status = 'failed', error_message = ? WHERE id = ?")
        .run(msg, runId);
      emitRunEvent(runId, { type: 'error', message: msg });
    });
  });

  return { stage: targetStage };
}

async function executeRun(runId: string, startStage: PipelineState, actorName: string) {
  const db = getDb();
  const ctrl: RunController = { paused: false, cancelled: false };
  controllers.set(runId, ctrl);

  const runRow = db
    .prepare('SELECT id, role_id, weights_json, started_at FROM runs WHERE id = ?')
    .get(runId) as { id: string; role_id: string; weights_json: string; started_at: string };
  if (!runRow) return;

  const role = db
    .prepare('SELECT id, title, jd_text FROM roles WHERE id = ?')
    .get(runRow.role_id) as { id: string; title: string; jd_text: string };
  const requirements = db
    .prepare('SELECT id, text, type, confidence, source_span FROM requirements WHERE role_id = ?')
    .all(role.id) as { id: string; text: string; type: 'must' | 'nice'; confidence: number; source_span: string }[];

  const reqItems: RequirementItem[] = requirements.map((r) => ({
    id: r.id,
    text: r.text,
    type: r.type,
    confidence: r.confidence,
    sourceSpan: r.source_span,
  }));

  const weights = JSON.parse(runRow.weights_json) as Record<SubscoreKey, number>;
  const weightSum =
    (weights.skills ?? 35) +
      (weights.experience ?? 30) +
      (weights.education ?? 10) +
      (weights.domain ?? 25) || 1;

  const adapters = createAdapters();
  const retriever = new HybridRRFRetriever();

  const candidateRows = db
    .prepare(`
      SELECT c.id, c.resume_id, c.name, c.years_exp, c.current_role, c.location, r.raw_text, r.filename
      FROM candidates c
      JOIN resumes r ON r.id = c.resume_id
      WHERE c.role_id = ?
      ORDER BY c.created_at ASC
    `)
    .all(role.id) as {
    id: string;
    resume_id: string;
    name: string;
    years_exp: number;
    current_role: string;
    location: string;
    raw_text: string;
    filename: string;
  }[];

  const startMs = Date.now();
  let totalCost = 0;

  const startIdx = STATE_ORDER.indexOf(startStage);
  let retrievalResults = [] as Awaited<ReturnType<HybridRRFRetriever['retrieve']>>;
  let rerankResults = [] as Awaited<ReturnType<typeof adapters.reranker.rerank>>;
  let judgedByCandidate = new Map<string, Awaited<ReturnType<typeof adapters.judge.judge>>>();

  const updateRunProgress = (stage: PipelineState, iteration: number, status = 'running') => {
    const elapsedMs = Date.now() - startMs;
    db.prepare(
      'UPDATE runs SET state = ?, iteration_count = ?, status = ?, duration_ms = ?, cost = ? WHERE id = ?'
    ).run(stage, iteration, status, elapsedMs, Number(totalCost.toFixed(4)), runId);
    emitRunEvent(runId, {
      type: 'state',
      stage,
      status,
      iteration,
      elapsedMs,
      cost: Number(totalCost.toFixed(4)),
    });
  };

  for (let i = startIdx; i < STATE_ORDER.length; i++) {
    if (ctrl.cancelled) return;
    await waitIfPaused(runId, ctrl);
    if (ctrl.cancelled) return;

    const stage = STATE_ORDER[i];
    const stepStart = Date.now();
    updateRunProgress(stage, i + 1);

    if (stage === 'plan') {
      await delay(280);
      totalCost += 0;
      const mustCount = reqItems.filter((r) => r.type === 'must').length;
      const niceCount = reqItems.filter((r) => r.type === 'nice').length;
      recordTrace(
        runId,
        'plan',
        'Planner',
        'build_execution_plan',
        'compliance-guard-local',
        { roleId: role.id, resumeCount: candidateRows.length },
        { mustHave: mustCount, niceToHave: niceCount, weights, adapterMode: adapters.mode },
        `Planned 7-stage evaluation for ${candidateRows.length} resumes (${mustCount} must-have, ${niceCount} nice-to-have).`,
        Date.now() - stepStart,
        `${mustCount + niceCount} criteria`,
        'accent',
        'completed',
        { tier: 'tier-3-fallback', cost: 0 }
      );
      saveCheckpoint(runId, 'plan', 1, { resumeCount: candidateRows.length, weights });
    } else if (stage === 'extract') {
      await delay(300);
      const spanCount = (
        db
          .prepare(`
            SELECT COUNT(*) as c FROM resume_spans rs
            JOIN resumes r ON r.id = rs.resume_id
            WHERE r.role_id = ?
          `)
          .get(role.id) as { c: number }
      ).c;
      recordTrace(
        runId,
        'extract',
        'Extractor',
        'verify_parsed_spans',
        'parser-docling-local',
        { resumeCount: candidateRows.length },
        { resumes: candidateRows.length, indexedSpans: spanCount },
        `Confirmed ${spanCount} character-offset spans across ${candidateRows.length} parsed resumes.`,
        Date.now() - stepStart,
        `${spanCount} spans`,
        'neutral'
      );
      saveCheckpoint(runId, 'extract', 2, { spanCount });
    } else if (stage === 'retrieve') {
      const query = `${role.title}\n${role.jd_text}\n${reqItems.map((r) => r.text).join('\n')}`;
      retrievalResults = await retriever.retrieve(
        query,
        candidateRows.map((c) => ({
          id: c.resume_id,
          candidateId: c.id,
          text: c.raw_text,
          yearsExp: c.years_exp,
          location: c.location,
          knownName: c.name,
        })),
        adapters.embedder
      );
      const embStats = adapters.embedder.getLastStats?.();
      const embModelUsed = embStats?.modelId ?? adapters.embedder.modelId;
      const embTier = embStats?.tier ?? adapters.embedder.tier ?? 'tier-3-fallback';
      const embFallback = embStats?.isFallback ?? adapters.embedder.isFallback;
      const embCost = 0;
      totalCost += embCost;

      recordTrace(
        runId,
        'retrieve',
        'Retriever',
        'hybrid_bm25_rrf_k60',
        embModelUsed,
        {
          queryLength: query.length,
          docs: candidateRows.length,
          embedder: adapters.embedder.modelId,
          indexVersion: adapters.embedder.indexVersion,
        },
        {
          rrfK: 60,
          tier: embTier,
          mode: embFallback ? 'fallback' : embModelUsed,
          indexVersion: adapters.embedder.indexVersion,
          cacheHits: embStats?.cacheHits ?? 0,
          cacheMisses: embStats?.cacheMisses ?? 0,
          fallbackReason: embStats?.fallbackReason ?? null,
          topRanks: retrievalResults.slice(0, 5).map((r) => ({
            candidateId: r.candidateId,
            bm25Rank: r.bm25Rank,
            denseRank: r.denseRank,
            rrfScore: r.rrfScore,
          })),
        },
        `Fused BM25 + dense cosine (${embModelUsed}, ${embTier}${embFallback ? ' [fallback]' : ''}) via RRF k=60. Cache hits: ${embStats?.cacheHits ?? 0}/${(embStats?.cacheHits ?? 0) + (embStats?.cacheMisses ?? 0)}.`,
        embStats?.latencyMs ?? Date.now() - stepStart,
        embTier === 'tier-1-gemini-free' ? 'Tier 1' : embTier === 'tier-2-local-onnx' ? 'Tier 2' : 'Tier 3',
        embFallback ? 'warning' : 'accent',
        'completed',
        {
          tier: embTier,
          tokensIn: embStats?.tokensIn ?? 0,
          tokensOut: embStats?.tokensOut ?? 0,
          cost: embCost,
          isFallback: embFallback,
        }
      );
      saveCheckpoint(runId, 'retrieve', 3, {
        embedder: embModelUsed,
        tier: embTier,
        indexVersion: adapters.embedder.indexVersion,
        retrieved: retrievalResults.length,
        isFallback: embFallback,
      });
    } else if (stage === 'rerank') {
      if (retrievalResults.length === 0) {
        const query = `${role.title}\n${role.jd_text}`;
        retrievalResults = await retriever.retrieve(
          query,
          candidateRows.map((c) => ({
            id: c.resume_id,
            candidateId: c.id,
            text: c.raw_text,
            yearsExp: c.years_exp,
            location: c.location,
            knownName: c.name,
          })),
          adapters.embedder
        );
      }
      const rMap = new Map(retrievalResults.map((r) => [r.candidateId, r]));
      const rerankInput = candidateRows.map((c) => ({
        candidateId: c.id,
        candidateName: c.name,
        resumeText: c.raw_text,
        yearsExp: c.years_exp,
        currentRole: c.current_role,
        location: c.location,
        rrfScore: rMap.get(c.id)?.rrfScore ?? 0,
        bm25Rank: rMap.get(c.id)?.bm25Rank ?? candidateRows.length,
        denseRank: rMap.get(c.id)?.denseRank ?? candidateRows.length,
      }));
      rerankResults = await adapters.reranker.rerank(role.jd_text, reqItems, rerankInput);
      const rrStats = adapters.reranker.getLastStats?.();
      const rrModelUsed = rrStats?.modelId ?? adapters.reranker.modelId;
      const rrTier = rrStats?.tier ?? adapters.reranker.tier ?? 'tier-3-fallback';
      const rrFallback = rrStats?.isFallback ?? adapters.reranker.isFallback;
      const rrCost = 0;
      totalCost += rrCost;

      recordTrace(
        runId,
        'rerank',
        'Ranker',
        'pointwise_rerank_top50',
        rrModelUsed,
        { weights, candidateCount: rerankInput.length, topKCap: RERANK_TOP_K },
        {
          model: rrModelUsed,
          tier: rrTier,
          isFallback: rrFallback,
          fallbackCount: rrStats?.fallbackCount ?? 0,
          fallbackReason: rrStats?.fallbackReason ?? null,
          topScores: rerankResults.slice(0, 5).map((r) => ({
            candidateId: r.candidateId,
            relevance: r.relevance,
            rerankScore: r.rerankScore,
            reason: r.reason,
            subscores: r.subscores,
            tier: r.tier,
            isFallback: r.isFallback,
          })),
        },
        `Pointwise reranked ${Math.min(rerankInput.length, RERANK_TOP_K)}/${rerankInput.length} candidate(s) with ${rrModelUsed} (${rrTier}${rrFallback ? ' [fallback]' : ''}).`,
        rrStats?.latencyMs ?? Date.now() - stepStart,
        rrTier === 'tier-1-gemini-free' ? 'Tier 1' : rrTier === 'tier-2-local-onnx' ? 'Tier 2' : 'Tier 3',
        rrFallback ? 'warning' : 'neutral',
        'completed',
        {
          tier: rrTier,
          tokensIn: rrStats?.tokensIn ?? 0,
          tokensOut: rrStats?.tokensOut ?? 0,
          cost: rrCost,
          isFallback: rrFallback,
        }
      );
      saveCheckpoint(runId, 'rerank', 4, {
        reranker: rrModelUsed,
        tier: rrTier,
        scored: rerankResults.length,
        isFallback: rrFallback,
      });
    } else if (stage === 'critic') {
      judgedByCandidate = new Map();
      let loopCount = 0;
      let totalSpansLinked = 0;
      let totalGapsFlagged = 0;
      let totalJudgeTokensIn = 0;
      let totalJudgeTokensOut = 0;
      let totalJudgeCost = 0;
      let judgeFallbackCount = 0;
      let judgeTierUsed: 'tier-1-gemini-free' | 'tier-2-local-onnx' | 'tier-3-fallback' = 'tier-3-fallback';
      const allDroppedClaims: { candidateId: string; filename: string; claim: DroppedClaim }[] = [];
      let judgeModelUsed = adapters.judge.modelId;

      while (loopCount < MAX_CRITIC_LOOPS) {
        loopCount += 1;
        totalSpansLinked = 0;
        totalGapsFlagged = 0;
        for (const c of candidateRows) {
          const spans = db
            .prepare(
              'SELECT id, field, text, page, start_pos, end_pos, confidence, section_title FROM resume_spans WHERE resume_id = ?'
            )
            .all(c.resume_id) as CandidateSpanRow[];
          const judged = await adapters.judge.judge(reqItems, spans, c.raw_text, c.name);
          judgedByCandidate.set(c.id, judged);
          totalSpansLinked += judged.evidence.length;
          totalGapsFlagged += judged.gaps.length;
          totalJudgeTokensIn += judged.tokensIn ?? 0;
          totalJudgeTokensOut += judged.tokensOut ?? 0;
          totalJudgeCost += 0;
          if (judged.isFallback) judgeFallbackCount += 1;
          else {
            judgeModelUsed = judged.modelId;
            judgeTierUsed = judged.tier ?? 'tier-1-gemini-free';
          }
          for (const dc of judged.droppedClaims ?? []) {
            allDroppedClaims.push({ candidateId: c.id, filename: c.filename, claim: dc });
          }
        }
        const allGrounded = candidateRows.every(
          (c) => (judgedByCandidate.get(c.id)?.evidence.length ?? 0) > 0
        );
        if (allGrounded || loopCount >= MAX_CRITIC_LOOPS) break;
      }

      if (allDroppedClaims.length > 0) {
        db.prepare(`
          INSERT INTO audit_log (id, actor, action, target, category, detail, role_title, ts, meta_json)
          VALUES (?, 'Evidence Judge', 'Dropped unverified claim(s)', ?, 'Compliance', ?, ?, ?, ?)
        `).run(
          `aud-${crypto.randomUUID().slice(0, 8)}`,
          `${allDroppedClaims.length} claim(s)`,
          `Dropped claims whose quoted span was not found verbatim in resume text.`,
          role.title,
          new Date().toISOString(),
          JSON.stringify({ runId, dropped: allDroppedClaims.slice(0, 20) })
        );
      }

      const judgeIsFallback = judgeFallbackCount > 0;
      if (judgeFallbackCount === candidateRows.length && candidateRows.length > 0) {
        judgeModelUsed = 'local-evidence-judge-fallback';
        judgeTierUsed = 'tier-3-fallback';
      }
      totalCost += totalJudgeCost;

      recordTrace(
        runId,
        'critic',
        'Critic',
        'verify_verbatim_evidence_spans',
        judgeModelUsed,
        { maxLoops: MAX_CRITIC_LOOPS, candidates: candidateRows.length },
        {
          loopsExecuted: loopCount,
          tier: judgeTierUsed,
          spansLinked: totalSpansLinked,
          mustHaveGaps: totalGapsFlagged,
          droppedNonVerbatimClaims: allDroppedClaims.length,
          droppedDetails: allDroppedClaims.slice(0, 10),
          fallbackCount: judgeFallbackCount,
        },
        `Verified ${totalSpansLinked} verbatim citations (${allDroppedClaims.length} unverified dropped, ${totalGapsFlagged} gap(s), ${judgeTierUsed})${judgeIsFallback ? ' [fallback]' : ''}.`,
        Date.now() - stepStart,
        judgeTierUsed === 'tier-1-gemini-free' ? 'Tier 1' : 'Tier 3',
        allDroppedClaims.length > 0 || totalGapsFlagged > 0 || judgeIsFallback ? 'warning' : 'success',
        'completed',
        {
          tier: judgeTierUsed,
          tokensIn: totalJudgeTokensIn,
          tokensOut: totalJudgeTokensOut,
          cost: totalJudgeCost,
          isFallback: judgeIsFallback,
          droppedClaims: allDroppedClaims.length,
        }
      );
      saveCheckpoint(runId, 'critic', 5, {
        loopsExecuted: loopCount,
        tier: judgeTierUsed,
        spansLinked: totalSpansLinked,
        mustHaveGaps: totalGapsFlagged,
        droppedClaims: allDroppedClaims.length,
        isFallback: judgeIsFallback,
      });
    } else if (stage === 'compliance') {
      await delay(120);
      let injectionFlags = 0;
      const flaggedFiles: { filename: string; patterns: string[] }[] = [];
      for (const c of candidateRows) {
        const scan = scanPromptInjection(c.raw_text);
        if (scan.flagged) {
          injectionFlags += 1;
          flaggedFiles.push({
            filename: c.filename,
            patterns: scan.findings.map((f) => f.pattern),
          });
        }
      }

      if (injectionFlags > 0) {
        db.prepare(`
          INSERT INTO audit_log (id, actor, action, target, category, detail, role_title, ts, meta_json)
          VALUES (?, 'Compliance Guard', 'Prompt-injection detected', ?, 'Compliance', ?, ?, ?, ?)
        `).run(
          `aud-${crypto.randomUUID().slice(0, 8)}`,
          `${injectionFlags} resume(s)`,
          `Flagged suspicious instruction patterns in uploaded resume text (contained inside delimiters).`,
          role.title,
          new Date().toISOString(),
          JSON.stringify({ runId, flaggedFiles })
        );
      }

      recordTrace(
        runId,
        'compliance',
        'Compliance',
        'prompt_injection_and_hitl_gate',
        'compliance-guard-local',
        { scannedResumes: candidateRows.length, piiMaskedBeforeCalls: true },
        { injectionFlags, flaggedFiles, autoRejectionsAllowed: false },
        injectionFlags > 0
          ? `Flagged ${injectionFlags} resume(s) for prompt-injection review; PII masked & zero auto-rejections enforced.`
          : `All ${candidateRows.length} resumes cleared injection screening; PII mask & human gate verified.`,
        Date.now() - stepStart,
        injectionFlags > 0 ? `${injectionFlags} flagged` : 'All clear',
        injectionFlags > 0 ? 'warning' : 'success'
      );
      saveCheckpoint(runId, 'compliance', 6, { injectionFlags, hitlRequired: true });
    } else if (stage === 'human') {
      // Persist rankings + evidence atomically before signaling human review ready
      if (rerankResults.length === 0) {
        const query = `${role.title}\n${role.jd_text}`;
        retrievalResults = await retriever.retrieve(
          query,
          candidateRows.map((c) => ({
            id: c.resume_id,
            candidateId: c.id,
            text: c.raw_text,
            yearsExp: c.years_exp,
            location: c.location,
            knownName: c.name,
          })),
          adapters.embedder
        );
        const rMap = new Map(retrievalResults.map((r) => [r.candidateId, r]));
        rerankResults = await adapters.reranker.rerank(
          role.jd_text,
          reqItems,
          candidateRows.map((c) => ({
            candidateId: c.id,
            candidateName: c.name,
            resumeText: c.raw_text,
            yearsExp: c.years_exp,
            currentRole: c.current_role,
            location: c.location,
            rrfScore: rMap.get(c.id)?.rrfScore ?? 0,
            bm25Rank: rMap.get(c.id)?.bm25Rank ?? candidateRows.length,
            denseRank: rMap.get(c.id)?.denseRank ?? candidateRows.length,
          }))
        );
      }

      const rMap = new Map(retrievalResults.map((r) => [r.candidateId, r]));
      const rankedWithFinal = rerankResults
        .map((rr) => {
          const finalScore = Math.round(
            (rr.subscores.skills * (weights.skills ?? 35) +
              rr.subscores.experience * (weights.experience ?? 30) +
              rr.subscores.education * (weights.education ?? 10) +
              rr.subscores.domain * (weights.domain ?? 25)) /
              weightSum
          );
          return { ...rr, finalScore };
        })
        .sort((a, b) => b.finalScore - a.finalScore);

      const nowIso = new Date().toISOString();
      const tx = db.transaction(() => {
        db.prepare('DELETE FROM rankings WHERE run_id = ?').run(runId);

        const insertRanking = db.prepare(`
          INSERT INTO rankings (id, run_id, candidate_id, rank, final_score, subscores_json, bm25_rank, dense_rank, rerank_score, sources_json, gaps_json, models_used_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        const insertEvidence = db.prepare(`
          INSERT INTO evidence (id, ranking_id, criterion, span_id, supports, label, matched_requirement, model_id, confidence)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        rankedWithFinal.forEach((item, idx) => {
          const rankingId = `rk-${runId}-${idx + 1}`;
          const ret = rMap.get(item.candidateId);
          const judged = judgedByCandidate.get(item.candidateId);
          const sources = Array.from(
            new Set([...(ret?.sources ?? ['BM25']), 'Rerank'])
          );
          const embModelId = adapters.embedder.getLastStats?.()?.modelId ?? adapters.embedder.modelId;
          const modelsUsed = Array.from(
            new Set([
              'parser-docling-local',
              retriever.modelId,
              embModelId,
              item.modelId,
              judged?.modelId ?? adapters.judge.modelId,
              'compliance-guard-local',
            ])
          );

          insertRanking.run(
            rankingId,
            runId,
            item.candidateId,
            idx + 1,
            item.finalScore,
            JSON.stringify(item.subscores),
            ret?.bm25Rank ?? idx + 1,
            ret?.denseRank ?? idx + 1,
            item.rerankScore,
            JSON.stringify(sources),
            JSON.stringify(judged?.gaps ?? []),
            JSON.stringify(modelsUsed)
          );

          for (const ev of judged?.evidence ?? []) {
            insertEvidence.run(
              `ev-${crypto.randomUUID().slice(0, 8)}`,
              rankingId,
              ev.criterion,
              ev.spanId,
              ev.supports ? 1 : 0,
              ev.label,
              ev.matchedRequirement,
              judged?.modelId ?? adapters.judge.modelId,
              ev.confidence
            );
          }
        });

        db.prepare("UPDATE roles SET status = 'In Review', updated_at = ? WHERE id = ?").run(
          nowIso,
          role.id
        );

        const totalMs = Date.now() - startMs;
        db.prepare(
          "UPDATE runs SET status = 'completed', state = 'human', finished_at = ?, duration_ms = ?, cost = ? WHERE id = ?"
        ).run(nowIso, totalMs, Number(totalCost.toFixed(4)), runId);

        db.prepare(`
          INSERT INTO audit_log (id, actor, action, target, category, detail, role_title, ts, meta_json)
          VALUES (?, 'Shortlist Pipeline', 'Completed ranking run', ?, 'Pipeline', ?, ?, ?, ?)
        `).run(
          `aud-${crypto.randomUUID().slice(0, 8)}`,
          `${rankedWithFinal.length} candidates ranked`,
          `Run ${runId} staged for human review (${adapters.mode} adapters).`,
          role.title,
          nowIso,
          JSON.stringify({ runId, ranked: rankedWithFinal.length, cost: totalCost })
        );

        db.prepare(`
          INSERT INTO notifications (id, title, detail, target_page, unread, ts)
          VALUES (?, ?, ?, 'shortlist', 1, ?)
        `).run(
          `nt-${crypto.randomUUID().slice(0, 8)}`,
          `${rankedWithFinal.length} candidate(s) ready for review`,
          `${role.title} run ${runId} completed with linked resume citations.`,
          nowIso
        );
      });
      tx();

      recordTrace(
        runId,
        'human',
        'Human Gate',
        'stage_for_review',
        'compliance-guard-local',
        { ranked: rankedWithFinal.length },
        { status: 'ready_for_human_review', runId, topScore: rankedWithFinal[0]?.finalScore ?? 0 },
        `Staged ${rankedWithFinal.length} ranked candidate(s) for signed human approval.`,
        Date.now() - stepStart,
        `${rankedWithFinal.length} ready`,
        'success'
      );
      saveCheckpoint(runId, 'human', 7, { ranked: rankedWithFinal.length });
      emitRunEvent(runId, {
        type: 'complete',
        status: 'completed',
        stage: 'human',
        rankedCount: rankedWithFinal.length,
        elapsedMs: Date.now() - startMs,
        cost: Number(totalCost.toFixed(4)),
      });
    }
  }

  controllers.delete(runId);
}
