import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { getAppSetting, getDb, setAppSetting } from './db.ts';
import {
  clearAuthCookie,
  csrfGuard,
  hashPassword,
  requireAuth,
  setAuthCookie,
  signToken,
  verifyPassword,
} from './auth.ts';
import { LocalDocumentParser } from './adapters/parser.ts';
import { extractRequirementsFromJd } from './adapters/retrieval.ts';
import {
  retryRunFromStage,
  runEmitter,
  startPipelineRun,
  togglePauseRun,
  type PipelineState,
} from './pipeline.ts';
import { openApiSpec } from './openapi.ts';
import {
  ENABLE_LOCAL_RERANKER,
  ENV_FREE_MODE,
  GEMINI_EMBED_MODEL,
  GEMINI_JUDGE_MODEL,
  GEMINI_RERANK_MODEL,
  GEMINI_RPM,
  LOCAL_EMBED_MODEL,
  LOCAL_MODELS_CACHE,
  LOCAL_RERANK_MODEL,
  hasGeminiKey,
} from './config.ts';
import { isFreeModeEnabled } from './adapters/gemini.ts';
import { cohensKappa, percentile } from './eval/metrics.ts';
import { runEvaluationHarness, type EvalSummary } from './eval/runner.ts';
import { seedSyntheticEvalSet } from './eval/syntheticSeed.ts';

export const apiRouter = express.Router();

// Standard error helper
function sendError(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ error: { code, message } });
}

// General rate limiter
const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => sendError(res, 429, 'RATE_LIMITED', 'Too many requests. Please slow down.'),
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => sendError(res, 429, 'AUTH_RATE_LIMITED', 'Too many authentication attempts. Try again later.'),
});

apiRouter.use(generalLimiter);
apiRouter.use(csrfGuard);

// OpenAPI 3.1 JSON (public)
apiRouter.get('/openapi.json', (_req, res) => {
  res.json(openApiSpec);
});

// ==================== AUTH ====================
const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

apiRouter.post('/auth/login', authLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Valid email and password are required.');
    return;
  }

  const db = getDb();
  const user = db
    .prepare(
      'SELECT id, email, name, title, role, initials, avatar_url, password_hash FROM users WHERE lower(email) = ?'
    )
    .get(parsed.data.email.trim().toLowerCase()) as
    | {
        id: string;
        email: string;
        name: string;
        title: string;
        role: string;
        initials: string;
        avatar_url: string | null;
        password_hash: string;
      }
    | undefined;

  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    sendError(res, 401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
    return;
  }

  const safeUser = {
    id: user.id,
    email: user.email,
    name: user.name,
    title: user.title,
    role: user.role,
    initials: user.initials,
    avatar_url: user.avatar_url,
  };
  const token = signToken(safeUser);
  setAuthCookie(res, token);
  res.json({ user: safeUser, geminiEnabled: hasGeminiKey() });
});

const registerSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(6).max(128),
  title: z.string().max(80).optional(),
});

apiRouter.post('/auth/register', authLimiter, (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Provide name, valid email, and password (6+ chars).');
    return;
  }

  const db = getDb();
  const email = parsed.data.email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email);
  if (existing) {
    sendError(res, 409, 'EMAIL_EXISTS', 'An account with this email already exists.');
    return;
  }

  const id = `user-${crypto.randomUUID().slice(0, 8)}`;
  const name = parsed.data.name.trim();
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const safeUser = {
    id,
    email,
    name,
    title: parsed.data.title?.trim() || 'Hiring Reviewer',
    role: 'reviewer',
    initials: initials || 'HR',
    avatar_url: null,
  };

  db.prepare(`
    INSERT INTO users (id, email, name, title, password_hash, role, initials, avatar_url, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)
  `).run(
    id,
    email,
    name,
    safeUser.title,
    hashPassword(parsed.data.password),
    safeUser.role,
    safeUser.initials,
    new Date().toISOString()
  );

  const token = signToken(safeUser);
  setAuthCookie(res, token);
  res.status(201).json({ user: safeUser, geminiEnabled: hasGeminiKey() });
});

apiRouter.post('/auth/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

apiRouter.get('/auth/me', requireAuth, (req, res) => {
  res.json({
    user: req.user,
    geminiEnabled: hasGeminiKey(),
    freeMode: isFreeModeEnabled(),
  });
});

// Protect every route below
apiRouter.use(requireAuth);

// ==================== HELPERS ====================
function formatRole(roleRow: any) {
  const db = getDb();
  const reqs = db
    .prepare('SELECT id, text, type, confidence, source_span, line_no FROM requirements WHERE role_id = ?')
    .all(roleRow.id) as {
    id: string;
    text: string;
    type: 'must' | 'nice';
    confidence: number;
    source_span: string | null;
    line_no: number | null;
  }[];

  const resumesCount = (
    db.prepare('SELECT COUNT(*) as c FROM resumes WHERE role_id = ?').get(roleRow.id) as { c: number }
  ).c;
  const parsedCount = (
    db
      .prepare("SELECT COUNT(*) as c FROM resumes WHERE role_id = ? AND parse_status = 'parsed'")
      .get(roleRow.id) as { c: number }
  ).c;

  const latestRun = db
    .prepare('SELECT id, status, state, started_at, finished_at, duration_ms FROM runs WHERE role_id = ? ORDER BY started_at DESC LIMIT 1')
    .get(roleRow.id) as
    | { id: string; status: string; state: string; started_at: string; finished_at: string | null; duration_ms: number }
    | undefined;

  let shortlistedCount = 0;
  let signedCount = 0;
  let pendingReviewCount = 0;

  if (latestRun) {
    shortlistedCount = (
      db.prepare('SELECT COUNT(*) as c FROM rankings WHERE run_id = ?').get(latestRun.id) as { c: number }
    ).c;
    const candDecisions = db
      .prepare(`
        SELECT r.candidate_id,
               (SELECT action FROM decisions d WHERE d.candidate_id = r.candidate_id ORDER BY signed_at DESC LIMIT 1) as latest_action
        FROM rankings r
        WHERE r.run_id = ?
      `)
      .all(latestRun.id) as { candidate_id: string; latest_action: string | null }[];
    signedCount = candDecisions.filter((d) => Boolean(d.latest_action)).length;
    pendingReviewCount = candDecisions.filter((d) => !d.latest_action).length;
  }

  return {
    id: roleRow.id,
    title: roleRow.title,
    department: roleRow.department,
    location: roleRow.location,
    resumesCount,
    shortlistedCount,
    pendingReviewCount,
    lastRunAt: latestRun
      ? new Date(latestRun.started_at).toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'Not run yet',
    status: roleRow.status as 'Active' | 'In Review' | 'Completed',
    owner: roleRow.owner,
    reviewers: [{ name: roleRow.owner, initials: roleRow.owner.split(/\s+/).slice(0, 2).map((p: string) => p[0]?.toUpperCase() ?? '').join('') || 'HR' }],
    funnel: [
      { label: 'Parsed', count: parsedCount },
      { label: 'Retrieved', count: shortlistedCount },
      { label: 'Shortlisted', count: shortlistedCount },
      { label: 'Signed', count: signedCount },
    ],
    jdSummary: roleRow.jd_text,
    weights: JSON.parse(roleRow.weights_json || '{"skills":35,"experience":30,"education":10,"domain":25}'),
    isSample: roleRow.is_sample === 1,
    isSynthetic: roleRow.is_synthetic === 1,
    isEval: roleRow.is_eval === 1,
    latestRunId: latestRun?.id ?? null,
    requirements: reqs.map((r) => ({
      id: r.id,
      label: r.text,
      type: r.type === 'must' ? 'must-have' : 'nice-to-have',
      confidence: r.confidence,
      sourceSpan: r.source_span ?? undefined,
      lineNo: r.line_no ?? undefined,
    })),
  };
}

// ==================== ROLES ====================
const createRoleSchema = z.object({
  title: z.string().min(2).max(120),
  department: z.string().max(80).optional(),
  location: z.string().max(80).optional(),
  jdText: z.string().max(20000).optional(),
  weights: z
    .object({
      skills: z.number().min(0).max(100),
      experience: z.number().min(0).max(100),
      education: z.number().min(0).max(100),
      domain: z.number().min(0).max(100),
    })
    .optional(),
  requirements: z
    .array(
      z.object({
        id: z.string().optional(),
        label: z.string().min(1).max(160),
        type: z.enum(['must-have', 'nice-to-have']),
        confidence: z.number().optional(),
        sourceSpan: z.string().optional(),
      })
    )
    .optional(),
});

apiRouter.get('/roles', (req, res) => {
  const db = getDb();
  const includeEval = req.query.includeEval === 'true';
  const rows = includeEval
    ? db.prepare('SELECT * FROM roles ORDER BY is_eval ASC, created_at DESC').all()
    : db.prepare('SELECT * FROM roles WHERE is_eval = 0 ORDER BY created_at DESC').all();
  res.json({ roles: rows.map(formatRole) });
});

apiRouter.get('/roles/:id', (req, res) => {
  const db = getDb();
  const row = db.prepare('SELECT * FROM roles WHERE id = ?').get(req.params.id);
  if (!row) {
    sendError(res, 404, 'ROLE_NOT_FOUND', 'Role not found.');
    return;
  }
  res.json({ role: formatRole(row) });
});

apiRouter.post('/roles', (req, res) => {
  const parsed = createRoleSchema.safeParse(req.body);
  if (!parsed.success) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Invalid role payload.');
    return;
  }

  const db = getDb();
  const id = `role-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const weights = parsed.data.weights ?? { skills: 35, experience: 30, education: 10, domain: 25 };

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO roles (id, title, department, location, status, owner, jd_text, weights_json, is_sample, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'Active', ?, ?, ?, 0, ?, ?)
    `).run(
      id,
      parsed.data.title.trim(),
      parsed.data.department?.trim() || 'Engineering',
      parsed.data.location?.trim() || 'Remote',
      req.user!.name,
      parsed.data.jdText ?? '',
      JSON.stringify(weights),
      now,
      now
    );

    if (parsed.data.requirements?.length) {
      const ins = db.prepare(
        'INSERT INTO requirements (id, role_id, text, type, confidence, source_span, line_no) VALUES (?, ?, ?, ?, ?, ?, NULL)'
      );
      for (const r of parsed.data.requirements) {
        ins.run(
          r.id || `req-${crypto.randomUUID().slice(0, 8)}`,
          id,
          r.label.trim(),
          r.type === 'must-have' ? 'must' : 'nice',
          r.confidence ?? 0.9,
          r.sourceSpan ?? null
        );
      }
    }

    db.prepare(`
      INSERT INTO audit_log (id, actor, action, target, category, detail, role_title, ts, meta_json)
      VALUES (?, ?, 'Created role', ?, 'Pipeline', 'New role created via API.', ?, ?, '{}')
    `).run(`aud-${crypto.randomUUID().slice(0, 8)}`, req.user!.name, parsed.data.title.trim(), parsed.data.title.trim(), now);
  });
  tx();

  const created = db.prepare('SELECT * FROM roles WHERE id = ?').get(id);
  res.status(201).json({ role: formatRole(created) });
});

