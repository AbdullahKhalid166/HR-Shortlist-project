import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { PIPELINE_STAGES } from '@/src/constants/ui';
import {
  qk,
  subscribeRunEvents,
  usePauseRun,
  useRetryRun,
  useRun,
  useRunCheckpoints,
  useRuns,
} from '@/src/api/client';
import type { AgentTraceEvent, AppPage, PipelineStageId } from '@/src/types/ats';
import {
  EmptyState,
  ModalShell,
  ModelChip,
  NeuButton,
  NeuCard,
  StatusPill,
} from '@/src/components/ui/NeuPrimitives';

export const AgentRunView: React.FC<{
  runId: string | null;
  jobTitle: string;
  onSelectRunId?: (id: string) => void;
  onNavigate: (page: AppPage) => void;
}> = ({ runId, jobTitle, onSelectRunId, onNavigate }) => {
  const qc = useQueryClient();
  const runsQuery = useRuns(undefined, true);
  const effectiveRunId = runId || runsQuery.data?.runs?.[0]?.id || null;

  const runQuery = useRun(effectiveRunId ?? undefined, Boolean(effectiveRunId));
  const pauseMutation = usePauseRun();
  const retryMutation = useRetryRun();

  const [checkpointsOpen, setCheckpointsOpen] = useState(false);
  const checkpointsQuery = useRunCheckpoints(
    effectiveRunId ?? undefined,
    checkpointsOpen && Boolean(effectiveRunId)
  );

  const [liveStage, setLiveStage] = useState<PipelineStageId | null>(null);
  const [liveStatus, setLiveStatus] = useState<'running' | 'completed' | 'failed' | null>(null);
  const [livePaused, setLivePaused] = useState<boolean | null>(null);
  const [liveElapsedMs, setLiveElapsedMs] = useState<number | null>(null);
  const [liveCost, setLiveCost] = useState<number | null>(null);
  const [liveIteration, setLiveIteration] = useState<number | null>(null);
  const [streamTraces, setStreamTraces] = useState<AgentTraceEvent[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    setLiveStage(null);
    setLiveStatus(null);
    setLivePaused(null);
    setLiveElapsedMs(null);
    setLiveCost(null);
    setLiveIteration(null);
    setStreamTraces([]);
  }, [effectiveRunId]);

  useEffect(() => {
    if (!effectiveRunId) return;
    const unsubscribe = subscribeRunEvents(effectiveRunId, (evt) => {
      if (evt.stage) setLiveStage(evt.stage);
      if (evt.status) setLiveStatus(evt.status);
      if (typeof evt.paused === 'boolean') setLivePaused(evt.paused);
      if (typeof evt.elapsedMs === 'number') setLiveElapsedMs(evt.elapsedMs);
      if (typeof evt.cost === 'number') setLiveCost(evt.cost);
      if (typeof evt.iteration === 'number') setLiveIteration(evt.iteration);
      if (evt.type === 'trace' && evt.trace) {
        const incoming = evt.trace;
        setStreamTraces((prev) =>
          prev.some((t) => t.id === incoming.id) ? prev : [...prev, incoming]
        );
        setExpandedId((prev) => prev ?? incoming.id);
      }
      if (evt.type === 'done' || evt.type === 'error') {
        qc.invalidateQueries({ queryKey: qk.run(effectiveRunId) });
        qc.invalidateQueries({ queryKey: ['runs'] });
        qc.invalidateQueries({ queryKey: ['candidates'] });
        qc.invalidateQueries({ queryKey: qk.roles });
        qc.invalidateQueries({ queryKey: qk.dashboardSummary });
        qc.invalidateQueries({ queryKey: ['dashboard', 'activity'] });
        qc.invalidateQueries({ queryKey: ['audit'] });
        qc.invalidateQueries({ queryKey: qk.notifications });
      }
    });
    return unsubscribe;
  }, [effectiveRunId, qc]);

  const runData = runQuery.data?.run;
  const traces = useMemo(() => {
    const map = new Map<string, AgentTraceEvent>();
    for (const t of runData?.traces ?? []) map.set(t.id, t);
    for (const t of streamTraces) map.set(t.id, t);
    return Array.from(map.values());
  }, [runData?.traces, streamTraces]);

  useEffect(() => {
    if (!expandedId && traces.length > 0) {
      setExpandedId(traces[0].id);
    }
  }, [traces, expandedId]);

  if (!effectiveRunId && !runsQuery.isLoading) {
    return (
      <div className="space-y-6">
        <div>
          <p className="font-mono-metric text-xs text-[var(--text-secondary)] mb-1">
            Agent pipeline
          </p>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-[var(--text-primary)]">
            Agent{' '}
            <span className="font-serif-editorial text-[1.15em] font-normal">run studio</span>
          </h1>
        </div>
        <EmptyState
          title="No pipeline runs yet"
          description="Upload resumes or pick the seeded sample role in New Job, then click Run agents to stream live checkpoints and traces."
          actionLabel="Go to New Job"
          onAction={() => onNavigate('new-job')}
        />
      </div>
    );
  }

  const activeStageId = liveStage ?? runData?.state ?? 'plan';
  const currentIdx = Math.max(
    0,
    PIPELINE_STAGES.findIndex((s) => s.id === activeStageId)
  );
  const status = liveStatus ?? runData?.status ?? 'running';
  const paused = livePaused ?? runData?.paused ?? false;
  const elapsedSec = ((liveElapsedMs ?? runData?.durationMs ?? 0) / 1000).toFixed(1);
  const costEst = (liveCost ?? runData?.cost ?? 0).toFixed(3);
  const iterationsUsed = liveIteration ?? runData?.iterationCount ?? 1;
  const activeStage = PIPELINE_STAGES[currentIdx];

  const handlePauseToggle = async () => {
    if (!effectiveRunId) return;
    const res = await pauseMutation.mutateAsync(effectiveRunId);
    setLivePaused(res.paused);
  };

  const handleRetryStep = async (stage?: PipelineStageId) => {
    if (!effectiveRunId) return;
    await retryMutation.mutateAsync({ runId: effectiveRunId, stage: stage ?? activeStageId });
    setLiveStatus('running');
    setLivePaused(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="font-mono-metric text-xs text-[var(--text-secondary)] mb-1">
            {effectiveRunId ? `Run ${effectiveRunId}` : 'Loading run'} · {runData?.roleTitle || jobTitle}
          </p>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-[var(--text-primary)]">
            Agent{' '}
            <span className="font-serif-editorial text-[1.15em] font-normal">run studio</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {runsQuery.data && runsQuery.data.runs.length > 1 && onSelectRunId && (
            <select
              aria-label="Select run"
              value={effectiveRunId ?? ''}
              onChange={(e) => onSelectRunId(e.target.value)}
              className="glass-chip rounded-[14px] px-3 py-2 text-xs font-mono-metric outline-none cursor-pointer"
            >
              {runsQuery.data.runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id} · {r.roleTitle}
                </option>
              ))}
            </select>
          )}
          <NeuButton
            size="sm"
            onClick={handlePauseToggle}
            disabled={status !== 'running' || pauseMutation.isPending}
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            {paused ? 'Resume' : 'Pause'}
          </NeuButton>
          <NeuButton
            size="sm"
            onClick={() => handleRetryStep(activeStageId)}
            disabled={retryMutation.isPending}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Retry step
          </NeuButton>
          <NeuButton size="sm" variant="primary" onClick={() => onNavigate('shortlist')}>
            Shortlist
            <ArrowRight className="w-3.5 h-3.5 arrow-shoot" />
          </NeuButton>
        </div>
      </div>

      {/* Counters & Iteration Cap Meter */}
      <div className="responsive-grid">
        <NeuCard variant="raised-sm" radius="sm" className="p-4 flex items-center justify-between">
          <span className="font-mono-metric text-xs text-[var(--text-secondary)]">Elapsed time</span>
          <span className="font-display font-extrabold text-xl text-[var(--text-primary)]">{elapsedSec}s</span>
        </NeuCard>
        <NeuCard variant="raised-sm" radius="sm" className="p-4 flex items-center justify-between">
          <span className="font-mono-metric text-xs text-[var(--text-secondary)]">Run cost</span>
          <span className="font-display font-extrabold text-xl text-[var(--text-primary)]">${costEst}</span>
        </NeuCard>
        <NeuCard variant="raised-sm" radius="sm" className="p-4 space-y-2">
          <div className="flex justify-between font-mono-metric text-xs">
            <span className="text-[var(--text-secondary)]">Critic loops</span>
            <span className="font-bold text-[var(--text-primary)]">{iterationsUsed} / 3</span>
          </div>
          <div className="h-2 rounded-full neu-inset-sm overflow-hidden">
            <div
              className="h-full rounded-full bg-[#F5C518] transition-all"
              style={{ width: `${Math.min(100, (iterationsUsed / 3) * 100)}%` }}
            />
          </div>
        </NeuCard>
      </div>

      {/* Main Split: Animated State Machine Diagram + Right GLASS Trace Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-5">
          <NeuCard variant="raised-lg" radius="lg" className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-sm text-[var(--text-primary)]">State machine diagram</h2>
              <button
                onClick={() => setCheckpointsOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5 text-[#F5C518]" />
                View checkpoints
              </button>
            </div>

            <div className="responsive-grid staging-group">
              {PIPELINE_STAGES.map((stage, idx) => {
                const done = idx < currentIdx || (status === 'completed' && idx < PIPELINE_STAGES.length - 1);
                const active = idx === currentIdx && status !== 'failed';
                const failed = idx === currentIdx && status === 'failed';
                return (
                  <button
                    key={stage.id}
                    onClick={() => handleRetryStep(stage.id)}
                    title={`Retry from ${stage.label}`}
                    className={`staging-item relative rounded-[20px] p-4 text-left transition-all cursor-pointer border ${
                      failed
                        ? 'neu-inset border-[#B42318]'
                        : active
                        ? 'neu-inset border-[#F5C518] ring-2 ring-[#F5C518]/50'
                        : done
                        ? 'neu-raised-sm border-transparent'
                        : 'neu-inset-sm opacity-65 border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span
                        className={`w-7 h-7 rounded-[9px] flex items-center justify-center font-mono-metric text-xs font-bold ${
                          failed
                            ? 'bg-[#B42318] text-white'
                            : active
                            ? 'bg-[#F5C518] text-[#1B1F24] pulse-yellow'
                            : done
                            ? 'bg-[var(--text-primary)] text-[var(--surface)]'
                            : 'neu-silver-well text-[var(--text-secondary)]'
                        }`}
                      >
                        {failed ? '!' : done ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : stage.order}
                      </span>
                      {stage.checkpoint && (
                        <Bookmark className="w-3.5 h-3.5 text-[#F5C518]" aria-label="Checkpoint" />
                      )}
                    </div>
                    <p className="font-display font-bold text-sm text-[var(--text-primary)]">{stage.label}</p>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      {stage.agentName} · {stage.durationLabel}
                    </p>
                  </button>
                );
              })}
            </div>
          </NeuCard>

          {status === 'failed' ? (
            <NeuCard variant="raised" radius="md" className="p-5 flex items-start justify-between gap-4 border border-[#B42318]/40">
              <div className="space-y-1">
                <p className="font-display font-bold text-sm text-[#B42318] dark:text-[#F87171] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" />
                  Step failed: {activeStage.label}
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  {runData?.errorMessage || 'Pipeline encountered an error. Retry from this step or inspect checkpoints.'}
                </p>
              </div>
              <NeuButton size="sm" variant="primary" onClick={() => handleRetryStep(activeStageId)}>
                Retry step
              </NeuButton>
            </NeuCard>
          ) : (
            <NeuCard variant="raised" radius="md" className="p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
                  {status === 'completed' ? 'Ready for review' : `Active: ${activeStage.label}`} ({activeStage.agentName})
                </h3>
                <ModelChip id={activeStage.modelId} />
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {activeStage.detail}
              </p>
            </NeuCard>
          )}
        </div>

        {/* Right Featured GLASS Panel: Collapsible Trace Log */}
        <NeuCard variant="glass" radius="lg" className="xl:col-span-5 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Live trace log</h2>
            <StatusPill
              label={`${traces.length} events`}
              tone={status === 'failed' ? 'danger' : status === 'completed' ? 'success' : 'yellow'}
            />
          </div>

          <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
            {traces.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)] py-6 text-center">
                Waiting for pipeline events...
              </p>
            ) : (
              traces.map((ev) => {
                const open = expandedId === ev.id;
                return (
                  <div key={ev.id} className="neu-inset-sm rounded-[16px] overflow-hidden">
                    <button
                      onClick={() => setExpandedId(open ? null : ev.id)}
                      className="w-full text-left p-3.5 flex items-start justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-mono-metric text-[10px] text-[var(--text-secondary)]">
                          <span>{ev.timestamp}</span>
                          <span className="font-bold text-[var(--text-primary)]">{ev.agent}</span>
                          <span>{ev.toolCall}</span>
                        </div>
                        <p className="text-xs mt-1 leading-snug text-[var(--text-primary)]">{ev.message}</p>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 text-[var(--text-secondary)] transition-transform ${
                          open ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {open && (
                      <div className="px-3.5 pb-3.5 pt-1 border-t border-[var(--border)] space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] font-mono-metric text-[var(--text-secondary)]">
                          <span>Model: {ev.modelId}</span>
                          {ev.metric && <span className="font-bold text-[var(--text-primary)]">{ev.metric}</span>}
                        </div>
                        <pre className="text-[10px] font-mono-metric text-[var(--text-primary)] resume-paper rounded-[10px] p-2.5 overflow-x-auto">
                          {ev.detailPayload}
                        </pre>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </NeuCard>
      </div>

      {/* Checkpoints Modal */}
      <ModalShell
        open={checkpointsOpen}
        onClose={() => setCheckpointsOpen(false)}
        title="Run checkpoints"
        subtitle={effectiveRunId ? `Persisted SQLite state snapshots for ${effectiveRunId}` : undefined}
        maxWidth="max-w-lg"
      >
        <div className="space-y-3">
          {checkpointsQuery.isLoading ? (
            <p className="text-xs text-[var(--text-secondary)]">Loading checkpoints...</p>
          ) : (checkpointsQuery.data?.checkpoints ?? []).length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">No checkpoints recorded yet.</p>
          ) : (
            (checkpointsQuery.data?.checkpoints ?? []).map((cp) => (
              <div key={cp.id} className="neu-inset-sm rounded-[14px] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono-metric">
                  <span className="font-bold text-[var(--text-primary)] capitalize">
                    {cp.stage} · iter {cp.iteration}
                  </span>
                  <span className="text-[10px] text-[var(--text-secondary)]">
                    {new Date(cp.ts).toLocaleTimeString()}
                  </span>
                </div>
                <pre className="text-[10px] font-mono-metric text-[var(--text-secondary)] overflow-x-auto">
                  {JSON.stringify(cp.snapshot, null, 2)}
                </pre>
              </div>
            ))
          )}
        </div>
      </ModalShell>
    </div>
  );
};
