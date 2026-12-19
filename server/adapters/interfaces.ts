export type SubscoreKey = 'skills' | 'experience' | 'education' | 'domain';
export type ModelTier = 'tier-1-gemini-free' | 'tier-2-local-onnx' | 'tier-3-fallback';

export interface ParsedSection {
  title: string;
  subtitle?: string;
  period?: string;
  paragraphs: string[];
}

export interface ParsedSpan {
  field: string;
  text: string;
  page: number;
  startPos: number;
  endPos: number;
  confidence: number;
  sectionTitle: string;
}

export interface ParsedResumeResult {
  rawText: string;
  pages: number;
  confidence: number;
  sections: ParsedSection[];
  spans: ParsedSpan[];
  candidate: {
    name: string;
    initials: string;
    email: string;
    currentRole: string;
    location: string;
    yearsExp: number;
    summary: string;
  };
  modelId: string;
}

export interface ParserAdapter {
  readonly modelId: string;
  parse(buffer: Buffer, filename: string, mime: string): Promise<ParsedResumeResult>;
}

export interface AdapterCallStats {
  modelId: string;
  tier?: ModelTier;
  latencyMs: number;
  tokensIn: number;
  tokensOut: number;
  cost: number;
  isFallback: boolean;
  fallbackCount: number;
  fallbackReason?: string;
  cacheHits?: number;
  cacheMisses?: number;
  indexVersion?: string;
}

export interface EmbedderAdapter {
  readonly modelId: string;
  readonly isFallback: boolean;
  readonly indexVersion: string;
  readonly tier?: ModelTier;
  embed(texts: string[], knownNames?: string[]): Promise<number[][]>;
  getLastStats?(): AdapterCallStats;
}

export interface RetrievalFilter {
  mustHaveTerms?: string[];
  minYears?: number;
  location?: string;
}

export interface RetrievalDoc {
  id: string;
  candidateId: string;
  text: string;
  yearsExp?: number;
  location?: string;
  knownName?: string;
}

export interface RetrievalScore {
  id: string;
  candidateId: string;
  bm25Score: number;
  bm25Rank: number;
  denseScore: number;
  denseRank: number;
  rrfScore: number;
  sources: ('BM25' | 'Dense' | 'Rerank')[];
}

export interface RetrieverAdapter {
  readonly modelId: string;
  retrieve(
    query: string,
    docs: RetrievalDoc[],
    embedder: EmbedderAdapter,
    filters?: RetrievalFilter
  ): Promise<RetrievalScore[]>;
}

export interface RequirementItem {
  id: string;
  text: string;
  type: 'must' | 'nice';
  confidence: number;
  sourceSpan?: string;
}

export interface RerankCandidateInput {
  candidateId: string;
  candidateName?: string;
  resumeText: string;
  yearsExp: number;
  currentRole: string;
  location: string;
  rrfScore: number;
  bm25Rank: number;
  denseRank: number;
}

export interface RerankResult {
  candidateId: string;
  rerankScore: number;
  relevance: number;
  reason?: string;
  subscores: Record<SubscoreKey, number>;
  modelId: string;
  tier?: ModelTier;
  isFallback: boolean;
  latencyMs?: number;
  tokensIn?: number;
  tokensOut?: number;
  cost?: number;
}

export interface RerankerAdapter {
  readonly modelId: string;
  readonly isFallback: boolean;
  readonly tier?: ModelTier;
  rerank(
    jdText: string,
    requirements: RequirementItem[],
    candidates: RerankCandidateInput[]
  ): Promise<RerankResult[]>;
  getLastStats?(): AdapterCallStats;
}

export interface CandidateSpanRow {
  id: string;
  field: string;
  text: string;
  page: number;
  start_pos: number;
  end_pos: number;
  confidence: number;
  section_title: string;
}

export interface EvidenceJudgment {
  criterion: SubscoreKey;
  spanId: string;
  supports: boolean;
  label: string;
  matchedRequirement: string;
  confidence: number;
  quotedText?: string;
}

export interface DroppedClaim {
  quote: string;
  matchedRequirement: string;
  reason: string;
}

export interface MustHaveCheck {
  requirement: string;
  met: boolean;
  quote?: string;
}

export interface JudgeResult {
  evidence: EvidenceJudgment[];
  gaps: string[];
  droppedClaims: DroppedClaim[];
  mustHaveChecks?: MustHaveCheck[];
  subscores?: Record<SubscoreKey, number>;
  modelId: string;
  tier?: ModelTier;
  isFallback: boolean;
  latencyMs?: number;
  tokensIn?: number;
  tokensOut?: number;
  cost?: number;
  fallbackReason?: string;
}

export interface JudgeAdapter {
  readonly modelId: string;
  readonly isFallback: boolean;
  readonly tier?: ModelTier;
  judge(
    requirements: RequirementItem[],
    spans: CandidateSpanRow[],
    resumeText: string,
    candidateName?: string
  ): Promise<JudgeResult>;
}