apiRouter.patch('/roles/:id', (req, res) => {
  const parsed = createRoleSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Invalid role update payload.');
    return;
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM roles WHERE id = ?').get(req.params.id) as any;
  if (!existing) {
    sendError(res, 404, 'ROLE_NOT_FOUND', 'Role not found.');
    return;
  }

  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE roles
      SET title = ?, department = ?, location = ?, jd_text = ?, weights_json = ?, updated_at = ?
      WHERE id = ?
    `).run(
      parsed.data.title?.trim() ?? existing.title,
      parsed.data.department?.trim() ?? existing.department,
      parsed.data.location?.trim() ?? existing.location,
      parsed.data.jdText ?? existing.jd_text,
      parsed.data.weights ? JSON.stringify(parsed.data.weights) : existing.weights_json,
      now,
      existing.id
    );

    if (parsed.data.requirements) {
      db.prepare('DELETE FROM requirements WHERE role_id = ?').run(existing.id);
      const ins = db.prepare(
        'INSERT INTO requirements (id, role_id, text, type, confidence, source_span, line_no) VALUES (?, ?, ?, ?, ?, ?, NULL)'
      );
      for (const r of parsed.data.requirements) {
        ins.run(
          r.id || `req-${crypto.randomUUID().slice(0, 8)}`,
          existing.id,
          r.label.trim(),
          r.type === 'must-have' ? 'must' : 'nice',
          r.confidence ?? 0.9,
          r.sourceSpan ?? null
        );
      }
    }
  });
  tx();

  const updated = db.prepare('SELECT * FROM roles WHERE id = ?').get(existing.id);
  res.json({ role: formatRole(updated) });
});

apiRouter.delete('/roles/:id', (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT id, title FROM roles WHERE id = ?').get(req.params.id) as
    | { id: string; title: string }
    | undefined;
  if (!existing) {
    sendError(res, 404, 'ROLE_NOT_FOUND', 'Role not found.');
    return;
  }

  db.prepare('DELETE FROM roles WHERE id = ?').run(existing.id);
  db.prepare(`
    INSERT INTO audit_log (id, actor, action, target, category, detail, role_title, ts, meta_json)
    VALUES (?, ?, 'Deleted role', ?, 'Privacy', 'Hard-deleted role and cascading resumes/runs.', ?, ?, '{}')
  `).run(`aud-${crypto.randomUUID().slice(0, 8)}`, req.user!.name, existing.title, existing.title, new Date().toISOString());

  res.json({ ok: true, id: existing.id });
});

apiRouter.post('/roles/:id/extract-requirements', (req, res) => {
  const db = getDb();
  const role = db.prepare('SELECT id, jd_text, title FROM roles WHERE id = ?').get(req.params.id) as
    | { id: string; jd_text: string; title: string }
    | undefined;
  if (!role) {
    sendError(res, 404, 'ROLE_NOT_FOUND', 'Role not found.');
    return;
  }

  const jdText =
    typeof req.body?.jdText === 'string' && req.body.jdText.trim().length > 0
      ? req.body.jdText
      : role.jd_text;

  const extracted = extractRequirementsFromJd(jdText);
  const tx = db.transaction(() => {
    db.prepare('UPDATE roles SET jd_text = ?, updated_at = ? WHERE id = ?').run(
      jdText,
      new Date().toISOString(),
      role.id
    );
    db.prepare('DELETE FROM requirements WHERE role_id = ?').run(role.id);
    const ins = db.prepare(
      'INSERT INTO requirements (id, role_id, text, type, confidence, source_span, line_no) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    extracted.forEach((r, idx) => {
      ins.run(
        `req-${crypto.randomUUID().slice(0, 8)}`,
        role.id,
        r.text,
        r.type,
        r.confidence,
        r.sourceSpan ?? null,
        idx + 1
      );
    });
  });
  tx();

  const updated = db.prepare('SELECT * FROM roles WHERE id = ?').get(role.id);
  res.json({
    requirements: formatRole(updated).requirements,
  });
});

// ==================== RESUMES (Upload + Parse) ====================
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 20 },
  fileFilter: (_req, file, cb) => {
    const okExt = /\.(pdf|docx|txt)$/i.test(file.originalname);
    const okMime = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
      'application/octet-stream',
    ].includes(file.mimetype);
    if (okExt || okMime) cb(null, true);
    else cb(new Error('Only PDF, DOCX, and TXT resumes are supported.'));
  },
});

const parser = new LocalDocumentParser();

apiRouter.get('/roles/:id/resumes', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT id, role_id, filename, mime, size, parse_status, confidence, pages, is_sample, created_at FROM resumes WHERE role_id = ? ORDER BY created_at DESC'
    )
    .all(req.params.id) as any[];

  res.json({
    resumes: rows.map((r) => ({
      id: r.id,
      roleId: r.role_id,
      filename: r.filename,
      mime: r.mime,
      size: r.size,
      parseStatus: r.parse_status,
      confidence: Math.round((r.confidence ?? 0) * 100),
      pages: r.pages,
      isSample: r.is_sample === 1,
      isSynthetic: r.is_synthetic === 1,
      createdAt: r.created_at,
    })),
  });
});

apiRouter.post('/roles/:id/resumes', upload.array('files', 20), async (req, res) => {
  const db = getDb();
  const role = db.prepare('SELECT id, title FROM roles WHERE id = ?').get(req.params.id) as
    | { id: string; title: string }
    | undefined;
  if (!role) {
    sendError(res, 404, 'ROLE_NOT_FOUND', 'Role not found.');
    return;
  }

  const files = (req.files as Express.Multer.File[]) ?? [];
  if (files.length === 0) {
    sendError(res, 400, 'NO_FILES', 'Attach at least one PDF, DOCX, or TXT file.');
    return;
  }

  const results: any[] = [];
  const now = new Date().toISOString();

  for (const file of files) {
    const resumeId = `res-${crypto.randomUUID().slice(0, 8)}`;
    const safeFilename = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);

    try {
      const parsed = await parser.parse(file.buffer, safeFilename, file.mimetype);
      const tx = db.transaction(() => {
        db.prepare(`
          INSERT INTO resumes (id, role_id, filename, mime, size, parse_status, confidence, pages, raw_text, sections_json, is_sample, created_at)
          VALUES (?, ?, ?, ?, ?, 'parsed', ?, ?, ?, ?, 0, ?)
        `).run(
          resumeId,
          role.id,
          safeFilename,
          file.mimetype,
          file.size,
          parsed.confidence,
          parsed.pages,
          parsed.rawText,
          JSON.stringify(parsed.sections),
          now
        );

        const candId = `cand-${resumeId.replace('res-', '')}`;
        db.prepare(`
          INSERT INTO candidates (id, role_id, resume_id, name, initials, email, current_role, location, years_exp, summary, avatar_url, is_sample, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?)
        `).run(
          candId,
          role.id,
          resumeId,
          parsed.candidate.name,
          parsed.candidate.initials,
          parsed.candidate.email,
          parsed.candidate.currentRole,
          parsed.candidate.location,
          parsed.candidate.yearsExp,
          parsed.candidate.summary,
          now
        );

        const insSpan = db.prepare(`
          INSERT INTO resume_spans (id, resume_id, field, text, page, start_pos, end_pos, confidence, section_title)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        parsed.spans.forEach((sp, idx) => {
          insSpan.run(
            `span-${resumeId}-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`,
            resumeId,
            sp.field,
            sp.text,
            sp.page,
            sp.startPos,
            sp.endPos,
            sp.confidence,
            sp.sectionTitle
          );
        });

        db.prepare(`
          INSERT INTO audit_log (id, actor, action, target, category, detail, role_title, ts, meta_json)
          VALUES (?, ?, 'Uploaded resume', ?, 'Pipeline', ?, ?, ?, ?)
        `).run(
          `aud-${crypto.randomUUID().slice(0, 8)}`,
          req.user!.name,
          safeFilename,
          `Parsed ${parsed.pages} page(s), ${parsed.spans.length} spans (${Math.round(parsed.confidence * 100)}% confidence).`,
          role.title,
          now,
          JSON.stringify({ resumeId, spans: parsed.spans.length })
        );
      });
      tx();

      results.push({
        id: resumeId,
        roleId: role.id,
        filename: safeFilename,
        mime: file.mimetype,
        size: file.size,
        parseStatus: 'parsed',
        confidence: Math.round(parsed.confidence * 100),
        pages: parsed.pages,
        isSample: false,
        createdAt: now,
      });
    } catch (err) {
      results.push({
        id: resumeId,
        roleId: role.id,
        filename: safeFilename,
        mime: file.mimetype,
        size: file.size,
        parseStatus: 'failed',
        confidence: 0,
        pages: 0,
        error: err instanceof Error ? err.message : 'Failed to parse document.',
      });
    }
  }

  res.status(201).json({ resumes: results });
});

