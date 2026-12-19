import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ActivityPoint,
  AppSettingsDTO,
  AuditEntry,
  AuthUser,
  Candidate,
  CheckpointRecord,
  DashboardSummary,
  EvalPoolResponse,
  EvalSummary,
  FairnessSlice,
  ModelEntry,
  NotificationItem,
  PipelineStageId,
  RankingExplanation,
  RecentRun,
  RequirementChip,
  ResumeRecord,
  RetentionInfo,
  Role,
  RunDetail,
  SubscoreKey,
} from '@/src/types/ats';

const API_BASE = '/api/v1';

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'shortlist');
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    let code = 'REQUEST_FAILED';
    let message = `Request failed (${res.status})`;
    try {
      const payload = await res.json();
      if (payload?.error?.code) code = payload.error.code;
      if (payload?.error?.message) message = payload.error.message;
    } catch {
      // non-JSON error
    }
    throw new ApiError(res.status, code, message);
  }

  return res.json() as Promise<T>;
}

export function uploadResumesWithProgress(
  roleId: string,
  files: File[],
  onProgress: (percent: number) => void
): Promise<{ resumes: ResumeRecord[] }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/roles/${encodeURIComponent(roleId)}/resumes`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'shortlist');

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(100);
          resolve(data);
        } else {
          reject(
            new ApiError(
              xhr.status,
              data?.error?.code || 'UPLOAD_FAILED',
              data?.error?.message || 'Upload failed.'
            )
          );
        }
      } catch {
        reject(new ApiError(xhr.status, 'UPLOAD_FAILED', 'Invalid server response during upload.'));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError(0, 'NETWORK_ERROR', 'Network error while uploading resumes.'));
    };

    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    xhr.send(form);
  });
}

export interface RunStreamEvent {
  type: 'snapshot' | 'stage' | 'trace' | 'paused' | 'done' | 'error';
  runId?: string;
  status?: 'running' | 'completed' | 'failed';
  stage?: PipelineStageId;
  iteration?: number;
  elapsedMs?: number;
  cost?: number;
  paused?: boolean;
  message?: string;
  trace?: {
    id: string;
    timestamp: string;
    stage: PipelineStageId;
    agent: string;
    toolCall: string;
    modelId: string;
    message: string;
    metric?: string;
    detailPayload: string;
    tone: 'neutral' | 'accent' | 'warning' | 'success';
  };
}

export function subscribeRunEvents(
  runId: string,
  onEvent: (evt: RunStreamEvent) => void,
  onError?: () => void
): () => void {
  const es = new EventSource(`${API_BASE}/runs/${encodeURIComponent(runId)}/events`, {
    withCredentials: true,
  });

  es.onmessage = (e) => {
    try {
      const payload = JSON.parse(e.data) as RunStreamEvent;
      onEvent(payload);
    } catch {
      // ignore malformed keepalive
    }
  };

  es.onerror = () => {
    onError?.();
  };

  return () => es.close();
}

// ==================== QUERY KEYS ====================
export const qk = {
  me: ['auth', 'me'] as const,
  roles: ['roles'] as const,
  resumes: (roleId: string) => ['roles', roleId, 'resumes'] as const,
  candidates: (roleId?: string) => ['candidates', roleId ?? 'all'] as const,
  runRankings: (runId: string, params: string) => ['runs', runId, 'rankings', params] as const,
  explanation: (rankingId: string) => ['rankings', rankingId, 'explanation'] as const,
  runs: (roleId?: string) => ['runs', roleId ?? 'all'] as const,
  run: (runId: string) => ['runs', 'detail', runId] as const,
  checkpoints: (runId: string) => ['runs', runId, 'checkpoints'] as const,
  models: ['models'] as const,
  modelCard: (id: string) => ['models', id, 'card'] as const,
  audit: (category: string) => ['audit', category] as const,
  fairness: ['fairness', 'slices'] as const,
  retention: ['privacy', 'retention'] as const,
  dashboardSummary: ['dashboard', 'summary'] as const,
  dashboardActivity: (days: number) => ['dashboard', 'activity', days] as const,
  notifications: ['notifications'] as const,
  evalSummary: ['eval', 'summary'] as const,
  evalPool: (roleId?: string) => ['eval', 'pool', roleId ?? 'default'] as const,
  settings: ['settings'] as const,
};

// ==================== AUTH HOOKS ====================
export function useMe() {
  return useQuery({
    queryKey: qk.me,
    queryFn: () => apiFetch<{ user: AuthUser; geminiEnabled: boolean }>('/auth/me'),
    retry: false,
    staleTime: 60_000,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; password: string }) =>
      apiFetch<{ user: AuthUser; geminiEnabled: boolean }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: (data) => {
      qc.setQueryData(qk.me, data);
      qc.invalidateQueries({ queryKey: qk.roles });
      qc.invalidateQueries({ queryKey: qk.dashboardSummary });
      qc.invalidateQueries({ queryKey: qk.notifications });
      qc.invalidateQueries({ queryKey: qk.candidates() });
      qc.invalidateQueries({ queryKey: qk.runs() });
    },
  });
}

export function useRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; email: string; password: string; title?: string }) =>
      apiFetch<{ user: AuthUser; geminiEnabled: boolean }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: (data) => {
      qc.setQueryData(qk.me, data);
      qc.invalidateQueries({ queryKey: qk.roles });
      qc.invalidateQueries({ queryKey: qk.dashboardSummary });
      qc.invalidateQueries({ queryKey: qk.notifications });
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      qc.setQueryData(qk.me, null);
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
    },
  });
}

// ==================== ROLES HOOKS ====================
export function useRoles(enabled = true) {
  return useQuery({
    queryKey: qk.roles,
    queryFn: () => apiFetch<{ roles: Role[] }>('/roles'),
    enabled,
  });
}

export function useCreateRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      title: string;
      department?: string;
      location?: string;
      jdText?: string;
      weights?: Record<SubscoreKey, number>;
      requirements?: Partial<RequirementChip>[];
    }) =>
      apiFetch<{ role: Role }>('/roles', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.roles });
      qc.invalidateQueries({ queryKey: qk.dashboardSummary });
      qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

export function useUpdateRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...body
    }: {
      id: string;
      title?: string;
      department?: string;
      location?: string;
      jdText?: string;
      weights?: Record<SubscoreKey, number>;
      requirements?: Partial<RequirementChip>[];
    }) =>
      apiFetch<{ role: Role }>(`/roles/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.roles });
    },
  });
}

