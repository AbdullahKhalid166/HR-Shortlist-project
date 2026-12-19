import crypto from 'crypto';
import {
  DEMO_REVIEWER_EMAIL,
  DEMO_REVIEWER_NAME,
  DEMO_REVIEWER_PASSWORD,
  DEMO_REVIEWER_TITLE,
  ENABLE_LOCAL_RERANKER,
  GEMINI_EMBED_MODEL,
  GEMINI_JUDGE_MODEL,
  GEMINI_RERANK_MODEL,
  LOCAL_EMBED_MODEL,
  LOCAL_RERANK_MODEL,
  hasGeminiKey,
} from './config.ts';
import { getDb } from './db.ts';
import { hashPassword } from './auth.ts';
import { buildParsedResultFromText } from './adapters/parser.ts';
import { seedSyntheticEvalSet } from './eval/syntheticSeed.ts';

const SAMPLE_ROLE_ID = 'role-sample-staff-ml';

const SAMPLE_JD = `We are seeking a Staff ML Platform Engineer to lead our hybrid retrieval and evaluation stack serving 40M+ documents. You will own BM25 + dense vector recall fusion, cross-encoder reranking pipelines, and Kubernetes GPU autoscaling across multi-region clusters.

Must-haves:
- Distributed Python / Go backend architecture
- Hybrid retrieval (BM25 + dense vector)
- Production LLM evaluation & reranking
- Kubernetes GPU autoscaling

Nice to have:
- SOC 2 & PII redaction pipelines
- Rust inference kernels`;

