/**
 * Оплата пакетів пошуків і підписки.
 * Провайдер вибирається PAYMENT_PROVIDER: зараз лише test (без реальних грошей).
 * LiqPay / Monobank додаються як ще один CheckoutProvider + обробник callback.
 */
import { and, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { payments, searchWallets, stations } from '../db/schema.js';
import { HttpError } from '../http/util.js';
import { getPricing } from './pricing.js';
import type { Actor } from './quota.js';

export type Payment = typeof payments.$inferSelect;

export interface CheckoutProvider {
  id: string;
  /** Куди відправити користувача для оплати */
  createCheckout(payment: Payment, returnUrl: string): Promise<{ url: string }>;
}

/** Тестова оплата: сторінка PartScope з кнопками «Оплатити» / «Скасувати», гроші не списуються */
export const testProvider: CheckoutProvider = {
  id: 'test',
  async createCheckout(p, returnUrl) {
    return { url: `/pay/test/${p.id}?return=${encodeURIComponent(returnUrl)}` };
  },
};

const PROVIDERS: Record<string, CheckoutProvider> = { test: testProvider };

export function providerFor(id: string): CheckoutProvider {
  const p = PROVIDERS[id];
  if (!p) throw new HttpError(503, `Платіжний провайдер «${id}» ще не підключено. Встановіть PAYMENT_PROVIDER=test або додайте інтеграцію.`);
  return p;
}

/** Що можна купити цьому акаунту: приватна особа — пакети, бізнес — підписку */
export async function productsFor(db: Db, actor: Actor) {
  const pricing = await getPricing(db);
  if (actor.type === 'business') {
    return [
      {
        id: 'subscription',
        title: `Підписка на пошук: ${pricing.subscription.days} днів`,
        priceUah: pricing.subscription.priceUah,
        grant: { days: pricing.subscription.days },
      },
    ];
  }
  return pricing.packs.map((p) => ({ id: p.id, title: `Пакет: ${p.searches} пошуків`, priceUah: p.priceUah, grant: { searches: p.searches } }));
}

export async function createPayment(db: Db, actor: Actor, productId: string, providerId: string): Promise<Payment> {
  if (actor.type === 'guest') throw new HttpError(401, 'Щоб купити пакет, створіть особистий кабінет або увійдіть');
  const product = (await productsFor(db, actor)).find((p) => p.id === productId);
  if (!product) throw new HttpError(400, 'Такого тарифу немає');
  providerFor(providerId);
  const [p] = await db
    .insert(payments)
    .values({
      ownerType: actor.type === 'business' ? 'station' : 'user',
      ownerId: actor.type === 'business' ? actor.stationId : actor.userId,
      product: product.id,
      title: product.title,
      amountUah: product.priceUah,
      grant: product.grant,
      provider: providerId,
      createdByUserId: actor.userId,
    })
    .returning();
  return p!;
}

const ownerMatch = (actor: Actor) =>
  actor.type === 'business'
    ? and(eq(payments.ownerType, 'station'), eq(payments.ownerId, actor.stationId))
    : actor.type === 'user'
      ? and(eq(payments.ownerType, 'user'), eq(payments.ownerId, actor.userId))
      : sql`false`;

export async function paymentOf(db: Db, actor: Actor, id: number): Promise<Payment> {
  const [p] = await db
    .select()
    .from(payments)
    .where(and(eq(payments.id, id), ownerMatch(actor)));
  if (!p) throw new HttpError(404, 'Оплату не знайдено');
  return p;
}

export async function paymentsOf(db: Db, actor: Actor, limit = 50) {
  return db.select().from(payments).where(ownerMatch(actor)).orderBy(desc(payments.id)).limit(limit);
}

/**
 * Зарахувати оплату (один раз): пакет → пошуки на баланс, підписка → продовження.
 * Викликається провайдером після підтвердження оплати.
 */
export async function markPaid(db: Db, id: number, providerRef?: string): Promise<Payment | null> {
  return db.transaction(async (tx) => {
    const [p] = await tx
      .update(payments)
      .set({ status: 'paid', paidAt: new Date(), providerRef: providerRef ?? null })
      .where(and(eq(payments.id, id), eq(payments.status, 'pending')))
      .returning();
    if (!p) return null; // уже зараховано або скасовано
    if (p.grant.searches && p.ownerType === 'user') {
      await tx
        .insert(searchWallets)
        .values({ owner: `user:${p.ownerId}`, credits: p.grant.searches })
        .onConflictDoUpdate({
          target: searchWallets.owner,
          set: { credits: sql`${searchWallets.credits} + ${p.grant.searches}`, updatedAt: new Date() },
        });
    }
    if (p.grant.days && p.ownerType === 'station') {
      // Продовжуємо від кінця поточної підписки, а якщо її немає — від сьогодні (пробний період не «з'їдається»)
      await tx
        .update(stations)
        .set({
          subscriptionUntil: sql`greatest(coalesce(${stations.subscriptionUntil}, now()), now()) + make_interval(days => ${p.grant.days})`,
        })
        .where(eq(stations.id, p.ownerId));
    }
    return p;
  });
}

export async function markCancelled(db: Db, id: number): Promise<void> {
  await db
    .update(payments)
    .set({ status: 'cancelled' })
    .where(and(eq(payments.id, id), eq(payments.status, 'pending')));
}
