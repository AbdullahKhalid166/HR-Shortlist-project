import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  FileText,
  GripVertical,
  Play,
  Plus,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { DEFAULT_WEIGHTS } from '@/src/constants/ui';
import {
  uploadResumesWithProgress,
  useCreateRole,
  useDeleteResume,
  useExtractRequirements,
  useRoleResumes,
  useUpdateRole,
} from '@/src/api/client';
import { EASE_IO } from '@/src/theme/tokens';
import type { RequirementChip, ResumeRecord, Role, SubscoreKey } from '@/src/types/ats';
import { NeuButton, NeuCard, SampleBadge } from '@/src/components/ui/NeuPrimitives';

const SAMPLE_JD = `We are seeking a Staff ML Platform Engineer to lead our hybrid retrieval and evaluation stack serving 40M+ documents. You will own BM25 + dense vector recall fusion, cross-encoder reranking pipelines, and Kubernetes GPU autoscaling across multi-region clusters.\n\nMust-haves:\n- Distributed Python / Go backend architecture\n- Hybrid retrieval (BM25 + dense vector)\n- Production LLM evaluation & reranking\n- Kubernetes GPU autoscaling\n\nNice to have:\n- SOC 2 & PII redaction pipelines\n- Rust inference kernels`;

function formatBytes(bytes: number) {
  if (!bytes) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileExt(filename: string) {
  if (filename.toLowerCase().endsWith('.docx')) return 'DOCX';
  if (filename.toLowerCase().endsWith('.txt')) return 'TXT';
  return 'PDF';
}

export const NewJobView: React.FC<{
  defaultRole?: Role | null;
  onSelectRole?: (roleId: string) => void;
  onLaunchRun: (
    roleId: string,
    jobTitle: string,
    resumeCount: number,
    requirements: RequirementChip[],
    weights: Record<SubscoreKey, number>
  ) => void;
  onNotify?: (msg: string) => void;
}> = ({ defaultRole, onSelectRole, onLaunchRun, onNotify }) => {
  const [step, setStep] = useState(0);
  const [roleId, setRoleId] = useState<string>(defaultRole?.id ?? '');
  const [title, setTitle] = useState(defaultRole?.title ?? '');
  const [jdText, setJdText] = useState(defaultRole?.jdSummary ?? '');
  const [requirements, setRequirements] = useState<RequirementChip[]>(
    defaultRole?.requirements ?? []
  );
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [newReq, setNewReq] = useState('');
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});
  const [uploadingFiles, setUploadingFiles] = useState<
    { key: string; name: string; size: number; progress: number; status: 'Parsing' | 'Queued' | 'Failed'; error?: string }[]
  >([]);
  const [dragZoneActive, setDragZoneActive] = useState(false);
  const [bounceKey, setBounceKey] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [weights, setWeights] = useState<Record<SubscoreKey, number>>(
    defaultRole?.weights ?? DEFAULT_WEIGHTS
  );
  const fileRef = useRef<HTMLInputElement>(null);

  const createRole = useCreateRole();
  const updateRole = useUpdateRole();
  const extractReqs = useExtractRequirements();
  const deleteResume = useDeleteResume();
  const resumesQuery = useRoleResumes(roleId || undefined, Boolean(roleId));

  useEffect(() => {
    if (defaultRole && defaultRole.id !== roleId) {
      setRoleId(defaultRole.id);
      setTitle(defaultRole.title);
      setJdText(defaultRole.jdSummary);
      setRequirements(defaultRole.requirements);
      setWeights(defaultRole.weights ?? DEFAULT_WEIGHTS);
    }
  }, [defaultRole?.id]);

  const savedResumes: ResumeRecord[] = resumesQuery.data?.resumes ?? [];
  const totalResumesCount = savedResumes.filter((r) => r.parseStatus === 'parsed').length;
  const weightSum = weights.skills + weights.experience + weights.education + weights.domain;
  const estSeconds = Math.max(2, totalResumesCount * 0.9).toFixed(1);
  const estCost = `$${(totalResumesCount * 0.044).toFixed(2)}`;

  const ensureRoleExists = async (): Promise<string> => {
    if (roleId) return roleId;
    const roleTitle = title.trim() || 'Untitled Role';
    const res = await createRole.mutateAsync({
      title: roleTitle,
      jdText,
      weights,
      requirements,
    });
    setRoleId(res.role.id);
    onSelectRole?.(res.role.id);
    return res.role.id;
  };

  const handleUploadFiles = async (fileList: File[]) => {
    if (!fileList.length) return;
    setErrorMsg(null);
    try {
      const targetRoleId = await ensureRoleExists();
      const pendingItems = fileList.map((f, i) => ({
        key: `${f.name}-${Date.now()}-${i}`,
        name: f.name,
        size: f.size,
        progress: 5,
        status: 'Queued' as const,
      }));
      setUploadingFiles((prev) => [...pendingItems, ...prev]);
      setBounceKey((k) => k + 1);
      setStep(Math.max(step, 1));

      const res = await uploadResumesWithProgress(targetRoleId, fileList, (pct) => {
        setUploadingFiles((prev) =>
          prev.map((item) =>
            pendingItems.some((p) => p.key === item.key)
              ? { ...item, progress: pct, status: pct >= 99 ? 'Parsing' : 'Queued' }
              : item
          )
        );
        setUploadProgress((prev) => {
          const next = { ...prev };
          pendingItems.forEach((p) => (next[p.key] = pct));
          return next;
        });
      });

      const failed = res.resumes.filter((r) => r.parseStatus === 'failed');
      setUploadingFiles((prev) =>
        prev.filter((item) => !pendingItems.some((p) => p.key === item.key))
      );
      if (failed.length) {
        setErrorMsg(`${failed.length} file(s) failed to parse: ${failed[0].error || 'unsupported file'}.`);
      }
      await resumesQuery.refetch();
      onNotify?.(`Uploaded ${res.resumes.length - failed.length} resume(s)`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed.');
      setUploadingFiles((prev) =>
        prev.map((item) => ({ ...item, status: 'Failed' }))
      );
    }
  };

  const handleExtractRequirements = async () => {
    if (!jdText.trim()) return;
    setErrorMsg(null);
    try {
      const targetRoleId = await ensureRoleExists();
      const res = await extractReqs.mutateAsync({ roleId: targetRoleId, jdText });
      setRequirements(res.requirements);
      setStep(Math.max(step, 2));
      onNotify?.(`Extracted ${res.requirements.length} requirements`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to extract requirements.');
    }
  };

  const handleDeleteResume = async (resumeId: string) => {
    if (!roleId) return;
    try {
      await deleteResume.mutateAsync({ roleId, resumeId });
      onNotify?.('Resume deleted and logged');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete resume.');
    }
  };

  const handleRun = async () => {
    setErrorMsg(null);
    if (totalResumesCount === 0) {
      setErrorMsg('Upload at least one PDF, DOCX, or TXT resume before launching a run.');
      return;
    }
    try {
      let targetRoleId = roleId;
      if (!targetRoleId) {
        targetRoleId = await ensureRoleExists();
      } else {
        await updateRole.mutateAsync({
          id: targetRoleId,
          title: title.trim() || defaultRole?.title || 'Untitled Role',
          jdText,
          weights,
          requirements,
        });
      }
      onLaunchRun(targetRoleId, title.trim() || 'Untitled Role', totalResumesCount, requirements, weights);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not start agent run.');
    }
  };

  const moveChipToGroup = (chipId: string, group: 'must-have' | 'nice-to-have') => {
    setRequirements((prev) => prev.map((r) => (r.id === chipId ? { ...r, type: group } : r)));
  };

  const mustHaves = requirements.filter((r) => r.type === 'must-have');
  const niceToHaves = requirements.filter((r) => r.type === 'nice-to-have');

  const steps = ['Describe role', 'Upload resumes', 'Review requirements', 'Run'];

  return (
    <div className="space-y-6 pb-24">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono-metric text-xs text-[var(--text-secondary)] mb-1">
            New evaluation batch
          </p>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-[var(--text-primary)]">
            Upload job &{' '}
            <span className="font-serif-editorial text-[1.15em] font-normal">resumes</span>
          </h1>
        </div>
        <NeuButton
          size="sm"
          onClick={() => {
            setRoleId('');
            setTitle('');
            setJdText('');
            setRequirements([]);
            setWeights(DEFAULT_WEIGHTS);
            setStep(0);
          }}
        >
          <Plus className="w-3.5 h-3.5" />
          New blank role
        </NeuButton>
      </div>

      {/* Top Stepper */}
      <NeuCard variant="raised" radius="md" className="p-4 overflow-x-auto">
        <div className="min-w-max flex items-center justify-between gap-2">
          {steps.map((s, idx) => (
            <React.Fragment key={s}>
              <button
                onClick={() => setStep(idx)}
                className="flex items-center gap-2.5 cursor-pointer whitespace-nowrap"
              >
                <span
                  className={`w-7 h-7 rounded-[10px] flex items-center justify-center font-mono-metric text-xs font-bold ${
                    idx <= step
                      ? 'bg-[#F5C518] text-[#1B1F24]'
                      : 'neu-inset-sm text-[var(--text-secondary)]'
                  }`}
                >
                  {idx < step ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                </span>
                <span className="text-xs font-semibold text-[var(--text-primary)]">{s}</span>
              </button>
              {idx < steps.length - 1 && (
                <div className="flex-1 h-[2px] bg-[var(--track)]" />
              )}
            </React.Fragment>
          ))}
        </div>
      </NeuCard>

      {errorMsg && (
        <div className="neu-inset rounded-[16px] px-4 py-3 text-xs font-semibold text-[#B42318] dark:text-[#F87171]">
          {errorMsg}
        </div>
      )}

      {/* Two-Column Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: JD editor */}
        <NeuCard variant="raised" radius="lg" className="lg:col-span-6 p-6 space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="nj-title" className="block font-mono-metric text-[11px] text-[var(--text-secondary)]">
                Role title
              </label>
              {defaultRole?.isSample && roleId === defaultRole.id && <SampleBadge />}
            </div>
            <input
              id="nj-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Staff ML Platform Engineer"
              className="w-full neu-inset-sm rounded-[15px] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-[#F5C518]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="nj-jd" className="font-mono-metric text-[11px] text-[var(--text-secondary)]">
                Job description ({jdText.length} chars)
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setJdText(SAMPLE_JD);
                    setStep(Math.max(step, 1));
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Paste template
                </button>
                <button
                  type="button"
                  onClick={handleExtractRequirements}
                  disabled={extractReqs.isPending || !jdText.trim()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#8A5A00] dark:text-[#F5C518] cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {extractReqs.isPending ? 'Extracting...' : 'Extract requirements'}
                </button>
              </div>
            </div>
            <textarea
              id="nj-jd"
              rows={9}
              value={jdText}
              onChange={(e) => setJdText(e.target.value)}
              placeholder="Paste the job description with must-have and nice-to-have criteria..."
              className="w-full neu-inset rounded-[20px] p-4 text-sm leading-relaxed text-[var(--text-primary)] bg-transparent outline-none resize-y focus-visible:ring-2 focus-visible:ring-[#F5C518]"
            />
          </div>
        </NeuCard>

        {/* Right: Drag-Drop Zone + File list with real upload progress */}
        <div className="lg:col-span-6 space-y-5">
          <motion.div
            key={bounceKey}
            animate={{ scale: bounceKey > 0 ? [0.96, 1.03, 0.99, 1] : 1 }}
            transition={{ duration: 0.44, ease: EASE_IO }}
          >
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragZoneActive(true);
              }}
              onDragLeave={() => setDragZoneActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragZoneActive(false);
                const dropped = Array.from(e.dataTransfer.files);
                handleUploadFiles(dropped);
              }}
              className={`rounded-[26px] p-7 text-center border-2 border-dashed transition-all ${
                dragZoneActive ? 'neu-inset-deep border-[#F5C518]' : 'neu-inset border-[var(--border)]'
              }`}
            >
              <input
                ref={fileRef}
                type="file"
                multiple
                className="hidden"
                accept=".pdf,.docx,.txt"
                onChange={(e) => {
                  const chosen = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  handleUploadFiles(chosen);
                }}
              />
              <div className="w-12 h-12 rounded-[16px] neu-raised-sm mx-auto flex items-center justify-center mb-3 text-[var(--text-primary)]">
                <Upload className="w-5 h-5" />
              </div>
              <p className="font-display font-bold text-sm text-[var(--text-primary)]">Drag & drop resumes</p>
              <p className="text-xs text-[var(--text-secondary)] mt-1">PDF, DOCX, or TXT · Real server-side span extraction</p>
              <div className="flex flex-wrap justify-center gap-2.5 mt-4">
                <NeuButton size="sm" onClick={() => fileRef.current?.click()}>Browse files</NeuButton>
              </div>
            </div>
          </motion.div>

          <NeuCard variant="raised" radius="md" className="p-5 space-y-3">
            <p className="font-mono-metric text-[11px] text-[var(--text-secondary)]">
              Uploaded files ({savedResumes.length + uploadingFiles.length})
            </p>

            {uploadingFiles.map((u) => (
              <div key={u.key} className="neu-inset-sm rounded-[14px] p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-[10px] neu-silver-well flex items-center justify-center shrink-0">
                      <FileText className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-mono-metric text-xs font-semibold truncate text-[var(--text-primary)]">{u.name}</p>
                      <p className="text-[10px] text-[var(--text-secondary)]">
                        {fileExt(u.name)} · {formatBytes(u.size)} · {u.status}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono-metric text-[10px] text-[var(--text-secondary)]">
                    {uploadProgress[u.key] ?? u.progress}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--track)] overflow-hidden">
                  <div className="h-full bg-[#F5C518] rounded-full transition-all" style={{ width: `${uploadProgress[u.key] ?? u.progress}%` }} />
                </div>
              </div>
            ))}

            {savedResumes.length === 0 && uploadingFiles.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)] py-3 text-center">
                No resumes uploaded for this role yet. Drop PDF, DOCX, or TXT files above.
              </p>
            ) : (
              savedResumes.map((f) => (
                <div key={f.id} className="neu-inset-sm rounded-[14px] p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-[10px] neu-silver-well flex items-center justify-center shrink-0">
                        <FileText className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="font-mono-metric text-xs font-semibold truncate text-[var(--text-primary)]">{f.filename}</p>
                          {f.isSample && <SampleBadge />}
                        </div>
                        <p className="text-[10px] text-[var(--text-secondary)] capitalize">
                          {fileExt(f.filename)} · {formatBytes(f.size)} · {f.parseStatus} · {f.confidence}% conf
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => handleDeleteResume(f.id)}
                      aria-label={`Remove ${f.filename}`}
                      className="text-[var(--text-secondary)] hover:text-[#F87171] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--track)] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${f.parseStatus === 'failed' ? 'bg-[#B42318]' : 'bg-[#F5C518]'}`}
                      style={{ width: f.parseStatus === 'parsed' ? '100%' : f.parseStatus === 'failed' ? '100%' : '50%' }}
                    />
                  </div>
                </div>
              ))
            )}
          </NeuCard>
        </div>
      </div>

      {/* Draggable Requirements Chips + Weights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <NeuCard variant="raised" radius="lg" className="lg:col-span-7 p-6 space-y-4">
          <div className="flex flex-wrap justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Extracted requirements</h2>
              <p className="text-xs text-[var(--text-secondary)]">Drag chips between buckets or click to move.</p>
            </div>
            <div className="flex gap-2">
              <input
                value={newReq}
                onChange={(e) => setNewReq(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newReq.trim()) {
                    setRequirements((p) => [...p, { id: `r-${Date.now()}`, label: newReq.trim(), type: 'must-have' }]);
                    setNewReq('');
                  }
                }}
                placeholder="Add skill..."
                className="neu-inset-sm rounded-[12px] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] bg-transparent outline-none w-36"
              />
              <NeuButton
                size="sm"
                onClick={() => {
                  if (newReq.trim()) {
                    setRequirements((p) => [...p, { id: `r-${Date.now()}`, label: newReq.trim(), type: 'must-have' }]);
                    setNewReq('');
                  }
                }}
              >
                <Plus className="w-3.5 h-3.5" />
              </NeuButton>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => draggingId && moveChipToGroup(draggingId, 'must-have')}
              className="neu-inset rounded-[18px] p-4 space-y-2.5 min-h-[120px]"
            >
              <p className="font-mono-metric text-[10px] font-bold text-[#8A5A00] dark:text-[#F5C518]">
                MUST-HAVE ({mustHaves.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {mustHaves.map((c) => (
                  <div
                    key={c.id}
                    draggable
                    onDragStart={() => setDraggingId(c.id)}
                    onDragEnd={() => setDraggingId(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[12px] border border-[#F5C518] bg-[#F5C518]/18 text-xs font-semibold text-[var(--text-primary)] cursor-grab active:cursor-grabbing"
                  >
                    <GripVertical className="w-3 h-3 opacity-60" />
                    <button
                      onClick={() => moveChipToGroup(c.id, 'nice-to-have')}
                      className="cursor-pointer"
                    >
                      {c.label}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => draggingId && moveChipToGroup(draggingId, 'nice-to-have')}
              className="neu-inset rounded-[18px] p-4 space-y-2.5 min-h-[120px]"
            >
              <p className="font-mono-metric text-[10px] font-bold text-[var(--text-secondary)]">
                NICE-TO-HAVE ({niceToHaves.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {niceToHaves.map((c) => (
                  <div
                    key={c.id}
                    draggable
                    onDragStart={() => setDraggingId(c.id)}
                    onDragEnd={() => setDraggingId(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[12px] border border-[var(--border)] neu-raised-sm text-xs font-semibold text-[var(--text-primary)] cursor-grab active:cursor-grabbing"
                  >
                    <GripVertical className="w-3 h-3 opacity-60" />
                    <button
                      onClick={() => moveChipToGroup(c.id, 'must-have')}
                      className="cursor-pointer"
                    >
                      {c.label}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </NeuCard>

        {/* Weights sliders totaling 100% */}
        <NeuCard variant="raised" radius="lg" className="lg:col-span-5 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Scoring weights</h2>
            <span
              className={`font-mono-metric text-xs font-bold ${
                weightSum === 100 ? 'text-[#0F6A4A] dark:text-[#34D399]' : 'text-[#B42318] dark:text-[#F87171]'
              }`}
            >
              Total: {weightSum}%
            </span>
          </div>
          {(['skills', 'experience', 'education', 'domain'] as SubscoreKey[]).map((key) => (
            <label key={key} className="block space-y-1">
              <div className="flex justify-between font-mono-metric text-xs">
                <span className="capitalize text-[var(--text-secondary)]">{key}</span>
                <span className="font-semibold text-[var(--text-primary)]">{weights[key]}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={60}
                value={weights[key]}
                onChange={(e) => setWeights({ ...weights, [key]: Number(e.target.value) })}
                className="neu-range"
              />
            </label>
          ))}
        </NeuCard>
      </div>

      {/* Sticky Glass Action Bar */}
      <div className="sticky bottom-20 lg:bottom-4 z-30">
        <div className="glass-strong rounded-[22px] px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="font-mono-metric text-xs text-[var(--text-secondary)]">
            Est. time: <strong className="text-[var(--text-primary)]">~{estSeconds}s</strong>
            {' · '}
            Est. cost: <strong className="text-[var(--text-primary)]">{estCost}</strong>
            {' · '}
            {totalResumesCount} parsed resume{totalResumesCount === 1 ? '' : 's'}
          </div>
          <NeuButton
            variant="primary"
            size="lg"
            onClick={handleRun}
            disabled={createRole.isPending || updateRole.isPending}
          >
            <Play className="w-4 h-4 fill-current" />
            Run agents
          </NeuButton>
        </div>
      </div>
    </div>
  );
};
