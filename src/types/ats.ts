export type AppPage =
  | 'landing'
  | 'dashboard'
  | 'new-job'
  | 'agent-run'
  | 'shortlist'
  | 'models'
  | 'evaluation'
  | 'audit'
  | 'auth'
  | 'settings'
  | 'not-found';

export type RetrievalSource = 'BM25' | 'Dense' | 'Rerank';

export type CandidateDecision = 'pending' | 'approved' | 'rejected' | 'hold';

export type SubscoreKey = 'skills' | 'experience' | 'education' | 'domain';

export type ModelTier = 'tier-1-gemini-free' | 'tier-2-local-onnx' | 'tier-3-fallback';

export interface RequirementChip {
  id: string;
  label: string;
  type: 'must-have' | 'nice-to-have';
  confidence?: number;
  sourceSpan?: string;
  lineNo?: number;
}

export interface RoleFunnelStage {
  label: string;
  count: number;
}

export interface Role {
  id: string;
  title: string;
  department: string;
  location: string;
  resumesCount: number;
  shortlistedCount: number;
  pendingReviewCount: number;
  lastRunAt: string;
  status: 'Active' | 'In Review' | 'Completed';
  owner: string;
  reviewers: { name: string; initials: string; avatarUrl?: string }[];
  funnel: RoleFunnelStage[];
  jdSummary: string;
  weights?: Record<SubscoreKey, number>;
  isSample?: boolean;
  isSynthetic?: boolean;
  isEval?: boolean;
  latestRunId?: string | null;
  requirements: RequirementChip[];
}

export interface EvidenceSpan {
  id: string;
  criterion: SubscoreKey;
  label: string;
  quote: string;
  sectionTitle: string;
  confidence: number;
  matchedRequirement: string;
  modelId: string;
}

export interface ResumeSection {
  title: string;
  subtitle?: string;
  period?: string;
  paragraphs: string[];
}

export interface Candidate {
  id: string;
  rankingId?: string;
  runId?: string;
  resumeId?: string;
  roleId: string;
  rank: number;
  name: string;
  initials: string;
  avatarUrl?: string;
  currentRole: string;
  location: string;
  yearsExp: number;
  email: string;
  score: number;
  subscores: Record<SubscoreKey, number>;
  mustHaveGaps: string[];
  sources: RetrievalSource[];
  bm25Rank?: number;
  denseRank?: number;
  rerankScore?: number;
  decision: CandidateDecision;
  decisionNote?: string;
  signedBy?: string;
  signedAt?: string;
  summary: string;
  isSample?: boolean;
  isSynthetic?: boolean;
  evidenceSpans: EvidenceSpan[];
  modelsUsed: string[];
  resumeSections: ResumeSection[];
  highlights: string[];
}

export type PipelineStageId =
  | 'plan'
  | 'extract'
  | 'retrieve'
  | 'rerank'
  | 'critic'
  | 'compliance'
  | 'human';

export interface PipelineStage {
  id: PipelineStageId;
  order: number;
  label: string;
  agentName: string;
  shortDesc: string;
  detail: string;
  durationLabel: string;
  modelId: string;
  checkpoint?: boolean;
  outputs: string[];
}

export interface AgentTraceEvent {
  id: string;
  timestamp: string;
  stage: PipelineStageId;
  agent: string;
  toolCall: string;
  modelId: string;
  tier?: ModelTier;
  message: string;
  metric?: string;
  detailPayload: string;
  tone: 'neutral' | 'accent' | 'warning' | 'success';
}

export interface RecentRun {
  id: string;
  roleId: string;
  roleTitle: string;
  timestamp: string;
  resumesProcessed: number;
  shortlisted: number;
  duration: string;
  models: string[];
  status: 'running' | 'completed' | 'failed' | 'Ready for review' | 'Signed off' | 'Flagged gap';
  state?: PipelineStageId;
  iterationCount?: number;
  paused?: boolean;
  durationMs?: number;
  cost?: number;
  startedAt?: string;
  finishedAt?: string | null;
}

export interface ModelEntry {
  id: string;
  task: string;
  version: string;
  provider: string;
  tier?: ModelTier;
  configuredTier?: ModelTier;
  tiersUsed?: Record<string, number>;
  latencyMs: number;
  measured?: boolean;
  callCount?: number;
  fallbackRatePct?: number;
  droppedClaims?: number;
  costPer1k: string;
  costNumeric: number;
  status: 'Production' | 'Shadow' | 'Evaluating' | 'Fallback';
  contextWindow: string;
  accuracyMetric: string;
  benchmarkLabel: string;
  license: string;
  trainingData: string;
  owner: string;
  fallbackId?: string;
  isFallback?: boolean;
  description: string;
  safetyNotes: string[];
  limitations: string[];
  benchmarks: { label: string; score: number; baseline: number }[];
  evalSummary?: {
    evalRunId: string;
    mode: string;
    ndcgAt10: number;
    recallAt50: number;
    mrr: number;
    gainVsBm25Pct: number;
    pValue: number;
    evaluatedAt: string;
  } | null;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  target: string;
  category: 'Decision' | 'Pipeline' | 'Privacy' | 'Weights' | 'Compliance';
  detail: string;
  roleTitle: string;
}

export interface FairnessSlice {
  dimension: string;
  group: string;
  passRate: number;
  baselineParity: number;
  sampleSize: number;
  flagged?: boolean;
}

