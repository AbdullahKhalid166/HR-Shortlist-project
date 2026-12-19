import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronRight,
  Cpu,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useModels } from '@/src/api/client';
import type { ModelEntry } from '@/src/types/ats';
import { ErrorState, ModalShell, NeuCard, SkeletonRows, StatusPill } from '@/src/components/ui/NeuPrimitives';

function formatTierLabel(tier?: string): string {
  if (tier === 'tier-1-gemini-free') return 'Tier 1 · Free';
  if (tier === 'tier-2-local-onnx') return 'Tier 2 · ONNX';
  return 'Tier 3 · Local';
}

export const ModelRegistryView: React.FC = () => {
  const modelsQuery = useModels(true);
  const models: ModelEntry[] = modelsQuery.data?.models ?? [];
  const geminiEnabled = modelsQuery.data?.geminiEnabled ?? false;
  const freeMode = modelsQuery.data?.freeMode ?? false;
  const cacheEntries = modelsQuery.data?.embeddingCacheEntries ?? 0;

  const [selected, setSelected] = useState<ModelEntry | null>(null);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'latency' | 'cost'>('latency');

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return models
      .filter((m) => !q || `${m.id} ${m.task} ${m.provider}`.toLowerCase().includes(q))
      .sort((a, b) =>
        sortBy === 'latency' ? a.latencyMs - b.latencyMs : a.costNumeric - b.costNumeric
      );
  }, [models, query, sortBy]);

  const miniChartData = models.slice(0, 6).map((m) => ({
    name: m.id.split('-')[0],
    latency: m.latencyMs,
    cost: m.costNumeric,
  }));

  const fallbackCount = models.filter((m) => m.isFallback || m.status === 'Fallback').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono-metric text-xs text-[var(--text-secondary)] mb-1">
            Governance & lineage · {models.length} registered models
          </p>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-[var(--text-primary)]">
            Model{' '}
            <span className="font-serif-editorial text-[1.15em] font-normal">registry</span>
          </h1>
        </div>

        <StatusPill
          label={
            freeMode
              ? 'Free mode · Tiers 2–3 ($0.00)'
              : geminiEnabled
              ? 'Tier 1 free + local fallback ($0.00)'
              : 'Local ONNX + fallback ($0.00)'
          }
          tone={geminiEnabled && !freeMode ? 'success' : 'warning'}
        />
      </div>

      {/* Top latency & cost mini bar charts + fallback indicator */}
      <div className="responsive-grid">
        <NeuCard variant="raised" radius="lg" className="p-5 space-y-2">
          <p className="font-mono-metric text-[11px] text-[var(--text-secondary)]">Latency p95 (ms)</p>
          <div className="h-[130px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={miniChartData} margin={{ top: 4, right: 4, left: -26, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="latency" fill="#F5C518" radius={[8, 8, 3, 3]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </NeuCard>

        <NeuCard variant="raised" radius="lg" className="p-5 space-y-2">
          <p className="font-mono-metric text-[11px] text-[var(--text-secondary)]">Cost per 1k docs ($m)</p>
          <div className="h-[130px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={miniChartData} margin={{ top: 4, right: 4, left: -26, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="cost" fill="#9AA3AF" radius={[8, 8, 3, 3]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </NeuCard>

        <NeuCard variant="glass" radius="lg" className="p-5 flex flex-col justify-between">
          <div>
            <p className="font-mono-metric text-[11px] text-[var(--text-secondary)]">Active routing</p>
            <h2 className="font-display font-bold text-base mt-1 text-[var(--text-primary)]">
              {freeMode
                ? 'Local only (Tiers 2–3)'
                : geminiEnabled
                ? '3-tier free waterfall'
                : 'Tiers 2–3 active'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-1.5 leading-relaxed">
              {freeMode
                ? 'Free mode is on in Settings. External Gemini calls are paused; local ONNX and fallbacks run at $0.00.'
                : geminiEnabled
                ? 'Tier 1 Gemini free tier runs first (rate-limited), auto-falling back to Tier 2 ONNX and Tier 3 local.'
                : 'No GEMINI_API_KEY configured. Tier 2 local ONNX embeddings and Tier 3 deterministic fallbacks run at $0.00.'}
            </p>
          </div>
          <p className="font-mono-metric text-[11px] text-[#0F6A4A] dark:text-[#34D399] font-semibold mt-3">
            {fallbackCount} fallback adapter{fallbackCount === 1 ? '' : 's'} · {cacheEntries} cached vectors
          </p>
        </NeuCard>
      </div>

      {/* Search & Sort Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search model id or task..."
            className="w-full neu-inset-sm rounded-[14px] pl-10 pr-4 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-[#F5C518]"
          />
        </div>
        <button
          onClick={() => setSortBy((s) => (s === 'latency' ? 'cost' : 'latency'))}
          className="neu-btn rounded-[14px] px-4 py-2 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer self-start"
        >
          <ArrowUpDown className="w-3.5 h-3.5" />
          Sort by: {sortBy === 'latency' ? 'Latency p95' : 'Cost / 1k'}
        </button>
      </div>

      {/* Models Table */}
      {modelsQuery.isLoading ? (
        <SkeletonRows count={5} />
      ) : modelsQuery.isError ? (
        <ErrorState
          title="Could not load model registry"
          description="Failed to fetch registered models from SQLite."
          onRetry={() => modelsQuery.refetch()}
        />
      ) : (
        <div className="space-y-2.5 staging-group">
          {items.map((model) => (
            <button
              key={model.id}
              onClick={() => setSelected(model)}
              className="shortlist-row staging-item w-full text-left neu-raised-hover rounded-[22px] p-4 sm:px-5 grid grid-cols-1 xl:grid-cols-[minmax(220px,1.6fr)_minmax(150px,1fr)_95px_95px_95px_120px_28px] gap-3 items-center cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-[12px] neu-silver-well flex items-center justify-center shrink-0">
                  <Cpu className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="font-mono-metric text-sm font-bold truncate text-[var(--text-primary)]">{model.id}</p>
                  <p className="text-[11px] text-[var(--text-secondary)] truncate">{model.provider}</p>
                </div>
              </div>
              <span className="text-xs font-medium text-[var(--text-primary)]">
                {model.task}
              </span>
              <span className="font-mono-metric text-[11px] text-[var(--text-secondary)]">
                {formatTierLabel(model.tier)}
              </span>
              <span className="font-mono-metric text-xs font-semibold text-[var(--text-primary)]">
                {model.measured ? `${model.latencyMs}ms` : '—'}
              </span>
              <span className="font-mono-metric text-xs text-[var(--text-primary)]">{model.costPer1k}</span>
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                <span
                  className={`w-2 h-2 rounded-full ${
                    model.isFallback || model.status === 'Fallback'
                      ? 'bg-[#F5C518]'
                      : model.status === 'Production'
                      ? 'bg-[#0F6A4A] dark:bg-[#34D399]'
                      : model.status === 'Shadow'
                      ? 'bg-[#F5C518]'
                      : 'bg-[var(--text-muted)]'
                  }`}
                />
                {model.isFallback ? 'Fallback' : model.status}
              </span>
              <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] hidden lg:block justify-self-end arrow-shoot" />
            </button>
          ))}
        </div>
      )}

      {/* Glass Model Card Modal */}
      <ModalShell
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.id ?? ''}
        subtitle={
          selected ? `${selected.task} · ${selected.version} · Owner: ${selected.owner}` : undefined
        }
        maxWidth="max-w-2xl"
      >
        {selected && (
          <div className="space-y-5 text-[var(--text-primary)]">
            <p className="text-sm leading-relaxed">{selected.description}</p>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="neu-inset-sm rounded-[14px] p-3">
                <p className="font-mono-metric text-[10px] text-[var(--text-secondary)]">Licence</p>
                <p className="font-semibold mt-0.5">{selected.license}</p>
              </div>
              <div className="neu-inset-sm rounded-[14px] p-3">
                <p className="font-mono-metric text-[10px] text-[var(--text-secondary)]">Eval metric</p>
                <p className="font-mono-metric font-bold mt-0.5">{selected.accuracyMetric}</p>
              </div>
              <div className="neu-inset-sm rounded-[14px] p-3 col-span-2 sm:col-span-1">
                <p className="font-mono-metric text-[10px] text-[var(--text-secondary)]">Fallback</p>
                <p className="font-mono-metric font-semibold mt-0.5">
                  {selected.fallbackId ?? (selected.isFallback ? 'Active local fallback' : 'None')}
                </p>
              </div>
            </div>

            <div className="neu-inset-sm rounded-[16px] p-3.5 text-xs space-y-1">
              <p className="font-mono-metric text-[10px] text-[var(--text-secondary)]">Training / adapter summary</p>
              <p>{selected.trainingData}</p>
              {selected.evalSummary && (
                <p className="font-mono-metric text-[11px] text-[#0F6A4A] dark:text-[#34D399] pt-1">
                  Latest eval ({selected.evalSummary.mode}): nDCG@10 {selected.evalSummary.ndcgAt10.toFixed(4)} · Recall@50 {selected.evalSummary.recallAt50.toFixed(4)} · MRR {selected.evalSummary.mrr.toFixed(4)}
                </p>
              )}
              {selected.measured && (
                <p className="font-mono-metric text-[11px] text-[var(--text-secondary)]">
                  Measured from {selected.callCount} trace(s): p95 {selected.latencyMs}ms · tier {formatTierLabel(selected.tier)} · cost {selected.costPer1k} · fallback rate {selected.fallbackRatePct ?? 0}%
                </p>
              )}
            </div>

            {selected.benchmarks.length > 0 && (
              <div className="neu-inset rounded-[20px] p-4 h-[170px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={selected.benchmarks} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                    <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false} />
                    <Tooltip />
                    <Bar dataKey="baseline" name="Baseline" fill="#9AA3AF" radius={[6, 6, 3, 3]} />
                    <Bar dataKey="score" name={selected.id} fill="#F5C518" radius={[6, 6, 3, 3]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-1.5">
                <p className="font-mono-metric font-semibold text-[#0F6A4A] dark:text-[#34D399] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" /> Safety notes
                </p>
                {selected.safetyNotes.map((n) => (
                  <p key={n}>• {n}</p>
                ))}
              </div>
              <div className="space-y-1.5">
                <p className="font-mono-metric font-semibold text-[#8A5A00] dark:text-[#FBBF24] flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" /> Known limits
                </p>
                {selected.limitations.map((n) => (
                  <p key={n}>• {n}</p>
                ))}
              </div>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
};
