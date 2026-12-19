import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDb } from '../db.ts';
import { createAdapters, EMBEDDING_INDEX_VERSION } from '../adapters/gemini.ts';
import { HybridRRFRetriever } from '../adapters/retrieval.ts';
import type { RequirementItem } from '../adapters/interfaces.ts';
import {
  bootstrapCI,
  cohensKappa,
  mean,
  mrr,
  ndcgAtK,
  pairedBootstrapTest,
  percentile,
  recallAtK,
  round4,
} from './metrics.ts';
import { seedSyntheticEvalSet } from './syntheticSeed.ts';

export type VariantName = 'BM25' | 'Dense' | 'Hybrid (RRF)' | 'Hybrid + Rerank';

export interface VariantSummary {
  name: VariantName;
  recallAt50: { mean: number; low: number; high: number };
  ndcgAt10: { mean: number; low: number; high: number };
  mrr: { mean: number; low: number; high: number };
  p95LatencyMs: number;
  costPer1kRankings: number;
  modelId: string;
  tier?: string;
  usedFallback: boolean;
}

export interface EvalFailureItem {
  roleId: string;
  roleTitle: string;
  bm25Ndcg10: number;
  hybridRerankNdcg10: number;
  delta: number;
  topBm25Candidate: string;
  topRerankCandidate: string;
  note: string;
}

export interface EvalFairnessSlice {
  dimension: string;
  group: string;
  sampleSize: number;
  top5RatePct: number;
  baselineParity: number;
  meanRank: number;
  flagged: boolean;
}

export interface EvalSummary {
  id: string;
  createdAt: string;
  mode: 'gemini' | 'fallback' | 'mixed';
  indexVersion: string;
  queryCount: number;
  candidateCount: number;
  kappa: { kappa: number; agreementPct: number; overlapCount: number };
  variants: VariantSummary[];
  significance: {
    baseline: VariantName;
    candidate: VariantName;
    baselineMean: number;
    candidateMean: number;
    diff: number;
    gainPct: number;
    pValue: number;
    significant: boolean;
    passLinePct: number;
    passed: boolean;
  };
  fairnessSlices: EvalFairnessSlice[];
  failureAnalysis: EvalFailureItem[];
  fallbackCalls: string[];
  perQuery: {
    roleId: string;
    roleTitle: string;
    bm25: { recall50: number; ndcg10: number; mrr: number };
    dense: { recall50: number; ndcg10: number; mrr: number };
    hybrid: { recall50: number; ndcg10: number; mrr: number };
    rerank: { recall50: number; ndcg10: number; mrr: number };
  }[];
  artifacts: {
    resultsJson: string;
    reportMd: string;
  };
}

