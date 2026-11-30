/**
 * Ліміти пошуку.
 * - Гість (без входу) і приватна особа: спершу безкоштовні пошуки, далі куплені пакети.
 * - СТО й магазин: пробний період, далі місячна підписка — безліміт.
 * Повтор того самого запиту протягом repeatWindowMinutes не списується: уточнення (сторона, шліци,
 * дата випуску), сторінки результатів і повернення до пошуку безкоштовні.
 */
import { and, desc, eq, gt, gte, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { searchCharges, searchWallets, stations } from '../db/schema.js';
import { HttpError } from '../http/util.js';
import { getPricing, type Pricing } from './pricing.js';

export type Actor =
  { type: 'business'; stationId: number; userId: number } | { type: 'user'; userId: number } | { type: 'guest'; guestId: string; ip: string };

export interface QuotaStatus {
  mode: 'subscription' | 'wallet';
  /** Гаманець (гість, приватна особа) */
  freeTotal?: number;
  freeLeft?: number;
  credits?: number;
  /** Підписка (СТО, магазин) */
  activeUntil?: string | null;
  trial?: boolean;
  /** Що зробити, коли пошуки закінчились: зареєструватись, купити пакет, оформити підписку */
  needs: null | 'register' | 'buy' | 'subscribe';
  /** Для гостя: чи можна купити пакет без реєстрації (ні — спершу особистий кабінет) */
  canBuy: boolean;
}

export const ownerOf = (a: Actor): string =>
  a.type === 'business' ? `station:${a.stationId}` : a.type === 'user' ? `user:${a.userId}` : `guest:${a.guestId}`;

/** Ключ запиту: однаковий для «Граната ЛІВА» і «граната  ліва» */
export function queryKey(q: string): string {
  return q
    .toLocaleLowerCase('uk-UA')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 200);
}

async function wallet(db: Db, owner: string) {
  const [w] = await db.select().from(searchWallets).where(eq(searchWallets.owner, owner));
  return w ?? { owner, freeUsed: 0, credits: 0 };
}

async function subscription(db: Db, stationId: number) {
  const [s] = await db
    .select({ trialUntil: stations.trialUntil, subscriptionUntil: stations.subscriptionUntil })
    .from(stations)
    .where(eq(stations.id, stationId));
  const now = Date.now();
  const paid = s?.subscriptionUntil && s.subscriptionUntil.getTime() > now ? s.subscriptionUntil : null;
  const trial = s?.trialUntil && s.trialUntil.getTime() > now ? s.trialUntil : null;
  const until = paid && trial ? (paid > trial ? paid : trial) : (paid ?? trial);
  return { active: !!until, until, trial: !paid && !!trial };
}

export async function quotaStatus(db: Db, actor: Actor, pricing?: Pricing): Promise<QuotaStatus> {
  const p = pricing ?? (await getPricing(db));
  if (actor.type === 'business') {
    const s = await subscription(db, actor.stationId);
    return { mode: 'subscription', activeUntil: s.until?.toISOString() ?? null, trial: s.trial, needs: s.active ? null : 'subscribe', canBuy: true };
  }
  const w = await wallet(db, ownerOf(actor));
  const freeLeft = Math.max(0, p.freeSearches - w.freeUsed);
  const empty = freeLeft === 0 && w.credits === 0;
  return {
    mode: 'wallet',
    freeTotal: p.freeSearches,
    freeLeft,
    credits: w.credits,
    needs: empty ? (actor.type === 'guest' ? 'register' : 'buy') : null,
    canBuy: actor.type === 'user',
  };
}

// Безкоштовні пошуки гостей з однієї IP за добу (проти обходу через очищення cookie)
const ipUsage = new Map<string, { day: string; n: number }>();
const today = () => new Date().toISOString().slice(0, 10);

export class QuotaExceeded extends HttpError {
  constructor(message: string, quota: QuotaStatus) {
    super(402, message, { code: 'quota', quota });
  }
}

/**
 * Списати пошук (або пропустити, якщо це уточнення недавнього запиту).
 * Повертає стан ліміту після списання; кидає QuotaExceeded (HTTP 402), якщо пошуків немає.
 */