function handleDeleteResume(req: Request, res: Response) {
  const resumeId = req.params.resumeId || req.params.id;
  const db = getDb();
  const row = db
    .prepare(
      'SELECT r.id, r.filename, r.role_id, ro.title as role_title FROM resumes r JOIN roles ro ON ro.id = r.role_id WHERE r.id = ?'
    )
    .get(resumeId) as { id: string; filename: string; role_id: string; role_title: string } | undefined;

  if (!row) {
    sendError(res, 404, 'RESUME_NOT_FOUND', 'Resume not found.');
    return;
  }

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM resumes WHERE id = ?').run(row.id);
    db.prepare(`
      INSERT INTO audit_log (id, actor, action, target, category, detail, role_title, ts, meta_json)
      VALUES (?, ?, 'Deleted resume', ?, 'Privacy', 'Hard-deleted resume, spans, and linked candidate record.', ?, ?, '{}')
    `).run(
      `aud-${crypto.randomUUID().slice(0, 8)}`,
      req.user!.name,
      row.filename,
      row.role_title,
      new Date().toISOString()
    );
  });
  tx();

  res.json({ ok: true, id: row.id });
}

apiRouter.delete('/roles/:roleId/resumes/:resumeId', handleDeleteResume);
apiRouter.delete('/resumes/:id', handleDeleteResume);

// ==================== RUNS & SSE ====================
const launchRunSchema = z.object({
  weights: z
    .object({
      skills: z.number().min(0).max(100),
      experience: z.number().min(0).max(100),
      education: z.number().min(0).max(100),
      domain: z.number().min(0).max(100),
    })
    .optional(),
});

apiRouter.post('/roles/:id/runs', (req, res) => {
  const parsed = launchRunSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Invalid weights payload.');
    return;
  }

  const db = getDb();
  const role = db
    .prepare('SELECT id, weights_json FROM roles WHERE id = ?')
    .get(req.params.id) as { id: string; weights_json: string } | undefined;
  if (!role) {
    sendError(res, 404, 'ROLE_NOT_FOUND', 'Role not found.');
    return;
  }

  const resumeCount = (
    db.prepare("SELECT COUNT(*) as c FROM resumes WHERE role_id = ? AND parse_status = 'parsed'").get(role.id) as {
      c: number;
    }
  ).c;
  if (resumeCount === 0) {
    sendError(res, 400, 'NO_RESUMES', 'Upload at least one parsed resume before launching a run.');
    return;
  }

  const weights =
    parsed.data.weights ?? JSON.parse(role.weights_json || '{"skills":35,"experience":30,"education":10,"domain":25}');
  db.prepare('UPDATE roles SET weights_json = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(weights),
    new Date().toISOString(),
    role.id
  );

  const runId = startPipelineRun(role.id, weights, req.user!.name);
  res.status(202).json({ run_id: runId, roleId: role.id, status: 'running' });
});