const SAMPLE_RESUMES: { id: string; filename: string; text: string }[] = [
  {
    id: 'res-sample-01',
    filename: 'maya_lin_staff_ml.txt',
    text: `Maya Lin
Staff Machine Learning Engineer | San Francisco, CA · Hybrid | maya.lin@example.com

Summary
Staff ML engineer with 9 years of experience building distributed Python and Go retrieval systems, production LLM evaluation pipelines, and multi-region Kubernetes GPU clusters serving 60M+ documents.

Experience
Staff ML Engineer — Meridian Search (2022 – Present)
Architected hybrid retrieval combining Okapi BM25 and dense vector embeddings with reciprocal rank fusion across 45M indexed enterprise documents, improving recall@20 by 19%.
Owned production LLM evaluation harnesses and cross-encoder reranking services in Python and Go, keeping p95 latency under 85ms across three cloud regions.
Led Kubernetes GPU autoscaling using Karpenter and custom Triton metrics, cutting idle GPU spend by 34%.

Senior Backend Engineer — HarborCloud (2018 – 2022)
Designed SOC 2 compliant PII redaction pipelines and audit logging for document ingestion APIs processing 12M files per month.
Built distributed task scheduling and indexing workers in Go and PostgreSQL.

Skills
Python, Go, Rust, Hybrid Retrieval, BM25, Dense Vector Embeddings, Cross-Encoder Reranking, LLM Evaluation, Kubernetes, GPU Autoscaling, SOC 2, PII Redaction

Education
M.S. Computer Science — Stanford University`,
  },
  {
    id: 'res-sample-02',
    filename: 'david_okafor_principal_ml.txt',
    text: `David Okafor
Principal ML Infrastructure Engineer | New York, NY | david.okafor@example.com

Summary
11 years of experience leading distributed ML infrastructure, high-throughput Go and Python services, and multi-tenant Kubernetes GPU autoscaling platforms.

Experience
Principal ML Infra Engineer — Clearpoint Systems (2021 – Present)
Built multi-region Kubernetes GPU autoscaling orchestration for embedding and inference workloads exceeding 200 nodes.
Implemented low-latency Rust inference kernels for batch tokenization and cross-encoder reranking pipelines, lowering p99 latency by 41%.
Established SOC 2 Type II controls and automated PII redaction stages for regulated financial document pipelines.

Staff Systems Engineer — LatticeGrid (2016 – 2021)
Led distributed Python and Go indexing services supporting dense vector search and hybrid BM25 recall across 18M records.
Designed offline evaluation suites measuring NDCG@10 and citation faithfulness before each model rollout.

Skills
Go, Python, Rust, Kubernetes, GPU Autoscaling, Distributed Systems, BM25, Vector Search, Reranking, LLM Evaluation, SOC 2

Education
B.S. Electrical Engineering & Computer Science — UC Berkeley`,
  },
  {
    id: 'res-sample-03',
    filename: 'elena_rostova_retrieval.txt',
    text: `Elena Rostova
Senior Applied Scientist — Search & Ranking | London, UK | elena.rostova@example.com

Summary
Applied scientist with 7 years of experience specializing in hybrid retrieval, BM25 and dense vector fusion, and production LLM evaluation and reranking.

Experience
Senior Applied Scientist — Kestrel Talent AI (2021 – Present)
Delivered hybrid retrieval pipelines combining BM25 lexical search with dense vector embeddings using reciprocal rank fusion (k=60).
Built cross-encoder reranking and automated LLM evaluation benchmarks covering grounding precision and citation recall across 4M resumes.
Developed distributed Python evaluation jobs deployed on managed cloud compute.

ML Engineer — Northbridge Labs (2019 – 2021)
Fine-tuned multilingual sentence embedding models and authored reproducible offline ranking harnesses in Python.
Collaborated with security teams on PII scrubbing prior to vector indexing.

Skills
Python, Hybrid Retrieval, BM25, Dense Vector Search, Cross-Encoder Reranking, LLM Evaluation, PyTorch, PII Redaction

Education
Ph.D. Natural Language Processing — University of Edinburgh`,
  },
  {
    id: 'res-sample-04',
    filename: 'arjun_patel_systems.txt',
    text: `Arjun Patel
Senior Platform Engineer | Seattle, WA | arjun.patel@example.com

Summary
6 years of experience building distributed Go and Python backend architecture, containerized services on Kubernetes, and observability pipelines.

Experience
Senior Platform Engineer — Cascadia Data (2021 – Present)
Architected distributed Python and Go API services handling 40k requests per second with strong fault isolation and automated canary rollouts.
Operated multi-cluster Kubernetes infrastructure with HPA autoscaling, Prometheus metrics, and GPU node pools for analytics jobs.
Contributed to SOC 2 readiness automation and secret rotation tooling.

Software Engineer — Soundwave Cloud (2019 – 2021)
Built high-throughput ETL ingestion pipelines processing PDF and DOCX documents into relational and full-text search indexes.

Skills
Go, Python, Distributed Architecture, Kubernetes, GPU Node Pools, Docker, PostgreSQL, Full-Text Search, SOC 2

Education
B.S. Computer Science — University of Washington`,
  },
  {
    id: 'res-sample-05',
    filename: 'sofia_mendoza_data.txt',
    text: `Sofia Mendoza
Machine Learning Engineer | Austin, TX | sofia.mendoza@example.com

Summary
ML engineer with 4 years of experience in NLP classification, document extraction, Python APIs, and basic vector search prototyping.

Experience
ML Engineer — RedRiver Analytics (2022 – Present)
Built Python document extraction services parsing invoices and resumes into structured JSON records for downstream analytics.
Prototyped dense vector semantic search over 200k internal wiki pages and ran weekly LLM prompt evaluation checks.

Data Analyst — Solis Health (2020 – 2022)
Automated reporting pipelines in Python and SQL with basic PII masking rules for HIPAA audit exports.

Skills
Python, SQL, NLP, Document Extraction, Vector Search, LLM Evaluation, FastAPI, PII Masking

Education
M.S. Data Science — University of Texas at Austin`,
  },
];