export interface InjectionTestResult {
  id: string;
  vector: string;
  payloadSummary: string;
  status: 'Blocked' | 'Flagged' | 'Pass';
  defense: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  time: string;
  unread: boolean;
  targetPage: AppPage;
}

// ==================== API DTOs ====================
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  title: string;
  role: string;
  initials: string;
  avatar_url: string | null;
}

export interface ResumeRecord {
  id: string;
  roleId: string;
  filename: string;
  mime: string;
  size: number;
  parseStatus: 'queued' | 'parsing' | 'parsed' | 'failed';
  confidence: number;
  pages: number;
  isSample?: boolean;
  isSynthetic?: boolean;
  createdAt?: string;
  error?: string;
}

export interface RunDetail {
  id: string;
  roleId: string;
  roleTitle: string;
  status: 'running' | 'completed' | 'failed';
  state: PipelineStageId;
  iterationCount: number;
  paused: boolean;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number;
  cost: number;
  weights: Record<SubscoreKey, number>;
  errorMessage: string | null;
  traces: AgentTraceEvent[];
}

export interface CheckpointRecord {
  id: string;
  runId: string;
  stage: PipelineStageId;
  iteration: number;
  snapshot: Record<string, unknown>;
  ts: string;
}

export interface RankingExplanation {
  rankingId: string;
  candidateId: string;
  score: number;
  subscores: Record<SubscoreKey, number>;
  weights: Record<SubscoreKey, number>;
  evidenceSpans: EvidenceSpan[];
  gaps: string[];
  modelsUsed: string[];
  bm25Rank: number;
  denseRank: number;
  rerankScore: number;
  resumeSections: ResumeSection[];
}

export interface DashboardSummary {
  rolesCount: number;
  resumesCount: number;
  runsCount: number;
  pendingReviews: number;
  approvedCount: number;
  precisionPct: number | null;
  hasData: boolean;
  hasRuns: boolean;
  activeRun: {
    id: string;
    roleId: string;
    roleTitle: string;
    status: string;
    state: PipelineStageId;
    iterationCount: number;
    durationMs: number;
    cost: number;
  } | null;
  complianceStatus: string;
}

export interface ActivityPoint {
  day: string;
  screened: number;
  shortlisted: number;
}

export interface RetentionInfo {
  policy: {
    rawResumesDays: number;
    embeddingsPolicy: string;
    auditLogMonths: number;
    erasureSlaSeconds: number;
  };
  counts: {
    resumes: number;
    spans: number;
    auditRows: number;
  };
}

// ==================== EVALUATION HARNESS DTOs ====================
export interface EvalMetricCI {
  mean: number;
  low: number;
  high: number;
}

export interface EvalVariantResult {
  name: 'BM25' | 'Dense' | 'Hybrid (RRF)' | 'Hybrid + Rerank';
  recallAt50: EvalMetricCI;
  ndcgAt10: EvalMetricCI;
  mrr: EvalMetricCI;
  p95LatencyMs: number;
  costPer1kRankings: number;
  modelId: string;
  tier?: string;
  usedFallback: boolean;
}

export interface AppSettingsDTO {
  freeMode: boolean;
  envFreeMode: boolean;
  effectiveFreeMode: boolean;
  geminiEnabled: boolean;
  geminiRpm: number;
  geminiModels: {
    embed: string;
    rerank: string;
    judge: string;
  };
  localEmbedModel: string;
  localRerankModel: string;
  localRerankEnabled: boolean;
  localModelsCache: string;
}

export interface EvalSummary {
  id: string;
  createdAt: string;
  mode: 'gemini' | 'fallback' | 'mixed';
  indexVersion: string;
  queryCount: number;
  candidateCount: number;
  kappa: { kappa: number; agreementPct: number; overlapCount: number };
  variants: EvalVariantResult[];
  significance: {
    baseline: string;
    candidate: string;
    baselineMean: number;
    candidateMean: number;
    diff: number;
    gainPct: number;
    pValue: number;
    significant: boolean;
    passLinePct: number;
    passed: boolean;
  };
  fairnessSlices: {
    dimension: string;
    group: string;
    sampleSize: number;
    top5RatePct: number;
    baselineParity: number;
    meanRank: number;
    flagged: boolean;
  }[];
  failureAnalysis: {
    roleId: string;
    roleTitle: string;
    bm25Ndcg10: number;
    hybridRerankNdcg10: number;
    delta: number;
    topBm25Candidate: string;
    topRerankCandidate: string;
    note: string;
  }[];
  fallbackCalls: string[];
  artifacts: {
    resultsJson: string;
    reportMd: string;
  };
}

export interface EvalRoleItem {
  id: string;
  title: string;
  department: string;
  location: string;
  jdText: string;
  isSynthetic: boolean;
}

export interface EvalPoolCandidate {
  candidateId: string;
  name: string;
  currentRole: string;
  location: string;
  yearsExp: number;
  summary: string;
  filename: string;
  isSynthetic: boolean;
  labelA: number | null;
  labelB: number | null;
}

export interface EvalPoolResponse {
  roles: EvalRoleItem[];
  selectedRoleId: string | null;
  pool: EvalPoolCandidate[];
  kappa: { kappa: number; agreementPct: number; overlapCount: number };
}
