import 'dotenv/config';
import crypto from 'crypto';
import path from 'path';

const rawKey = (process.env.GEMINI_API_KEY ?? '').trim();
export const GEMINI_API_KEY =
  rawKey && rawKey !== 'MY_GEMINI_API_KEY' && rawKey.length > 8 ? rawKey : '';

export const hasGeminiKey = () => Boolean(GEMINI_API_KEY);

export const PORT = Number(process.env.PORT || 3000);

const rawDbPath = (process.env.DB_PATH ?? '').trim() || './data/shortlist.db';
export const DB_PATH = path.resolve(process.cwd(), rawDbPath);

const rawJwt = (process.env.JWT_SECRET ?? '').trim();
export const JWT_SECRET =
  rawJwt && rawJwt !== 'MY_JWT_SECRET'
    ? rawJwt
    : crypto.randomBytes(32).toString('hex');

export const GEMINI_EMBED_MODEL =
  (process.env.GEMINI_EMBED_MODEL ?? '').trim() || 'gemini-embedding-001';
export const GEMINI_RERANK_MODEL =
  (process.env.GEMINI_RERANK_MODEL ?? '').trim() || 'gemini-2.5-flash';
export const GEMINI_JUDGE_MODEL =
  (process.env.GEMINI_JUDGE_MODEL ?? '').trim() || 'gemini-2.5-flash';
export const GEMINI_RPM = Math.max(1, Number(process.env.GEMINI_RPM || 15));

export const ENV_FREE_MODE = (process.env.FREE_MODE ?? '').trim().toLowerCase() === 'true';

export const LOCAL_EMBED_MODEL =
  (process.env.LOCAL_EMBED_MODEL ?? '').trim() || 'Xenova/bge-small-en-v1.5';
export const LOCAL_RERANK_MODEL =
  (process.env.LOCAL_RERANK_MODEL ?? '').trim() || 'Xenova/bge-reranker-base';
export const LOCAL_MODELS_CACHE = path.resolve(
  process.cwd(),
  (process.env.LOCAL_MODELS_CACHE ?? '').trim() || './models-cache'
);
export const ENABLE_LOCAL_RERANKER =
  (process.env.ENABLE_LOCAL_RERANKER ?? '').trim().toLowerCase() === 'true';

export const DEMO_REVIEWER_EMAIL = (
  process.env.DEMO_REVIEWER_EMAIL || 'hannah.morales@northwind.io'
)
  .trim()
  .toLowerCase();

export const DEMO_REVIEWER_NAME = process.env.DEMO_REVIEWER_NAME || 'Hannah Morales';
export const DEMO_REVIEWER_TITLE = process.env.DEMO_REVIEWER_TITLE || 'VP Engineering';
export const DEMO_REVIEWER_PASSWORD =
  process.env.DEMO_REVIEWER_PASSWORD || 'shortlist-demo';