export function useDeleteRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: boolean; id: string }>(`/roles/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.roles });
      qc.invalidateQueries({ queryKey: ['candidates'] });
      qc.invalidateQueries({ queryKey: ['runs'] });
      qc.invalidateQueries({ queryKey: qk.dashboardSummary });
      qc.invalidateQueries({ queryKey: ['dashboard', 'activity'] });
      qc.invalidateQueries({ queryKey: ['audit'] });
      qc.invalidateQueries({ queryKey: qk.fairness });
      qc.invalidateQueries({ queryKey: qk.retention });
    },
  });
}

export function useExtractRequirements() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ roleId, jdText }: { roleId: string; jdText: string }) =>
      apiFetch<{ requirements: RequirementChip[] }>(
        `/roles/${encodeURIComponent(roleId)}/extract-requirements`,
        {
          method: 'POST',
          body: JSON.stringify({ jdText }),
        }
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.roles });
    },
  });
}

// ==================== RESUMES HOOKS ====================
export function useRoleResumes(roleId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: qk.resumes(roleId ?? ''),
    queryFn: () => apiFetch<{ resumes: ResumeRecord[] }>(`/roles/${encodeURIComponent(roleId!)}/resumes`),
    enabled: Boolean(roleId) && enabled,
  });
}

export function useDeleteResume() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ roleId, resumeId }: { roleId: string; resumeId: string }) =>
      apiFetch<{ ok: boolean; id: string }>(
        `/roles/${encodeURIComponent(roleId)}/resumes/${encodeURIComponent(resumeId)}`,
        { method: 'DELETE' }
      ),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: qk.resumes(vars.roleId) });
      qc.invalidateQueries({ queryKey: qk.roles });
      qc.invalidateQueries({ queryKey: ['candidates'] });
      qc.invalidateQueries({ queryKey: qk.dashboardSummary });
      qc.invalidateQueries({ queryKey: ['audit'] });
      qc.invalidateQueries({ queryKey: qk.retention });
    },
  });
}

// ==================== CANDIDATES & EXPLANATIONS ====================
export function useCandidates(roleId?: string, enabled = true) {
  return useQuery({
    queryKey: qk.candidates(roleId),
    queryFn: () =>
      apiFetch<{ candidates: Candidate[] }>(
        roleId ? `/candidates?roleId=${encodeURIComponent(roleId)}` : '/candidates'
      ),
    enabled,
  });
}

export function useRankingExplanation(rankingId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: qk.explanation(rankingId ?? ''),
    queryFn: () =>
      apiFetch<{ explanation: RankingExplanation }>(
        `/rankings/${encodeURIComponent(rankingId!)}/explanation`
      ),
    enabled: Boolean(rankingId) && enabled,
  });
}

// ==================== RUNS HOOKS ====================
export function useRuns(roleId?: string, enabled = true) {
  return useQuery({
    queryKey: qk.runs(roleId),
    queryFn: () =>
      apiFetch<{ runs: RecentRun[] }>(roleId ? `/runs?roleId=${encodeURIComponent(roleId)}` : '/runs'),
    enabled,
  });
}

export function useRun(runId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: qk.run(runId ?? ''),
    queryFn: () => apiFetch<{ run: RunDetail }>(`/runs/${encodeURIComponent(runId!)}`),
    enabled: Boolean(runId) && enabled,
  });
}

export function useLaunchRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      roleId,
      weights,
    }: {
      roleId: string;
      weights?: Record<SubscoreKey, number>;
    }) =>
      apiFetch<{ run_id: string; roleId: string; status: string }>(
        `/roles/${encodeURIComponent(roleId)}/runs`,
        {
          method: 'POST',
          body: JSON.stringify({ weights }),
        }
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['runs'] });
      qc.invalidateQueries({ queryKey: qk.dashboardSummary });
      qc.invalidateQueries({ queryKey: qk.roles });
    },
  });
}

export function usePauseRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (runId: string) =>
      apiFetch<{ paused: boolean }>(`/runs/${encodeURIComponent(runId)}/pause`, {
        method: 'POST',
      }),
    onSuccess: (_d, runId) => {
      qc.invalidateQueries({ queryKey: qk.run(runId) });
    },
  });
}

export function useRetryRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ runId, stage }: { runId: string; stage?: PipelineStageId }) =>
      apiFetch<{ ok: boolean; runId: string; stage: PipelineStageId }>(
        `/runs/${encodeURIComponent(runId)}/retry-step`,
        {
          method: 'POST',
          body: JSON.stringify({ stage }),
        }
      ),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: qk.run(vars.runId) });
      qc.invalidateQueries({ queryKey: ['runs'] });
    },
  });
}

export function useRunCheckpoints(runId: string | undefined, enabled = false) {
  return useQuery({
    queryKey: qk.checkpoints(runId ?? ''),
    queryFn: () =>
      apiFetch<{ checkpoints: CheckpointRecord[] }>(
        `/runs/${encodeURIComponent(runId!)}/checkpoints`
      ),
    enabled: Boolean(runId) && enabled,
  });
}

// ==================== DECISIONS & ERASURE ====================
export function useSignDecision() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      candidateId,
      action,
      reason,
    }: {
      candidateId: string;
      action: 'approve' | 'hold' | 'reject';
      reason: string;
    }) =>
      apiFetch<{ decision: { id: string; candidateId: string; action: string; signerName: string; reason: string; signedAt: string } }>(
        `/candidates/${encodeURIComponent(candidateId)}/decision`,
        {
          method: 'POST',
          body: JSON.stringify({ action, reason }),
        }
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['candidates'] });
      qc.invalidateQueries({ queryKey: qk.roles });
      qc.invalidateQueries({ queryKey: qk.dashboardSummary });
      qc.invalidateQueries({ queryKey: ['audit'] });
      qc.invalidateQueries({ queryKey: qk.fairness });
    },
  });
}

export function useUndoDecision() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (candidateId: string) =>
      apiFetch<{ ok: boolean; undone: boolean }>(
        `/candidates/${encodeURIComponent(candidateId)}/decision`,
        { method: 'DELETE' }
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['candidates'] });
      qc.invalidateQueries({ queryKey: qk.roles });
      qc.invalidateQueries({ queryKey: qk.dashboardSummary });
      qc.invalidateQueries({ queryKey: ['audit'] });
      qc.invalidateQueries({ queryKey: qk.fairness });
    },
  });
}

export function useBulkDecision() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { ids: string[]; action: 'approve' | 'hold' | 'reject'; reason?: string }) =>
      apiFetch<{ ok: boolean; count: number }>('/candidates/bulk-decision', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['candidates'] });
      qc.invalidateQueries({ queryKey: qk.roles });
      qc.invalidateQueries({ queryKey: qk.dashboardSummary });
      qc.invalidateQueries({ queryKey: ['audit'] });
      qc.invalidateQueries({ queryKey: qk.fairness });
    },
  });
}

export function useEraseCandidate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (candidateId: string) =>
      apiFetch<{ ok: boolean; id: string; name: string }>(
        `/candidates/${encodeURIComponent(candidateId)}/data`,
        { method: 'DELETE' }
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['candidates'] });
      qc.invalidateQueries({ queryKey: qk.roles });
      qc.invalidateQueries({ queryKey: ['runs'] });
      qc.invalidateQueries({ queryKey: qk.dashboardSummary });
      qc.invalidateQueries({ queryKey: ['dashboard', 'activity'] });
      qc.invalidateQueries({ queryKey: ['audit'] });
      qc.invalidateQueries({ queryKey: qk.fairness });
      qc.invalidateQueries({ queryKey: qk.retention });
    },
  });
}

// ==================== MODELS ====================
export function useModels(enabled = true) {
  return useQuery({
    queryKey: qk.models,
    queryFn: () =>
      apiFetch<{
        models: ModelEntry[];
        geminiEnabled: boolean;
        freeMode?: boolean;
        embeddingCacheEntries?: number;
        latestEval?: { id: string; mode: string; index_version: string; created_at: string } | null;
      }>('/models'),
    enabled,
  });
}

export function useAppSettings(enabled = true) {
  return useQuery({
    queryKey: qk.settings,
    queryFn: () => apiFetch<AppSettingsDTO>('/settings'),
    enabled,
  });
}

export function useUpdateAppSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { freeMode: boolean }) =>
      apiFetch<AppSettingsDTO>('/settings', {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    onSuccess: (data) => {
      qc.setQueryData(qk.settings, data);
      qc.invalidateQueries({ queryKey: qk.models });
      qc.invalidateQueries({ queryKey: qk.me });
      qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

export function useModelCard(id: string | undefined, enabled = false) {
  return useQuery({
    queryKey: qk.modelCard(id ?? ''),
    queryFn: () => apiFetch<{ id: string; isFallback: boolean; card: Record<string, unknown> }>(`/models/${encodeURIComponent(id!)}/card`),
    enabled: Boolean(id) && enabled,
  });
}

// ==================== EVALUATION HARNESS ====================
export function useEvalSummary(enabled = true) {
  return useQuery({
    queryKey: qk.evalSummary,
    queryFn: () =>
      apiFetch<{
        latest: EvalSummary | null;
        reportMd?: string;
        history: { id: string; created_at: string; mode: string; index_version: string }[];
        hasEvalSet: boolean;
      }>('/eval/summary'),
    enabled,
  });
}

export function useEvalPool(roleId?: string, enabled = true) {
  return useQuery({
    queryKey: qk.evalPool(roleId),
    queryFn: () =>
      apiFetch<EvalPoolResponse>(
        roleId ? `/eval/pool?roleId=${encodeURIComponent(roleId)}` : '/eval/pool'
      ),
    enabled,
  });
}

export function useSaveQrel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      roleId: string;
      candidateId: string;
      labeler: 'A' | 'B';
      relevance: 0 | 1 | 2;
      note?: string;
    }) =>
      apiFetch<{ ok: boolean; kappa: { kappa: number; agreementPct: number; overlapCount: number } }>(
        '/eval/qrels',
        {
          method: 'POST',
          body: JSON.stringify(body),
        }
      ),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: qk.evalPool(vars.roleId) });
      qc.invalidateQueries({ queryKey: qk.evalSummary });
    },
  });
}

export function useRunEval() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body?: { forceFallback?: boolean }) =>
      apiFetch<{ summary: EvalSummary }>('/eval/run', {
        method: 'POST',
        body: JSON.stringify(body ?? {}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.evalSummary });
      qc.invalidateQueries({ queryKey: qk.models });
    },
  });
}

// ==================== AUDIT, FAIRNESS, RETENTION ====================
export function useAuditLog(category = 'all', enabled = true) {
  return useQuery({
    queryKey: qk.audit(category),
    queryFn: () =>
      apiFetch<{ auditLog: AuditEntry[] }>(`/audit?category=${encodeURIComponent(category)}`),
    enabled,
  });
}

export function useFairnessSlices(enabled = true) {
  return useQuery({
    queryKey: qk.fairness,
    queryFn: () => apiFetch<{ slices: FairnessSlice[] }>('/fairness/slices'),
    enabled,
  });
}

export function useRetentionPolicy(enabled = true) {
  return useQuery({
    queryKey: qk.retention,
    queryFn: () => apiFetch<RetentionInfo>('/privacy/retention'),
    enabled,
  });
}

// ==================== DASHBOARD & NOTIFICATIONS ====================
export function useDashboardSummary(enabled = true) {
  return useQuery({
    queryKey: qk.dashboardSummary,
    queryFn: () => apiFetch<{ summary: DashboardSummary }>('/dashboard/summary'),
    enabled,
  });
}

export function useDashboardActivity(days = 7, enabled = true) {
  return useQuery({
    queryKey: qk.dashboardActivity(days),
    queryFn: () => apiFetch<{ activity: ActivityPoint[] }>(`/dashboard/activity?days=${days}`),
    enabled,
  });
}

export function useNotifications(enabled = true) {
  return useQuery({
    queryKey: qk.notifications,
    queryFn: () => apiFetch<{ notifications: NotificationItem[] }>('/notifications'),
    enabled,
  });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<{ ok: boolean }>('/notifications/mark-all-read', { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.notifications });
    },
  });
}