apiRouter.get('/runs', (req, res) => {
  const db = getDb();
  const roleId = typeof req.query.roleId === 'string' ? req.query.roleId : undefined;
  const rows = (
    roleId
      ? db
          .prepare(
            'SELECT ru.*, ro.title as role_title FROM runs ru JOIN roles ro ON ro.id = ru.role_id WHERE ru.role_id = ? ORDER BY ru.started_at DESC LIMIT 25'
          )
          .all(roleId)
      : db
          .prepare(
            'SELECT ru.*, ro.title as role_title FROM runs ru JOIN roles ro ON ro.id = ru.role_id ORDER BY ru.started_at DESC LIMIT 25'
          )
          .all()
  ) as any[];

  res.json({
    runs: rows.map((r) => {
      const shortlisted = (
        db.prepare('SELECT COUNT(*) as c FROM rankings WHERE run_id = ?').get(r.id) as { c: number }
      ).c;
      const modelRows = db
        .prepare('SELECT DISTINCT model_id FROM run_steps WHERE run_id = ?')
        .all(r.id) as { model_id: string }[];
      return {
        id: r.id,
        roleId: r.role_id,
        roleTitle: r.role_title,
        status: r.status,
        state: r.state,
        iterationCount: r.iteration_count,
        paused: r.paused === 1,
        startedAt: r.started_at,
        finishedAt: r.finished_at,
        durationMs: r.duration_ms,
        duration: `${(Math.max(100, r.duration_ms) / 1000).toFixed(1)}s`,
        cost: r.cost,
        resumesProcessed: shortlisted || (db.prepare('SELECT COUNT(*) as c FROM resumes WHERE role_id = ?').get(r.role_id) as { c: number }).c,
        shortlisted,
        models: modelRows.map((m) => m.model_id),
        timestamp: new Date(r.started_at).toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
    }),
  });
});

apiRouter.get('/runs/:id', (req, res) => {
  const db = getDb();
  const r = db
    .prepare('SELECT ru.*, ro.title as role_title FROM runs ru JOIN roles ro ON ro.id = ru.role_id WHERE ru.id = ?')
    .get(req.params.id) as any;
  if (!r) {
    sendError(res, 404, 'RUN_NOT_FOUND', 'Run not found.');
    return;
  }

  const traces = (
    db.prepare('SELECT * FROM run_steps WHERE run_id = ? ORDER BY ts ASC').all(r.id) as any[]
  ).map((t) => ({
    id: t.id,
    timestamp: new Date(t.ts).toLocaleTimeString('en-US', { hour12: false }),
    stage: t.stage,
    agent: t.agent,
    toolCall: t.tool,
    modelId: t.model_id,
    tier: t.tier ?? 'tier-3-fallback',
    message: t.message,
    metric: t.metric ?? undefined,
    detailPayload: (() => {
      try {
        return JSON.stringify(JSON.parse(t.output_json), null, 2);
      } catch {
        return t.output_json;
      }
    })(),
    tone: t.tone,
    latencyMs: t.latency_ms ?? 0,
    tokensIn: t.tokens_in ?? 0,
    tokensOut: t.tokens_out ?? 0,
    cost: t.cost ?? 0,
    isFallback: t.is_fallback === 1,
    droppedClaims: t.dropped_claims ?? 0,
  }));

  res.json({
    run: {
      id: r.id,
      roleId: r.role_id,
      roleTitle: r.role_title,
      status: r.status,
      state: r.state,
      iterationCount: r.iteration_count,
      paused: r.paused === 1,
      startedAt: r.started_at,
      finishedAt: r.finished_at,
      durationMs: r.duration_ms,
      cost: r.cost,
      weights: JSON.parse(r.weights_json || '{}'),
      errorMessage: r.error_message ?? null,
      traces,
    },
  });
});

apiRouter.get('/runs/:id/events', (req, res) => {
  const runId = req.params.id;
  const db = getDb();
  const run = db.prepare('SELECT id, status, state, iteration_count, duration_ms, cost FROM runs WHERE id = ?').get(runId) as any;
  if (!run) {
    sendError(res, 404, 'RUN_NOT_FOUND', 'Run not found.');
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const send = (payload: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  send({
    type: 'snapshot',
    runId,
    status: run.status,
    stage: run.state,
    iteration: run.iteration_count,
    elapsedMs: run.duration_ms,
    cost: run.cost,
  });

  const listener = (event: Record<string, unknown>) => {
    send(event);
  };
  runEmitter.on(`run:${runId}`, listener);

  const heartbeat = setInterval(() => {
    res.write(': keepalive\n\n');
  }, 15000);

  req.on('close', () => {
    clearInterval(heartbeat);
    runEmitter.off(`run:${runId}`, listener);
  });
});

apiRouter.post('/runs/:id/pause', (req, res) => {
  try {
    const result = togglePauseRun(req.params.id);
    res.json(result);
  } catch {
    sendError(res, 404, 'RUN_NOT_FOUND', 'Run not found.');
  }
});

apiRouter.post('/runs/:id/retry-step', (req, res) => {
  try {
    const stage = typeof req.body?.stage === 'string' ? (req.body.stage as PipelineState) : undefined;
    const result = retryRunFromStage(req.params.id, stage, req.user!.name);
    res.json(result);
  } catch {
    sendError(res, 404, 'RUN_NOT_FOUND', 'Run not found.');
  }
});

apiRouter.get('/runs/:id/checkpoints', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, run_id, stage, iteration, snapshot_json, ts FROM run_checkpoints WHERE run_id = ? ORDER BY ts ASC')
    .all(req.params.id) as any[];
  res.json({
    checkpoints: rows.map((cp) => ({
      id: cp.id,
      runId: cp.run_id,
      stage: cp.stage,
      iteration: cp.iteration,
      snapshot: JSON.parse(cp.snapshot_json || '{}'),
      ts: cp.ts,
    })),
  });
});

// ==================== RANKINGS, CANDIDATES & EXPLANATIONS ====================
function buildCandidateDTO(rk: any) {
  const db = getDb();
  const latestDecision = db
    .prepare('SELECT action, signer_name, reason, signed_at FROM decisions WHERE candidate_id = ? ORDER BY signed_at DESC LIMIT 1')
    .get(rk.candidate_id) as
    | { action: 'approve' | 'hold' | 'reject'; signer_name: string; reason: string; signed_at: string }
    | undefined;

  const evRows = db
    .prepare(`
      SELECT e.id, e.criterion, e.label, e.matched_requirement, e.model_id, e.confidence,
             s.text as quote, s.section_title
      FROM evidence e
      JOIN resume_spans s ON s.id = e.span_id
      WHERE e.ranking_id = ?
      ORDER BY e.confidence DESC
    `)
    .all(rk.id) as any[];

  const resumeRow = db
    .prepare('SELECT sections_json FROM resumes WHERE id = ?')
    .get(rk.resume_id) as { sections_json: string } | undefined;

  const decisionMap: Record<string, 'approved' | 'hold' | 'rejected'> = {
    approve: 'approved',
    hold: 'hold',
    reject: 'rejected',
  };

  return {
    id: rk.candidate_id,
    rankingId: rk.id,
    runId: rk.run_id,
    resumeId: rk.resume_id,
    roleId: rk.role_id,
    rank: rk.rank,
    name: rk.name,
    initials: rk.initials,
    avatarUrl: rk.avatar_url ?? undefined,
    currentRole: rk.current_role,
    location: rk.location,
    yearsExp: rk.years_exp,
    email: rk.email,
    score: rk.final_score,
    subscores: JSON.parse(rk.subscores_json || '{"skills":0,"experience":0,"education":0,"domain":0}'),
    mustHaveGaps: JSON.parse(rk.gaps_json || '[]'),
    sources: JSON.parse(rk.sources_json || '["BM25"]'),
    bm25Rank: rk.bm25_rank,
    denseRank: rk.dense_rank,
    rerankScore: rk.rerank_score,
    decision: latestDecision ? decisionMap[latestDecision.action] ?? 'pending' : 'pending',
    decisionNote: latestDecision?.reason || undefined,
    signedBy: latestDecision?.signer_name || undefined,
    signedAt: latestDecision
      ? new Date(latestDecision.signed_at).toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : undefined,
    summary: rk.summary,
    isSample: rk.is_sample === 1,
    isSynthetic: rk.is_synthetic === 1,
    evidenceSpans: evRows.map((ev) => ({
      id: ev.id,
      criterion: ev.criterion,
      label: ev.label,
      quote: ev.quote,
      sectionTitle: ev.section_title,
      confidence: ev.confidence,
      matchedRequirement: ev.matched_requirement,
      modelId: ev.model_id,
    })),
    modelsUsed: JSON.parse(rk.models_used_json || '[]'),
    resumeSections: resumeRow ? JSON.parse(resumeRow.sections_json || '[]') : [],
    highlights: [],
  };
}

apiRouter.get('/runs/:id/rankings', (req, res) => {
  const db = getDb();
  const minScore = Number(req.query.minScore ?? 0) || 0;
  const minYears = Number(req.query.minYears ?? 0) || 0;
  const locationFilter = typeof req.query.location === 'string' ? req.query.location.trim().toLowerCase() : '';
  const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const source = typeof req.query.source === 'string' ? req.query.source : 'all';
  const mustHaveOnly = req.query.mustHaveOnly === 'true';
  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'score';
  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 50) || 50));

  const rows = db
    .prepare(`
      SELECT rk.*, c.name, c.initials, c.avatar_url, c.current_role, c.location, c.years_exp, c.email, c.summary, c.role_id, c.resume_id, c.is_sample, c.is_synthetic
      FROM rankings rk
      JOIN candidates c ON c.id = rk.candidate_id
      WHERE rk.run_id = ?
      ORDER BY rk.rank ASC
    `)
    .all(req.params.id) as any[];

  let items = rows.map(buildCandidateDTO);
  if (minScore > 0) items = items.filter((c) => c.score >= minScore);
  if (minYears > 0) items = items.filter((c) => c.yearsExp >= minYears);
  if (locationFilter) items = items.filter((c) => c.location.toLowerCase().includes(locationFilter));
  if (mustHaveOnly) items = items.filter((c) => c.mustHaveGaps.length === 0);
  if (source !== 'all') items = items.filter((c) => c.sources.includes(source));
  if (search) {
    items = items.filter((c) =>
      `${c.name} ${c.currentRole} ${c.location} ${c.sources.join(' ')}`.toLowerCase().includes(search)
    );
  }
  if (sort === 'name') items.sort((a, b) => a.name.localeCompare(b.name));
  else if (sort === 'gaps') items.sort((a, b) => a.mustHaveGaps.length - b.mustHaveGaps.length);
  else items.sort((a, b) => b.score - a.score);

  const total = items.length;
  const paged = items.slice((page - 1) * limit, page * limit);
  res.json({ rankings: paged, total, page, limit });
});

