import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Play,
  Scale,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ErrorBar,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useEvalPool, useEvalSummary, useRunEval, useSaveQrel } from '@/src/api/client';
import {
  EmptyState,
  ErrorState,
  NeuButton,
  NeuCard,
  SkeletonRows,
  StatusPill,
  SyntheticBadge,
} from '@/src/components/ui/NeuPrimitives';

type MetricTab = 'ndcgAt10' | 'recallAt50' | 'mrr';

const METRIC_LABELS: Record<MetricTab, string> = {
  ndcgAt10: 'nDCG@10',
  recallAt50: 'Recall@50',
  mrr: 'MRR',
};

export const EvaluationView: React.FC<{ onNotify?: (msg: string) => void }> = ({ onNotify }) => {
  const [metric, setMetric] = useState<MetricTab>('ndcgAt10');
  const [selectedRoleId, setSelectedRoleId] = useState<string | undefined>(undefined);
  const [activeLabeler, setActiveLabeler] = useState<'A' | 'B'>('A');

  const summaryQuery = useEvalSummary(true);
  const poolQuery = useEvalPool(selectedRoleId, true);
  const runEvalMutation = useRunEval();
  const saveQrelMutation = useSaveQrel();

  const summary = summaryQuery.data?.latest ?? null;
  const poolRoles = poolQuery.data?.roles ?? [];
  const activeRoleId = poolQuery.data?.selectedRoleId ?? selectedRoleId;
  const pool = poolQuery.data?.pool ?? [];
  const liveKappa = poolQuery.data?.kappa ?? summary?.kappa ?? { kappa: 0, agreementPct: 0, overlapCount: 0 };

  const chartData = useMemo(() => {
    if (!summary) return [];
    return summary.variants.map((v) => {
      const m = v[metric];
      const errLow = Math.max(0, Number((m.mean - m.low).toFixed(4)));
      const errHigh = Math.max(0, Number((m.high - m.mean).toFixed(4)));
      return {
        name: v.name,
        value: m.mean,
        ci: [errLow, errHigh] as [number, number],
        low: m.low,
        high: m.high,
        p95: v.p95LatencyMs,
        cost: v.costPer1kRankings,
        modelId: v.modelId,
        usedFallback: v.usedFallback,
      };
    });
  }, [summary, metric]);

  const bm25Value = summary?.variants.find((v) => v.name === 'BM25')?.[metric].mean ?? 0;
  const passLineValue = metric === 'ndcgAt10' && bm25Value > 0 ? Number((bm25Value * 1.1).toFixed(4)) : null;

  const rerankVariant = summary?.variants.find((v) => v.name === 'Hybrid + Rerank');

  const handleRunEval = async () => {
    try {
      const res = await runEvalMutation.mutateAsync({});
      onNotify?.(
        `Eval ${res.summary.id} completed (${res.summary.mode}): Hybrid+Rerank ${res.summary.significance.gainPct >= 0 ? '+' : ''}${res.summary.significance.gainPct}% vs BM25`
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Evaluation run failed');
    }
  };

  const handleLabel = async (candidateId: string, relevance: 0 | 1 | 2) => {
    if (!activeRoleId) return;
    try {
      const res = await saveQrelMutation.mutateAsync({
        roleId: activeRoleId,
        candidateId,
        labeler: activeLabeler,
        relevance,
      });
      onNotify?.(`Saved Labeler ${activeLabeler} = ${relevance} (κ = ${res.kappa.kappa})`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not save qrel label');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono-metric text-xs text-[var(--text-secondary)] mb-1">
            Retrieval ablation & human qrels · {summary ? `${summary.queryCount} JDs / ${summary.candidateCount} synthetic resumes` : '5 JDs / 50 synthetic resumes'}
          </p>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-[var(--text-primary)]">
            Evaluation{' '}
            <span className="font-serif-editorial text-[1.15em] font-normal">harness</span>
          </h1>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {summary && (
            <StatusPill
              label={
                summary.significance.passed
                  ? `Pass line met (+${summary.significance.gainPct}%)`
                  : `Below +10% pass line (${summary.significance.gainPct >= 0 ? '+' : ''}${summary.significance.gainPct}%)`
              }
              tone={summary.significance.passed ? 'success' : 'warning'}
            />
          )}
          <NeuButton
            variant="primary"
            size="sm"
            onClick={handleRunEval}
            disabled={runEvalMutation.isPending}
          >
            {runEvalMutation.isPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            {runEvalMutation.isPending ? 'Running eval...' : 'Run evaluation'}
          </NeuButton>
        </div>
      </div>

      {summaryQuery.isLoading ? (
        <SkeletonRows count={4} />
      ) : summaryQuery.isError ? (
        <ErrorState
          title="Could not load evaluation harness"
          description="Failed to fetch latest evaluation summary from SQLite."
          onRetry={() => summaryQuery.refetch()}
        />
      ) : !summary ? (
        <EmptyState
          title="No evaluation run recorded yet"
          description="Run the 4-variant harness (BM25, Dense, Hybrid RRF, Hybrid + Rerank) across the 5 seeded JDs and 50 synthetic resumes to compute nDCG@10, Recall@50, MRR, CIs, and paired significance."
          actionLabel="Run evaluation"
          onAction={handleRunEval}
        />
      ) : (
        <>
          {/* KPI Summary Row */}
          <div className="responsive-grid">
            <NeuCard variant="raised" radius="md" className="p-5 space-y-1.5">
              <p className="font-mono-metric text-[11px] text-[var(--text-secondary)]">Cohen&apos;s κ (A vs B)</p>
              <p className="font-display font-extrabold text-2xl text-[var(--text-primary)] tabular-nums">
                {liveKappa.kappa.toFixed(3)}
              </p>
              <p className="font-mono-metric text-[10px] text-[var(--text-secondary)]">
                {liveKappa.agreementPct}% agreement · {liveKappa.overlapCount} pairs
              </p>
            </NeuCard>

            <NeuCard variant="raised" radius="md" className="p-5 space-y-1.5">
              <p className="font-mono-metric text-[11px] text-[var(--text-secondary)]">Rerank vs BM25 (nDCG@10)</p>
              <p className="font-display font-extrabold text-2xl text-[var(--text-primary)] tabular-nums">
                {summary.significance.gainPct >= 0 ? '+' : ''}
                {summary.significance.gainPct}%
              </p>
              <p className="font-mono-metric text-[10px] text-[var(--text-secondary)]">
                p = {summary.significance.pValue.toFixed(4)} · {summary.significance.significant ? 'significant' : 'not sig.'}
              </p>
            </NeuCard>

            <NeuCard variant="raised" radius="md" className="p-5 space-y-1.5">
              <p className="font-mono-metric text-[11px] text-[var(--text-secondary)]">p95 latency (Rerank)</p>
              <p className="font-display font-extrabold text-2xl text-[var(--text-primary)] tabular-nums">
                {rerankVariant?.p95LatencyMs ?? 0}ms
              </p>
              <p className="font-mono-metric text-[10px] text-[var(--text-secondary)]">
                Mode: {summary.mode} · index {summary.indexVersion}
              </p>
            </NeuCard>

            <NeuCard variant="raised" radius="md" className="p-5 space-y-1.5">
              <p className="font-mono-metric text-[11px] text-[var(--text-secondary)]">Cost / 1,000 rankings</p>
              <p className="font-display font-extrabold text-2xl text-[var(--text-primary)] tabular-nums">
                ${(rerankVariant?.costPer1kRankings ?? 0).toFixed(4)}
              </p>
              <p className="font-mono-metric text-[10px] text-[var(--text-secondary)]">
                Exported: {summary.artifacts.resultsJson}
              </p>
            </NeuCard>
          </div>

          {/* Ablation Bar Chart with 95% Bootstrap CI Whiskers */}
          <NeuCard variant="raised" radius="lg" className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-base text-[var(--text-primary)] flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-[#F5C518]" />
                  4-variant ablation with 95% bootstrap CI
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Pass line requires ≥10% nDCG@10 gain over BM25 with paired bootstrap p &lt; 0.05.
                </p>
              </div>
              <div className="flex items-center gap-1.5 neu-inset-sm p-1 rounded-[12px] self-start">
                {(['ndcgAt10', 'recallAt50', 'mrr'] as MetricTab[]).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setMetric(tab)}
                    className={`px-3 py-1.5 rounded-[9px] font-mono-metric text-[11px] font-semibold cursor-pointer transition-all ${
                      metric === tab
                        ? 'bg-[#F5C518] text-[#1B1F24]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {METRIC_LABELS[tab]}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 14, right: 20, left: -10, bottom: 4 }}>
                  <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 1]}
                    tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value: unknown, _name: unknown, props: { payload?: { low: number; high: number; modelId: string } }) => {
                      const num = Number(value ?? 0);
                      const p = props?.payload;
                      return [
                        `${num.toFixed(4)}${p ? ` (95% CI ${p.low.toFixed(3)}–${p.high.toFixed(3)})` : ''}`,
                        METRIC_LABELS[metric],
                      ];
                    }}
                  />
                  {passLineValue !== null && passLineValue <= 1 && (
                    <ReferenceLine
                      y={passLineValue}
                      stroke="#0F6A4A"
                      strokeDasharray="5 4"
                      label={{
                        value: '+10% vs BM25',
                        position: 'insideTopRight',
                        fill: '#0F6A4A',
                        fontSize: 10,
                        fontFamily: 'JetBrains Mono',
                      }}
                    />
                  )}
                  <Bar dataKey="value" radius={[10, 10, 3, 3]} maxBarSize={72}>
                    {chartData.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={entry.name === 'Hybrid + Rerank' ? '#F5C518' : entry.name === 'Hybrid (RRF)' ? '#7A8391' : '#9AA3AF'}
                      />
                    ))}
                    <ErrorBar dataKey="ci" width={8} strokeWidth={2} stroke="var(--text-primary)" />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Variant Metric Table */}
            <div className="table-scroll">
              <table className="text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--text-secondary)] font-mono-metric text-[10px] text-left">
                    <th className="py-2 pr-3">Variant</th>
                    <th className="py-2 pr-3">Recall@50</th>
                    <th className="py-2 pr-3">nDCG@10 (95% CI)</th>
                    <th className="py-2 pr-3">MRR</th>
                    <th className="py-2 pr-3">p95</th>
                    <th className="py-2 pr-3">Cost / 1k</th>
                    <th className="py-2">Model</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.variants.map((v) => (
                    <tr key={v.name} className="border-b border-[var(--border)]/60 last:border-0">
                      <td className="py-2.5 pr-3 font-semibold text-[var(--text-primary)]">{v.name}</td>
                      <td className="py-2.5 pr-3 font-mono-metric">{v.recallAt50.mean.toFixed(4)}</td>
                      <td className="py-2.5 pr-3 font-mono-metric">
                        {v.ndcgAt10.mean.toFixed(4)}{' '}
                        <span className="text-[var(--text-muted)]">
                          [{v.ndcgAt10.low.toFixed(3)}, {v.ndcgAt10.high.toFixed(3)}]
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono-metric">{v.mrr.mean.toFixed(4)}</td>
                      <td className="py-2.5 pr-3 font-mono-metric">{v.p95LatencyMs}ms</td>
                      <td className="py-2.5 pr-3 font-mono-metric">${v.costPer1kRankings.toFixed(4)}</td>
                      <td className="py-2.5 font-mono-metric text-[11px] flex items-center gap-1.5">
                        <span>{v.modelId}</span>
                        {v.usedFallback && <StatusPill label="fallback" tone="warning" />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </NeuCard>

          {/* Fallback Notices (transparent reporting) */}
          {summary.fallbackCalls.length > 0 && (
            <NeuCard variant="inset" radius="md" className="p-4 space-y-1.5">
              <p className="font-mono-metric text-xs font-semibold text-[#8A5A00] dark:text-[#FBBF24] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                Fallback calls recorded ({summary.fallbackCalls.length})
              </p>
              <div className="space-y-1 text-xs text-[var(--text-secondary)]">
                {summary.fallbackCalls.map((fb) => (
                  <p key={fb}>• {fb}</p>
                ))}
              </div>
            </NeuCard>
          )}

          {/* Fairness Slices & Failure Analysis */}
          <div className="responsive-grid">
            <NeuCard variant="raised" radius="md" className="p-5 space-y-3">
              <h2 className="font-display font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                <Scale className="w-4 h-4 text-[var(--text-secondary)]" />
                Fairness slices (experience band)
              </h2>
              <div className="table-scroll">
                <table className="text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--text-secondary)] font-mono-metric text-[10px] text-left">
                      <th className="py-2 pr-3">Group</th>
                      <th className="py-2 pr-3">n</th>
                      <th className="py-2 pr-3">Mean rank</th>
                      <th className="py-2 pr-3">Top-5 rate</th>
                      <th className="py-2">Parity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.fairnessSlices.map((s) => (
                      <tr key={s.group} className="border-b border-[var(--border)]/60 last:border-0">
                        <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{s.group}</td>
                        <td className="py-2 pr-3 font-mono-metric">{s.sampleSize}</td>
                        <td className="py-2 pr-3 font-mono-metric">{s.meanRank}</td>
                        <td className="py-2 pr-3 font-mono-metric">{s.top5RatePct}%</td>
                        <td className="py-2 font-mono-metric flex items-center gap-2">
                          <span>{s.baselineParity}</span>
                          {s.flagged && <StatusPill label="review" tone="warning" />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </NeuCard>

            <NeuCard variant="raised" radius="md" className="p-5 space-y-3">
              <h2 className="font-display font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[var(--text-secondary)]" />
                Failure analysis (Rerank &lt; BM25)
              </h2>
              {summary.failureAnalysis.length === 0 ? (
                <div className="neu-inset-sm rounded-[14px] p-4 flex items-center gap-2.5 text-xs text-[#0F6A4A] dark:text-[#34D399]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Zero queries regressed under Hybrid + Rerank versus BM25.</span>
                </div>
              ) : (
                <div className="space-y-2">
                  {summary.failureAnalysis.map((f) => (
                    <div key={f.roleId} className="neu-inset-sm rounded-[14px] p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">{f.roleTitle}</span>
                        <span className="font-mono-metric text-[#B42318] dark:text-[#F87171]">
                          Δ {f.delta.toFixed(4)}
                        </span>
                      </div>
                      <p className="text-[var(--text-secondary)]">
                        BM25 {f.bm25Ndcg10.toFixed(4)} vs Rerank {f.hybridRerankNdcg10.toFixed(4)} · Top BM25: {f.topBm25Candidate}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </NeuCard>
          </div>
        </>
      )}

      {/* Dual-Labeler Qrels UI */}
      <NeuCard variant="raised" radius="lg" className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base text-[var(--text-primary)] flex items-center gap-2">
              <Users className="w-4 h-4 text-[var(--text-secondary)]" />
              Qrel labeling pool (0 / 1 / 2 relevance)
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Compare Labeler A vs Labeler B judgements to compute live Cohen&apos;s κ. Re-run evaluation after updating labels.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <select
              value={activeRoleId ?? ''}
              onChange={(e) => setSelectedRoleId(e.target.value)}
              className="neu-inset-sm rounded-[12px] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] bg-transparent outline-none"
            >
              {poolRoles.map((r) => (
                <option key={r.id} value={r.id} className="text-[#1B1F24]">
                  {r.title}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 neu-inset-sm p-1 rounded-[12px]">
              {(['A', 'B'] as const).map((lab) => (
                <button
                  key={lab}
                  onClick={() => setActiveLabeler(lab)}
                  className={`px-3 py-1 rounded-[9px] font-mono-metric text-[11px] font-semibold cursor-pointer ${
                    activeLabeler === lab
                      ? 'bg-[#F5C518] text-[#1B1F24]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Labeler {lab}
                </button>
              ))}
            </div>
          </div>
        </div>

        {poolQuery.isLoading ? (
          <SkeletonRows count={4} />
        ) : (
          <div className="space-y-2">
            {pool.map((c) => {
              const current = activeLabeler === 'A' ? c.labelA : c.labelB;
              const disagreed = c.labelA !== null && c.labelB !== null && c.labelA !== c.labelB;
              return (
                <div
                  key={c.candidateId}
                  className="neu-inset-sm rounded-[14px] p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">{c.name}</span>
                      {c.isSynthetic && <SyntheticBadge />}
                      {disagreed && <StatusPill label="A≠B" tone="warning" />}
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] truncate">
                      {c.currentRole} · {c.yearsExp} yrs · {c.location}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="font-mono-metric text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
                      A: <strong className="text-[var(--text-primary)]">{c.labelA ?? '—'}</strong> · B:{' '}
                      <strong className="text-[var(--text-primary)]">{c.labelB ?? '—'}</strong>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {([0, 1, 2] as const).map((rel) => (
                        <button
                          key={rel}
                          type="button"
                          onClick={() => handleLabel(c.candidateId, rel)}
                          disabled={saveQrelMutation.isPending}
                          className={`w-8 h-8 rounded-[10px] font-mono-metric text-xs font-bold cursor-pointer transition-all ${
                            current === rel
                              ? 'bg-[#F5C518] text-[#1B1F24] shadow-[0_0_12px_rgba(245,197,24,0.35)]'
                              : 'neu-btn text-[var(--text-secondary)]'
                          }`}
                          title={`Set Labeler ${activeLabeler} relevance to ${rel}`}
                        >
                          {rel}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </NeuCard>
    </div>
  );
};
