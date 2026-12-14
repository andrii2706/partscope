/**
 * Замовлення постачальника вручну (клієнт прийшов чи подзвонив) і його рядки.
 * Рядки змінюються лише в новому замовленні; клієнт і позиції складу — лише свого кабінету.
 */
import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { articles, clients, stockItems, supplierOrderLines, supplierOrders } from '../db/schema.js';
import { scanStock } from '../stock/scan.js';
import type { StockItemView } from '../stock/stockQueries.js';
import type { StockActor } from '../stock/stockService.js';
import type { OrderRow } from './orderQueries.js';
import { assertLinesEditable, discountedPrice } from './rules.js';

/** Клієнт чи позиція складу не належать кабінету (або їх немає) — 404 */
export class OrderReferenceError extends Error {}

export interface OrderLineInput {
  stockItemId: number;
  qty: number;
  /** Не вказано — ціна складу зі знижкою клієнта */
  priceUah?: number;
}

export interface NewOrderInput {
  clientId?: number | null;
  comment?: string | null;
  lines?: OrderLineInput[];
}

interface StockForLine {
  id: number;
  articleId: number;
  priceUah: number;
  brand: string;
  number: string;
  name: string;
}

const NO_DISCOUNT = 0;

/** Знижка клієнта свого кабінету; чужий чи відсутній клієнт — OrderReferenceError */
async function ownedClientDiscount(db: Db, stationId: number, clientId: number): Promise<number> {
  const [client] = await db
    .select({ discountPct: clients.discountPct })
    .from(clients)
    .where(and(eq(clients.id, clientId), eq(clients.stationId, stationId)));
  if (!client) throw new OrderReferenceError('Клієнта не знайдено');
  return client.discountPct;
}

const orderDiscount = (db: Db, order: OrderRow) =>
  order.clientId ? ownedClientDiscount(db, order.supplierStationId, order.clientId) : Promise.resolve(NO_DISCOUNT);

async function ownedStock(db: Db, stationId: number, ids: number[]): Promise<Map<number, StockForLine>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const rows = await db
    .select({
      id: stockItems.id,
      articleId: stockItems.articleId,
      priceUah: stockItems.priceUah,
      brand: articles.brand,
      number: articles.number,
      name: articles.name,
    })
    .from(stockItems)
    .innerJoin(articles, eq(articles.id, stockItems.articleId))
    .where(and(eq(stockItems.stationId, stationId), inArray(stockItems.id, unique)));
  const found = new Map(rows.map((r) => [r.id, r]));
  if (unique.some((id) => !found.has(id))) throw new OrderReferenceError('Позицію складу не знайдено');
  return found;
}

/** Та сама позиція кілька разів — один рядок із сумарною кількістю (остання вказана ціна) */
function mergeLines(lines: readonly OrderLineInput[]): OrderLineInput[] {
  const merged = new Map<number, OrderLineInput>();
  for (const line of lines) {
    const existing = merged.get(line.stockItemId);
    merged.set(
      line.stockItemId,
      existing ? { ...existing, qty: existing.qty + line.qty, priceUah: line.priceUah ?? existing.priceUah } : { ...line },
    );
  }
  return [...merged.values()];
}

function lineValues(orderId: number, stock: StockForLine, line: OrderLineInput, discountPct: number) {
  return {
    orderId,
    stockItemId: stock.id,
    articleId: stock.articleId,
    brand: stock.brand,
    number: stock.number,
    name: stock.name,
    qty: line.qty,
    priceUah: line.priceUah ?? discountedPrice(stock.priceUah, discountPct),
  };
}

export async function createOrder(db: Db, stationId: number, input: NewOrderInput): Promise<OrderRow> {
  const discountPct = input.clientId ? await ownedClientDiscount(db, stationId, input.clientId) : NO_DISCOUNT;
  const lines = mergeLines(input.lines ?? []);
  const stock = await ownedStock(
    db,
    stationId,
    lines.map((l) => l.stockItemId),
  );
  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(supplierOrders)
      .values({ supplierStationId: stationId, clientId: input.clientId ?? null, comment: input.comment ?? null })
      .returning();
    if (lines.length)
      await tx.insert(supplierOrderLines).values(lines.map((l) => lineValues(created!.id, stock.get(l.stockItemId)!, l, discountPct)));
    return created!;
  });
}