apiRouter.get('/candidates', (req, res) => {
  const db = getDb();
  const roleId = typeof req.query.roleId === 'string' ? req.query.roleId : undefined;

  const targetRoles = roleId
    ? [{ id: roleId }]
    : (db.prepare('SELECT id FROM roles WHERE is_eval = 0').all() as { id: string }[]);

  const out: any[] = [];
  for (const r of targetRoles) {
    const latestRun = db
      .prepare('SELECT id FROM runs WHERE role_id = ? AND status = ? ORDER BY started_at DESC LIMIT 1')
      .get(r.id, 'completed') as { id: string } | undefined;

    if (latestRun) {
      const rows = db
        .prepare(`
          SELECT rk.*, c.name, c.initials, c.avatar_url, c.current_role, c.location, c.years_exp, c.email, c.summary, c.role_id, c.resume_id, c.is_sample, c.is_synthetic
          FROM rankings rk
          JOIN candidates c ON c.id = rk.candidate_id
          WHERE rk.run_id = ?
          ORDER BY rk.rank ASC
        `)
        .all(latestRun.id) as any[];
      out.push(...rows.map(buildCandidateDTO));
    }
  }

  res.json({ candidates: out });
});

apiRouter.get('/rankings/:id/explanation', (req, res) => {
  const db = getDb();
  const rk = db
    .prepare(`
      SELECT rk.*, c.name, c.initials, c.avatar_url, c.current_role, c.location, c.years_exp, c.email, c.summary, c.role_id, c.resume_id, c.is_sample,
             ru.weights_json
      FROM rankings rk
      JOIN candidates c ON c.id = rk.candidate_id
      JOIN runs ru ON ru.id = rk.run_id
      WHERE rk.id = ?
    `)
    .get(req.params.id) as any;

  if (!rk) {
    sendError(res, 404, 'RANKING_NOT_FOUND', 'Ranking not found.');
    return;
  }

  const dto = buildCandidateDTO(rk);
  res.json({
    explanation: {
      rankingId: rk.id,
      candidateId: rk.candidate_id,
      score: dto.score,
      subscores: dto.subscores,
      weights: JSON.parse(rk.weights_json || '{}'),
      evidenceSpans: dto.evidenceSpans,
      gaps: dto.mustHaveGaps,
      modelsUsed: dto.modelsUsed,
      bm25Rank: rk.bm25_rank,
      denseRank: rk.dense_rank,
      rerankScore: rk.rerank_score,
      resumeSections: dto.resumeSections,
    },
  });
});

// ==================== DECISIONS ====================
const decisionSchema = z.object({
  action: z.enum(['approve', 'hold', 'reject']),
  reason: z.string().min(1, 'Decision reason is required.').max(1000),
});

