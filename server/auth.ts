import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from './config.ts';
import { getDb } from './db.ts';

export const SESSION_COOKIE = 'sl_session';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  title: string;
  role: string;
  initials: string;
  avatar_url: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const actual = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function signToken(user: AuthUser): string {
  return jwt.sign(
    { sub: user.id, email: user.email, name: user.name, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

export function verifyToken(token: string): { sub: string; email: string } | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { sub: string; email: string };
    return decoded?.sub ? decoded : null;
  } catch {
    return null;
  }
}

export function setAuthCookie(res: Response, token: string): void {
  const maxAge = 7 * 24 * 60 * 60;
  // Emit HttpOnly; Secure; SameSite=None; Partitioned directly so preview iframes work over HTTPS
  const isHttpsEnv =
    process.env.APP_URL?.startsWith('https://') ||
    process.env.NODE_ENV === 'production' ||
    Boolean(res.req?.secure) ||
    res.req?.headers['x-forwarded-proto'] === 'https';

  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
  ];

  if (isHttpsEnv) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearAuthCookie(res: Response): void {
  const isHttpsEnv =
    process.env.APP_URL?.startsWith('https://') ||
    process.env.NODE_ENV === 'production' ||
    Boolean(res.req?.secure) ||
    res.req?.headers['x-forwarded-proto'] === 'https';

  const parts = [`${SESSION_COOKIE}=`, 'Path=/', 'Max-Age=0', 'HttpOnly'];
  if (isHttpsEnv) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function extractToken(req: Request): string | null {
  const cookieToken = req.cookies?.[SESSION_COOKIE];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) return cookieToken;

  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export function csrfGuard(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  // Only enforce on cookie-authenticated mutations
  const hasCookie = Boolean(req.cookies?.[SESSION_COOKIE]);
  if (!hasCookie) {
    next();
    return;
  }

  // Accept explicit custom header
  if (req.headers['x-requested-with'] === 'shortlist') {
    next();
    return;
  }

  // Otherwise verify Origin matches Host / X-Forwarded-Host
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host.split(',')[0].trim()) {
        next();
        return;
      }
    } catch {
      // fall through to 403
    }
  }

  res.status(403).json({
    error: { code: 'CSRF_REJECTED', message: 'Invalid request origin for session mutation.' },
  });
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Authentication required. Please sign in.' },
    });
    return;
  }

  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({
      error: { code: 'INVALID_SESSION', message: 'Session expired or invalid. Please sign in again.' },
    });
    return;
  }

  const db = getDb();
  const user = db
    .prepare(
      'SELECT id, email, name, title, role, initials, avatar_url FROM users WHERE id = ?'
    )
    .get(payload.sub) as AuthUser | undefined;

  if (!user) {
    res.status(401).json({
      error: { code: 'USER_NOT_FOUND', message: 'Account no longer exists.' },
    });
    return;
  }

  req.user = user;
  next();
}
