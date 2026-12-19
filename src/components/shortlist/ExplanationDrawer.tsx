import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cpu,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
} from 'recharts';
import { DEFAULT_WEIGHTS } from '@/src/constants/ui';
import { useModels, useRankingExplanation } from '@/src/api/client';
import { EASE_IO, SPRING_SETTLE, SPRING_SNAPPY } from '@/src/theme/tokens';
import type { Candidate, EvidenceSpan, Role, SubscoreKey } from '@/src/types/ats';
import {
  AvatarWell,
  DecisionConfirmModal,
  DecisionLabel,
  NeuButton,
  SampleBadge,
  ScoreRing,
} from '@/src/components/ui/NeuPrimitives';
import { ConfettiBurst } from '@/src/components/ui/MotionPrimitives';

type DrawerTab = 'evidence' | 'subscores' | 'gaps' | 'models';

function renderHighlightedParagraph(
  paragraph: string,
  spans: EvidenceSpan[],
  activeSpanId: string | null,
  onHoverSpan: (id: string) => void
) {
  const matching = spans.find((s) => paragraph.includes(s.quote));
  if (!matching) return <span>{paragraph}</span>;
  const active = activeSpanId === matching.id;
  const idx = paragraph.indexOf(matching.quote);
  return (
    <>
      <span>{paragraph.slice(0, idx)}</span>
      <span
        id={`resume-span-${matching.id}`}
        onMouseEnter={() => onHoverSpan(matching.id)}
        onClick={() => onHoverSpan(matching.id)}
        className={`rounded-[7px] px-1.5 py-0.5 transition-all cursor-pointer ${
          active
            ? 'bg-[var(--highlight-active)] text-[var(--text-primary)] ring-2 ring-[#F5C518]'
            : 'bg-[var(--highlight-bg)] text-[var(--text-primary)] hover:bg-[var(--highlight-active)]'
        }`}
      >
        {matching.quote}
      </span>
      <span>{paragraph.slice(idx + matching.quote.length)}</span>
    </>
  );
}