apiRouter.post('/candidates/:id/decision', (req, res) => {
  const parsed = decisionSchema.safeParse(req.body);
  if (!parsed.success) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Provide action (approve/hold/reject) and a non-empty reason.');
    return;
  }

  const db = getDb();
  const cand = db
    .prepare(
      'SELECT c.id, c.name, c.role_id, ro.title as role_title FROM candidates c JOIN roles ro ON ro.id = c.role_id WHERE c.id = ?'
    )
    .get(req.params.id) as { id: string; name: string; role_id: string; role_title: string } | undefined;
  if (!cand) {
    sendError(res, 404, 'CANDIDATE_NOT_FOUND', 'Candidate not found.');
    return;
  }

  const id = `dec-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const verb =
    parsed.data.action === 'approve'
      ? 'Approved candidate'
      : parsed.data.action === 'reject'
      ? 'Rejected candidate'
      : 'Placed candidate on hold';

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO decisions (id, candidate_id, action, signer_id, signer_name, reason, signed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, cand.id, parsed.data.action, req.user!.id, req.user!.name, parsed.data.reason.trim(), now);

    db.prepare(`
      INSERT INTO audit_log (id, actor, action, target, category, detail, role_title, ts, meta_json)
      VALUES (?, ?, ?, ?, 'Decision', ?, ?, ?, ?)
    `).run(
      `aud-${crypto.randomUUID().slice(0, 8)}`,
      req.user!.name,
      verb,
      cand.name,
      parsed.data.reason.trim(),
      cand.role_title,
      now,
      JSON.stringify({ decisionId: id, candidateId: cand.id, action: parsed.data.action })
    );
  });
  tx();

  res.status(201).json({
    decision: {
      id,
      candidateId: cand.id,
      action: parsed.data.action,
      signerName: req.user!.name,
      reason: parsed.data.reason.trim(),
      signedAt: now,
    },
  });
});

apiRouter.delete('/candidates/:id/decision', (req, res) => {
  const db = getDb();
  const latest = db
    .prepare('SELECT id FROM decisions WHERE candidate_id = ? ORDER BY signed_at DESC LIMIT 1')
    .get(req.params.id) as { id: string } | undefined;
  if (!latest) {
    res.json({ ok: true, undone: false });
    return;
  }
  db.prepare('DELETE FROM decisions WHERE id = ?').run(latest.id);
  db.prepare(`
    INSERT INTO audit_log (id, actor, action, target, category, detail, role_title, ts, meta_json)
    VALUES (?, ?, 'Undid decision', ?, 'Decision', 'Reviewer reverted latest decision via undo action.', '', ?, '{}')
  `).run(`aud-${crypto.randomUUID().slice(0, 8)}`, req.user!.name, req.params.id, new Date().toISOString());
  res.json({ ok: true, undone: true });
});

apiRouter.post('/candidates/bulk-decision', (req, res) => {
  const schema = z.object({
    ids: z.array(z.string().min(1)).min(1),
    action: z.enum(['approve', 'hold', 'reject']),
    reason: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Provide candidate ids and valid action.');
    return;
  }
  const db = getDb();
  const now = new Date().toISOString();
  const reason = parsed.data.reason?.trim() || 'Signed batch decision from shortlist review.';

  const tx = db.transaction(() => {
    const ins = db.prepare(`
      INSERT INTO decisions (id, candidate_id, action, signer_id, signer_name, reason, signed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const cid of parsed.data.ids) {
      const exists = db.prepare('SELECT id FROM candidates WHERE id = ?').get(cid);
      if (exists) {
        ins.run(`dec-${crypto.randomUUID().slice(0, 8)}`, cid, parsed.data.action, req.user!.id, req.user!.name, reason, now);
      }
    }
    db.prepare(`
      INSERT INTO audit_log (id, actor, action, target, category, detail, role_title, ts, meta_json)
      VALUES (?, ?, ?, ?, 'Decision', ?, '', ?, ?)
    `).run(
      `aud-${crypto.randomUUID().slice(0, 8)}`,
      req.user!.name,
      `Bulk ${parsed.data.action}`,
      `${parsed.data.ids.length} candidate(s)`,
      reason,
      now,
      JSON.stringify({ ids: parsed.data.ids })
    );
  });
  tx();

  res.json({ ok: true, count: parsed.data.ids.length });
});

// ==================== SETTINGS (Free Mode) ====================
function getSettingsPayload() {
  const saved = getAppSetting('free_mode');
  const dbFreeMode = saved === 'true';
  return {
    freeMode: dbFreeMode,
    envFreeMode: ENV_FREE_MODE,
    effectiveFreeMode: ENV_FREE_MODE || dbFreeMode,
    geminiEnabled: hasGeminiKey(),
    geminiRpm: GEMINI_RPM,
    geminiModels: {
      embed: GEMINI_EMBED_MODEL,
      rerank: GEMINI_RERANK_MODEL,
      judge: GEMINI_JUDGE_MODEL,
    },
    localEmbedModel: LOCAL_EMBED_MODEL,
    localRerankModel: LOCAL_RERANK_MODEL,
    localRerankEnabled: ENABLE_LOCAL_RERANKER,
    localModelsCache: LOCAL_MODELS_CACHE,
  };
}

apiRouter.get('/settings', (_req, res) => {
  res.json(getSettingsPayload());
});

apiRouter.patch('/settings', (req, res) => {
  const schema = z.object({ freeMode: z.boolean() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Provide boolean freeMode.');
    return;
  }
  setAppSetting('free_mode', parsed.data.freeMode ? 'true' : 'false');
  const db = getDb();
  db.prepare(`
    INSERT INTO audit_log (id, actor, action, target, category, detail, role_title, ts, meta_json)
    VALUES (?, ?, ?, 'Model Routing', 'Pipeline', ?, '', ?, ?)
  `).run(
    `aud-${crypto.randomUUID().slice(0, 8)}`,
    req.user!.name,
    parsed.data.freeMode ? 'Enabled Free Mode' : 'Disabled Free Mode',
    parsed.data.freeMode
      ? 'Forced local open models (Tiers 2–3 only); external Gemini free-tier calls paused.'
      : 'Allowed Tier 1 Gemini free-tier calls (with automatic Tier 2–3 fallback).',
    new Date().toISOString(),
    JSON.stringify({ freeMode: parsed.data.freeMode })
  );
  res.json(getSettingsPayload());
});

// ==================== MODELS ====================
function computeModelStats(modelId: string, defaultTier?: string) {
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT latency_ms, tokens_in, tokens_out, cost, is_fallback, dropped_claims, tier FROM run_steps WHERE model_id = ? ORDER BY ts DESC LIMIT 500'
    )
    .all(modelId) as {
    latency_ms: number;
    tokens_in: number;
    tokens_out: number;
    cost: number;
    is_fallback: number;
    dropped_claims: number;
    tier: string | null;
  }[];

  if (rows.length === 0) {
    return {
      measured: false,
      callCount: 0,
      p95LatencyMs: null as number | null,
      costPer1kTokens: 0,
      costPer1kLabel:
        defaultTier === 'tier-1-gemini-free'
          ? '$0.00 (free tier)'
          : '$0.00 (local)',
      fallbackRatePct: 0,
      droppedClaims: 0,
      lastTier: defaultTier ?? 'tier-3-fallback',
      tiersUsed: {} as Record<string, number>,
    };
  }

  const latencies = rows.map((r) => Math.max(0, r.latency_ms ?? 0));
  const fallbacks = rows.filter((r) => r.is_fallback === 1).length;
  const dropped = rows.reduce((s, r) => s + (r.dropped_claims ?? 0), 0);
  const tiersUsed: Record<string, number> = {};
  for (const r of rows) {
    const t = r.tier || defaultTier || 'tier-3-fallback';
    tiersUsed[t] = (tiersUsed[t] ?? 0) + 1;
  }
  const lastTier = rows[0]?.tier || defaultTier || 'tier-3-fallback';

  return {
    measured: true,
    callCount: rows.length,
    p95LatencyMs: percentile(latencies, 95),
    costPer1kTokens: 0,
    costPer1kLabel:
      lastTier === 'tier-1-gemini-free' ? '$0.00 (free tier)' : '$0.00 (local)',
    fallbackRatePct: Math.round((fallbacks / rows.length) * 100),
    droppedClaims: dropped,
    lastTier,
    tiersUsed,
  };
}

apiRouter.get('/models', (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM models ORDER BY is_fallback ASC, id ASC').all() as any[];
  const latestEval = db
    .prepare('SELECT id, mode, index_version, created_at FROM eval_runs ORDER BY created_at DESC LIMIT 1')
    .get() as { id: string; mode: string; index_version: string; created_at: string } | undefined;

  const cacheCount = (db.prepare('SELECT COUNT(*) as c FROM embedding_cache').get() as { c: number }).c;

  res.json({
    models: rows.map((m) => {
      const card = JSON.parse(m.card_json || '{}');
      const stats = computeModelStats(m.id, card.tier);
      return {
        id: m.id,
        task: m.task,
        version: m.version,
        provider: m.provider,
        tier: stats.lastTier,
        configuredTier: card.tier ?? 'tier-3-fallback',
        tiersUsed: stats.tiersUsed,
        latencyMs: stats.p95LatencyMs ?? 0,
        measured: stats.measured,
        callCount: stats.callCount,
        fallbackRatePct: stats.fallbackRatePct,
        droppedClaims: stats.droppedClaims,
        costPer1k: stats.costPer1kLabel,
        costNumeric: 0,
        status: stats.fallbackRatePct > 0 && !m.is_fallback ? 'Fallback' : m.status,
        fallbackId: m.fallback_id ?? undefined,
        isFallback: m.is_fallback === 1,
        contextWindow: card.contextWindow ?? 'Standard',
        accuracyMetric: card.accuracyMetric ?? 'Run eval to measure',
        benchmarkLabel: card.benchmarkLabel ?? 'Benchmark',
        license: card.license ?? 'MIT',
        trainingData: card.trainingData ?? '',
        owner: card.owner ?? 'Platform',
        description: card.description ?? '',
        safetyNotes: card.safetyNotes ?? [],
        limitations: card.limitations ?? [],
        benchmarks: card.benchmarks ?? [],
        evalSummary: card.evalSummary ?? null,
      };
    }),
    geminiEnabled: hasGeminiKey(),
    freeMode: isFreeModeEnabled(),
    embeddingCacheEntries: cacheCount,
    latestEval: latestEval ?? null,
  });
});