export function seedModels(db = getDb()): void {
  const geminiEnabled = hasGeminiKey();

  const models = [
    {
      id: 'parser-docling-local',
      task: 'Layout-aware PDF/DOCX/TXT parser',
      version: 'v1.4',
      provider: 'Local (pdf-parse + mammoth)',
      p95_latency_ms: 0,
      cost_per_1k: '$0.00 (local)',
      cost_numeric: 0,
      status: 'Production',
      fallback_id: null,
      is_fallback: 0,
      card_json: JSON.stringify({
        tier: 'tier-3-fallback',
        contextWindow: 'Unlimited pages',
        accuracyMetric: 'Not benchmarked on real PDFs',
        benchmarkLabel: 'Resume Layout Parse',
        license: 'MIT / Apache-2.0',
        trainingData: 'Deterministic PDF/DOCX stream parsing with regex sectioning and offset span capture.',
        owner: 'Platform Core',
        description: 'Extracts raw text, normalized sections, character-offset spans, and candidate contact metadata locally without sending documents offsite.',
        safetyNotes: ['Runs 100% in-process with zero external network calls', 'Enforces 15 MB upload limit and MIME allowlist'],
        limitations: ['Scanned image-only PDFs without embedded text layer are not yet OCR-parsed'],
        benchmarks: [],
      }),
    },
    {
      id: 'hybrid-bm25-rrf-k60',
      task: 'Hybrid retriever (BM25 + RRF k=60)',
      version: 'v1.0',
      provider: 'Local In-Process',
      p95_latency_ms: 0,
      cost_per_1k: '$0.00 (local)',
      cost_numeric: 0,
      status: 'Production',
      fallback_id: null,
      is_fallback: 0,
      card_json: JSON.stringify({
        tier: 'tier-3-fallback',
        contextWindow: 'Full corpus',
        accuracyMetric: 'k1=1.5, b=0.75, RRF k=60',
        benchmarkLabel: 'Recall Fusion',
        license: 'MIT',
        trainingData: 'Lexical Okapi BM25 combined with dense cosine ranks via reciprocal rank fusion.',
        owner: 'Search Team',
        description: 'Fuses exact lexical matches (BM25) with semantic vector similarity from the active Embedder adapter using RRF (k=60).',
        safetyNotes: ['Deterministic ranking — identical inputs always yield identical ranks', 'Zero hallucinated candidate records'],
        limitations: ['Dense recall quality depends on the active Embedder tier'],
        benchmarks: [],
      }),
    },
    {
      id: GEMINI_EMBED_MODEL,
      task: 'Dense embedding adapter (Tier 1 Gemini free)',
      version: 'free-tier (emb-v1)',
      provider: 'Gemini API (Free Tier)',
      p95_latency_ms: 0,
      cost_per_1k: '$0.00 (free tier)',
      cost_numeric: 0,
      status: geminiEnabled ? 'Production' : 'Shadow',
      fallback_id: LOCAL_EMBED_MODEL,
      is_fallback: 0,
      card_json: JSON.stringify({
        tier: 'tier-1-gemini-free',
        contextWindow: '2K tokens / item',
        accuracyMetric: 'Run eval to measure',
        benchmarkLabel: 'Dense Retrieval (Tier 1)',
        license: 'Google AI Studio Free Tier (no billing)',
        trainingData: 'Configured via GEMINI_EMBED_MODEL env var. Rate-limited (GEMINI_RPM) and cached in SQLite by sha256(maskedText)+model_id.',
        owner: 'Retrieval Team',
        description: 'Optional Tier 1 free-tier embeddings. On missing key, Free Mode, or 403/404/429 errors, automatically falls back to Tier 2 local ONNX embeddings.',
        safetyNotes: ['Emails, phone numbers, and candidate names masked prior to call', 'Rate-limited by sliding window GEMINI_RPM', 'SQLite vector cache avoids repeat calls'],
        limitations: ['Requires a Google AI Studio free-tier key; unavailable on projects without free-tier access'],
        benchmarks: [],
      }),
    },
    {
      id: GEMINI_RERANK_MODEL,
      task: 'Pointwise reranker & judge (Tier 1 Gemini free)',
      version: 'free-tier',
      provider: 'Gemini API (Free Tier)',
      p95_latency_ms: 0,
      cost_per_1k: '$0.00 (free tier)',
      cost_numeric: 0,
      status: geminiEnabled ? 'Production' : 'Shadow',
      fallback_id: ENABLE_LOCAL_RERANKER ? LOCAL_RERANK_MODEL : 'local-overlap-rerank-fallback',
      is_fallback: 0,
      card_json: JSON.stringify({
        tier: 'tier-1-gemini-free',
        contextWindow: '1M tokens',
        accuracyMetric: 'Run eval to measure',
        benchmarkLabel: 'Rerank & Judge (Tier 1)',
        license: 'Google AI Studio Free Tier (no billing)',
        trainingData: `Configured via GEMINI_RERANK_MODEL (${GEMINI_RERANK_MODEL}) and GEMINI_JUDGE_MODEL (${GEMINI_JUDGE_MODEL}).`,
        owner: 'Ranking Team',
        description: 'Optional Tier 1 pointwise reranker (top-50) and verbatim-verified evidence judge with strict zod schema validation and automatic local fallback.',
        safetyNotes: ['Concurrency cap 4, 20s timeout, RPM rate limiter', 'Prompt-injection delimiter isolation + PII masking', 'Non-verbatim judge quotes dropped and logged'],
        limitations: ['Requires a Google AI Studio free-tier key; falls back to Tier 2/3 on 403/404/429'],
        benchmarks: [],
      }),
    },
    {
      id: LOCAL_EMBED_MODEL,
      task: 'Dense embedding adapter (Tier 2 local ONNX)',
      version: 'q8-onnx',
      provider: 'Local ONNX (@huggingface/transformers)',
      p95_latency_ms: 0,
      cost_per_1k: '$0.00 (local)',
      cost_numeric: 0,
      status: 'Production',
      fallback_id: 'local-tfidf-embed-fallback',
      is_fallback: 0,
      card_json: JSON.stringify({
        tier: 'tier-2-local-onnx',
        contextWindow: '512 tokens (truncated)',
        accuracyMetric: 'Run eval to measure',
        benchmarkLabel: 'Dense Retrieval (Tier 2)',
        license: 'MIT (BAAI/bge-small-en-v1.5)',
        trainingData: 'Open-weights BGE small English embedding model quantized to ONNX q8 (~33 MB), running locally on CPU and cached in ./models-cache + SQLite.',
        owner: 'Retrieval Team',
        description: 'Zero-key, zero-cost neural dense embeddings running locally on CPU via @huggingface/transformers. Automatically used when Tier 1 is disabled or unavailable.',
        safetyNotes: ['100% local inference after one-time model download', 'No resume text leaves the machine', 'Vectors cached in SQLite by sha256(maskedText)+model_id'],
        limitations: ['First run downloads ~33 MB model weights from Hugging Face', 'Slower than GPU inference on large batches'],
        benchmarks: [],
      }),
    },
    {
      id: LOCAL_RERANK_MODEL,
      task: 'Cross-encoder reranker (Tier 2 local ONNX)',
      version: 'q8-onnx (optional)',
      provider: 'Local ONNX (@huggingface/transformers)',
      p95_latency_ms: 0,
      cost_per_1k: '$0.00 (local)',
      cost_numeric: 0,
      status: ENABLE_LOCAL_RERANKER ? 'Production' : 'Shadow',
      fallback_id: 'local-overlap-rerank-fallback',
      is_fallback: 0,
      card_json: JSON.stringify({
        tier: 'tier-2-local-onnx',
        contextWindow: '512 tokens / pair',
        accuracyMetric: ENABLE_LOCAL_RERANKER ? 'Run eval to measure' : 'Disabled (ENABLE_LOCAL_RERANKER=false)',
        benchmarkLabel: 'Rerank (Tier 2)',
        license: 'Apache-2.0 (BAAI/bge-reranker-base)',
        trainingData: 'Optional open-weights cross-encoder ONNX model running locally on CPU when ENABLE_LOCAL_RERANKER=true.',
        owner: 'Ranking Team',
        description: 'Optional local cross-encoder reranker for top-50 fused candidates. Disabled by default to keep initial setup fast; falls back cleanly to Tier 3 overlap reranker.',
        safetyNotes: ['100% local inference after one-time model download', 'PII masked before scoring'],
        limitations: ['Large initial weight download and slower CPU inference per candidate pair'],
        benchmarks: [],
      }),
    },
    {
      id: 'local-tfidf-embed-fallback',
      task: 'Dense embedding adapter (Tier 3 fallback)',
      version: 'v1.0-fallback',
      provider: 'Local TF-IDF Hash (fallback)',
      p95_latency_ms: 0,
      cost_per_1k: '$0.00 (local)',
      cost_numeric: 0,
      status: 'Fallback',
      fallback_id: null,
      is_fallback: 1,
      card_json: JSON.stringify({
        tier: 'tier-3-fallback',
        contextWindow: 'Full document',
        accuracyMetric: 'Run eval to measure',
        benchmarkLabel: 'Dense Retrieval (Tier 3)',
        license: 'MIT (local)',
        trainingData: 'Deterministic TF-IDF-weighted feature hashing into 256-dim unit vectors.',
        owner: 'Retrieval Team',
        description: 'Zero-dependency offline fallback embedder used if Tier 1 Gemini and Tier 2 ONNX are unavailable.',
        safetyNotes: ['100% offline & deterministic', 'Zero network calls'],
        limitations: ['Lexical/subword overlap only — lower paraphrase sensitivity than neural embeddings'],
        benchmarks: [],
      }),
    },
    {
      id: 'local-overlap-rerank-fallback',
      task: 'Pointwise reranker (Tier 3 fallback)',
      version: 'v1.0-fallback',
      provider: 'Local Keyword Overlap (fallback)',
      p95_latency_ms: 0,
      cost_per_1k: '$0.00 (local)',
      cost_numeric: 0,
      status: 'Fallback',
      fallback_id: null,
      is_fallback: 1,
      card_json: JSON.stringify({
        tier: 'tier-3-fallback',
        contextWindow: 'Full document',
        accuracyMetric: 'Run eval to measure',
        benchmarkLabel: 'Rerank (Tier 3)',
        license: 'MIT (local)',
        trainingData: 'Deterministic overlap scoring over must/nice requirements, years of experience, and education markers.',
        owner: 'Ranking Team',
        description: 'Deterministic offline fallback reranker computing reproducible subscores strictly from matched requirements and resume facts.',
        safetyNotes: ['100% offline & deterministic', 'Zero network calls'],
        limitations: ['Matches explicit terminology rather than inferred synonym nuance'],
        benchmarks: [],
      }),
    },
    {
      id: 'local-evidence-judge-fallback',
      task: 'Evidence span judge (Tier 3 fallback)',
      version: 'v1.0-fallback',
      provider: 'Local Span Matcher (fallback)',
      p95_latency_ms: 0,
      cost_per_1k: '$0.00 (local)',
      cost_numeric: 0,
      status: 'Fallback',
      fallback_id: null,
      is_fallback: 1,
      card_json: JSON.stringify({
        tier: 'tier-3-fallback',
        contextWindow: 'All extracted spans',
        accuracyMetric: '100% verbatim span IDs',
        benchmarkLabel: 'Citation Grounding',
        license: 'MIT (local)',
        trainingData: 'Deterministic requirement-to-span token overlap matcher.',
        owner: 'Trust & Safety',
        description: 'Links every explanation claim strictly to a stored resume_spans row ID and flags unsupported must-have requirements as gaps.',
        safetyNotes: ['Refuses to emit quotes that do not exist verbatim in resume text', 'Flags missing must-haves honestly'],
        limitations: ['Conservative threshold may flag paraphrased experience for human verification'],
        benchmarks: [],
      }),
    },
    {
      id: 'compliance-guard-local',
      task: 'Compliance, injection & PII guard',
      version: 'v1.3',
      provider: 'Local Rule Engine',
      p95_latency_ms: 0,
      cost_per_1k: '$0.00 (local)',
      cost_numeric: 0,
      status: 'Production',
      fallback_id: null,
      is_fallback: 0,
      card_json: JSON.stringify({
        tier: 'tier-3-fallback',
        contextWindow: 'Batch metadata',
        accuracyMetric: 'Zero auto-rejections',
        benchmarkLabel: 'Governance Gate',
        license: 'MIT',
        trainingData: 'Deterministic regex and Unicode scanning for prompt-injection phrases, PII masking, and human-in-the-loop enforcement.',
        owner: 'Compliance',
        description: 'Masks PII prior to model calls, scans resume text for prompt-injection phrases and zero-width smuggling, and enforces signed human decisions.',
        safetyNotes: ['Blocks automated adverse actions by design', 'Records every flagged resume and dropped claim inside audit_log'],
        limitations: ['Flags suspicious text for review rather than stripping legitimate resume quotes'],
        benchmarks: [],
      }),
    },
  ];

  const upsert = db.prepare(`
    INSERT INTO models (id, task, version, provider, p95_latency_ms, cost_per_1k, cost_numeric, status, fallback_id, is_fallback, card_json)
    VALUES (@id, @task, @version, @provider, @p95_latency_ms, @cost_per_1k, @cost_numeric, @status, @fallback_id, @is_fallback, @card_json)
    ON CONFLICT(id) DO UPDATE SET
      task = excluded.task,
      version = excluded.version,
      provider = excluded.provider,
      p95_latency_ms = excluded.p95_latency_ms,
      cost_per_1k = excluded.cost_per_1k,
      cost_numeric = excluded.cost_numeric,
      status = excluded.status,
      fallback_id = excluded.fallback_id,
      is_fallback = excluded.is_fallback,
      card_json = excluded.card_json
  `);

  const tx = db.transaction(() => {
    db.prepare("DELETE FROM models WHERE id IN ('gemini-embedding-2', 'gemini-helium')").run();
    for (const m of models) upsert.run(m);
  });
  tx();
}

