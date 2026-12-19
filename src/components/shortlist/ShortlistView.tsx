import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  Columns2,
  LayoutGrid,
  List,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { EASE_IO, SPRING_SETTLE } from '@/src/theme/tokens';
import type {
  Candidate,
  RetrievalSource,
  Role,
  SubscoreKey,
} from '@/src/types/ats';
import {
  AvatarWell,
  DecisionLabel,
  EmptyState,
  ErrorState,
  ModalShell,
  NeuButton,
  NeuCard,
  SampleBadge,
  ScoreRing,
  SkeletonRows,
} from '@/src/components/ui/NeuPrimitives';

const SUBSCORE_LABELS: { key: SubscoreKey; label: string }[] = [
  { key: 'skills', label: 'Skills' },
  { key: 'experience', label: 'Exp' },
  { key: 'education', label: 'Edu' },
  { key: 'domain', label: 'Domain' },
];

export const ShortlistView: React.FC<{
  roles: Role[];
  selectedRoleId: string;
  onSelectRole: (roleId: string) => void;
  candidates: Candidate[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  onOpenCandidate: (candidateId: string) => void;
  onBulkDecision: (ids: string[], decision: 'approved' | 'hold' | 'rejected') => void;
  onNavigateNewJob: () => void;
  weights: Record<SubscoreKey, number>;
}> = ({
  roles,
  selectedRoleId,
  onSelectRole,
  candidates,
  isLoading = false,
  isError = false,
  onRetry,
  onOpenCandidate,
  onBulkDecision,
  onNavigateNewJob,
  weights,
}) => {
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [query, setQuery] = useState('');
  const [minScore, setMinScore] = useState(0);
  const [mustHaveOnly, setMustHaveOnly] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<'all' | RetrievalSource>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const computeWeightedScore = (c: Candidate) => {
    const sum = weights.skills + weights.experience + weights.education + weights.domain || 1;
    return Math.round(
      (c.subscores.skills * weights.skills +
        c.subscores.experience * weights.experience +
        c.subscores.education * weights.education +
        c.subscores.domain * weights.domain) /
        sum
    );
  };

  const roleCandidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return candidates
      .filter((c) => {
        if (selectedRoleId && c.roleId !== selectedRoleId) return false;
        if (mustHaveOnly && c.mustHaveGaps.length > 0) return false;
        if (sourceFilter !== 'all' && !c.sources.includes(sourceFilter)) return false;
        if (computeWeightedScore(c) < minScore) return false;
        if (
          q &&
          !`${c.name} ${c.currentRole} ${c.location} ${c.sources.join(' ')}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      })
      .map((c) => ({ ...c, weightedScore: computeWeightedScore(c) }))
      .sort((a, b) => b.weightedScore - a.weightedScore);
  }, [candidates, selectedRoleId, mustHaveOnly, sourceFilter, minScore, query, weights]);

  const toggleSelect = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const compared = roleCandidates.filter((c) => selectedIds.includes(c.id)).slice(0, 2);
  const activeRole = roles.find((r) => r.id === selectedRoleId) ?? roles[0];

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="font-mono-metric text-xs text-[var(--text-secondary)] mb-1">
            {activeRole ? `${activeRole.department} · ${activeRole.location}` : 'All roles'}
          </p>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-[var(--text-primary)]">
            Ranked{' '}
            <span className="font-serif-editorial text-[1.15em] font-normal">shortlist</span>
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Top 3 candidates carry a yellow edge highlight. Select any two to compare why one ranks
            higher.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">

          <div className="neu-inset-sm rounded-[14px] p-1 flex items-center">
            <button
              aria-label="Table view"
              onClick={() => setViewMode('table')}
              className={`w-8 h-8 rounded-[10px] flex items-center justify-center cursor-pointer transition-colors ${
                viewMode === 'table' ? 'neu-raised-sm text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              aria-label="Cards view"
              onClick={() => setViewMode('cards')}
              className={`w-8 h-8 rounded-[10px] flex items-center justify-center cursor-pointer transition-colors ${
                viewMode === 'cards' ? 'neu-raised-sm text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Featured Glass Filter Bar */}
      <NeuCard variant="glass" radius="md" className="p-4 flex flex-col xl:flex-row gap-3 xl:items-center justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Role filter"
            value={selectedRoleId}
            onChange={(e) => onSelectRole(e.target.value)}
            className="glass-chip rounded-[14px] px-3.5 py-2 text-xs font-semibold outline-none cursor-pointer"
          >
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Minimum score"
            value={minScore}
            onChange={(e) => setMinScore(Number(e.target.value))}
            className="glass-chip rounded-[14px] px-3 py-2 text-xs font-semibold outline-none cursor-pointer"
          >
            <option value={0}>Score: Any</option>
            <option value={70}>Score: 70+</option>
            <option value={80}>Score: 80+</option>
            <option value={88}>Score: 88+</option>
          </select>

          <button
            onClick={() => setMustHaveOnly((v) => !v)}
            className={`px-3.5 py-2 rounded-[14px] text-xs font-semibold transition-all cursor-pointer ${
              mustHaveOnly
                ? 'bg-[#F5C518] text-[#1B1F24] shadow-[0_3px_10px_rgba(245,197,24,0.35)]'
                : 'glass-chip text-[var(--text-primary)]'
            }`}
          >
            Must-haves met
          </button>

          <div className="flex items-center gap-1">
            {(['all', 'BM25', 'Dense', 'Rerank'] as const).map((src) => (
              <button
                key={src}
                onClick={() => setSourceFilter(src)}
                className={`px-3 py-2 rounded-[12px] text-[11px] font-mono-metric font-semibold transition-all cursor-pointer ${
                  sourceFilter === src
                    ? 'bg-[#F5C518] text-[#1B1F24] shadow-[0_2px_10px_rgba(245,197,24,0.3)]'
                    : 'glass-chip text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {src === 'all' ? 'All sources' : src}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full xl:w-64 shrink-0">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter candidates..."
            className="w-full neu-inset-sm rounded-[14px] pl-9 pr-4 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-[#F5C518]"
          />
        </div>
      </NeuCard>

      {/* States */}
      {isLoading ? (
        <SkeletonRows count={5} />
      ) : isError ? (
        <ErrorState
          title="Could not load rankings"
          description="Failed to retrieve ranked candidates from the server. Retry to refresh."
          onRetry={() => onRetry?.()}
        />
      ) : roleCandidates.length === 0 ? (
        <EmptyState
          title={candidates.length === 0 ? 'No ranked candidates yet' : 'No candidates match your filters'}
          description={
            candidates.length === 0
              ? 'Open New Job and launch the 6-agent pipeline on the uploaded resumes to populate this shortlist.'
              : 'Loosen your score threshold or clear source filters.'
          }
          actionLabel={candidates.length === 0 ? 'Launch agent run' : 'Reset filters'}
          onAction={() => {
            if (candidates.length === 0) onNavigateNewJob();
            else {
              setQuery('');
              setMinScore(0);
              setMustHaveOnly(false);
              setSourceFilter('all');
            }
          }}
        />
      ) : viewMode === 'table' ? (
        <div className="space-y-3 staging-group">
          {roleCandidates.map((cand, idx) => {
            const isTop3 = idx < 3;
            const selected = selectedIds.includes(cand.id);
            return (
              <motion.div
                key={cand.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.32, delay: Math.min(idx * 0.05, 0.35), ease: EASE_IO }}
                onClick={() => onOpenCandidate(cand.id)}
                className={`shortlist-row staging-item neu-raised-hover rounded-[22px] p-4 sm:px-5 grid grid-cols-1 2xl:grid-cols-[36px_42px_minmax(210px,1.5fr)_68px_minmax(220px,1.25fr)_minmax(150px,1fr)_110px_124px] gap-4 items-center cursor-pointer border ${
                  selected
                    ? 'border-[#F5C518] ring-2 ring-[#F5C518]/50'
                    : isTop3
                    ? 'border-[#F5C518]/45'
                    : 'border-transparent'
                }`}
              >
                {/* Select checkbox */}
                <button
                  type="button"
                  aria-label={`Select ${cand.name}`}
                  onClick={(e) => toggleSelect(cand.id, e)}
                  className={`w-6 h-6 rounded-[8px] flex items-center justify-center shrink-0 cursor-pointer transition-all ${
                    selected ? 'bg-[#F5C518] text-[#1B1F24]' : 'neu-inset-sm'
                  }`}
                >
                  {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </button>

                {/* Rank */}
                <div
                  className={`hidden xl:flex items-center justify-center w-9 h-9 rounded-[12px] font-mono-metric text-xs font-bold ${
                    isTop3 ? 'bg-[#F5C518] text-[#1B1F24]' : 'neu-inset-sm text-[var(--text-primary)]'
                  }`}
                >
                  {idx + 1}
                </div>

                {/* Name + role */}
                <div className="flex items-center gap-3 min-w-0">
                  <AvatarWell
                    name={cand.name}
                    initials={cand.initials}
                    avatarUrl={cand.avatarUrl}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="font-display font-bold text-sm truncate text-[var(--text-primary)]">
                        <span className="xl:hidden font-mono-metric text-xs mr-1.5 opacity-60">
                          #{idx + 1}
                        </span>
                        {cand.name}
                      </p>
                      {cand.isSample && <SampleBadge />}
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] truncate">
                      {cand.currentRole}
                    </p>
                    <p className="font-mono-metric text-[10px] text-[var(--text-muted)]">
                      {cand.yearsExp} yrs · {cand.sources.join(' / ')}
                    </p>
                  </div>
                </div>

                {/* Score ring */}
                <div className="flex items-center justify-between xl:justify-center">
                  <span className="xl:hidden text-xs text-[var(--text-secondary)]">Match score</span>
                  <ScoreRing score={cand.weightedScore} size={50} stroke={4.5} highlightYellow={isTop3} />
                </div>

                {/* 4 mini subscore bars */}
                <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-x-3 gap-y-1.5">
                  {SUBSCORE_LABELS.map((sub) => (
                    <div key={sub.key} className="space-y-0.5">
                      <div className="flex justify-between font-mono-metric text-[10px]">
                        <span className="text-[var(--text-secondary)]">{sub.label}</span>
                        <span className="font-semibold text-[var(--text-primary)]">{cand.subscores[sub.key]}</span>
                      </div>
                      <div className="h-1.5 rounded-full neu-inset-sm overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${cand.subscores[sub.key]}%`,
                            background: cand.subscores[sub.key] >= 88 ? '#F5C518' : 'var(--text-muted)',
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Gaps */}
                <div>
                  {cand.mustHaveGaps.length === 0 ? (
                    <span className="text-xs font-semibold text-[#0F6A4A] dark:text-[#34D399]">
                      All must-haves met
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#8A5A00] dark:text-[#FBBF24]">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {cand.mustHaveGaps.length} gap{cand.mustHaveGaps.length > 1 ? 's' : ''}
                    </span>
                  )}
                </div>

                {/* Decision */}
                <div>
                  <DecisionLabel decision={cand.decision} />
                </div>

                {/* Why this rank? (slides in on row hover) */}
                <div className="flex justify-end row-slide-action">
                  <NeuButton
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenCandidate(cand.id);
                    }}
                  >
                    Why this rank?
                  </NeuButton>
                </div>
              </motion.div>
            );
          })}
        </div>
      ) : (
        <div className="responsive-grid staging-group">
          {roleCandidates.map((cand, idx) => {
            const isTop3 = idx < 3;
            const selected = selectedIds.includes(cand.id);
            return (
              <NeuCard
                key={cand.id}
                variant="hover"
                radius="lg"
                onClick={() => onOpenCandidate(cand.id)}
                className={`staging-item group p-5 flex flex-col justify-between gap-4 cursor-pointer border ${
                  selected ? 'border-[#F5C518]' : isTop3 ? 'border-[#F5C518]/45' : 'border-transparent'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarWell name={cand.name} initials={cand.initials} avatarUrl={cand.avatarUrl} />
                      <div className="min-w-0">
                        <p className="font-mono-metric text-[10px] text-[var(--text-secondary)]">Rank #{idx + 1}</p>
                        <h3 className="font-display font-bold text-base truncate text-[var(--text-primary)]">{cand.name}</h3>
                      </div>
                    </div>
                    <ScoreRing score={cand.weightedScore} size={48} stroke={4.5} highlightYellow={isTop3} />
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] mt-3 line-clamp-2">
                    {cand.summary}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-[var(--border)]">
                  <button
                    type="button"
                    onClick={(e) => toggleSelect(cand.id, e)}
                    className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {selected ? 'Selected ✓' : 'Select'}
                  </button>
                  <span className="text-xs font-bold text-[var(--text-primary)] inline-flex items-center gap-1">
                    Why this rank?
                    <span className="arrow-shoot inline-block">→</span>
                  </span>
                </div>
              </NeuCard>
            );
          })}
        </div>
      )}

      {/* Sliding Bulk Actions Bar */}
      <AnimatePresence>
        {selectedIds.length > 0 && (
          <motion.div
            initial={{ y: 90, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 90, opacity: 0 }}
            transition={SPRING_SETTLE}
            className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-40 glass-strong rounded-full px-4 sm:px-6 py-3 flex flex-wrap items-center justify-center gap-2.5 max-w-[95vw]"
          >
            <span className="font-mono-metric text-xs font-bold px-2">
              {selectedIds.length} selected
            </span>
            {selectedIds.length >= 2 && (
              <NeuButton
                size="sm"
                variant="primary"
                onClick={() => setCompareOpen(true)}
              >
                <Columns2 className="w-3.5 h-3.5" />
                Compare 2
              </NeuButton>
            )}
            <NeuButton
              size="sm"
              onClick={() => {
                onBulkDecision(selectedIds, 'approved');
                setSelectedIds([]);
              }}
            >
              Approve
            </NeuButton>
            <NeuButton
              size="sm"
              onClick={() => {
                onBulkDecision(selectedIds, 'hold');
                setSelectedIds([]);
              }}
            >
              Hold
            </NeuButton>
            <NeuButton
              size="sm"
              variant="danger"
              onClick={() => {
                onBulkDecision(selectedIds, 'rejected');
                setSelectedIds([]);
              }}
            >
              Reject
            </NeuButton>
            <button
              onClick={() => setSelectedIds([])}
              aria-label="Clear selection"
              className="w-8 h-8 rounded-full neu-btn flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Glass Compare Modal ("Why rank X beats rank Y") */}
      <ModalShell
        open={compareOpen && compared.length === 2}
        onClose={() => setCompareOpen(false)}
        title={
          compared.length === 2
            ? `Why ${compared[0].name} ranks ahead of ${compared[1].name}`
            : 'Compare candidates'
        }
        subtitle="Side-by-side rubric comparison using current live weights."
        maxWidth="max-w-2xl"
      >
        {compared.length === 2 && (
          <div className="space-y-5">
            <div className="neu-inset rounded-[18px] p-4 flex items-start gap-3">
              <Sparkles className="w-4 h-4 text-[#F5C518] shrink-0 mt-0.5" />
              <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                <strong>{compared[0].name}</strong> leads by{' '}
                <span className="font-mono-metric font-bold">
                  {Math.abs(compared[0].weightedScore - compared[1].weightedScore)} pts
                </span>{' '}
                primarily on stronger verified evidence in{' '}
                {SUBSCORE_LABELS.reduce((best, s) =>
                  compared[0].subscores[s.key] - compared[1].subscores[s.key] >
                  compared[0].subscores[best.key] - compared[1].subscores[best.key]
                    ? s
                    : best
                ).label}{' '}
                and {compared[0].mustHaveGaps.length === 0 ? 'zero must-have gaps.' : 'overall rubric depth.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {compared.map((c) => (
                <NeuCard key={c.id} variant="raised-sm" radius="md" className="p-4 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AvatarWell name={c.name} initials={c.initials} avatarUrl={c.avatarUrl} size="sm" />
                      <div className="min-w-0">
                        <p className="font-display font-bold text-sm truncate text-[var(--text-primary)]">{c.name}</p>
                        <p className="text-[11px] text-[var(--text-secondary)] truncate">{c.location}</p>
                      </div>
                    </div>
                    <ScoreRing score={c.weightedScore} size={46} stroke={4} highlightYellow />
                  </div>
                  <div className="space-y-2">
                    {SUBSCORE_LABELS.map((s) => (
                      <div key={s.key} className="space-y-1">
                        <div className="flex justify-between font-mono-metric text-[11px]">
                          <span className="text-[var(--text-secondary)]">{s.label}</span>
                          <span className="font-bold text-[var(--text-primary)]">{c.subscores[s.key]}</span>
                        </div>
                        <div className="h-2 rounded-full neu-inset-sm overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${c.subscores[s.key]}%`,
                              background: c.subscores[s.key] >= 88 ? '#F5C518' : 'var(--text-muted)',
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Gaps: {c.mustHaveGaps.length === 0 ? 'None' : c.mustHaveGaps.join('; ')}
                  </p>
                </NeuCard>
              ))}
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
};
