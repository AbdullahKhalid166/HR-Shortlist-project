import React from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  PlusCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PIPELINE_STAGES } from '@/src/constants/ui';
import {
  useDashboardActivity,
  useDashboardSummary,
  useRuns,
} from '@/src/api/client';
import { EASE_IO } from '@/src/theme/tokens';
import type { AppPage, AuthUser, Candidate, Role } from '@/src/types/ats';
import {
  AvatarStack,
  AvatarWell,
  EmptyState,
  ModelChip,
  NeuButton,
  NeuCard,
  SampleBadge,
  ScoreRing,
  StatCard,
  StatusPill,
} from '@/src/components/ui/NeuPrimitives';

export const DashboardView: React.FC<{
  currentUser: AuthUser | null;
  roles: Role[];
  candidates: Candidate[];
  onSelectRole: (roleId: string) => void;
  onOpenCandidate: (id: string) => void;
  onNavigate: (page: AppPage) => void;
}> = ({ currentUser, roles, candidates, onSelectRole, onOpenCandidate, onNavigate }) => {
  const summaryQuery = useDashboardSummary(true);
  const activityQuery = useDashboardActivity(7, true);
  const runsQuery = useRuns(undefined, true);

  const summary = summaryQuery.data?.summary;
  const activity = activityQuery.data?.activity ?? [];
  const recentRuns = runsQuery.data?.runs ?? [];
  const activeRun = summary?.activeRun ?? null;

  const firstName = currentUser?.name?.split(' ')[0] || 'Reviewer';
  const totalResumes = summary?.resumesCount ?? roles.reduce((acc, r) => acc + r.resumesCount, 0);
  const pendingReviews = summary?.pendingReviews ?? 0;
  const approvedCount = summary?.approvedCount ?? 0;
  const precisionPct = summary?.precisionPct ?? null;

  const activeStepIdx = activeRun
    ? Math.max(0, PIPELINE_STAGES.findIndex((s) => s.id === activeRun.state))
    : -1;
  const progressPct =
    activeRun?.status === 'completed'
      ? 100
      : activeStepIdx >= 0
      ? Math.round(((activeStepIdx + 1) / PIPELINE_STAGES.length) * 100)
      : 0;

  const flaggedCandidates = candidates.filter((c) => c.mustHaveGaps.length > 0).slice(0, 2);
  const pendingTop = candidates.filter((c) => c.decision === 'pending').slice(0, 2);
  const attentionItems = [
    ...flaggedCandidates.map((c) => ({
      key: `gap-${c.id}`,
      title: `Verify gap — ${c.name}`,
      desc: c.mustHaveGaps[0],
      action: () => onOpenCandidate(c.id),
    })),
    ...pendingTop.map((c) => ({
      key: `sign-${c.id}`,
      title: `Sign off ${c.name} (#${c.rank})`,
      desc: `Score ${c.score} awaiting named human decision.`,
      action: () => onOpenCandidate(c.id),
    })),
  ].slice(0, 3);

  const hasActivity = activity.some((a) => a.screened > 0 || a.shortlisted > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono-metric text-xs text-[var(--text-secondary)] mb-1">
            Workspace overview
          </p>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-[var(--text-primary)]">
            Good morning,{' '}
            <span className="font-serif-editorial text-[1.15em] font-normal">{firstName}</span>
          </h1>
        </div>
        <NeuButton variant="primary" onClick={() => onNavigate('new-job')}>
          <PlusCircle className="w-4 h-4" />
          New job & upload
        </NeuButton>
      </div>

      {/* Featured GLASS Hero Card: "Pipeline right now" */}
      <NeuCard variant="glass" radius="lg" className="p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="font-mono-metric text-[11px] text-[var(--text-secondary)]">
              {activeRun
                ? `Pipeline right now · ${activeRun.roleTitle}`
                : 'No pipeline run yet'}
            </p>
            <h2 className="font-display font-bold text-lg mt-0.5 text-[var(--text-primary)]">
              {activeRun
                ? activeRun.status === 'completed'
                  ? `Run ${activeRun.id} finished — shortlist ready for human review`
                  : `Run ${activeRun.id} active at ${PIPELINE_STAGES[Math.max(0, activeStepIdx)].label}`
                : 'Run the 6-agent pipeline on the seeded sample role or upload new resumes'}
            </h2>
          </div>
          <NeuButton
            size="sm"
            onClick={() => onNavigate(activeRun ? 'agent-run' : 'new-job')}
          >
            {activeRun ? 'Open live run' : 'Launch first run'}
            <ArrowRight className="w-3.5 h-3.5 arrow-shoot" />
          </NeuButton>
        </div>

        {/* 7-step state-machine stepper */}
        <div className="overflow-x-auto pb-1">
          <div className="min-w-max flex items-center justify-between gap-2">
            {PIPELINE_STAGES.map((stage, idx) => {
              const done =
                activeRun?.status === 'completed'
                  ? idx < PIPELINE_STAGES.length - 1
                  : activeStepIdx >= 0 && idx < activeStepIdx;
              const active =
                activeRun?.status === 'completed'
                  ? idx === PIPELINE_STAGES.length - 1
                  : idx === activeStepIdx;
              return (
                <React.Fragment key={stage.id}>
                  <div className="flex flex-col items-center gap-1.5 min-w-[78px]">
                    <div
                      className={`w-9 h-9 rounded-[12px] flex items-center justify-center font-mono-metric text-xs font-bold ${
                        active
                          ? 'bg-[#F5C518] text-[#1B1F24] pulse-yellow'
                          : done
                          ? 'bg-[var(--text-primary)] text-[var(--surface)]'
                          : 'neu-inset-sm text-[var(--text-secondary)]'
                      }`}
                    >
                      {done ? <Check className="w-4 h-4 stroke-[3]" /> : stage.order}
                    </div>
                    <span className="text-[11px] font-semibold whitespace-nowrap text-[var(--text-primary)]">
                      {stage.label}
                    </span>
                  </div>
                  {idx < PIPELINE_STAGES.length - 1 && (
                    <div className="flex-1 h-[3px] rounded-full bg-[var(--track)] -mt-5 overflow-hidden">
                      <div
                        className="h-full bg-[#F5C518] rounded-full transition-all"
                        style={{
                          width:
                            activeRun?.status === 'completed' || (activeStepIdx >= 0 && idx < activeStepIdx)
                              ? '100%'
                              : '0%',
                        }}
                      />
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Progress bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between font-mono-metric text-[11px] text-[var(--text-secondary)]">
            <span>{activeRun ? `Run ${activeRun.id} progress` : 'Awaiting first run'}</span>
            <span>
              {activeRun
                ? `${progressPct}% · ${(Math.max(100, activeRun.durationMs) / 1000).toFixed(1)}s`
                : '0%'}
            </span>
          </div>
          <div className="h-2.5 rounded-full neu-inset-sm overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.65, ease: EASE_IO }}
              className="h-full rounded-full bg-gradient-to-r from-[#E0B008] to-[#F5C518]"
            />
          </div>
        </div>
      </NeuCard>

      {/* Stat Cards computed from SQLite */}
      <div className="responsive-grid staging-group">
        <StatCard
          label="Resumes uploaded"
          value={totalResumes}
          hint={`Across ${roles.length} open role${roles.length === 1 ? '' : 's'}`}
          sparkData={activity.map((a) => a.screened)}
        />
        <StatCard
          label="Approval queue"
          value={pendingReviews}
          hint={summary?.hasRuns ? 'Ready for human sign-off' : 'No completed runs yet'}
          ringValue={
            candidates.length > 0
              ? Math.round(((candidates.length - pendingReviews) / candidates.length) * 100)
              : 0
          }
        />
        <StatCard
          label="Approved candidates"
          value={approvedCount}
          hint="Named signatures recorded"
          sparkData={activity.map((a) => a.shortlisted)}
        />
        <StatCard
          label="Grounding precision"
          value={precisionPct ?? 0}
          suffix="%"
          hint={precisionPct !== null ? 'Verified span quotes' : 'Pending first run'}
          ringValue={precisionPct ?? 0}
        />
      </div>

      {/* 7-day Screening Activity + Needs Attention */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <NeuCard variant="raised" radius="lg" className="xl:col-span-8 p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Screening activity (7 days)</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Resumes uploaded vs ranked candidates from completed runs.
              </p>
            </div>
            <div className="flex items-center gap-4 font-mono-metric text-[11px] text-[var(--text-secondary)]">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[var(--text-muted)]" /> Screened</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#F5C518]" /> Shortlisted</span>
            </div>
          </div>
          {!hasActivity ? (
            <EmptyState
              title="No screening activity yet"
              description="Upload resumes and launch an agent run to populate this 7-day chart from the database."
            />
          ) : (
            <div className="neu-inset rounded-[20px] p-4 h-[230px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={activity} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="areaScreen" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#9AA3AF" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#9AA3AF" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="areaShort" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#F5C518" stopOpacity={0.5} />
                      <stop offset="100%" stopColor="#F5C518" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip />
                  <Area type="monotone" dataKey="screened" stroke="#9AA3AF" strokeWidth={2} fill="url(#areaScreen)" />
                  <Area type="monotone" dataKey="shortlisted" stroke="#F5C518" strokeWidth={3} fill="url(#areaShort)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </NeuCard>

        {/* Needs-attention panel */}
        <NeuCard variant="raised" radius="lg" className="xl:col-span-4 p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base">Needs attention</h2>
            <StatusPill label={`${attentionItems.length} item${attentionItems.length === 1 ? '' : 's'}`} tone={attentionItems.length > 0 ? 'yellow' : 'neutral'} />
          </div>
          {attentionItems.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] py-6 text-center">
              All clear. Pending sign-offs and flagged gaps from real runs appear here.
            </p>
          ) : (
            <div className="space-y-3 flex-1">
              {attentionItems.map((item) => (
                <button
                  key={item.key}
                  onClick={item.action}
                  className="w-full text-left neu-inset-sm rounded-[16px] p-3.5 hover:ring-1 hover:ring-[#F5C518] transition-all cursor-pointer"
                >
                  <p className="text-xs font-bold flex items-center gap-1.5 text-[var(--text-primary)]">
                    <AlertTriangle className="w-3.5 h-3.5 text-[#F5C518] shrink-0" />
                    {item.title}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-1">{item.desc}</p>
                </button>
              ))}
            </div>
          )}
        </NeuCard>
      </div>

      {/* Top Candidates Strip */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Top candidates ready for review</h2>
          <button
            onClick={() => onNavigate('shortlist')}
            className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
          >
            View all <span className="arrow-shoot inline-block">→</span>
          </button>
        </div>
        {candidates.length === 0 ? (
          <EmptyState
            title="No ranked candidates yet"
            description="Launch an agent run from New Job to rank the uploaded resumes and surface cited evidence."
            actionLabel="Open New Job"
            onAction={() => onNavigate('new-job')}
          />
        ) : (
          <div className="responsive-grid staging-group">
            {candidates.slice(0, 4).map((c) => (
              <NeuCard
                key={c.id}
                variant="hover"
                radius="md"
                onClick={() => onOpenCandidate(c.id)}
                className="staging-item p-4 flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <AvatarWell name={c.name} initials={c.initials} avatarUrl={c.avatarUrl} size="sm" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="font-display font-bold text-xs truncate text-[var(--text-primary)]">{c.name}</p>
                      {c.isSample && <SampleBadge />}
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] truncate">
                      {c.sources.join(' · ')}
                    </p>
                  </div>
                </div>
                <ScoreRing score={c.score} size={42} stroke={4} highlightYellow />
              </NeuCard>
            ))}
          </div>
        )}
      </div>

      {/* Roles with funnel mini-bars + Recent Runs vertical timeline */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-3 staging-group">
          <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Open roles</h2>
          {roles.length === 0 ? (
            <EmptyState
              title="No roles created yet"
              description="Create a job description and upload resumes to start screening."
              actionLabel="Create role"
              onAction={() => onNavigate('new-job')}
            />
          ) : (
            roles.map((role) => (
              <NeuCard
                key={role.id}
                variant="hover"
                radius="md"
                onClick={() => {
                  onSelectRole(role.id);
                  onNavigate('shortlist');
                }}
                className="staging-item p-5 space-y-4 cursor-pointer"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <StatusPill
                        label={role.status}
                        tone={role.status === 'In Review' ? 'yellow' : role.status === 'Completed' ? 'success' : 'neutral'}
                      />
                      {role.isSample && <SampleBadge />}
                      <span className="font-mono-metric text-[11px] text-[var(--text-secondary)]">
                        {role.department}
                      </span>
                    </div>
                    <h3 className="font-display font-bold text-base text-[var(--text-primary)]">{role.title}</h3>
                  </div>
                  <AvatarStack members={role.reviewers} />
                </div>

                {/* Funnel mini-bars */}
                <div className="grid grid-cols-4 gap-3 pt-1">
                  {role.funnel.map((step) => {
                    const pct = role.resumesCount > 0
                      ? Math.max(step.count > 0 ? 8 : 0, Math.round((step.count / role.resumesCount) * 100))
                      : 0;
                    return (
                      <div key={step.label} className="space-y-1">
                        <div className="flex justify-between font-mono-metric text-[10px]">
                          <span className="text-[var(--text-secondary)]">{step.label}</span>
                          <span className="font-bold text-[var(--text-primary)]">{step.count}</span>
                        </div>
                        <div className="h-1.5 rounded-full neu-inset-sm overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              background: step.label === 'Signed' ? '#F5C518' : 'var(--text-muted)',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </NeuCard>
            ))
          )}
        </div>

        {/* Vertical Timeline of recent runs with ModelChips */}
        <div className="xl:col-span-5 space-y-3">
          <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Recent runs</h2>
          <NeuCard variant="raised" radius="md" className="p-5">
            {recentRuns.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)] py-6 text-center">
                No agent runs recorded in SQLite yet.
              </p>
            ) : (
              <div className="relative pl-5 space-y-5 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-[2px] before:bg-[var(--border)]">
                {recentRuns.slice(0, 6).map((run) => (
                  <div key={run.id} className="relative space-y-1.5">
                    <span className="absolute -left-[20px] top-1 w-3.5 h-3.5 rounded-full bg-[#F5C518] ring-4 ring-[var(--surface)]" />
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-display font-bold text-sm truncate text-[var(--text-primary)]">{run.roleTitle}</p>
                      <span className="font-mono-metric text-[10px] text-[var(--text-secondary)] shrink-0">
                        {run.timestamp}
                      </span>
                    </div>
                    <p className="font-mono-metric text-[11px] text-[var(--text-secondary)]">
                      {run.resumesProcessed} parsed · {run.shortlisted} ranked · {run.duration}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {run.models.map((m) => (
                        <ModelChip key={m} id={m} onClick={() => onNavigate('models')} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </NeuCard>
        </div>
      </div>
    </div>
  );
};
