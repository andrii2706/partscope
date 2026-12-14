/**
 * Склад постачальника в пошуку: власний рядок у suppliers (connector = 'stock') і пропозиції в offers,
 * які оновлюються з кожним рухом товару — пошук бачить ціну й залишок одразу.
 */
import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { offers, stations, suppliers, WAREHOUSE_CONNECTOR } from '../db/schema.js';
import { availableQty } from './rules.js';

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Товар зі свого складу — без очікування доставки */
const WAREHOUSE_DELIVERY_DAYS = 0;
/** Рядків за один INSERT: тримаємося далеко від ліміту параметрів Postgres */
export const WRITE_CHUNK = 2000;

const excluded = (column: string) => sql.raw(`excluded.${column}`);

const isWarehouseOf = (stationId: number) => and(eq(suppliers.stationId, stationId), eq(suppliers.connector, WAREHOUSE_CONNECTOR));

async function findWarehouseId(tx: Tx, stationId: number): Promise<number | null> {
  const [row] = await tx.select({ id: suppliers.id }).from(suppliers).where(isWarehouseOf(stationId));
  return row?.id ?? null;
}

/** Рядок складу в постачальниках: створюється при першому зверненні з назвою й контактами кабінету */
export async function ensureWarehouse(tx: Tx, stationId: number): Promise<number> {
  const existing = await findWarehouseId(tx, stationId);
  if (existing) return existing;
  const [station] = await tx
    .select({ name: stations.name, city: stations.city, phone: stations.phone })
    .from(stations)
    .where(eq(stations.id, stationId));
  await tx
    .insert(suppliers)
    .values({ ...station!, kind: 'custom', stationId, connector: WAREHOUSE_CONNECTOR, defaultDeliveryDays: WAREHOUSE_DELIVERY_DAYS })
    .onConflictDoNothing();
  return (await findWarehouseId(tx, stationId))!;
}

export interface OfferSource {
  articleId: number;
  priceUah: number;
  qtyOnHand: number;
  qtyReserved: number;
}

export function warehouseOffer(warehouseId: number, item: OfferSource) {
  return {
    articleId: item.articleId,
    supplierId: warehouseId,
    priceUah: item.priceUah,
    quantity: availableQty(item),
    deliveryDays: WAREHOUSE_DELIVERY_DAYS,
    updatedAt: new Date(),
  };
}

/** Пропозиція складу для пошуку: ціна й доступна кількість (залишок мінус резерв) */
export async function syncOffers(tx: Tx, warehouseId: number, items: OfferSource[]): Promise<void> {
  for (let i = 0; i < items.length; i += WRITE_CHUNK) {
    await tx
      .insert(offers)
      .values(items.slice(i, i + WRITE_CHUNK).map((item) => warehouseOffer(warehouseId, item)))
      .onConflictDoUpdate({
        target: [offers.articleId, offers.supplierId],
        set: {
          priceUah: excluded('price_uah'),
          quantity: excluded('quantity'),
          deliveryDays: excluded('delivery_days'),
          updatedAt: excluded('updated_at'),
        },
      });
  }
}

export async function removeOffer(tx: Tx, warehouseId: number, articleId: number): Promise<void> {
  await tx.delete(offers).where(and(eq(offers.supplierId, warehouseId), eq(offers.articleId, articleId)));
}

/** Назва й контакти кабінету змінились — так само підписуємо його склад у пошуку */
export async function updateWarehouseProfile(db: Db, stationId: number, profile: { name: string; city?: string | null; phone?: string | null }) {
  await db
    .update(suppliers)
    .set({ name: profile.name, city: profile.city ?? null, phone: profile.phone ?? null })
    .where(isWarehouseOf(stationId));
}
