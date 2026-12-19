import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import {
  DB_PATH,
  ENV_FREE_MODE,
  GEMINI_API_KEY,
  GEMINI_EMBED_MODEL,
  GEMINI_JUDGE_MODEL,
  GEMINI_RERANK_MODEL,
  GEMINI_RPM,
  hasGeminiKey,
  LOCAL_EMBED_MODEL,
  LOCAL_MODELS_CACHE,
  LOCAL_RERANK_MODEL,
  ENABLE_LOCAL_RERANKER,
} from './config.ts';
import { getDb, getAppSetting } from './db.ts';

function status(ok: boolean | 'warn', label: string, detail: string, fix?: string) {
  const icon = ok === true ? 'PASS' : ok === 'warn' ? 'WARN' : 'FAIL';
  console.log(`[${icon}] ${label}: ${detail}`);
  if (fix) console.log(`       Fix: ${fix}`);
}

async function runDoctor() {
  console.log('\n=== Shortlist Local Environment Doctor ===\n');

  // 1. Node.js version check (20+)
  const major = Number(process.versions.node.split('.')[0]);
  if (major >= 20) {
    status(true, 'Node.js', `v${process.versions.node} (>= 20 required)`);
  } else {
    status(
      false,
      'Node.js',
      `v${process.versions.node} is too old`,
      'Install Node.js 20 LTS or newer from https://nodejs.org/'
    );
  }

  // 2. .env file check
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    status(true, '.env file', `Found at ${envPath}`);
  } else {
    status(
      'warn',
      '.env file',
      'Not found (using safe defaults + local tiers)',
      process.platform === 'win32'
        ? 'Run: copy .env.example .env'
        : 'Run: cp .env.example .env'
    );
  }

  const jwtSet = Boolean((process.env.JWT_SECRET ?? '').trim());
  status(
    jwtSet ? true : 'warn',
    'JWT_SECRET',
    jwtSet ? 'Set in environment' : 'Empty (ephemeral secret generated per boot; sessions reset on restart)',
    jwtSet
      ? undefined
      : 'Optional: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
  );

  // 3. SQLite + better-sqlite3 native module check
  let dbFreeMode = false;
  try {
    const db = getDb();
    const roles = (db.prepare('SELECT COUNT(*) as c FROM roles WHERE is_eval = 0').get() as { c: number }).c;
    const evalRoles = (db.prepare('SELECT COUNT(*) as c FROM roles WHERE is_eval = 1').get() as { c: number }).c;
    const resumes = (db.prepare('SELECT COUNT(*) as c FROM resumes').get() as { c: number }).c;
    const cachedVecs = (db.prepare('SELECT COUNT(*) as c FROM embedding_cache').get() as { c: number }).c;
    dbFreeMode = getAppSetting('free_mode', db) === 'true';
    status(
      true,
      'SQLite DB',
      `${DB_PATH} (${roles} workspace role(s), ${evalRoles} eval JD(s), ${resumes} resume(s), ${cachedVecs} cached vector(s))`
    );
    if (roles === 0) {
      status('warn', 'Seed data', 'Workspace has 0 roles', 'Run: npm run seed');
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    status(
      false,
      'SQLite DB',
      `Failed to open ${DB_PATH}: ${msg}`,
      process.platform === 'win32'
        ? 'If better-sqlite3 failed to compile on Windows, run: npm install --global --production windows-build-tools (or install Visual Studio Build Tools "Desktop development with C++" + Python 3) and re-run npm install.'
        : 'Re-run npm rebuild better-sqlite3 or ensure the directory is writable.'
    );
  }

  // 4. Local ONNX models cache check
  try {
    if (!fs.existsSync(LOCAL_MODELS_CACHE)) {
      fs.mkdirSync(LOCAL_MODELS_CACHE, { recursive: true });
    }
    const entries = fs.readdirSync(LOCAL_MODELS_CACHE);
    status(
      true,
      'Local models cache',
      `${LOCAL_MODELS_CACHE} (${entries.length} item(s) cached) — embed=${LOCAL_EMBED_MODEL}, rerank=${ENABLE_LOCAL_RERANKER ? LOCAL_RERANK_MODEL : 'disabled (overlap reranker)'}`
    );
  } catch (err) {
    status(
      'warn',
      'Local models cache',
      `Cannot write to ${LOCAL_MODELS_CACHE}: ${err instanceof Error ? err.message : String(err)}`,
      'Ensure folder permissions allow write access or change LOCAL_MODELS_CACHE in .env.'
    );
  }

  // 5. Free mode & Gemini free-tier check
  const freeMode = ENV_FREE_MODE || dbFreeMode;
  if (freeMode) {
    status(
      true,
      'Free mode',
      'ON — Tier 1 (Gemini) is disabled. Shortlist will run Tiers 2–3 strictly offline/free.'
    );
  } else if (!hasGeminiKey()) {
    status(
      'warn',
      'Gemini API key',
      'Not set — running free local Tiers 2–3 only ($0.00 cost)',
      'Optional: get a free key (no billing) at https://aistudio.google.com/apikey and set GEMINI_API_KEY in .env.'
    );
  } else {
    status(true, 'Gemini API key', `Configured (rate limit: ${GEMINI_RPM} req/min)`);
    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

    // Check embedding model
    try {
      const res = await ai.models.embedContent({
        model: GEMINI_EMBED_MODEL,
        contents: ['health check'],
      });
      const dim = res.embeddings?.[0]?.values?.length ?? 0;
      status(true, `Tier 1 Embed (${GEMINI_EMBED_MODEL})`, `Reachable (dim=${dim})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const fix = /403|PERMISSION_DENIED|billing/i.test(msg)
        ? 'Your key/project has no free-tier access. Create a fresh free-tier project key in Google AI Studio (no billing), or set FREE_MODE=true to use local ONNX Tier 2.'
        : /404|not found|no longer available/i.test(msg)
        ? `Update GEMINI_EMBED_MODEL in .env to a currently available embedding model.`
        : /429|quota|rate/i.test(msg)
        ? `Free-tier rate limit hit. Lower GEMINI_RPM in .env or enable Free mode.`
        : 'Shortlist will automatically fall back to Tier 2 (local ONNX) or Tier 3 (TF-IDF).';
      status('warn', `Tier 1 Embed (${GEMINI_EMBED_MODEL})`, msg.slice(0, 180), fix);
    }

    // Check rerank/judge model
    try {
      const res = await ai.interactions.create({
        model: GEMINI_RERANK_MODEL,
        input: 'Reply with {"ok":true}',
        store: false,
      });
      const out = (res as { output_text?: string }).output_text ?? '';
      status(true, `Tier 1 Flash (${GEMINI_RERANK_MODEL})`, `Reachable (sample="${out.trim().slice(0, 40)}")`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const fix = /404|no longer available/i.test(msg)
        ? `Update GEMINI_RERANK_MODEL and GEMINI_JUDGE_MODEL in .env to the model ID suggested in the error message (or enable FREE_MODE=true).`
        : /403|PERMISSION_DENIED|billing/i.test(msg)
        ? 'Free tier unavailable on this GCP project. Use a free AI Studio key or set FREE_MODE=true.'
        : /429|quota|rate/i.test(msg)
        ? `Free-tier rate limit hit. Lower GEMINI_RPM in .env or enable Free mode.`
        : 'Shortlist will automatically fall back to Tier 2/3.';
      status('warn', `Tier 1 Flash (${GEMINI_RERANK_MODEL})`, msg.slice(0, 180), fix);
    }

    if (GEMINI_JUDGE_MODEL !== GEMINI_RERANK_MODEL) {
      status(true, 'Judge model ID', `Configured as ${GEMINI_JUDGE_MODEL}`);
    }
  }

  console.log('\n=== Active Cost Policy ===');
  console.log('All tiers default to $0.00 (Gemini free tier, local ONNX models, or deterministic local fallback).');
  console.log('Start the app with: npm run dev (API :3000, Client :5173)\n');
}

runDoctor().catch((err) => {
  console.error('[doctor] error:', err);
  process.exit(1);
});
