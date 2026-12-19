import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  useAuditLog,
  useFairnessSlices,
  useRetentionPolicy,
} from '@/src/api/client';
import type { AuditEntry, Candidate } from '@/src/types/ats';
import {
  EmptyState,
  ModalShell,
  NeuButton,
  NeuCard,
  SampleBadge,
  StatusPill,
} from '@/src/components/ui/NeuPrimitives';

function maskEmail(email: string, masked: boolean) {
  if (!masked) return email;
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  return `${parts[0].slice(0, 2)}***@${parts[1]}`;
}

export const AuditPrivacyView: React.FC<{
  candidates: Candidate[];
  onDeleteCandidate: (candidateId: string) => Promise<void> | void;
}> = ({ candidates, onDeleteCandidate }) => {
  const [target, setTarget] = useState<Candidate | null>(null);
  const [deletedSuccess, setDeletedSuccess] = useState<string | null>(null);
  const [piiMasked, setPiiMasked] = useState(true);
  const [cat, setCat] = useState<'all' | AuditEntry['category']>('all');

  const auditQuery = useAuditLog(cat, true);
  const fairnessQuery = useFairnessSlices(true);
  const retentionQuery = useRetentionPolicy(true);

  const auditLog = auditQuery.data?.auditLog ?? [];
  const fairnessSlices = fairnessQuery.data?.slices ?? [];
  const retention = retentionQuery.data;
  const flaggedCount = fairnessSlices.filter((s) => s.flagged).length;

  const complianceEvents = auditLog.filter(
    (ev) => ev.category === 'Compliance'
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono-metric text-xs text-[var(--text-secondary)] mb-1">
            Compliance, retention & GDPR erasure
          </p>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-[var(--text-primary)]">
            Audit &{' '}
            <span className="font-serif-editorial text-[1.15em] font-normal">privacy</span>
          </h1>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <NeuButton
            size="sm"
            variant={piiMasked ? 'primary' : 'default'}
            onClick={() => setPiiMasked((v) => !v)}
          >
            {piiMasked ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            PII masking: {piiMasked ? 'On' : 'Off'}
          </NeuButton>
        </div>
      </div>

      {/* Top row: Fairness Slice Summary + Prompt-Injection Scan Status */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <NeuCard variant="raised" radius="lg" className="xl:col-span-7 p-6 space-y-4">
          <div className="flex flex-wrap justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Fairness slice summary</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Computed from candidate cohorts and recorded decisions in SQLite.
              </p>
            </div>
            <StatusPill
              label={
                fairnessSlices.length === 0
                  ? 'No cohorts yet'
                  : flaggedCount > 0
                  ? `${flaggedCount} slice flagged`
                  : 'Parity clear'
              }
              tone={fairnessSlices.length === 0 ? 'neutral' : flaggedCount > 0 ? 'warning' : 'success'}
            />
          </div>
          {fairnessSlices.length === 0 ? (
            <EmptyState
              title="No cohort data yet"
              description="Upload resumes and complete a run to compute real experience-band fairness slices."
            />
          ) : (
            <div className="neu-inset rounded-[20px] p-4 h-[210px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={fairnessSlices} margin={{ top: 10, right: 12, left: -24, bottom: 0 }}>
                  <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="group" tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <ReferenceLine y={80} stroke="var(--text-muted)" strokeDasharray="4 4" />
                  <Bar dataKey="passRate" name="Pass rate %" radius={[8, 8, 3, 3]}>
                    {fairnessSlices.map((entry) => (
                      <Cell key={entry.group} fill={entry.flagged ? '#EF4444' : '#F5C518'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </NeuCard>

        {/* Compliance & Injection Scan Log */}
        <NeuCard variant="glass" radius="lg" className="xl:col-span-5 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Prompt-injection scans</h2>
            <StatusPill
              label={`${complianceEvents.length} logged`}
              tone={complianceEvents.length > 0 ? 'success' : 'neutral'}
            />
          </div>
          {complianceEvents.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] py-6 text-center">
              Live prompt-injection and compliance checks are logged automatically during every pipeline run.
            </p>
          ) : (
            <div className="space-y-2.5">
              {complianceEvents.slice(0, 4).map((t) => (
                <div key={t.id} className="neu-inset-sm rounded-[14px] p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold flex items-center gap-1.5 text-[var(--text-primary)]">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#0F6A4A] dark:text-[#34D399]" />
                      {t.action}
                    </span>
                    <span className="font-mono-metric text-[10px] text-[var(--text-secondary)]">{t.timestamp}</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">{t.detail}</p>
                </div>
              ))}
            </div>
          )}
        </NeuCard>
      </div>

      {/* Retention Policy + Delete Candidate Data Flow */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <NeuCard variant="raised" radius="lg" className="lg:col-span-5 p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-[12px] neu-silver-well flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </span>
            <div>
              <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Retention policy</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {retention ? `${retention.counts.resumes} resumes · ${retention.counts.spans} spans · ${retention.counts.auditRows} audit rows` : 'Automated GDPR / SOC 2 schedule'}
              </p>
            </div>
          </div>
          <div className="space-y-2.5 text-xs">
            <div className="neu-inset-sm rounded-[14px] p-3 flex justify-between">
              <span className="text-[var(--text-secondary)]">Raw resume PDFs</span>
              <span className="font-mono-metric font-bold text-[var(--text-primary)]">
                {retention?.policy.rawResumesDays ?? 180} days
              </span>
            </div>
            <div className="neu-inset-sm rounded-[14px] p-3 flex justify-between">
              <span className="text-[var(--text-secondary)]">Vector embeddings</span>
              <span className="font-mono-metric font-bold text-[var(--text-primary)]">
                {retention?.policy.embeddingsPolicy ?? 'Purged w/ PDF'}
              </span>
            </div>
            <div className="neu-inset-sm rounded-[14px] p-3 flex justify-between">
              <span className="text-[var(--text-secondary)]">Anonymized audit log</span>
              <span className="font-mono-metric font-bold text-[var(--text-primary)]">
                {retention?.policy.auditLogMonths ?? 24} months
              </span>
            </div>
          </div>
        </NeuCard>

        <NeuCard variant="raised" radius="lg" className="lg:col-span-7 p-6 space-y-3">
          <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Delete candidate data</h2>
          {deletedSuccess && (
            <div className="neu-inset-sm rounded-[14px] p-3 text-xs font-semibold text-[#0F6A4A] dark:text-[#34D399] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              {deletedSuccess}
            </div>
          )}
          {candidates.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] py-6 text-center">
              No ranked candidates available for erasure yet.
            </p>
          ) : (
            <div className="responsive-grid">
              {candidates.slice(0, 8).map((c) => (
                <div
                  key={c.id}
                  className="neu-raised-sm rounded-[14px] px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-xs font-semibold truncate text-[var(--text-primary)]">{c.name}</p>
                      {c.isSample && <SampleBadge />}
                    </div>
                    <p className="font-mono-metric text-[10px] text-[var(--text-secondary)] truncate">
                      {maskEmail(c.email, piiMasked)}
                    </p>
                  </div>
                  <button
                    onClick={() => setTarget(c)}
                    className="text-xs font-semibold text-[#B42318] dark:text-[#F87171] inline-flex items-center gap-1 shrink-0 cursor-pointer hover:underline"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Erase
                  </button>
                </div>
              ))}
            </div>
          )}
        </NeuCard>
      </div>

      {/* Filterable Audit Timeline */}
      <NeuCard variant="raised" radius="lg" className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display font-bold text-base text-[var(--text-primary)]">
            Audit timeline ({auditLog.length})
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'Decision', 'Pipeline', 'Privacy', 'Weights', 'Compliance'] as const).map(
              (c) => (
                <button
                  key={c}
                  onClick={() => setCat(c)}
                  className={`px-3 py-1.5 rounded-[12px] text-xs font-semibold cursor-pointer transition-colors ${
                    cat === c ? 'bg-[#F5C518] text-[#1B1F24]' : 'neu-inset-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {c === 'all' ? 'All' : c}
                </button>
              )
            )}
          </div>
        </div>

        {auditLog.length === 0 ? (
          <EmptyState
            title="No audit events yet"
            description="Every resume upload, pipeline run, human decision, and GDPR erasure is recorded here automatically."
          />
        ) : (
          <div className="relative pl-6 space-y-3.5 max-h-[460px] overflow-y-auto pr-2 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-[2px] before:bg-[var(--border)]">
            {auditLog.map((ev) => (
              <div key={ev.id} className="relative neu-inset-sm rounded-[16px] p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <span className="absolute -left-[22px] top-4 w-3 h-3 rounded-full bg-[#F5C518] ring-4 ring-[var(--surface)]" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-mono-metric text-[10px] text-[var(--text-secondary)]">
                    <span className="font-bold text-[var(--text-primary)]">{ev.actor}</span>
                    <span>·</span>
                    <span>{ev.category}</span>
                  </div>
                  <p className="text-sm font-semibold mt-0.5 text-[var(--text-primary)]">
                    {ev.action}: <span className="font-normal">{ev.target}</span>
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">{ev.detail}</p>
                </div>
                <span className="font-mono-metric text-[10px] text-[var(--text-secondary)] shrink-0">
                  {ev.timestamp}
                </span>
              </div>
            ))}
          </div>
        )}
      </NeuCard>

      {/* Delete confirm modal */}
      <ModalShell
        open={!!target}
        onClose={() => setTarget(null)}
        title="Confirm irreversible GDPR erasure"
        subtitle={
          target
            ? `Permanently delete ${target.name}'s resume, spans, rankings, and decisions from SQLite. This cannot be undone.`
            : undefined
        }
        maxWidth="max-w-md"
      >
        <div className="flex justify-end gap-3 pt-2">
          <NeuButton onClick={() => setTarget(null)}>Cancel</NeuButton>
          <NeuButton
            variant="danger"
            onClick={async () => {
              if (target) {
                const name = target.name;
                await onDeleteCandidate(target.id);
                setDeletedSuccess(`Permanently erased ${name} and logged GDPR event.`);
                setTarget(null);
              }
            }}
          >
            <Trash2 className="w-4 h-4" />
            Erase permanently
          </NeuButton>
        </div>
      </ModalShell>
    </div>
  );
};
