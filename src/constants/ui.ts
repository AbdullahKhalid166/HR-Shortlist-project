import type { PipelineStage, SubscoreKey } from '@/src/types/ats';

export const ASSETS = {
  mayaAvatar: '/src/assets/images/candidate_maya_lin_1797668469360.jpg',
  davidAvatar: '/src/assets/images/candidate_david_okafor_1797668468617.jpg',
  elenaAvatar: '/src/assets/images/candidate_elena_rostova_1797668469262.jpg',
  humanReviewDesk: '/src/assets/images/human_decides_review_1797668471712.jpg',
} as const;

export const DEFAULT_WEIGHTS: Record<SubscoreKey, number> = {
  skills: 35,
  experience: 30,
  domain: 20,
  education: 15,
};

export const TRUST_LOGOS = [
  'Northstar Search',
  'LatticeGrid',
  'Meridian Labs',
  'HarborCloud',
  'Clearpoint AI',
  'Kestrel Talent',
];

export const TESTIMONIALS = [
  {
    quote:
      'Our hiring managers stopped skimming PDFs at midnight. Every shortlist arrives with exact resume quotes and honest gap flags.',
    author: 'Hannah Morales',
    role: 'VP Engineering, Northstar Search',
    initials: 'HM',
  },
  {
    quote:
      'Having the Critic agent verify citations cut our compliance review time from three days down to a single forty-minute loop.',
    author: 'Priya Menon',
    role: 'Head of Trust, Meridian Labs',
    initials: 'PM',
  },
  {
    quote:
      'Weight sliders let us debate priorities openly in intake meetings instead of fighting opaque black-box candidate scores.',
    author: 'Tomasz Kowalski',
    role: 'Design Director, LatticeGrid',
    initials: 'TK',
  },
];

export const AGENT_TEAM = [
  {
    name: 'Planner',
    role: 'Rubric Architect',
    model: 'planner-rubric-4',
    desc: 'Breaks raw job descriptions into weighted dimensions and clear must-have vs nice-to-have gates.',
  },
  {
    name: 'Extractor',
    role: 'Document Parser',
    model: 'extractor-doc-3.2',
    desc: 'Turns multi-column PDF, DOCX, and TXT resumes into structured timelines anchored to exact quote offsets.',
  },
  {
    name: 'Retriever',
    role: 'Hybrid Search',
    model: 'bm25+dense-rrf',
    desc: 'Combines BM25 lexical recall with dense vector similarity via reciprocal rank fusion (k=60).',
  },
  {
    name: 'Ranker',
    role: 'Evidence Scorer',
    model: 'gemini-helium',
    desc: 'Computes calibrated subscores across skills, experience, education, and domain with adjustable weights.',
  },
  {
    name: 'Critic',
    role: 'Evidence Verifier',
    model: 'critic-judge',
    desc: 'Audits every high score for verbatim resume span backing and highlights missing must-have gaps transparently.',
  },
  {
    name: 'Compliance',
    role: 'Fairness & Audit',
    model: 'compliance-guard-2',
    desc: 'Scans documents for prompt injections, checks slice parity bands, and records immutable audit snapshots.',
  },
] as const;

export const PIPELINE_STAGES: PipelineStage[] = [
  {
    id: 'plan',
    order: 1,
    label: 'Plan',
    agentName: 'Planner',
    shortDesc: 'Converts the job description into weighted rubrics and must-have checks.',
    detail:
      'Decomposes prose requirements into structured criteria, separating mandatory disqualifiers from nice-to-have signals before touching a single resume.',
    durationLabel: 'Step 1',
    modelId: 'planner-rubric-4',
    checkpoint: true,
    outputs: ['Weighted rubric', 'Must-have gates', 'Nice-to-have boosts'],
  },
  {
    id: 'extract',
    order: 2,
    label: 'Extract',
    agentName: 'Extractor',
    shortDesc: 'Parses PDFs, DOCX, and TXT resumes into clean structured spans with offsets.',
    detail:
      'Strips formatting noise, preserves work history boundaries, and indexes every sentence with exact character offsets so citations always stay verifiable.',
    durationLabel: 'Step 2',
    modelId: 'extractor-doc-3.2',
    outputs: ['Structured profiles', 'Indexed verbatim spans', 'Parse status logs'],
  },
  {
    id: 'retrieve',
    order: 3,
    label: 'Retrieve',
    agentName: 'Retriever',
    shortDesc: 'Runs hybrid BM25 lexical + dense vector search fused with RRF (k=60).',
    detail:
      'Combines exact-term precision from BM25 with semantic similarity from dense embeddings using reciprocal rank fusion so non-standard phrasings are never missed.',
    durationLabel: 'Step 3',
    modelId: 'bm25+dense-rrf',
    checkpoint: true,
    outputs: ['BM25 ranks', 'Dense cosine ranks', 'RRF fused pool'],
  },
  {
    id: 'rerank',
    order: 4,
    label: 'Rerank',
    agentName: 'Ranker',
    shortDesc: 'Scores skills, experience, education, and domain against weighted criteria.',
    detail:
      'Reads candidate evidence spans side by side with the rubric to compute calibrated subscores, keeping full transparency on how weights drive the final rank.',
    durationLabel: 'Step 4',
    modelId: 'rerank-adapter',
    outputs: ['Calibrated 0–100 scores', '4 subscores per profile', 'Rank breakdown'],
  },
  {
    id: 'critic',
    order: 5,
    label: 'Critic',
    agentName: 'Critic',
    shortDesc: 'Verifies every score claim points to a verbatim resume span and flags gaps.',
    detail:
      'Challenges unsupported claims, runs up to 3 verification loops, and surfaces explicit must-have gaps so reviewers see risk immediately.',
    durationLabel: 'Step 5',
    modelId: 'critic-judge',
    checkpoint: true,
    outputs: ['Span-linked quotes', 'Gap warnings raised', 'Max 3 critic loops'],
  },
  {
    id: 'compliance',
    order: 6,
    label: 'Compliance',
    agentName: 'Compliance',
    shortDesc: 'Scans for prompt injections, computes slice parity, and locks audit snapshots.',
    detail:
      'Confirms decision criteria exclude prohibited directives and logs model versions, timestamps, and score weights before opening the shortlist.',
    durationLabel: 'Step 6',
    modelId: 'compliance-guard-2',
    outputs: ['Injection scan complete', 'Parity variance checked', 'Audit record written'],
  },
  {
    id: 'human',
    order: 7,
    label: 'Human review',
    agentName: 'Hiring Team',
    shortDesc: 'No candidate is approved or rejected until a named person signs the decision.',
    detail:
      'Presents the ranked shortlist with side-by-side evidence highlighting, editable weights, and mandatory human sign-off modals written to the immutable audit trail.',
    durationLabel: 'Your call',
    modelId: 'human-in-loop',
    checkpoint: true,
    outputs: ['Named sign-off required', 'Override notes preserved', 'Instant audit entry'],
  },
];
