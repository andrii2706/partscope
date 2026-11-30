/**
 * Тарифи: безкоштовні пошуки, пакети для приватних осіб, підписка для СТО й магазинів.
 * Зберігаються в app_settings (ключ 'pricing') і редагуються в адмінці.
 */
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { appSettings } from '../db/schema.js';

export const pricingSchema = z.object({
  /** Безкоштовних пошуків для нового відвідувача / приватної особи */
  freeSearches: z.number().int().min(0).max(100),
  /** Пакети пошуків для приватних осіб */
  packs: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9-]{2,30}$/),
        searches: z.number().int().min(1).max(10_000),
        priceUah: z.number().int().min(1).max(1_000_000),
      }),
    )
    .min(1)
    .max(6),
  /** Місячна підписка для бізнес-кабінету (СТО, магазин): безліміт пошуку */
  subscription: z.object({ priceUah: z.number().int().min(1).max(1_000_000), days: z.number().int().min(1).max(366) }),
  /** Пробний період для нового бізнес-кабінету, днів */
  trialDays: z.number().int().min(0).max(90),
  /** Повторний запит з тим самим текстом протягом стількох хвилин не списується (уточнення, сторінки) */
  repeatWindowMinutes: z.number().int().min(0).max(1440),
  /** Захист від обходу безкоштовного ліміту очищенням cookie: не більше N безкоштовних пошуків з однієї IP на добу */
  guestDailyIpLimit: z.number().int().min(1).max(1000),
});

export type Pricing = z.infer<typeof pricingSchema>;

/** Стартові значення — орієнтовні, змініть в Адмініструванні → «Тарифи» */
export const DEFAULT_PRICING: Pricing = {
  freeSearches: 3,
  packs: [
    { id: 'pack15', searches: 15, priceUah: 99 },
    { id: 'pack20', searches: 20, priceUah: 119 },
  ],
  subscription: { priceUah: 499, days: 30 },
  trialDays: 14,
  repeatWindowMinutes: 30,
  guestDailyIpLimit: 15,
};

let cache: { at: number; value: Pricing } | null = null;

export async function getPricing(db: Db): Promise<Pricing> {
  if (cache && Date.now() - cache.at < 30_000) return cache.value;
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, 'pricing'));
  const parsed = row ? pricingSchema.safeParse({ ...DEFAULT_PRICING, ...(row.value as object) }) : null;
  const value = parsed?.success ? parsed.data : DEFAULT_PRICING;
  cache = { at: Date.now(), value };
  return value;
}

export async function setPricing(db: Db, value: Pricing): Promise<Pricing> {
  const v = pricingSchema.parse(value);
  await db
    .insert(appSettings)
    .values({ key: 'pricing', value: v })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: v, updatedAt: new Date() } });
  cache = { at: Date.now(), value: v };
  return v;
}

export function resetPricingCache() {
  cache = null;
}