export const ExplanationDrawer: React.FC<{
  candidate: Candidate | null;
  activeRole?: Role | null;
  defaultSignerName?: string;
  onClose: () => void;
  weights: Record<SubscoreKey, number>;
  onChangeWeights: (next: Record<SubscoreKey, number>) => void;
  onSignDecision: (
    candidateId: string,
    decision: 'approved' | 'rejected' | 'hold',
    note: string,
    signerName: string
  ) => void;
}> = ({ candidate, activeRole, defaultSignerName, onClose, weights, onChangeWeights, onSignDecision }) => {
  const [tab, setTab] = useState<DrawerTab>('evidence');
  const [activeSpanId, setActiveSpanId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'approved' | 'rejected' | 'hold' | null>(null);
  const [celebrateApprove, setCelebrateApprove] = useState(false);
  const [rejectShake, setRejectShake] = useState(false);

  const explanationQuery = useRankingExplanation(
    candidate?.rankingId,
    Boolean(candidate?.rankingId)
  );
  const modelsQuery = useModels(Boolean(candidate));
  const modelEntries = modelsQuery.data?.models ?? [];

  const evidenceSpans = explanationQuery.data?.explanation.evidenceSpans ?? candidate?.evidenceSpans ?? [];
  const resumeSections = explanationQuery.data?.explanation.resumeSections ?? candidate?.resumeSections ?? [];
  const modelsUsed = explanationQuery.data?.explanation.modelsUsed ?? candidate?.modelsUsed ?? [];
  const gaps = explanationQuery.data?.explanation.gaps ?? candidate?.mustHaveGaps ?? [];

  useEffect(() => {
    if (candidate) {
      setTab('evidence');
      setActiveSpanId(evidenceSpans[0]?.id ?? null);
    }
  }, [candidate?.id]);

  useEffect(() => {
    if (!candidate) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmAction) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [candidate, confirmAction, onClose]);

  const computeScore = (c: Candidate) => {
    const sum = weights.skills + weights.experience + weights.education + weights.domain || 1;
    return Math.round(
      (c.subscores.skills * weights.skills +
        c.subscores.experience * weights.experience +
        c.subscores.education * weights.education +
        c.subscores.domain * weights.domain) /
        sum
    );
  };

  const handleCriterionFocus = (spanId: string) => {
    setActiveSpanId(spanId);
    const el = document.getElementById(`resume-span-${spanId}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleConfirmSigned = (note: string, signerName: string) => {
    if (!candidate || !confirmAction) return;
    const action = confirmAction;
    setConfirmAction(null);
    onSignDecision(candidate.id, action, note, signerName);
    if (action === 'approved') {
      setCelebrateApprove(true);
      window.setTimeout(() => setCelebrateApprove(false), 1200);
    } else if (action === 'rejected') {
      setRejectShake(true);
      window.setTimeout(() => setRejectShake(false), 480);
    }
  };

  const totalW = weights.skills + weights.experience + weights.education + weights.domain || 1;
  const radarData = candidate
    ? [
        { metric: 'Skills', value: candidate.subscores.skills },
        { metric: 'Experience', value: candidate.subscores.experience },
        { metric: 'Domain', value: candidate.subscores.domain },
        { metric: 'Education', value: candidate.subscores.education },
      ]
    : [];

  return (
    <>
      <AnimatePresence>
        {candidate && (
          <div
            className="fixed inset-0 z-[70] flex justify-end"
            role="dialog"
            aria-modal="true"
            aria-label={`Explanation for ${candidate.name}`}
          >
            {/* Staging backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: EASE_IO }}
              onClick={onClose}
              className="absolute inset-0 bg-[#1B1F24]/28 dark:bg-black/55 backdrop-blur-sm"
            />

            {/* Glass side drawer with 6px anticipation nudge */}
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: rejectShake ? [0, -8, 8, -5, 5, 0] : [6, 0] }}
              exit={{ x: '100%' }}
              transition={rejectShake ? { duration: 0.4, ease: EASE_IO } : SPRING_SETTLE}
              className="relative w-full max-w-3xl h-full min-h-0 glass-strong flex flex-col overflow-hidden"
            >
              {/* Header */}
              <div className="px-6 py-5 border-b border-[var(--glass-border)] flex items-start justify-between gap-4 shrink-0">
                <div className="flex items-center gap-3.5 min-w-0">
                  <AvatarWell name={candidate.name} initials={candidate.initials} avatarUrl={candidate.avatarUrl} size="lg" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display font-extrabold text-xl truncate text-[var(--text-primary)]">
                        {candidate.name}
                      </h2>
                      {candidate.isSample && <SampleBadge />}
                      <DecisionLabel decision={candidate.decision} />
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                      {candidate.currentRole} · {candidate.location}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <ScoreRing score={computeScore(candidate)} size={54} stroke={5} highlightYellow />
                  <button
                    onClick={onClose}
                    aria-label="Close drawer"
                    className="w-10 h-10 rounded-[14px] neu-btn flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Tabs */}
              <div className="px-6 pt-3 pb-2 border-b border-[var(--glass-border)] flex items-center gap-2 overflow-x-auto shrink-0">
                {(
                  [
                    { id: 'evidence', label: 'Evidence' },
                    { id: 'subscores', label: 'Subscores' },
                    { id: 'gaps', label: `Gaps (${gaps.length})` },
                    { id: 'models', label: 'Models' },
                  ] as { id: DrawerTab; label: string }[]
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`px-4 py-2 rounded-[14px] text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                      tab === t.id
                        ? 'bg-[#F5C518] text-[#1B1F24] shadow-[0_3px_10px_rgba(245,197,24,0.35)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Content */}
              <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 space-y-5">
                <AnimatePresence>
                  {celebrateApprove && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.92 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={SPRING_SNAPPY}
                      className="neu-raised-sm rounded-[18px] p-4 flex items-center gap-3.5"
                    >
                      <motion.div
                        initial={{ scale: 0.5 }}
                        animate={{ scale: [0.5, 1.18, 1] }}
                        className="relative w-10 h-10 rounded-full bg-[#F5C518] flex items-center justify-center shrink-0"
                      >
                        <ConfettiBurst active={celebrateApprove} />
                        <motion.span
                          initial={{ scale: 0.8, opacity: 0.9 }}
                          animate={{ scale: 1.9, opacity: 0 }}
                          transition={{ duration: 0.65, ease: EASE_IO }}
                          className="absolute inset-0 rounded-full border-2 border-[#F5C518]"
                        />
                        <Check className="w-5 h-5 text-[#1B1F24] stroke-[3]" />
                      </motion.div>
                      <div>
                        <p className="font-display font-bold text-sm text-[var(--text-primary)]">Decision signed & logged</p>
                        <p className="text-xs text-[var(--text-secondary)]">Recorded in Audit & Privacy.</p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {tab === 'evidence' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    <div className="lg:col-span-5 space-y-2.5">
                      <p className="font-mono-metric text-[11px] text-[var(--text-secondary)]">
                        Hover or click criterion
                      </p>
                      {evidenceSpans.length === 0 ? (
                        <p className="text-xs text-[var(--text-secondary)] py-4">
                          No linked evidence spans were returned for this ranking.
                        </p>
                      ) : (
                        evidenceSpans.map((span) => {
                          const active = activeSpanId === span.id;
                          return (
                            <button
                              key={span.id}
                              onMouseEnter={() => handleCriterionFocus(span.id)}
                              onClick={() => handleCriterionFocus(span.id)}
                              className={`w-full text-left p-3.5 rounded-[16px] transition-all cursor-pointer ${
                                active
                                  ? 'neu-inset ring-2 ring-[#F5C518]'
                                  : 'neu-raised-sm hover:translate-y-[-1px]'
                              }`}
                            >
                              <div className="flex justify-between font-mono-metric text-[10px] text-[var(--text-secondary)]">
                                <span className="uppercase">{span.criterion}</span>
                                <span>{Math.round(span.confidence * 100)}% conf</span>
                              </div>
                              <p className="font-display font-bold text-xs mt-1 text-[var(--text-primary)]">{span.label}</p>
                              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                                {span.matchedRequirement}
                              </p>
                            </button>
                          );
                        })
                      )}
                    </div>
                    <div className="lg:col-span-7 resume-paper rounded-[20px] p-4 space-y-4 max-h-[460px] overflow-y-auto text-[var(--text-primary)]">
                      {resumeSections.map((section, sIdx) => (
                        <div key={`${section.title}-${sIdx}`} className="space-y-2">
                          <div className="flex flex-wrap justify-between gap-2">
                            <h4 className="font-display font-bold text-xs text-[var(--text-primary)]">{section.title}</h4>
                            <span className="font-mono-metric text-[10px] text-[var(--text-secondary)]">
                              {section.period}
                            </span>
                          </div>
                          <div className="space-y-2 text-xs leading-relaxed">
                            {section.paragraphs.map((p, i) => (
                              <p key={i}>
                                {renderHighlightedParagraph(
                                  p,
                                  evidenceSpans,
                                  activeSpanId,
                                  setActiveSpanId
                                )}
                              </p>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {tab === 'subscores' && (
                  <div className="space-y-5">
                    {/* Stacked Weighted Contribution Bar */}
                    <div className="neu-raised-sm rounded-[20px] p-4 space-y-3">
                      <p className="font-mono-metric text-[11px] text-[var(--text-secondary)]">
                        Weighted score breakdown ({computeScore(candidate)} / 100)
                      </p>
                      <div className="h-5 rounded-full overflow-hidden flex neu-inset-sm">
                        {(
                          [
                            { k: 'skills', c: '#F5C518' },
                            { k: 'experience', c: 'var(--text-primary)' },
                            { k: 'domain', c: 'var(--text-secondary)' },
                            { k: 'education', c: 'var(--track)' },
                          ] as { k: SubscoreKey; c: string }[]
                        ).map((item) => {
                          const pct =
                            ((candidate.subscores[item.k] * weights[item.k]) /
                              totalW /
                              100) *
                            100;
                          return (
                            <div
                              key={item.k}
                              style={{ width: `${pct}%`, background: item.c }}
                              title={`${item.k}: ${candidate.subscores[item.k]}`}
                            />
                          );
                        })}
                      </div>
                      <div className="flex flex-wrap gap-4 text-[11px] font-mono-metric text-[var(--text-secondary)]">
                        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#F5C518]" /> Skills {candidate.subscores.skills}</span>
                        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[var(--text-primary)]" /> Exp {candidate.subscores.experience}</span>
                        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[var(--text-secondary)]" /> Domain {candidate.subscores.domain}</span>
                        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[var(--track)]" /> Edu {candidate.subscores.education}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                      <div className="neu-inset rounded-[20px] p-4 h-[230px]">
                        <ResponsiveContainer width="100%" height="100%">
                          <RadarChart data={radarData}>
                            <PolarGrid stroke="var(--chart-grid)" strokeOpacity={0.8} />
                            <PolarAngleAxis dataKey="metric" tick={{ fontSize: 11, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }} />
                            <Radar dataKey="value" stroke="#F5C518" strokeWidth={2.5} fill="#F5C518" fillOpacity={0.35} />
                          </RadarChart>
                        </ResponsiveContainer>
                      </div>

                      <div className="neu-raised-sm rounded-[20px] p-4 space-y-3">
                        <div className="flex justify-between items-center">
                          <span className="font-display font-bold text-xs text-[var(--text-primary)]">Adjust live weights</span>
                          <button
                            onClick={() => onChangeWeights(DEFAULT_WEIGHTS)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" /> Reset
                          </button>
                        </div>
                        {(['skills', 'experience', 'domain', 'education'] as SubscoreKey[]).map(
                          (key) => (
                            <label key={key} className="block space-y-1">
                              <div className="flex justify-between font-mono-metric text-[11px]">
                                <span className="capitalize text-[var(--text-secondary)]">{key}</span>
                                <span className="font-semibold text-[var(--text-primary)]">{weights[key]}%</span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={60}
                                value={weights[key]}
                                onChange={(e) =>
                                  onChangeWeights({ ...weights, [key]: Number(e.target.value) })
                                }
                                className="neu-range"
                              />
                            </label>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {tab === 'gaps' && (
                  <div className="space-y-4">
                    {gaps.length === 0 ? (
                      <div className="neu-inset rounded-[20px] p-6 flex items-center gap-3">
                        <CheckCircle2 className="w-6 h-6 text-[#0F6A4A] dark:text-[#34D399]" />
                        <div>
                          <p className="font-display font-bold text-sm text-[var(--text-primary)]">All must-have gates verified</p>
                          <p className="text-xs text-[var(--text-secondary)]">
                            Critic agent found verbatim evidence for every mandatory requirement.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="neu-inset rounded-[20px] p-5 space-y-3">
                        <p className="font-mono-metric text-xs text-[#8A5A00] dark:text-[#FBBF24] font-semibold flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4" />
                          Flagged gaps ({gaps.length})
                        </p>
                        {gaps.map((g) => (
                          <div key={g} className="neu-raised-sm rounded-[14px] p-3 text-sm text-[var(--text-primary)]">
                            {g}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="neu-raised-sm rounded-[20px] p-5 space-y-2.5">
                      <p className="font-mono-metric text-[11px] text-[var(--text-secondary)]">
                        Must-have checklist
                      </p>
                      {(activeRole?.requirements.filter((r) => r.type === 'must-have') ?? []).length === 0 ? (
                        <p className="text-xs text-[var(--text-secondary)]">No must-have requirements defined on this role.</p>
                      ) : (
                        activeRole!.requirements
                          .filter((r) => r.type === 'must-have')
                          .map((req) => {
                            const missed = gaps.some((g) =>
                              g.toLowerCase().includes(req.label.toLowerCase().split(' ')[0])
                            );
                            return (
                              <div key={req.id} className="flex items-center justify-between text-xs py-1 text-[var(--text-primary)]">
                                <span>{req.label}</span>
                                <span
                                  className={`font-mono-metric font-semibold ${
                                    missed ? 'text-[#8A5A00] dark:text-[#FBBF24]' : 'text-[#0F6A4A] dark:text-[#34D399]'
                                  }`}
                                >
                                  {missed ? 'Verify' : 'Cited ✓'}
                                </span>
                              </div>
                            );
                          })
                      )}
                    </div>
                  </div>
                )}

                {tab === 'models' && (
                  <div className="space-y-3">
                    {modelsUsed.map((id) => {
                      const entry = modelEntries.find((m) => m.id === id);
                      return (
                        <div
                          key={id}
                          className="neu-raised-sm rounded-[18px] p-4 flex items-center justify-between gap-4"
                        >
                          <div className="flex items-center gap-3">
                            <span className="w-9 h-9 rounded-[12px] neu-silver-well flex items-center justify-center">
                              <Cpu className="w-4 h-4" />
                            </span>
                            <div>
                              <p className="font-mono-metric text-xs font-bold text-[var(--text-primary)]">{id}</p>
                              <p className="text-[11px] text-[var(--text-secondary)]">
                                {entry?.task ?? 'Evaluation adapter'} · {entry?.version ?? 'local'}
                              </p>
                            </div>
                          </div>
                          <div className="text-right font-mono-metric text-xs">
                            <p className="font-bold text-[var(--text-primary)]">{entry?.latencyMs ?? '—'}ms p95</p>
                            <p className="text-[10px] text-[var(--text-secondary)]">{entry?.costPer1k ?? '$0.000'}/1k</p>
                          </div>
                        </div>
                      );
                    })}
                    {candidate.signedBy && (
                      <div className="neu-inset rounded-[16px] p-3.5 text-xs flex items-center gap-2 text-[var(--text-primary)]">
                        <ShieldCheck className="w-4 h-4 text-[#0F6A4A] dark:text-[#34D399]" />
                        <span>
                          Signed by <strong>{candidate.signedBy}</strong> ({candidate.signedAt})
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-6 py-4 border-t border-[var(--glass-border)] flex flex-wrap items-center justify-between gap-3 shrink-0">
                <span className="text-xs text-[var(--text-secondary)] hidden sm:inline">
                  Human signature required for every call
                </span>
                <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                  <NeuButton variant="danger" onClick={() => setConfirmAction('rejected')}>
                    Reject
                  </NeuButton>
                  <NeuButton onClick={() => setConfirmAction('hold')}>Hold</NeuButton>
                  <NeuButton variant="primary" onClick={() => setConfirmAction('approved')}>
                    <Check className="w-4 h-4 stroke-[2.5]" />
                    Approve
                  </NeuButton>
                </div>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <DecisionConfirmModal
        open={!!confirmAction}
        candidate={candidate}
        pendingAction={confirmAction}
        defaultSignerName={defaultSignerName}
        onCancel={() => setConfirmAction(null)}
        onConfirm={handleConfirmSigned}
      />
    </>
  );
};