const touchOrder = async (db: Db, order: OrderRow, values: Partial<OrderRow> = {}): Promise<OrderRow> => {
  const [saved] = await db
    .update(supplierOrders)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(supplierOrders.id, order.id), eq(supplierOrders.supplierStationId, order.supplierStationId)))
    .returning();
  return saved!;
};

/** Коментар — будь-коли; клієнта — лише поки замовлення нове (ціни рядків рахувались для нього) */
export async function updateOrder(db: Db, order: OrderRow, patch: Pick<NewOrderInput, 'clientId' | 'comment'>): Promise<OrderRow> {
  const changesClient = patch.clientId !== undefined && patch.clientId !== order.clientId;
  if (changesClient) assertLinesEditable(order.status);
  if (changesClient && patch.clientId) await ownedClientDiscount(db, order.supplierStationId, patch.clientId);
  return touchOrder(db, order, {
    ...(changesClient ? { clientId: patch.clientId } : {}),
    ...(patch.comment !== undefined ? { comment: patch.comment } : {}),
  });
}

async function lineOfItem(db: Db, orderId: number, stockItemId: number) {
  const [line] = await db
    .select({ id: supplierOrderLines.id, qty: supplierOrderLines.qty })
    .from(supplierOrderLines)
    .where(and(eq(supplierOrderLines.orderId, orderId), eq(supplierOrderLines.stockItemId, stockItemId)));
  return line ?? null;
}

/** Позиція вже є в замовленні — додаємо кількість до її рядка (повторні скани тієї самої деталі) */
export async function addOrderLine(db: Db, order: OrderRow, input: OrderLineInput): Promise<OrderRow> {
  assertLinesEditable(order.status);
  const stock = (await ownedStock(db, order.supplierStationId, [input.stockItemId])).get(input.stockItemId)!;
  const existing = await lineOfItem(db, order.id, stock.id);
  if (existing)
    await db
      .update(supplierOrderLines)
      .set({ qty: existing.qty + input.qty, ...(input.priceUah !== undefined ? { priceUah: input.priceUah } : {}) })
      .where(eq(supplierOrderLines.id, existing.id));
  else await db.insert(supplierOrderLines).values(lineValues(order.id, stock, input, await orderDiscount(db, order)));
  return touchOrder(db, order);
}

const lineOfOrder = (order: OrderRow, lineId: number) => and(eq(supplierOrderLines.id, lineId), eq(supplierOrderLines.orderId, order.id));

/** false — рядка немає в цьому замовленні */
export async function updateOrderLine(db: Db, order: OrderRow, lineId: number, values: { qty: number; priceUah: number }): Promise<boolean> {
  assertLinesEditable(order.status);
  const updated = await db.update(supplierOrderLines).set(values).where(lineOfOrder(order, lineId)).returning({ id: supplierOrderLines.id });
  if (!updated.length) return false;
  await touchOrder(db, order);
  return true;
}

export async function deleteOrderLine(db: Db, order: OrderRow, lineId: number): Promise<boolean> {
  assertLinesEditable(order.status);
  const deleted = await db.delete(supplierOrderLines).where(lineOfOrder(order, lineId)).returning({ id: supplierOrderLines.id });
  if (!deleted.length) return false;
  await touchOrder(db, order);
  return true;
}

export type ScannedLineOutcome = { found: false; code: string } | { found: true; item: StockItemView };

/** Скан у замовлення: позицію знаходимо як «Пошук» на сторінці сканування (склад не змінюється) і додаємо рядком */
export async function addScannedLine(db: Db, actor: StockActor, order: OrderRow, scan: { code: string; qty?: number }): Promise<ScannedLineOutcome> {
  assertLinesEditable(order.status);
  const found = await scanStock(db, actor, { code: scan.code, mode: 'find' });
  if (!found.found) return found;
  await addOrderLine(db, order, { stockItemId: found.item.id, qty: scan.qty ?? 1 });
  return { found: true, item: found.item };
}
