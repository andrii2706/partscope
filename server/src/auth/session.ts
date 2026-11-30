import { and, eq, gt, lt } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import type { Db } from '../db/client.js';
import { sessions, stations, users } from '../db/schema.js';
import { HttpError } from '../http/util.js';
import { newSessionToken, sha256 } from '../lib/crypto.js';

export const SESSION_COOKIE = 'ps_session';
const SESSION_DAYS = 30;

export interface AuthInfo {
  userId: number;
  /** personal — приватна особа; business — співробітник СТО чи магазину */
  kind: 'personal' | 'business';
  /** null для приватних осіб */
  stationId: number | null;
  stationKind: 'sto' | 'shop' | null;
  role: 'owner' | 'staff';
  name: string;
  email: string;
  stationName: string | null;
  stationSlug: string | null;
}

/** Бізнес-кабінет: stationId гарантовано є */
export type BusinessAuth = AuthInfo & { kind: 'business'; stationId: number; stationKind: 'sto' | 'shop'; stationName: string; stationSlug: string };

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthInfo | null;
    }
  }
}

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

export async function createSession(db: Db, res: Response, userId: number): Promise<void> {
  const { token, id } = newSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db.insert(sessions).values({ id, userId, expiresAt });
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    expires: expiresAt,
    path: '/',
  });
  // Принагідно чистимо прострочені сесії
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
}

export async function destroySession(db: Db, req: Request, res: Response): Promise<void> {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) await db.delete(sessions).where(eq(sessions.id, sha256(token)));
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** Читає сесію з cookie (якщо є) — не блокує анонімні запити */
export function loadSession(db: Db) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    req.auth = null;
    const token = readCookie(req, SESSION_COOKIE);
    if (!token) return next();
    const [row] = await db
      .select({
        userId: users.id,
        stationId: users.stationId,
        role: users.role,
        name: users.name,
        email: users.email,
        stationName: stations.name,
        stationSlug: stations.slug,
        stationKind: stations.kind,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .leftJoin(stations, eq(stations.id, users.stationId))
      .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date())));
    req.auth = row ? { ...row, kind: row.stationId ? 'business' : 'personal' } : null;
    next();
  };
}

/** Будь-який акаунт (приватний чи бізнес) */
export function requireUser(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) throw new HttpError(401, 'Увійдіть у свій кабінет');
  next();
}

/** Кабінет СТО чи магазину */
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) throw new HttpError(401, 'Увійдіть у кабінет СТО чи магазину');
  if (!req.auth.stationId) throw new HttpError(403, 'Це розділ для СТО та магазинів. У вас особистий кабінет.');
  next();
}

export const business = (req: Request): BusinessAuth => req.auth as BusinessAuth;

export function requireOwner(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) throw new HttpError(401, 'Увійдіть у кабінет СТО');
  if (req.auth.role !== 'owner') throw new HttpError(403, 'Доступно лише власнику СТО');
  next();
}
