import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { config } from '../config.js';
import type { Actor } from './quota.js';

export const GUEST_COOKIE = 'ps_guest';

function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function guestIdOf(req: Request): string | null {
  const v = readCookie(req, GUEST_COOKIE);
  return v && /^[0-9a-f-]{36}$/.test(v) ? v : null;
}

/** Хто шукає: бізнес-кабінет, приватна особа чи гість (гостю видаємо cookie, якщо її ще немає) */
export function actorOf(req: Request, res: Response | null): Actor {
  const a = req.auth;
  if (a?.stationId) return { type: 'business', stationId: a.stationId, userId: a.userId };
  if (a) return { type: 'user', userId: a.userId };
  let guestId = guestIdOf(req);
  if (!guestId && res) {
    guestId = randomUUID();
    res.cookie(GUEST_COOKIE, guestId, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.cookieSecure,
      maxAge: 365 * 86400_000,
      path: '/',
    });
  }
  return { type: 'guest', guestId: guestId ?? '00000000-0000-0000-0000-000000000000', ip: req.ip ?? 'unknown' };
}
