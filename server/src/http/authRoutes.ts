import { eq, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { createSession, destroySession } from '../auth/session.js';
import { DEFAULT_WORK_HOURS } from '../booking/slots.js';
import type { Db } from '../db/client.js';
import { STATION_KINDS, stations, users } from '../db/schema.js';
import { hashPassword, verifyPassword } from '../lib/crypto.js';
import { daysFromNow } from '../lib/time.js';
import { guestIdOf } from '../billing/actor.js';
import { getPricing } from '../billing/pricing.js';
import { adoptGuestWallet } from '../billing/quota.js';
import { HttpError, parse } from './util.js';

const email = z.string().trim().toLowerCase().email('некоректний email').max(200);
const password = z.string().min(8, 'пароль — щонайменше 8 символів').max(200);

/** «СТО Гараж №1, Львів» → «sto-garazh-1» */
function slugify(name: string): string {
  const map: Record<string, string> = {
    а: 'a',
    б: 'b',
    в: 'v',
    г: 'h',
    ґ: 'g',
    д: 'd',
    е: 'e',
    є: 'ie',
    ж: 'zh',
    з: 'z',
    и: 'y',
    і: 'i',
    ї: 'i',
    й: 'i',
    к: 'k',
    л: 'l',
    м: 'm',
    н: 'n',
    о: 'o',
    п: 'p',
    р: 'r',
    с: 's',
    т: 't',
    у: 'u',
    ф: 'f',
    х: 'kh',
    ц: 'ts',
    ч: 'ch',
    ш: 'sh',
    щ: 'shch',
    ь: '',
    ю: 'iu',
    я: 'ia',
    ы: 'y',
    э: 'e',
    ъ: '',
    ё: 'e',
  };
  const s = [...name.toLowerCase()].map((c) => map[c] ?? c).join('');
  return (
    s
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'sto'
  );
}

// Простий захист від перебору паролів: 10 невдалих спроб на IP за 15 хв
const failures = new Map<string, { n: number; until: number }>();
function checkRate(ip: string) {
  const f = failures.get(ip);
  if (f && f.until > Date.now() && f.n >= 10) throw new HttpError(429, 'Забагато спроб. Спробуйте за 15 хвилин.');
}
function noteFailure(ip: string) {
  const f = failures.get(ip);
  const fresh = !f || f.until < Date.now();
  failures.set(ip, { n: fresh ? 1 : f!.n + 1, until: fresh ? Date.now() + 15 * 60_000 : f!.until });
}

export function authRoutes(db: Db): Router {
  const r = Router();

  r.post('/register', async (req, res) => {
    const person = { name: z.string().trim().min(2, 'вкажіть ім’я').max(80), email, password };
    const body = parse(
      z.discriminatedUnion('accountType', [
        z.object({ accountType: z.literal('personal'), ...person }),
        z.object({
          // sto — СТО; shop — постачальник запчастин. Без accountType — СТО (як раніше)
          accountType: z.enum(STATION_KINDS),
          stationName: z.string().trim().min(2, 'вкажіть назву').max(120),
          city: z.string().trim().max(80).optional(),
          phone: z.string().trim().max(40).optional(),
          ...person,
        }),
      ]),
      { accountType: 'sto', ...(req.body ?? {}) },
    );
    const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, body.email));
    if (exists) throw new HttpError(409, 'Користувач із таким email уже є — увійдіть');

    if (body.accountType === 'personal') {
      const [u] = await db
        .insert(users)
        .values({ stationId: null, email: body.email, name: body.name, passwordHash: await hashPassword(body.password), role: 'owner' })
        .returning();
      // Безкоштовні пошуки, вже витрачені без входу, не відновлюються
      await adoptGuestWallet(db, guestIdOf(req), u!.id);
      await createSession(db, res, u!.id);
      return res.status(201).json({ ok: true });
    }
    const pricing = await getPricing(db);

    const base = slugify(body.stationName);
    const [{ n } = { n: 0 }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(stations)
      .where(sql`${stations.slug} = ${base} or ${stations.slug} like ${base + '-%'}`);
    const slug = n === 0 ? base : `${base}-${n + 1}`;

    const user = await db.transaction(async (tx) => {
      const [station] = await tx
        .insert(stations)
        .values({
          kind: body.accountType,
          name: body.stationName,
          slug,
          city: body.city,
          phone: body.phone,
          workHours: DEFAULT_WORK_HOURS,
          // Постачальнику онлайн-запис на ремонт не потрібен
          onlineBooking: body.accountType === 'sto',
          trialUntil: daysFromNow(pricing.trialDays),
        })
        .returning();
      const [u] = await tx
        .insert(users)
        .values({
          stationId: station!.id,
          email: body.email,
          name: body.name,
          passwordHash: await hashPassword(body.password),
          role: 'owner',
        })
        .returning();
      return u!;
    });
    await createSession(db, res, user.id);
    res.status(201).json({ ok: true });
  });

  r.post('/login', async (req, res) => {
    const ip = req.ip ?? 'unknown';
    checkRate(ip);
    const body = parse(z.object({ email, password: z.string().min(1).max(200) }), req.body);
    const [user] = await db.select().from(users).where(eq(users.email, body.email));
    if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
      noteFailure(ip);
      throw new HttpError(401, 'Невірний email або пароль');
    }
    await createSession(db, res, user.id);
    res.json({ ok: true });
  });

  r.post('/logout', async (req, res) => {
    await destroySession(db, req, res);
    res.json({ ok: true });
  });

  r.get('/me', (req, res) => {
    res.json({ user: req.auth ?? null });
  });

  return r;
}
