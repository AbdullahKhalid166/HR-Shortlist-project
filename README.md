# Shortlist — Agentic Applicant Tracking System (Local & Free Handover)

Shortlist is a local-first, zero-cost agentic Applicant Tracking System (ATS). A hiring team uploads a job description and resumes (PDF/DOCX/TXT); a 7-stage pipeline parses text spans, fuses BM25 + dense vector retrieval via RRF (`k=60`), reranks the top 50 candidates, verifies every evidence citation verbatim, scans for prompt injection, and stages ranked candidates for a **signed human decision** (approve / hold / reject).

No AI Studio hosting, no paid cloud database, and no paid LLM key are required.

---

## What Works Today vs What Is Limited

### Working Now (With Proof File / Page)
- **Upload PDF/DOCX/TXT:** `server/adapters/parser.ts`, `src/components/pages/IntakePage.tsx`
- **Parsing with character-offset spans:** `server/db.ts` (`resume_spans` table), `server/adapters/parser.ts`
- **Hybrid retrieval (BM25 + local ONNX embeddings + RRF k=60):** `server/adapters/retrieval.ts`, `server/adapters/localOnnx.ts`
- **7-stage agent state machine with SSE live traces:** `server/pipeline.ts`, `src/components/pipeline/AgentRunView.tsx`
- **Ranking with decomposed subscores (skills, experience, education, domain):** `server/routes.ts`, `src/components/shortlist/ShortlistView.tsx`
- **Verbatim evidence explanations:** `server/adapters/safety.ts` (`matchVerbatimSpan`), `src/components/shortlist/CandidateDetailDrawer.tsx`
- **Signed human approval (approve / hold / reject):** `server/routes.ts` (`decisions` table), `src/components/shortlist/ShortlistView.tsx`
- **Immutable audit log & GDPR erasure:** `server/routes.ts` (`audit_log` table, `/candidates/:id/data`), `src/components/audit/`
- **Model registry & live model cards:** `server/seed.ts` (`models` table), `src/components/models/ModelRegistryView.tsx`
- **Evaluation harness (ablation, CIs, Cohen's kappa, paired significance):** `server/eval/`, `src/components/evaluation/EvaluationView.tsx`, `/eval/report.md`

### Works But Limited
- **Reranker and Critic adapters:** Default to deterministic keyword-overlap fallbacks (`local-overlap-rerank-fallback`, `local-evidence-judge-fallback`) unless Tier 1 Gemini free-tier key or Tier 2 ONNX cross-encoder (`ENABLE_LOCAL_RERANKER=true`) is active.
- **Gemini Free Tier API:** Standard GCP project keys return `403` / `404` errors (`gemini-embedding-001` unavailable / model not found). The app handles this gracefully by auto-falling back to Tier 2 ONNX / Tier 3 deterministic models.
- **Evaluation Benchmark:** Runs on 50 synthetic resumes (`is_synthetic = 1`), reaching `nDCG@10 = 0.9641` (+6.5% gain over BM25, `p = 0.012`), which misses the strict ≥10% pass line due to a BM25 ceiling effect (`0.9053`).

### Not Built
- **OCR for scanned image-only PDFs:** Scanned PDFs without embedded text layers require Tesseract/Wasm OCR integration.
- **Skill normalisation:** Canonicalization of varying tech skill nomenclature across diverse resume formats.
- **Real human-labeled recruitment datasets:** Currently evaluated against synthetic candidate profiles and dual-labeler A/B qrels.
- **Automated test suite:** Unit and integration tests (Vitest / Supertest) are not yet wired into CI.
- **Formal threat model & penetration test report:** (`docs/threat-model.md`).

---

## First Things to Do for Teammate (Priority Order)

1. **Enable local ONNX cross-encoder reranker:** Set `ENABLE_LOCAL_RERANKER=true` in `.env` and re-run `FREE_MODE=true npm run eval` to test cross-kanren scoring.
2. **Configure a working Gemini free-tier key:** Obtain a fresh API key from a Google AI Studio project with free-tier access (no billing attached), paste into `.env` as `GEMINI_API_KEY`, and verify with `npm run doctor`.
3. **Add automated unit & integration tests:** Implement Vitest test suites covering document parsing, PII masking, RRF fusion, and API endpoints.
4. **Ingest real anonymized resumes:** Replace synthetic resume seed rows with real candidate data to stress-test extraction and evaluation qrels.
5. **Implement OCR support:** Integrate a lightweight local OCR fallback for image-only PDF resumes.

---

## Tech Stack

- **Frontend:** React 19, Vite 8, TypeScript, Tailwind CSS 4, Framer Motion, TanStack Query, Recharts, Lucide icons
- **Backend:** Node.js 20+, Express, TypeScript (`tsx`), SQLite (`better-sqlite3` with WAL mode & cascading foreign keys), `zod`, `multer`, `jsonwebtoken`, Server-Sent Events (SSE)
- **Document Parsing (local):** `pdf-parse`, `mammoth` (DOCX), plain text (`.txt`)
- **3-Tier Free Model Architecture:**
  - **Tier 1 (`tier-1-gemini-free`):** Optional Google Gemini free tier (key from Google AI Studio, **no billing attached**). Model IDs come from `.env` (`GEMINI_EMBED_MODEL`, `GEMINI_RERANK_MODEL`, `GEMINI_JUDGE_MODEL`), rate-limited by `GEMINI_RPM` (default `15`).
  - **Tier 2 (`tier-2-local-onnx`):** Local open-source ONNX models via `@huggingface/transformers` running on CPU, cached in `./models-cache` + SQLite `embedding_cache`. No key required:
    - Embeddings: `Xenova/bge-small-en-v1.5` (MIT, ~33 MB q8 ONNX, **enabled by default**)
    - Reranker: `Xenova/bge-reranker-base` (Apache-2.0, **disabled by default** via `ENABLE_LOCAL_RERANKER=false` to keep initial setup fast)
  - **Tier 3 (`tier-3-fallback`):** Deterministic offline fallbacks (`local-tfidf-embed-fallback`, `local-overlap-rerank-fallback`, `local-evidence-judge-fallback`, MIT).

---

## Folder Map

```
.
├── .env.example              # Local env template (copy to .env; no real secrets)
├── .gitignore                # Ignores .env*, data/*.db*, models-cache/, node_modules/, dist/
├── package.json              # Scripts: dev, dev:api, dev:web, build, seed, doctor, eval
├── vite.config.ts            # Vite dev server (:5173) with /api proxy -> :3000
├── server.ts                 # Express API server (:3000); serves dist/ if built
├── server/
│   ├── config.ts             # Env parsing (DB_PATH, JWT_SECRET, model IDs, FREE_MODE, RPM)
│   ├── db.ts                 # SQLite schema, safe migrations, app_settings helpers
│   ├── auth.ts               # Password hashing, httpOnly JWT cookies, CSRF guard
│   ├── seed.ts               # Idempotent seed (1 reviewer, 10 models, 1 sample role + 5 resumes, eval set)
│   ├── doctor.ts             # Environment diagnostic script (`npm run doctor`)
│   ├── pipeline.ts           # 7-stage async run engine with checkpoints, SSE traces & tier logging
│   ├── routes.ts             # REST API under /api/v1 (incl. /settings Free Mode toggle)
│   ├── openapi.ts            # OpenAPI 3.1 JSON spec at /api/v1/openapi.json
│   ├── adapters/
│   │   ├── interfaces.ts     # Shared adapter interfaces & ModelTier type
│   │   ├── parser.ts         # Local PDF/DOCX/TXT parser with character-offset spans
│   │   ├── retrieval.ts      # Okapi BM25, Hybrid RRF (k=60), and Tier 3 deterministic fallbacks
│   │   ├── localOnnx.ts      # Tier 2 ONNX adapters (@huggingface/transformers) + SQLite cache
│   │   ├── gemini.ts         # Tier 1 -> Tier 2 -> Tier 3 waterfall, PII mask, RPM limiter
│   │   └── safety.ts         # PII masking, prompt-injection scan, verbatim span check, rate limiter
│   └── eval/
│       ├── metrics.ts        # Recall@K, nDCG@K, MRR, Cohen's kappa, bootstrap CI, paired test
│       ├── syntheticSeed.ts  # 5 eval JDs + 50 Synthetic resumes + dual-labeler A/B qrels
│       ├── runner.ts         # 4-variant ablation runner; writes /eval/results.json & /eval/report.md
│       └── cli.ts            # CLI entrypoint (`npm run eval`)
├── src/
│   ├── api/client.ts         # Single API fetch wrapper + TanStack Query hooks + SSE subscriber
│   ├── types/ats.ts          # Shared frontend TypeScript DTOs
│   └── components/           # Existing UI views (Dashboard, Intake, Run, Shortlist, Models, Eval, Audit, Settings)
├── eval/
│   ├── results.json          # Latest measured evaluation output
│   └── report.md             # Latest human-readable evaluation report
├── data/                     # Local SQLite database (gitignored)
└── models-cache/             # Downloaded ONNX model weights (gitignored)
```

---

## Quick Start (Zero Cost, Node 20+)

### macOS / Linux

```bash
npm install
cp .env.example .env
npm run seed
npm run doctor
npm run dev
```

### Windows (PowerShell)

```powershell
Set-Location C:\dev\shortlist
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run seed
npm run doctor
npm run dev
```

Open **`http://localhost:5173`** (Vite proxies `/api` to the Express API on **`http://localhost:3000`**).

- **Demo Reviewer Login:**
  - Email: `hannah.morales@northwind.io`
  - Password: `shortlist-demo`
- **Production/single-port preview:** run `npm run build` then `npm run dev:api` and open `http://localhost:3000`.
- **Force local-only mode in the UI:** toggle **Settings → Free mode (Tiers 2–3 only)** (persisted in SQLite `app_settings`), or set `FREE_MODE=true` in `.env`.

### Optional: Getting a FREE Gemini API Key (No Billing)

1. Go to [Google AI Studio](https://aistudio.google.com/apikey) and sign in.
2. Create a **new project / API key on the Free Tier** (do **not** link a Cloud billing account).
3. Paste the key into your local `.env` as `GEMINI_API_KEY=...` (never commit `.env`, never enter keys in the UI).
4. Run `npm run doctor` to verify connectivity:
   - On **`403 PERMISSION_DENIED`** (*free tier not available for this project*): your key's Cloud project does not allow free-tier access. Either create a fresh free-tier project in AI Studio or leave `FREE_MODE=true` to use Tier 2 local ONNX embeddings.
   - On **`404 NOT_FOUND`** (*model no longer available*): update `GEMINI_RERANK_MODEL` and `GEMINI_JUDGE_MODEL` in `.env` to the model ID printed by `npm run doctor` (for example, `gemini-3.5-flash-lite` if suggested).
   - On **`429 RESOURCE_EXHAUSTED`**: lower `GEMINI_RPM` in `.env` (default `15`). Shortlist automatically falls back to Tier 2/3 without failing the run.

---

## Requirements & Rubric Checklist (Honest Status)

### Fixed System Requirements

| Requirement | Status | Proof / Exact Location |
| --- | --- | --- |
| Local run (`npm install`, `.env`, `seed`, `dev`), no cloud | **DONE** | `package.json`, `.env.example`, `vite.config.ts`, `server.ts` |
| Single command starts API (`:3000`) + Client (`:5173`) | **DONE** | `package.json` (`concurrently`) + `server.ts --api-only` |
| Local SQLite storage with migrations & cascades | **DONE** | `server/db.ts` (`./data/shortlist.db`) |
| Environment doctor script with plain-language fixes | **DONE** | `server/doctor.ts` (`npm run doctor`) |
| 3-tier free model routing (Tier 1 Gemini Free → Tier 2 ONNX → Tier 3 Fallback) | **DONE** | `server/adapters/gemini.ts`, `server/adapters/localOnnx.ts`, `server/adapters/retrieval.ts` |
| Free-tier protection (RPM rate limiter, batching, SQLite vector cache, Free Mode switch) | **DONE** | `server/adapters/safety.ts` (`SlidingWindowRateLimiter`), `server/routes.ts` (`/settings`), `src/components/pages/ExtraPages.tsx` |
| Model registry shows active tier, license, and `$0.00` cost | **DONE** | `server/seed.ts`, `server/routes.ts` (`/models`), `src/components/models/ModelRegistryView.tsx` |
| Zero hardcoded secrets / no API key UI | **DONE** | `.env.example`, `server/config.ts`, `src/components/pages/ExtraPages.tsx` |
| Real PDF/DOCX/TXT upload & span extraction | **PARTIAL** | `server/adapters/parser.ts` (text-layer PDF/DOCX/TXT work; **no OCR for scanned PDFs**) |
| Human-in-the-loop signed decisions & immutable audit log | **DONE** | `server/routes.ts` (`/candidates/:id/decision`, `/audit`), `src/components/shortlist/` |
| Prompt-injection scan & PII masking before model calls | **DONE** | `server/adapters/safety.ts` (`maskPii`, `wrapUntrustedResume`, `scanPromptInjection`) |

### Evaluation Rubric Criteria (1–10)

| # | Criterion | Status | Proof / Gap |
| --- | --- | --- | --- |
| 1 | Problem framing & user workflow (intake → run → shortlist → sign-off) | **DONE** | Full end-to-end flow verified via live API smoke test |
| 2 | Hybrid retrieval (BM25 + dense cosine + RRF `k=60`) | **DONE** | `server/adapters/retrieval.ts`, `server/adapters/localOnnx.ts` |
| 3 | Evidence grounding (verbatim span verification, drop & log unverified claims) | **DONE** | `server/adapters/safety.ts` (`matchVerbatimSpan`), `server/adapters/gemini.ts`, `server/pipeline.ts` |
| 4 | Evaluation harness (ablation, CIs, κ, paired significance, fairness slices) | **DONE** | `server/eval/`, `npm run eval`, `eval/report.md`, `EvaluationView.tsx` |
| 5 | Real-world evaluation validity (real resumes, large qrels, live Tier 1) | **TODO** | Currently uses 50 `"Synthetic"` resumes; +6.5% gain misses ≥10% pass line |
| 6 | Model governance & cards with real measured metrics | **PARTIAL** | Cards sync measured eval metrics & `$0.00` cost, but need live-model & real-resume numbers |
| 7 | Security, privacy & threat model (PII mask, injection, GDPR erasure) | **PARTIAL** | Code defenses implemented (`/candidates/:id/data`, `safety.ts`); formal threat model doc missing |
| 8 | Bias & fairness auditing | **PARTIAL** | Experience-band parity slices computed in eval & `/fairness/slices`; broader protected-proxy tests TODO |
| 9 | Testing, traceability & engineering hygiene | **TODO** | No automated unit/integration test suite or requirement-to-test matrix yet |
| 10 | Handover readiness (docs, release tag, demo video, final report) | **PARTIAL** | This README is complete; tagged release, 8-min demo video, and final report are pending |

---

## Evaluation Harness (`npm run eval`)

Run the 4-variant ablation offline at `$0.00` cost:

```bash
FREE_MODE=true npm run eval
```

Outputs are persisted to SQLite (`eval_runs`), synced into Model Registry cards, and written to **`/eval/results.json`** and **`/eval/report.md`**.

### Latest Measured Results (`eval-a5c514a8`, `2026-12-19`)

- **Dataset:** 5 eval JDs, 50 `"Synthetic"` resumes (`index_version = onnx-bge-small-v1`)
- **Inter-rater reliability (Labeler A vs B):** Cohen's κ = **`0.697`** (80% exact agreement, 50 pairs)
- **Pass line (≥10% nDCG@10 gain over BM25, `p < 0.05`):** **NOT MET** (`+6.5%`, `p = 0.012`)

| Variant | Recall@50 | nDCG@10 (95% CI) | MRR | p95 Latency | Cost / 1k | Model | Tier | Fallback |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| BM25 | 1.0000 | 0.9053 [0.8191, 0.9693] | 0.9000 | 430 ms | $0.0000 | `okapi-bm25-local` | `tier-3-fallback` | No |
| Dense | 1.0000 | 0.9597 [0.9416, 0.9781] | 1.0000 | 2864 ms | $0.0000 | `Xenova/bge-small-en-v1.5` | `tier-2-local-onnx` | No |
| Hybrid (RRF) | 1.0000 | 0.9382 [0.9096, 0.9640] | 1.0000 | 2867 ms | $0.0000 | `rrf-k60 + Xenova/bge-small-en-v1.5` | `tier-2-local-onnx` | No |
| Hybrid + Rerank | 1.0000 | 0.9641 [0.9304, 0.9915] | 1.0000 | 2869 ms | $0.0000 | `local-overlap-rerank-fallback` | `tier-3-fallback` | Yes |

*Compared to the previous Tier 3 TF-IDF hash baseline (`Dense nDCG@10 = 0.9249`, `Hybrid = 0.9218`), switching to Tier 2 `Xenova/bge-small-en-v1.5` ONNX boosted real local Dense nDCG@10 by **`+0.0348`** (`MRR 1.0000`) at **`$0.00`** cost.*

### Known Evaluation Limits

- **Synthetic dataset:** The 50 resumes are template-generated (`is_synthetic = 1`), creating strong keyword alignment.
- **Ceiling effect:** BM25 already reaches `nDCG@10 = 0.9053` and `Recall@50 = 1.0000`, leaving less than 10% headroom for `Hybrid + Rerank` to clear the ≥10% pass line.
- **Reranker fallback:** `ENABLE_LOCAL_RERANKER` defaults to `false`, so `Hybrid + Rerank` ran the Tier 3 keyword-overlap reranker instead of `bge-reranker-base` or Tier 1 Gemini.
- **Experience-band parity warning:** In `eval-a5c514a8`, `0–4 yrs` had parity `0.44` (22% top-5 rate) and `8+ yrs` had `1.63` (81% top-5 rate), flagged for bias review (expected partially when JDs target Senior/Staff roles, but must be audited carefully).

---

## Prioritised Pending Work

| Priority | Item | Effort | Suggested Owner Role |
| :---: | --- | --- | --- |
| P0 | **Unit & integration tests** (Vitest + Supertest for auth, parser, RRF, PII mask, verbatim span check, API CRUD) | 2–3 days | Backend / QA Engineer |
| P0 | **OCR / scanned PDFs** (integrate local Tesseract/Wasm or pdf-to-image OCR fallback when text layer is empty) | 2 days | ML / Platform Engineer |
| P0 | **Skill normalisation + parsing accuracy benchmark on 50 real resumes** (measure field F1, section recall, synonym mapping) | 3 days | Applied NLP Engineer |
| P0 | **Larger, harder qrels with two independent human labelers** (non-synthetic resumes, ambiguous near-misses, fix ceiling effect, target κ ≥ 0.75) | 3–4 days | Hiring Domain / Data Annotators |
| P1 | **Live-model eval re-run** (re-run `npm run eval` with working Tier 1 free-tier Gemini key AND with `ENABLE_LOCAL_RERANKER=true`) | 0.5 day | ML Engineer |
| P1 | **Model cards with real numbers** (replace placeholder/synthetic descriptions with real-resume F1, latency, and live eval results) | 1 day | ML / Product Owner |
| P1 | **Bias / fairness test suite** (name/school/location/gap counterfactual swaps + experience-band calibration checks) | 2 days | Trust & Safety / ML Engineer |
| P1 | **Threat model document** (`docs/threat-model.md`: STRIDE covering upload parsing, prompt injection, SQLite, JWT/CSRF, PII leakage) | 1 day | Security Engineer |
| P2 | **Requirement-to-test traceability matrix** (`docs/traceability.md` mapping each spec requirement to automated test IDs) | 1 day | QA / Tech Lead |
| P2 | **Tagged release** (version bump, changelog, clean `git tag v1.0.0`, verify fresh clone CI workflow) | 0.5 day | Release / DevOps Engineer |
| P2 | **8-minute demo video** (record intake → live SSE run → verbatim citations → signed approval → eval → Free Mode toggle) | 1 day | Product / Presenter |
| P2 | **Final handover report** (synthesize architecture decisions, eval outcomes, limitations, and ethics review) | 1–2 days | Project Lead |

---

## Troubleshooting

- **`npm install` fails with `ERESOLVE`:** Run `npm install` from the project root without `--force` or `--legacy-peer-deps`. The project `.npmrc` sets the peer-dependency compatibility option automatically. Confirm Node 24 LTS is active (`node --version`); on older Node versions, install the version in `.nvmrc` and retry.
- **`tsx is not recognized`:** Run `npm install` in the project root and then `npm run seed` or `npm run doctor` using the npm scripts (which resolve the local `tsx` executable). If it persists, verify `npm ls tsx` succeeds; do not install `tsx` globally.
- **OneDrive folder slowness:** Keep the working copy outside OneDrive-synced folders, for example `C:\dev\shortlist`. Syncing `node_modules` and local SQLite files can make installs and app startup slow.
- **Windows `better-sqlite3` native install failure:** Use Node 24 LTS (the version in `.nvmrc`) and retry `npm install`; the pinned compatible release provides prebuilt Node 24 binaries, so Visual Studio Build Tools should not be needed.
- **First run pauses during `retrieve` or `npm run eval`:**
  - Normal on first run only: Tier 2 downloads `Xenova/bge-small-en-v1.5` (~33 MB) into `./models-cache/`. Subsequent runs load offline from disk and hit SQLite `embedding_cache`.
- **Tier 1 returns `403`, `404`, or `429`:**
  - Run `npm run doctor` for exact diagnostics. The pipeline never crashes; it records the reason and automatically routes to Tier 2/3.
- **Sessions reset after restarting the API:**
  - Set a persistent `JWT_SECRET` in `.env` (generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
- **Reset local database cleanly:**
  - Stop the server, delete `data/shortlist.db*`, then run `npm run seed`.

---

## Cost Statement

All three active tiers run at **$0.00**:
- **Tier 1 (`tier-1-gemini-free`):** `$0.00` when using a **Google AI Studio Free Tier project key with no billing attached**, guarded by `GEMINI_RPM` rate limiting and SQLite vector caching.
- **Tier 2 (`tier-2-local-onnx`):** `$0.00` — open-weights ONNX models executed locally on CPU (`MIT` / `Apache-2.0`).
- **Tier 3 (`tier-3-fallback`):** `$0.00` — deterministic local algorithms (`MIT`).

**How cost *could* happen if misconfigured (and how it is avoided):**
- Attaching a paid Google Cloud billing account to the project owning `GEMINI_API_KEY` and exceeding free-tier quotas could generate API charges. **Mitigation:** use a dedicated AI Studio project with **no billing linked**, keep `GEMINI_RPM=15` (or lower), and toggle **Free mode (Tiers 2–3 only)** in Settings or set `FREE_MODE=true` in `.env`.
- Deploying to a paid cloud VM/database instead of running locally would incur hosting fees. **Mitigation:** this repository is configured strictly for local execution with `./data/shortlist.db` and `./models-cache/`.
