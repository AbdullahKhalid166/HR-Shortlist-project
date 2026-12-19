import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { DB_PATH } from './config.ts';

let dbInstance: Database.Database | null = null;

export function getDb(): Database.Database {
  if (dbInstance) return dbInstance;

  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  runMigrations(db);
  dbInstance = db;
  return db;
}

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT 'Hiring Reviewer',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'reviewer',
      initials TEXT NOT NULL,
      avatar_url TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT 'Engineering',
      location TEXT NOT NULL DEFAULT 'Remote',
      status TEXT NOT NULL DEFAULT 'Active',
      owner TEXT NOT NULL DEFAULT 'Hannah Morales',
      jd_text TEXT NOT NULL DEFAULT '',
      weights_json TEXT NOT NULL DEFAULT '{"skills":35,"experience":30,"education":10,"domain":25}',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS requirements (
      id TEXT PRIMARY KEY,
      role_id TEXT NOT NULL,
      text TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('must', 'nice')),
      confidence REAL NOT NULL DEFAULT 0.9,
      source_span TEXT,
      line_no INTEGER,
      FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS resumes (
      id TEXT PRIMARY KEY,
      role_id TEXT NOT NULL,
      filename TEXT NOT NULL,
      mime TEXT NOT NULL,
      size INTEGER NOT NULL,
      parse_status TEXT NOT NULL DEFAULT 'queued',
      confidence REAL NOT NULL DEFAULT 0,
      pages INTEGER NOT NULL DEFAULT 1,
      raw_text TEXT NOT NULL DEFAULT '',
      sections_json TEXT NOT NULL DEFAULT '[]',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS candidates (
      id TEXT PRIMARY KEY,
      role_id TEXT NOT NULL,
      resume_id TEXT,
      name TEXT NOT NULL,
      initials TEXT NOT NULL,
      email TEXT NOT NULL,
      current_role TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      years_exp INTEGER NOT NULL DEFAULT 0,
      summary TEXT NOT NULL DEFAULT '',
      avatar_url TEXT,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
      FOREIGN KEY (resume_id) REFERENCES resumes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS resume_spans (
      id TEXT PRIMARY KEY,
      resume_id TEXT NOT NULL,
      field TEXT NOT NULL,
      text TEXT NOT NULL,
      page INTEGER NOT NULL DEFAULT 1,
      start_pos INTEGER NOT NULL DEFAULT 0,
      end_pos INTEGER NOT NULL DEFAULT 0,
      confidence REAL NOT NULL DEFAULT 0.9,
      section_title TEXT NOT NULL DEFAULT 'Experience',
      FOREIGN KEY (resume_id) REFERENCES resumes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY,
      role_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      state TEXT NOT NULL DEFAULT 'plan',
      iteration_count INTEGER NOT NULL DEFAULT 0,
      paused INTEGER NOT NULL DEFAULT 0,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      cost REAL NOT NULL DEFAULT 0,
      weights_json TEXT NOT NULL,
      error_message TEXT,
      FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS run_steps (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      stage TEXT NOT NULL,
      agent TEXT NOT NULL,
      tool TEXT NOT NULL,
      model_id TEXT NOT NULL,
      input_json TEXT NOT NULL DEFAULT '{}',
      output_json TEXT NOT NULL DEFAULT '{}',
      message TEXT NOT NULL DEFAULT '',
      metric TEXT,
      tone TEXT NOT NULL DEFAULT 'neutral',
      latency_ms INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'completed',
      ts TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS run_checkpoints (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      stage TEXT NOT NULL,
      iteration INTEGER NOT NULL DEFAULT 1,
      snapshot_json TEXT NOT NULL,
      ts TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS rankings (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      candidate_id TEXT NOT NULL,
      rank INTEGER NOT NULL,
      final_score INTEGER NOT NULL,
      subscores_json TEXT NOT NULL,
      bm25_rank INTEGER,
      dense_rank INTEGER,
      rerank_score REAL,
      sources_json TEXT NOT NULL DEFAULT '[]',
      gaps_json TEXT NOT NULL DEFAULT '[]',
      models_used_json TEXT NOT NULL DEFAULT '[]',
      FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE,
      FOREIGN KEY (candidate_id) REFERENCES candidates(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS evidence (
      id TEXT PRIMARY KEY,
      ranking_id TEXT NOT NULL,
      criterion TEXT NOT NULL,
      span_id TEXT NOT NULL,
      supports INTEGER NOT NULL DEFAULT 1,
      label TEXT NOT NULL,
      matched_requirement TEXT NOT NULL,
      model_id TEXT NOT NULL,
      confidence REAL NOT NULL DEFAULT 0.85,
      FOREIGN KEY (ranking_id) REFERENCES rankings(id) ON DELETE CASCADE,
      FOREIGN KEY (span_id) REFERENCES resume_spans(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS decisions (
      id TEXT PRIMARY KEY,
      candidate_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('approve', 'hold', 'reject')),
      signer_id TEXT NOT NULL,
      signer_name TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      signed_at TEXT NOT NULL,
      FOREIGN KEY (candidate_id) REFERENCES candidates(id) ON DELETE CASCADE,
      FOREIGN KEY (signer_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Pipeline',
      detail TEXT NOT NULL DEFAULT '',
      role_title TEXT NOT NULL DEFAULT '',
      ts TEXT NOT NULL,
      meta_json TEXT NOT NULL DEFAULT '{}'
    );

    CREATE TABLE IF NOT EXISTS models (
      id TEXT PRIMARY KEY,
      task TEXT NOT NULL,
      version TEXT NOT NULL,
      provider TEXT NOT NULL,
      p95_latency_ms INTEGER NOT NULL,
      cost_per_1k TEXT NOT NULL,
      cost_numeric REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      fallback_id TEXT,
      is_fallback INTEGER NOT NULL DEFAULT 0,
      card_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      target_page TEXT NOT NULL DEFAULT 'dashboard',
      unread INTEGER NOT NULL DEFAULT 1,
      ts TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS embedding_cache (
      cache_key TEXT PRIMARY KEY,
      model_id TEXT NOT NULL,
      index_version TEXT NOT NULL,
      vector_json TEXT NOT NULL,
      dim INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS eval_qrels (
      role_id TEXT NOT NULL,
      candidate_id TEXT NOT NULL,
      labeler TEXT NOT NULL CHECK(labeler IN ('A', 'B')),
      relevance INTEGER NOT NULL CHECK(relevance IN (0, 1, 2)),
      note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (role_id, candidate_id, labeler),
      FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
      FOREIGN KEY (candidate_id) REFERENCES candidates(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS eval_runs (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      mode TEXT NOT NULL,
      index_version TEXT NOT NULL,
      summary_json TEXT NOT NULL,
      report_md TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_requirements_role ON requirements(role_id);
    CREATE INDEX IF NOT EXISTS idx_resumes_role ON resumes(role_id);
    CREATE INDEX IF NOT EXISTS idx_candidates_role ON candidates(role_id);
    CREATE INDEX IF NOT EXISTS idx_spans_resume ON resume_spans(resume_id);
    CREATE INDEX IF NOT EXISTS idx_run_steps_run ON run_steps(run_id);
    CREATE INDEX IF NOT EXISTS idx_run_steps_model ON run_steps(model_id);
    CREATE INDEX IF NOT EXISTS idx_rankings_run ON rankings(run_id);
    CREATE INDEX IF NOT EXISTS idx_evidence_ranking ON evidence(ranking_id);
    CREATE INDEX IF NOT EXISTS idx_decisions_candidate ON decisions(candidate_id);
    CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_log(ts DESC);
    CREATE INDEX IF NOT EXISTS idx_eval_qrels_role ON eval_qrels(role_id);
  `);

  // Safe migrations for existing SQLite files
  const ensureColumn = (table: string, col: string, definition: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${definition}`);
    }
  };

  ensureColumn('roles', 'is_synthetic', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('roles', 'is_eval', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('resumes', 'is_synthetic', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('candidates', 'is_synthetic', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('run_steps', 'tokens_in', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('run_steps', 'tokens_out', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('run_steps', 'cost', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('run_steps', 'is_fallback', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('run_steps', 'dropped_claims', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('run_steps', 'tier', "TEXT NOT NULL DEFAULT 'tier-3-fallback'");
}

export function getAppSetting(key: string, db: Database.Database = getDb()): string | null {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function setAppSetting(key: string, value: string, db: Database.Database = getDb()): void {
  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = excluded.updated_at
  `).run(key, value, new Date().toISOString());
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