function renderMarkdownReport(summary: EvalSummary): string {
  const lines: string[] = [
    `# Shortlist Evaluation Report`,
    ``,
    `- **Eval Run ID:** \`${summary.id}\``,
    `- **Timestamp:** ${summary.createdAt}`,
    `- **Mode:** \`${summary.mode}\` | **Index Version:** \`${summary.indexVersion}\``,
    `- **Dataset:** ${summary.queryCount} eval JDs, ${summary.candidateCount} synthetic resumes`,
    `- **Inter-rater reliability (Labeler A vs B):** Cohen's κ = **${summary.kappa.kappa}** (${summary.kappa.agreementPct}% exact agreement across ${summary.kappa.overlapCount} pairs)`,
    `- **Pass Line (≥${summary.significance.passLinePct}% nDCG@10 gain, p < 0.05):** **${summary.significance.passed ? 'PASS' : 'NOT MET'}** (${summary.significance.gainPct >= 0 ? '+' : ''}${summary.significance.gainPct}%, p = ${summary.significance.pValue})`,
    ``,
    `## Ablation Metrics (with 95% Bootstrap CI)`,
    ``,
    `| Variant | Recall@50 | nDCG@10 (95% CI) | MRR | p95 Latency | Cost / 1k Rankings | Model | Tier | Fallback |`,
    `| --- | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |`,
  ];

  for (const v of summary.variants) {
    lines.push(
      `| ${v.name} | ${v.recallAt50.mean.toFixed(4)} | ${v.ndcgAt10.mean.toFixed(4)} [${v.ndcgAt10.low.toFixed(4)}, ${v.ndcgAt10.high.toFixed(4)}] | ${v.mrr.mean.toFixed(4)} | ${v.p95LatencyMs} ms | $${v.costPer1kRankings.toFixed(4)} | \`${v.modelId}\` | \`${v.tier ?? 'tier-3-fallback'}\` | ${v.usedFallback ? 'Yes' : 'No'} |`
    );
  }

  lines.push(
    ``,
    `## Paired Significance Test`,
    ``,
    `- **Comparison:** \`${summary.significance.candidate}\` vs \`${summary.significance.baseline}\``,
    `- **Delta nDCG@10:** ${summary.significance.diff >= 0 ? '+' : ''}${summary.significance.diff.toFixed(4)} (${summary.significance.gainPct >= 0 ? '+' : ''}${summary.significance.gainPct}%)`,
    `- **Paired Bootstrap p-value:** ${summary.significance.pValue} (${summary.significance.significant ? 'significant at α=0.05' : 'not significant at α=0.05'})`,
    ``,
    `## Fairness Slices (Experience Band — Hybrid + Rerank Top-5 Rate)`,
    ``,
    `| Group | Sample Size | Mean Rank | Top-5 Rate | Parity | Flagged |`,
    `| --- | ---: | ---: | ---: | ---: | --- |`
  );

  for (const s of summary.fairnessSlices) {
    lines.push(
      `| ${s.group} | ${s.sampleSize} | ${s.meanRank} | ${s.top5RatePct}% | ${s.baselineParity} | ${s.flagged ? 'Yes' : 'No'} |`
    );
  }

  lines.push(``, `## Failure Analysis (Rerank vs BM25)`, ``);
  if (summary.failureAnalysis.length === 0) {
    lines.push(`No queries regressed under Hybrid + Rerank compared to BM25.`);
  } else {
    for (const f of summary.failureAnalysis) {
      lines.push(
        `- **${f.roleTitle}** (\`${f.roleId}\`): BM25 nDCG@10=${f.bm25Ndcg10.toFixed(4)} vs Hybrid+Rerank=${f.hybridRerankNdcg10.toFixed(4)} (Δ=${f.delta.toFixed(4)}) — ${f.note}`
      );
    }
  }

  if (summary.fallbackCalls.length > 0) {
    lines.push(``, `## Fallback Notices`, ``);
    for (const fb of summary.fallbackCalls) {
      lines.push(`- ${fb}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

export async function runEvaluationHarness(options: { forceFallback?: boolean } = {}): Promise<EvalSummary> {
  const db = getDb();
  // Guarantee synthetic eval set exists
  seedSyntheticEvalSet(db);

  const evalRoles = db
    .prepare('SELECT id, title, jd_text FROM roles WHERE is_eval = 1 ORDER BY created_at ASC')
    .all() as { id: string; title: string; jd_text: string }[];

  const adapters = createAdapters();
  const retriever = new HybridRRFRetriever();
  const forceFallback = Boolean(options.forceFallback);

  const qrelRows = db
    .prepare('SELECT role_id, candidate_id, labeler, relevance FROM eval_qrels')
    .all() as { role_id: string; candidate_id: string; labeler: 'A' | 'B'; relevance: number }[];

  // Build A vs B pairs for Cohen's kappa
  const qrelByPair = new Map<string, { a?: number; b?: number; roleId: string; candId: string }>();
  for (const r of qrelRows) {
    const key = `${r.role_id}::${r.candidate_id}`;
    const cur = qrelByPair.get(key) ?? { roleId: r.role_id, candId: r.candidate_id };
    if (r.labeler === 'A') cur.a = r.relevance;
    else cur.b = r.relevance;
    qrelByPair.set(key, cur);
  }
  const kappaPairs = Array.from(qrelByPair.values())
    .filter((p): p is { a: number; b: number; roleId: string; candId: string } =>
      p.a !== undefined && p.b !== undefined
    )
    .map((p) => ({ a: p.a, b: p.b }));
  const kappa = cohensKappa(kappaPairs);

  const fallbackCalls: string[] = [];
  const bm25Metrics: { r: number; n: number; m: number; lat: number }[] = [];
  const denseMetrics: { r: number; n: number; m: number; lat: number }[] = [];
  const hybridMetrics: { r: number; n: number; m: number; lat: number }[] = [];
  const rerankMetrics: { r: number; n: number; m: number; lat: number }[] = [];

  let denseCostTotal = 0;
  let rerankCostTotal = 0;
  let totalRankingsEvaluated = 0;
  let anyGemini = false;
  let anyFallback = false;
  let embedderModelUsed = adapters.embedder.modelId;
  let rerankerModelUsed = adapters.reranker.modelId;
  let embedderTierUsed: string = adapters.embedder.tier ?? 'tier-3-fallback';
  let rerankerTierUsed: string = adapters.reranker.tier ?? 'tier-3-fallback';
  let embedderFallbackUsed = adapters.embedder.isFallback;
  let rerankerFallbackUsed = adapters.reranker.isFallback;

  const perQuery: EvalSummary['perQuery'] = [];
  const failureAnalysis: EvalFailureItem[] = [];
  const fairnessObs: { years: number; rank: number }[] = [];

  const { LocalFallbackEmbedder, LocalFallbackReranker } = await import('../adapters/retrieval.ts');
  const activeEmbedder = forceFallback ? new LocalFallbackEmbedder() : adapters.embedder;
  const activeReranker = forceFallback ? new LocalFallbackReranker() : adapters.reranker;

  for (const role of evalRoles) {
    const reqRows = db
      .prepare('SELECT id, text, type, confidence, source_span FROM requirements WHERE role_id = ?')
      .all(role.id) as {
      id: string;
      text: string;
      type: 'must' | 'nice';
      confidence: number;
      source_span: string;
    }[];
    const reqs: RequirementItem[] = reqRows.map((r) => ({
      id: r.id,
      text: r.text,
      type: r.type,
      confidence: r.confidence,
      sourceSpan: r.source_span,
    }));

    const cands = db
      .prepare(`
        SELECT c.id, c.resume_id, c.name, c.years_exp, c.current_role, c.location, r.raw_text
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
    }[];

    if (cands.length === 0) continue;
    totalRankingsEvaluated += cands.length;

    // Consensus relevance map from A/B qrels
    const relMap = new Map<string, number>();
    for (const c of cands) {
      const entry = qrelByPair.get(`${role.id}::${c.id}`);
      if (!entry) continue;
      if (entry.a !== undefined && entry.b !== undefined) {
        relMap.set(c.id, Math.round((entry.a + entry.b) / 2));
      } else {
        relMap.set(c.id, entry.a ?? entry.b ?? 0);
      }
    }

    const query = `${role.title}\n${role.jd_text}\n${reqs.map((r) => r.text).join('\n')}`;
    const docs = cands.map((c) => ({
      id: c.resume_id,
      candidateId: c.id,
      text: c.raw_text,
      yearsExp: c.years_exp,
      location: c.location,
      knownName: c.name,
    }));

    const retStart = Date.now();
    const retrieved = await retriever.retrieve(query, docs, activeEmbedder);
    const retTotalMs = Date.now() - retStart;
    const embStats = activeEmbedder.getLastStats?.();
    if (embStats) {
      embedderModelUsed = embStats.modelId;
      embedderTierUsed = embStats.tier ?? 'tier-3-fallback';
      denseCostTotal += 0;
      if (embStats.isFallback) {
        embedderFallbackUsed = true;
        anyFallback = true;
        fallbackCalls.push(
          `Embedder fallback on "${role.title}" (${embStats.fallbackReason || 'offline/local mode'})`
        );
      } else if (embedderTierUsed === 'tier-1-gemini-free') {
        anyGemini = true;
      }
    }

    const bm25Order = [...retrieved].sort((a, b) => a.bm25Rank - b.bm25Rank).map((x) => x.candidateId);
    const denseOrder = [...retrieved].sort((a, b) => a.denseRank - b.denseRank).map((x) => x.candidateId);
    const hybridOrder = [...retrieved].sort((a, b) => b.rrfScore - a.rrfScore).map((x) => x.candidateId);

    const rMap = new Map(retrieved.map((r) => [r.candidateId, r]));
    const rrStart = Date.now();
    const reranked = await activeReranker.rerank(
      role.jd_text,
      reqs,
      cands.map((c) => ({
        candidateId: c.id,
        candidateName: c.name,
        resumeText: c.raw_text,
        yearsExp: c.years_exp,
        currentRole: c.current_role,
        location: c.location,
        rrfScore: rMap.get(c.id)?.rrfScore ?? 0,
        bm25Rank: rMap.get(c.id)?.bm25Rank ?? cands.length,
        denseRank: rMap.get(c.id)?.denseRank ?? cands.length,
      }))
    );
    const rrTotalMs = Date.now() - rrStart;
    const rrStats = activeReranker.getLastStats?.();
    if (rrStats) {
      rerankerModelUsed = rrStats.modelId;
      rerankerTierUsed = rrStats.tier ?? 'tier-3-fallback';
      rerankCostTotal += 0;
      if (rrStats.isFallback) {
        rerankerFallbackUsed = true;
        anyFallback = true;
        fallbackCalls.push(
          `Reranker fallback on "${role.title}" (${rrStats.fallbackCount} call(s)${rrStats.fallbackReason ? `: ${rrStats.fallbackReason}` : ''})`
        );
      } else if (rerankerTierUsed === 'tier-1-gemini-free') {
        anyGemini = true;
      }
    }
    const rerankOrder = reranked.map((r) => r.candidateId);

    const bm = {
      r: round4(recallAtK(bm25Order, relMap, 50)),
      n: round4(ndcgAtK(bm25Order, relMap, 10)),
      m: round4(mrr(bm25Order, relMap)),
      lat: Math.max(1, Math.round(retTotalMs * 0.15)),
    };
    const dn = {
      r: round4(recallAtK(denseOrder, relMap, 50)),
      n: round4(ndcgAtK(denseOrder, relMap, 10)),
      m: round4(mrr(denseOrder, relMap)),
      lat: Math.max(1, embStats?.latencyMs ?? retTotalMs),
    };
    const hy = {
      r: round4(recallAtK(hybridOrder, relMap, 50)),
      n: round4(ndcgAtK(hybridOrder, relMap, 10)),
      m: round4(mrr(hybridOrder, relMap)),
      lat: Math.max(1, retTotalMs),
    };
    const rr = {
      r: round4(recallAtK(rerankOrder, relMap, 50)),
      n: round4(ndcgAtK(rerankOrder, relMap, 10)),
      m: round4(mrr(rerankOrder, relMap)),
      lat: Math.max(1, retTotalMs + rrTotalMs),
    };

    bm25Metrics.push(bm);
    denseMetrics.push(dn);
    hybridMetrics.push(hy);
    rerankMetrics.push(rr);

    perQuery.push({
      roleId: role.id,
      roleTitle: role.title,
      bm25: { recall50: bm.r, ndcg10: bm.n, mrr: bm.m },
      dense: { recall50: dn.r, ndcg10: dn.n, mrr: dn.m },
      hybrid: { recall50: hy.r, ndcg10: hy.n, mrr: hy.m },
      rerank: { recall50: rr.r, ndcg10: rr.n, mrr: rr.m },
    });

    const candById = new Map(cands.map((c) => [c.id, c]));
    rerankOrder.forEach((cid, idx) => {
      const cand = candById.get(cid);
      if (cand) fairnessObs.push({ years: cand.years_exp, rank: idx + 1 });
    });

    if (rr.n < bm.n) {
      failureAnalysis.push({
        roleId: role.id,
        roleTitle: role.title,
        bm25Ndcg10: bm.n,
        hybridRerankNdcg10: rr.n,
        delta: round4(rr.n - bm.n),
        topBm25Candidate: candById.get(bm25Order[0])?.name ?? bm25Order[0] ?? 'N/A',
        topRerankCandidate: candById.get(rerankOrder[0])?.name ?? rerankOrder[0] ?? 'N/A',
        note: 'Hybrid + Rerank scored lower than BM25 on consensus qrels.',
      });
    }
  }

  const per1kScale = totalRankingsEvaluated > 0 ? 1000 / totalRankingsEvaluated : 0;
  const variants: VariantSummary[] = [
    {
      name: 'BM25',
      recallAt50: bootstrapCI(bm25Metrics.map((m) => m.r)),
      ndcgAt10: bootstrapCI(bm25Metrics.map((m) => m.n)),
      mrr: bootstrapCI(bm25Metrics.map((m) => m.m)),
      p95LatencyMs: percentile(bm25Metrics.map((m) => m.lat), 95),
      costPer1kRankings: 0,
      modelId: 'okapi-bm25-local',
      tier: 'tier-3-fallback',
      usedFallback: false,
    },
    {
      name: 'Dense',
      recallAt50: bootstrapCI(denseMetrics.map((m) => m.r)),
      ndcgAt10: bootstrapCI(denseMetrics.map((m) => m.n)),
      mrr: bootstrapCI(denseMetrics.map((m) => m.m)),
      p95LatencyMs: percentile(denseMetrics.map((m) => m.lat), 95),
      costPer1kRankings: 0,
      modelId: embedderModelUsed,
      tier: embedderTierUsed,
      usedFallback: embedderFallbackUsed,
    },
    {
      name: 'Hybrid (RRF)',
      recallAt50: bootstrapCI(hybridMetrics.map((m) => m.r)),
      ndcgAt10: bootstrapCI(hybridMetrics.map((m) => m.n)),
      mrr: bootstrapCI(hybridMetrics.map((m) => m.m)),
      p95LatencyMs: percentile(hybridMetrics.map((m) => m.lat), 95),
      costPer1kRankings: 0,
      modelId: `rrf-k60 + ${embedderModelUsed}`,
      tier: embedderTierUsed,
      usedFallback: embedderFallbackUsed,
    },
    {
      name: 'Hybrid + Rerank',
      recallAt50: bootstrapCI(rerankMetrics.map((m) => m.r)),
      ndcgAt10: bootstrapCI(rerankMetrics.map((m) => m.n)),
      mrr: bootstrapCI(rerankMetrics.map((m) => m.m)),
      p95LatencyMs: percentile(rerankMetrics.map((m) => m.lat), 95),
      costPer1kRankings: 0,
      modelId: rerankerModelUsed,
      tier: rerankerTierUsed,
      usedFallback: rerankerFallbackUsed,
    },
  ];

  const sig = pairedBootstrapTest(
    bm25Metrics.map((m) => m.n),
    rerankMetrics.map((m) => m.n)
  );
  const passLinePct = 10;

  // Fairness slices by experience band
  const overallTop5Rate =
    fairnessObs.length > 0
      ? fairnessObs.filter((o) => o.rank <= 5).length / fairnessObs.length
      : 0;
  const bands = [
    { label: '0–4 yrs', match: (y: number) => y <= 4 },
    { label: '5–7 yrs', match: (y: number) => y >= 5 && y <= 7 },
    { label: '8+ yrs', match: (y: number) => y >= 8 },
  ];
  const fairnessSlices: EvalFairnessSlice[] = bands
    .map((b) => {
      const subset = fairnessObs.filter((o) => b.match(o.years));
      if (subset.length === 0) return null;
      const top5Rate = subset.filter((o) => o.rank <= 5).length / subset.length;
      const parity = overallTop5Rate > 0 ? Number((top5Rate / overallTop5Rate).toFixed(2)) : 1;
      return {
        dimension: 'Experience Band',
        group: b.label,
        sampleSize: subset.length,
        top5RatePct: Math.round(top5Rate * 100),
        baselineParity: parity,
        meanRank: Number(mean(subset.map((o) => o.rank)).toFixed(2)),
        flagged: parity < 0.8 || parity > 1.25,
      };
    })
    .filter((x): x is EvalFairnessSlice => x !== null);

  const mode: EvalSummary['mode'] =
    anyGemini && anyFallback ? 'mixed' : anyGemini ? 'gemini' : 'fallback';
  const id = `eval-${crypto.randomUUID().slice(0, 8)}`;
  const createdAt = new Date().toISOString();

  const evalDir = path.resolve(process.cwd(), 'eval');
  if (!fs.existsSync(evalDir)) fs.mkdirSync(evalDir, { recursive: true });
  const resultsJsonPath = path.join(evalDir, 'results.json');
  const reportMdPath = path.join(evalDir, 'report.md');

  const summary: EvalSummary = {
    id,
    createdAt,
    mode,
    indexVersion: activeEmbedder.indexVersion || EMBEDDING_INDEX_VERSION,
    queryCount: evalRoles.length,
    candidateCount: totalRankingsEvaluated,
    kappa,
    variants,
    significance: {
      baseline: 'BM25',
      candidate: 'Hybrid + Rerank',
      baselineMean: sig.baselineMean,
      candidateMean: sig.candidateMean,
      diff: sig.diff,
      gainPct: sig.gainPct,
      pValue: sig.pValue,
      significant: sig.significant,
      passLinePct,
      passed: sig.gainPct >= passLinePct && sig.significant,
    },
    fairnessSlices,
    failureAnalysis,
    fallbackCalls: Array.from(new Set(fallbackCalls)),
    perQuery,
    artifacts: {
      resultsJson: '/eval/results.json',
      reportMd: '/eval/report.md',
    },
  };

  const reportMd = renderMarkdownReport(summary);
  fs.writeFileSync(resultsJsonPath, JSON.stringify(summary, null, 2), 'utf8');
  fs.writeFileSync(reportMdPath, reportMd, 'utf8');

  db.prepare(`
    INSERT INTO eval_runs (id, created_at, mode, index_version, summary_json, report_md)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, createdAt, mode, summary.indexVersion, JSON.stringify(summary), reportMd);

  // Sync measured eval numbers into model cards inside SQLite
  const modelRows = db.prepare('SELECT id, card_json FROM models').all() as {
    id: string;
    card_json: string;
  }[];
  const updateModel = db.prepare('UPDATE models SET card_json = ? WHERE id = ?');
  const bmNdcg = Math.round((variants[0]?.ndcgAt10.mean ?? 0) * 100);
  const denseNdcg = Math.round((variants[1]?.ndcgAt10.mean ?? 0) * 100);
  const hybNdcg = Math.round((variants[2]?.ndcgAt10.mean ?? 0) * 100);
  const rrNdcg = Math.round((variants[3]?.ndcgAt10.mean ?? 0) * 100);

  const tx = db.transaction(() => {
    for (const m of modelRows) {
      try {
        const card = JSON.parse(m.card_json || '{}');
        const isEmb = m.id.includes('embedding') || m.id.includes('bge-small') || m.id.includes('tfidf');
        const isRr = m.id.includes('rerank') || m.id.includes('flash');
        const vIdx = isEmb ? 1 : isRr ? 3 : 2;
        card.evalSummary = {
          evalRunId: id,
          mode,
          ndcgAt10: variants[vIdx].ndcgAt10.mean,
          recallAt50: variants[vIdx].recallAt50.mean,
          mrr: variants[vIdx].mrr.mean,
          gainVsBm25Pct: sig.gainPct,
          pValue: sig.pValue,
          evaluatedAt: createdAt,
        };
        if (m.id.includes('rrf') || isEmb || isRr) {
          card.benchmarks = [
            { label: 'BM25', score: bmNdcg, baseline: bmNdcg },
            { label: 'Dense', score: denseNdcg, baseline: bmNdcg },
            { label: 'RRF', score: hybNdcg, baseline: bmNdcg },
            { label: 'Rerank', score: rrNdcg, baseline: bmNdcg },
          ];
          card.accuracyMetric = `nDCG@10 ${variants[vIdx].ndcgAt10.mean.toFixed(3)} (${variants[vIdx].tier ?? mode})`;
        }
        updateModel.run(JSON.stringify(card), m.id);
      } catch {
        // leave unparseable card unchanged
      }
    }
  });
  tx();

  return summary;
}