export async function chargeSearch(db: Db, actor: Actor, query: string): Promise<QuotaStatus> {
  const p = await getPricing(db);
  // Два однакові запити одночасно (подвійний клік, повтор браузера) не мають списати двічі:
  // перевірка «повтор» і списання — в одній транзакції з блокуванням на власника
  const status = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ownerOf(actor)}))`);
    return chargeLocked(tx as unknown as Db, actor, query, p);
  });
  return status;
}

async function chargeLocked(db: Db, actor: Actor, query: string, p: Pricing): Promise<QuotaStatus> {
  const owner = ownerOf(actor);
  const key = queryKey(query);
  const userId = actor.type === 'guest' ? null : actor.userId;

  // Уточнення того самого запиту — безкоштовно
  if (p.repeatWindowMinutes > 0 && key) {
    const since = new Date(Date.now() - p.repeatWindowMinutes * 60_000);
    const [recent] = await db
      .select({ id: searchCharges.id })
      .from(searchCharges)
      .where(and(eq(searchCharges.owner, owner), eq(searchCharges.queryKey, key), gt(searchCharges.createdAt, since)))
      .limit(1);
    if (recent) return quotaStatus(db, actor, p);
  }

  if (actor.type === 'business') {
    const s = await subscription(db, actor.stationId);
    if (!s.active) {
      throw new QuotaExceeded('Підписка на пошук закінчилась. Продовжіть її в кабінеті, щоб шукати далі.', await quotaStatus(db, actor, p));
    }
    await db.insert(searchCharges).values({ owner, query: query.slice(0, 200), queryKey: key, kind: 'subscription', userId });
    return quotaStatus(db, actor, p);
  }

  await db.insert(searchWallets).values({ owner }).onConflictDoNothing();

  // 1) безкоштовний пошук (атомарно: лише якщо ще не вичерпано)
  let ipOk = true;
  if (actor.type === 'guest') {
    const u = ipUsage.get(actor.ip);
    ipOk = !u || u.day !== today() || u.n < p.guestDailyIpLimit;
  }
  if (ipOk) {
    const [free] = await db
      .update(searchWallets)
      .set({ freeUsed: sql`${searchWallets.freeUsed} + 1`, updatedAt: new Date() })
      .where(and(eq(searchWallets.owner, owner), sql`${searchWallets.freeUsed} < ${p.freeSearches}`))
      .returning({ owner: searchWallets.owner });
    if (free) {
      if (actor.type === 'guest') {
        const u = ipUsage.get(actor.ip);
        ipUsage.set(actor.ip, { day: today(), n: u && u.day === today() ? u.n + 1 : 1 });
      }
      await db.insert(searchCharges).values({ owner, query: query.slice(0, 200), queryKey: key, kind: 'free', userId });
      return quotaStatus(db, actor, p);
    }
  }

  // 2) куплений пошук
  const [paid] = await db
    .update(searchWallets)
    .set({ credits: sql`${searchWallets.credits} - 1`, updatedAt: new Date() })
    .where(and(eq(searchWallets.owner, owner), gte(searchWallets.credits, 1)))
    .returning({ owner: searchWallets.owner });
  if (paid) {
    await db.insert(searchCharges).values({ owner, query: query.slice(0, 200), queryKey: key, kind: 'credit', userId });
    return quotaStatus(db, actor, p);
  }

  const status = await quotaStatus(db, actor, p);
  throw new QuotaExceeded(
    actor.type === 'guest'
      ? `Безкоштовні пошуки (${p.freeSearches}) закінчились. Створіть особистий кабінет і купіть пакет пошуків.`
      : 'Пошуки на балансі закінчились. Купіть пакет, щоб шукати далі.',
    { ...status, needs: actor.type === 'guest' ? 'register' : 'buy' },
  );
}

/** Новий особистий кабінет успадковує вже витрачені гостем безкоштовні пошуки */
export async function adoptGuestWallet(db: Db, guestId: string | null, userId: number): Promise<void> {
  if (!guestId) return;
  const g = await wallet(db, `guest:${guestId}`);
  if (!g.freeUsed) return;
  await db
    .insert(searchWallets)
    .values({ owner: `user:${userId}`, freeUsed: g.freeUsed })
    .onConflictDoUpdate({ target: searchWallets.owner, set: { freeUsed: sql`greatest(${searchWallets.freeUsed}, ${g.freeUsed})` } });
}

export async function searchHistory(db: Db, actor: Actor, limit = 50) {
  return db
    .select({ query: searchCharges.query, kind: searchCharges.kind, createdAt: searchCharges.createdAt })
    .from(searchCharges)
    .where(eq(searchCharges.owner, ownerOf(actor)))
    .orderBy(desc(searchCharges.createdAt))
    .limit(limit);
}

export function _resetIpUsage() {
  ipUsage.clear();
}
