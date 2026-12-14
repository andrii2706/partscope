/**
 * Зміна статусу замовлення постачальнику: резерв, видача (продаж) і зняття резерву — в одній транзакції
 * з оновленням статусу, пропозицій складу в пошуку і статусу деталей у записі СТО.
 */
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { bookings, stockItems, stockMovements, supplierOrderLines, supplierOrders, type SupplierOrderStatus } from '../db/schema.js';
import type { StockActor } from '../stock/stockService.js';
import { ensureWarehouse, syncOffers, type Tx } from '../stock/warehouse.js';
import { lineLabel, type OrderLineRow, type OrderRow } from './orderQueries.js';
import { assertStatusChange, bookingPartsStatus, planStockChanges, stockEffect, type StockChange, type StockEffect } from './rules.js';

export interface StatusChangeOutcome {
  order: OrderRow;
  /** Позиції, у яких доступна кількість щойно опустилася нижче мінімуму — для сповіщення */
  crossedItemIds: number[];
}

const orderComment = (orderId: number) => `Замовлення №${orderId}`;

async function lockOrder(tx: Tx, stationId: number, orderId: number): Promise<OrderRow | null> {
  const [order] = await tx
    .select()
    .from(supplierOrders)
    .where(and(eq(supplierOrders.id, orderId), eq(supplierOrders.supplierStationId, stationId)))
    .for('update');
  return order ?? null;
}

/** Позиції складу рядків, заблоковані в порядку id (однаковий порядок — без взаємних блокувань) */
async function lockLineItems(tx: Tx, stationId: number, lines: readonly OrderLineRow[]) {
  const ids = [...new Set(lines.flatMap((l) => (l.stockItemId === null ? [] : [l.stockItemId])))];
  if (!ids.length) return new Map<number, typeof stockItems.$inferSelect>();
  const rows = await tx
    .select()
    .from(stockItems)
    .where(and(eq(stockItems.stationId, stationId), inArray(stockItems.id, ids)))
    .orderBy(asc(stockItems.id))
    .for('update');
  return new Map(rows.map((r) => [r.id, r]));
}

async function writeStockChange(tx: Tx, actor: StockActor, orderId: number, change: StockChange) {
  const [item] = await tx
    .update(stockItems)
    .set({ qtyOnHand: change.qtyOnHand, qtyReserved: change.qtyReserved, updatedAt: new Date() })
    .where(and(eq(stockItems.id, change.itemId), eq(stockItems.stationId, actor.stationId)))
    .returning();
  if (change.saleQty > 0)
    await tx.insert(stockMovements).values({
      stockItemId: change.itemId,
      kind: 'sale',
      qty: -change.saleQty,
      qtyAfter: change.qtyOnHand,
      userId: actor.userId,
      orderId,
      comment: orderComment(orderId),
    });
  return item!;
}

async function applyStockEffect(tx: Tx, actor: StockActor, orderId: number, effect: StockEffect): Promise<number[]> {
  const lines = await tx.select().from(supplierOrderLines).where(eq(supplierOrderLines.orderId, orderId));
  const items = await lockLineItems(tx, actor.stationId, lines);
  const plan = planStockChanges(
    effect,
    lines.map((l) => ({ stockItemId: l.stockItemId, qty: l.qty, label: lineLabel(l) })),
    items,
  );
  const updated = [];
  for (const change of plan.changes) updated.push(await writeStockChange(tx, actor, orderId, change));
  if (updated.length) await syncOffers(tx, await ensureWarehouse(tx, actor.stationId), updated);
  return plan.crossedItemIds;
}

/** Деталі запису СТО: «замовлено», поки є невидані замовлення, і «уже на СТО», коли видано все */
export async function syncBookingPartsStatus(tx: Tx, booking: { bookingId: number; buyerStationId: number }): Promise<void> {
  const rows = await tx
    .select({ status: supplierOrders.status })
    .from(supplierOrders)
    .where(and(eq(supplierOrders.bookingId, booking.bookingId), eq(supplierOrders.buyerStationId, booking.buyerStationId)));
  const partsStatus = bookingPartsStatus(rows.map((r) => r.status));
  if (!partsStatus) return;
  await tx
    .update(bookings)
    .set({ partsStatus })
    .where(and(eq(bookings.id, booking.bookingId), eq(bookings.stationId, booking.buyerStationId)));
}

async function saveStatus(tx: Tx, order: OrderRow, status: SupplierOrderStatus): Promise<OrderRow> {
  const [saved] = await tx.update(supplierOrders).set({ status, updatedAt: new Date() }).where(eq(supplierOrders.id, order.id)).returning();
  return saved!;
}

/** Новий статус замовлення свого кабінету; null — замовлення немає (чуже чи відсутнє) */
export async function changeOrderStatus(db: Db, actor: StockActor, orderId: number, to: SupplierOrderStatus): Promise<StatusChangeOutcome | null> {
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, actor.stationId, orderId);
    if (!order) return null;
    assertStatusChange(order.status, to);
    const effect = stockEffect(order.status, to);
    const crossedItemIds = effect ? await applyStockEffect(tx, actor, order.id, effect) : [];
    const saved = await saveStatus(tx, order, to);
    if (saved.bookingId && saved.buyerStationId)
      await syncBookingPartsStatus(tx, { bookingId: saved.bookingId, buyerStationId: saved.buyerStationId });
    return { order: saved, crossedItemIds };
  });
}