apiRouter.get('/models/:id/card', (req, res) => {
  const db = getDb();
  const m = db.prepare('SELECT * FROM models WHERE id = ?').get(req.params.id) as any;
  if (!m) {
    sendError(res, 404, 'MODEL_NOT_FOUND', 'Model not found.');
    return;
  }
  const card = JSON.parse(m.card_json || '{}');
  const stats = computeModelStats(m.id, card.tier);
  res.json({
    id: m.id,
    task: m.task,
    version: m.version,
    provider: m.provider,
    tier: stats.lastTier,
    isFallback: m.is_fallback === 1,
    measuredStats: stats,
    card,
  });
});

// ==================== EVALUATION HARNESS ====================
apiRouter.get('/eval/summary', (_req, res) => {
  const db = getDb();
  seedSyntheticEvalSet(db);
  const latest = db
    .prepare('SELECT id, created_at, mode, index_version, summary_json, report_md FROM eval_runs ORDER BY created_at DESC LIMIT 1')
    .get() as { id: string; created_at: string; mode: string; index_version: string; summary_json: string; report_md: string } | undefined;

  const historyRows = db
    .prepare('SELECT id, created_at, mode, index_version FROM eval_runs ORDER BY created_at DESC LIMIT 10')
    .all() as { id: string; created_at: string; mode: string; index_version: string }[];

  if (!latest) {
    res.json({ latest: null, history: [], hasEvalSet: true });
    return;
  }

  let parsed: EvalSummary | null = null;
  try {
    parsed = JSON.parse(latest.summary_json) as EvalSummary;
  } catch {
    parsed = null;
  }

  res.json({
    latest: parsed,
    reportMd: latest.report_md,
    history: historyRows,
    hasEvalSet: true,
  });
});

apiRouter.get('/eval/pool', (req, res) => {
  const db = getDb();
  seedSyntheticEvalSet(db);
  const roleRows = db
    .prepare('SELECT id, title, department, location, jd_text, is_synthetic FROM roles WHERE is_eval = 1 ORDER BY created_at ASC')
    .all() as { id: string; title: string; department: string; location: string; jd_text: string; is_synthetic: number }[];

  const selectedRoleId =
    typeof req.query.roleId === 'string' && roleRows.some((r) => r.id === req.query.roleId)
      ? req.query.roleId
      : roleRows[0]?.id;

  const qrelRows = db
    .prepare('SELECT role_id, candidate_id, labeler, relevance, note FROM eval_qrels')
    .all() as { role_id: string; candidate_id: string; labeler: 'A' | 'B'; relevance: number; note: string }[];

  const qrelMap = new Map<string, { a: number | null; b: number | null }>();
  for (const q of qrelRows) {
    const key = `${q.role_id}::${q.candidate_id}`;
    const entry = qrelMap.get(key) ?? { a: null, b: null };
    if (q.labeler === 'A') entry.a = q.relevance;
    else entry.b = q.relevance;
    qrelMap.set(key, entry);
  }

  const allPairs = Array.from(qrelMap.values())
    .filter((p): p is { a: number; b: number } => p.a !== null && p.b !== null);
  const kappa = cohensKappa(allPairs);

  const pool = selectedRoleId
    ? (db
        .prepare(`
          SELECT c.id, c.name, c.current_role, c.location, c.years_exp, c.summary, c.is_synthetic, r.filename
          FROM candidates c
          JOIN resumes r ON r.id = c.resume_id
          WHERE c.role_id = ?
          ORDER BY c.id ASC
        `)
        .all(selectedRoleId) as any[]
      ).map((c) => {
        const labels = qrelMap.get(`${selectedRoleId}::${c.id}`) ?? { a: null, b: null };
        return {
          candidateId: c.id,
          name: c.name,
          currentRole: c.current_role,
          location: c.location,
          yearsExp: c.years_exp,
          summary: c.summary,
          filename: c.filename,
          isSynthetic: c.is_synthetic === 1,
          labelA: labels.a,
          labelB: labels.b,
        };
      })
    : [];

  res.json({
    roles: roleRows.map((r) => ({
      id: r.id,
      title: r.title,
      department: r.department,
      location: r.location,
      jdText: r.jd_text,
      isSynthetic: r.is_synthetic === 1,
    })),
    selectedRoleId: selectedRoleId ?? null,
    pool,
    kappa,
  });
});

const qrelSchema = z.object({
  roleId: z.string().min(1),
  candidateId: z.string().min(1),
  labeler: z.enum(['A', 'B']),
  relevance: z.number().int().min(0).max(2),
  note: z.string().max(300).optional(),
});