export function seedDatabase(): { seeded: boolean; summary: string } {
  const db = getDb();
  const now = new Date().toISOString();

  // 1. Seed 1 demo reviewer account (idempotent)
  const existingUser = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(DEMO_REVIEWER_EMAIL) as { id: string } | undefined;

  if (!existingUser) {
    const initials = DEMO_REVIEWER_NAME.split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('');
    db.prepare(`
      INSERT INTO users (id, email, name, title, password_hash, role, initials, avatar_url, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'user-demo-reviewer',
      DEMO_REVIEWER_EMAIL,
      DEMO_REVIEWER_NAME,
      DEMO_REVIEWER_TITLE,
      hashPassword(DEMO_REVIEWER_PASSWORD),
      'reviewer',
      initials || 'HM',
      null,
      now
    );
  }

  // 2. Seed model registry entries (idempotent)
  seedModels(db);

  // 3. Seed ONLY 1 sample role + 5 sample resumes if no roles exist yet
  const roleCount = (db.prepare('SELECT COUNT(*) as c FROM roles').get() as { c: number }).c;
  if (roleCount === 0) {
    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO roles (id, title, department, location, status, owner, jd_text, weights_json, is_sample, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(
        SAMPLE_ROLE_ID,
        'Staff ML Platform Engineer',
        'Applied AI Infrastructure',
        'San Francisco · Hybrid',
        'Active',
        DEMO_REVIEWER_NAME,
        SAMPLE_JD,
        JSON.stringify({ skills: 35, experience: 30, education: 10, domain: 25 }),
        now,
        now
      );

      const sampleReqs = [
        { id: 'req-sample-1', text: 'Distributed Python / Go backend architecture', type: 'must', conf: 0.96, line: 4 },
        { id: 'req-sample-2', text: 'Hybrid retrieval (BM25 + dense vector)', type: 'must', conf: 0.95, line: 5 },
        { id: 'req-sample-3', text: 'Production LLM evaluation & reranking', type: 'must', conf: 0.94, line: 6 },
        { id: 'req-sample-4', text: 'Kubernetes GPU autoscaling', type: 'must', conf: 0.92, line: 7 },
        { id: 'req-sample-5', text: 'SOC 2 & PII redaction pipelines', type: 'nice', conf: 0.87, line: 10 },
        { id: 'req-sample-6', text: 'Rust inference kernels', type: 'nice', conf: 0.84, line: 11 },
      ];

      const insertReq = db.prepare(`
        INSERT INTO requirements (id, role_id, text, type, confidence, source_span, line_no)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of sampleReqs) {
        insertReq.run(
          r.id,
          SAMPLE_ROLE_ID,
          r.text,
          r.type,
          r.conf,
          `Line ${r.line}: - ${r.text}`,
          r.line
        );
      }

      const insertResume = db.prepare(`
        INSERT INTO resumes (id, role_id, filename, mime, size, parse_status, confidence, pages, raw_text, sections_json, is_sample, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `);
      const insertCandidate = db.prepare(`
        INSERT INTO candidates (id, role_id, resume_id, name, initials, email, current_role, location, years_exp, summary, avatar_url, is_sample, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, ?)
      `);
      const insertSpan = db.prepare(`
        INSERT INTO resume_spans (id, resume_id, field, text, page, start_pos, end_pos, confidence, section_title)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const sr of SAMPLE_RESUMES) {
        const parsed = buildParsedResultFromText(
          sr.text,
          sr.filename,
          1,
          0.96,
          'parser-docling-local'
        );
        const bytes = Buffer.byteLength(sr.text, 'utf8');
        insertResume.run(
          sr.id,
          SAMPLE_ROLE_ID,
          sr.filename,
          'text/plain',
          bytes,
          'parsed',
          parsed.confidence,
          parsed.pages,
          parsed.rawText,
          JSON.stringify(parsed.sections),
          now
        );

        const candId = `cand-${sr.id.replace('res-', '')}`;
        insertCandidate.run(
          candId,
          SAMPLE_ROLE_ID,
          sr.id,
          parsed.candidate.name,
          parsed.candidate.initials,
          parsed.candidate.email,
          parsed.candidate.currentRole,
          parsed.candidate.location,
          parsed.candidate.yearsExp,
          parsed.candidate.summary,
          now
        );

        parsed.spans.forEach((sp, idx) => {
          insertSpan.run(
            `span-${sr.id}-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`,
            sr.id,
            sp.field,
            sp.text,
            sp.page,
            sp.startPos,
            sp.endPos,
            sp.confidence,
            sp.sectionTitle
          );
        });
      }
    });
    tx();
    const evalSeedFresh = seedSyntheticEvalSet(db);
    return {
      seeded: true,
      summary: `Seeded 1 demo reviewer, model registry, 1 sample role, 5 sample resumes, ${evalSeedFresh.seededRoles} eval JDs, and ${evalSeedFresh.seededResumes} synthetic resumes.`,
    };
  }

  // 4. Seed synthetic evaluation harness set (5 JDs + 50 Synthetic resumes + A/B qrels)
  const evalSeed = seedSyntheticEvalSet(db);

  return {
    seeded: evalSeed.seededRoles > 0,
    summary: `Database ready; ensured demo reviewer, model registry, and eval set (${evalSeed.seededRoles} new eval JDs, ${evalSeed.seededResumes} new synthetic resumes).`,
  };
}

// Allow direct invocation via `npm run seed`
const isMain = process.argv[1]?.includes('seed.ts');
if (isMain) {
  const result = seedDatabase();
  console.log(`[seed] ${result.summary}`);
}