apiRouter.post('/eval/qrels', (req, res) => {
  const parsed = qrelSchema.safeParse(req.body);
  if (!parsed.success) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Provide roleId, candidateId, labeler (A or B), and relevance (0, 1, or 2).');
    return;
  }

  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO eval_qrels (role_id, candidate_id, labeler, relevance, note, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(role_id, candidate_id, labeler) DO UPDATE SET
      relevance = excluded.relevance,
      note = excluded.note,
      updated_at = excluded.updated_at
  `).run(
    parsed.data.roleId,
    parsed.data.candidateId,
    parsed.data.labeler,
    parsed.data.relevance,
    parsed.data.note ?? '',
    now
  );

  const pairs = db
    .prepare(`
      SELECT a.relevance as a, b.relevance as b
      FROM eval_qrels a
      JOIN eval_qrels b ON a.role_id = b.role_id AND a.candidate_id = b.candidate_id
      WHERE a.labeler = 'A' AND b.labeler = 'B'
    `)
    .all() as { a: number; b: number }[];

  res.json({ ok: true, kappa: cohensKappa(pairs) });
});

apiRouter.post('/eval/run', async (req, res) => {
  try {
    const forceFallback = Boolean(req.body?.forceFallback);
    const summary = await runEvaluationHarness({ forceFallback });
    res.json({ summary });
  } catch (err) {
    sendError(res, 500, 'EVAL_FAILED', err instanceof Error ? err.message : 'Evaluation run failed.');
  }
});

// ==================== AUDIT, PRIVACY & FAIRNESS ====================
apiRouter.get('/audit', (req, res) => {
  const db = getDb();
  const category = typeof req.query.category === 'string' ? req.query.category : 'all';
  const rows = (
    category !== 'all'
      ? db.prepare('SELECT * FROM audit_log WHERE category = ? ORDER BY ts DESC LIMIT 200').all(category)
      : db.prepare('SELECT * FROM audit_log ORDER BY ts DESC LIMIT 200').all()
  ) as any[];

  res.json({
    auditLog: rows.map((e) => ({
      id: e.id,
      timestamp: new Date(e.ts).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      actor: e.actor,
      action: e.action,
      target: e.target,
      category: e.category,
      detail: e.detail,
      roleTitle: e.role_title,
    })),
  });
});

apiRouter.delete('/candidates/:id/data', (req, res) => {
  const db = getDb();
  const cand = db
    .prepare(
      'SELECT c.id, c.name, c.resume_id, ro.title as role_title FROM candidates c JOIN roles ro ON ro.id = c.role_id WHERE c.id = ?'
    )
    .get(req.params.id) as { id: string; name: string; resume_id: string | null; role_title: string } | undefined;

  if (!cand) {
    sendError(res, 404, 'CANDIDATE_NOT_FOUND', 'Candidate record not found.');
    return;
  }

  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    // Deleting the resume cascades to candidates, spans, rankings, evidence, and decisions
    if (cand.resume_id) {
      db.prepare('DELETE FROM resumes WHERE id = ?').run(cand.resume_id);
    } else {
      db.prepare('DELETE FROM candidates WHERE id = ?').run(cand.id);
    }

    db.prepare(`
      INSERT INTO audit_log (id, actor, action, target, category, detail, role_title, ts, meta_json)
      VALUES (?, ?, 'Erased candidate data', ?, 'Privacy', 'GDPR right-to-erasure purged resume, spans, rankings, and decisions.', ?, ?, ?)
    `).run(
      `aud-${crypto.randomUUID().slice(0, 8)}`,
      req.user!.name,
      cand.name,
      cand.role_title,
      now,
      JSON.stringify({ erasedCandidateId: cand.id })
    );
  });
  tx();

  res.json({ ok: true, id: cand.id, name: cand.name });
});

apiRouter.get('/fairness/slices', (_req, res) => {
  const db = getDb();
  // Compute real cohort pass rates by experience band / source from ranked candidates & decisions
  const rows = db
    .prepare(`
      SELECT c.location, c.years_exp,
             (SELECT action FROM decisions d WHERE d.candidate_id = c.id ORDER BY signed_at DESC LIMIT 1) as action
      FROM candidates c
    `)
    .all() as { location: string; years_exp: number; action: string | null }[];

  if (rows.length === 0) {
    res.json({ slices: [] });
    return;
  }

  const buckets = new Map<string, { total: number; passed: number }>();
  for (const row of rows) {
    const band =
      row.years_exp >= 8 ? '8+ yrs' : row.years_exp >= 5 ? '5–7 yrs' : '0–4 yrs';
    const b = buckets.get(band) ?? { total: 0, passed: 0 };
    b.total += 1;
    if (row.action === 'approve' || row.action === null) b.passed += 1;
    buckets.set(band, b);
  }

  const overall =
    rows.filter((r) => r.action === 'approve' || r.action === null).length / rows.length;

  const slices = Array.from(buckets.entries()).map(([group, stats]) => {
    const rate = Math.round((stats.passed / stats.total) * 100);
    const parity = Number(((stats.passed / stats.total) / Math.max(0.01, overall)).toFixed(2));
    return {
      dimension: 'Experience Band',
      group,
      passRate: rate,
      baselineParity: parity,
      sampleSize: stats.total,
      flagged: parity < 0.8 || parity > 1.2,
    };
  });

  res.json({ slices });
});

apiRouter.get('/privacy/retention', (_req, res) => {
  const db = getDb();
  const resumes = (db.prepare('SELECT COUNT(*) as c FROM resumes').get() as { c: number }).c;
  const spans = (db.prepare('SELECT COUNT(*) as c FROM resume_spans').get() as { c: number }).c;
  const auditRows = (db.prepare('SELECT COUNT(*) as c FROM audit_log').get() as { c: number }).c;
  res.json({
    policy: {
      rawResumesDays: 180,
      embeddingsPolicy: 'Purged w/ PDF',
      auditLogMonths: 24,
      erasureSlaSeconds: 60,
    },
    counts: { resumes, spans, auditRows },
  });
});

// ==================== DASHBOARD & NOTIFICATIONS ====================
apiRouter.get('/dashboard/summary', (_req, res) => {
  const db = getDb();
  const rolesCount = (db.prepare('SELECT COUNT(*) as c FROM roles WHERE is_eval = 0').get() as { c: number }).c;
  const resumesCount = (
    db.prepare('SELECT COUNT(*) as c FROM resumes r JOIN roles ro ON ro.id = r.role_id WHERE ro.is_eval = 0').get() as {
      c: number;
    }
  ).c;
  const runsCount = (
    db.prepare('SELECT COUNT(*) as c FROM runs ru JOIN roles ro ON ro.id = ru.role_id WHERE ro.is_eval = 0').get() as {
      c: number;
    }
  ).c;

  const latestRun = db
    .prepare('SELECT ru.*, ro.title as role_title FROM runs ru JOIN roles ro ON ro.id = ru.role_id ORDER BY ru.started_at DESC LIMIT 1')
    .get() as any;

  const rankedCandidates = db
    .prepare(`
      SELECT DISTINCT r.candidate_id,
             (SELECT action FROM decisions d WHERE d.candidate_id = r.candidate_id ORDER BY signed_at DESC LIMIT 1) as action
      FROM rankings r
    `)
    .all() as { candidate_id: string; action: string | null }[];

  const pendingReviews = rankedCandidates.filter((c) => !c.action).length;
  const approvedCount = rankedCandidates.filter((c) => c.action === 'approve').length;
  const totalEvidence = (db.prepare('SELECT COUNT(*) as c FROM evidence').get() as { c: number }).c;
  const groundedEvidence = (
    db.prepare('SELECT COUNT(*) as c FROM evidence WHERE supports = 1').get() as { c: number }
  ).c;
  const precisionPct = totalEvidence > 0 ? Math.round((groundedEvidence / totalEvidence) * 100) : null;

  res.json({
    summary: {
      rolesCount,
      resumesCount,
      runsCount,
      pendingReviews,
      approvedCount,
      precisionPct,
      hasData: rolesCount > 0 || resumesCount > 0,
      hasRuns: runsCount > 0,
      activeRun: latestRun
        ? {
            id: latestRun.id,
            roleId: latestRun.role_id,
            roleTitle: latestRun.role_title,
            status: latestRun.status,
            state: latestRun.state,
            iterationCount: latestRun.iteration_count,
            durationMs: latestRun.duration_ms,
            cost: latestRun.cost,
          }
        : null,
      complianceStatus: 'All clear',
    },
  });
});

apiRouter.get('/dashboard/activity', (req, res) => {
  const db = getDb();
  const days = Math.min(30, Math.max(1, Number(req.query.days ?? 7) || 7));
  const series: { day: string; screened: number; shortlisted: number }[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const isoPrefix = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { weekday: 'short' });

    const screened = (
      db
        .prepare('SELECT COUNT(*) as c FROM resumes WHERE substr(created_at, 1, 10) = ?')
        .get(isoPrefix) as { c: number }
    ).c;

    const shortlisted = (
      db
        .prepare(
          'SELECT COUNT(*) as c FROM rankings rk JOIN runs ru ON ru.id = rk.run_id WHERE substr(ru.started_at, 1, 10) = ?'
        )
        .get(isoPrefix) as { c: number }
    ).c;

    series.push({ day: label, screened, shortlisted });
  }

  res.json({ activity: series });
});

apiRouter.get('/notifications', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, title, detail, target_page, unread, ts FROM notifications ORDER BY ts DESC LIMIT 20')
    .all() as any[];

  res.json({
    notifications: rows.map((n) => ({
      id: n.id,
      title: n.title,
      detail: n.detail,
      targetPage: n.target_page,
      unread: n.unread === 1,
      time: new Date(n.ts).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
    })),
  });
});

apiRouter.post('/notifications/mark-all-read', (_req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET unread = 0').run();
  res.json({ ok: true });
});

// Router error handler (multer + unexpected errors)
apiRouter.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  const msg = err.message || 'Internal server error';
  const status = msg.includes('Only PDF') || msg.includes('File too large') ? 400 : 500;
  sendError(res, status, status === 400 ? 'UPLOAD_ERROR' : 'INTERNAL_ERROR', msg);
});
