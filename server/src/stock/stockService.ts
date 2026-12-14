/**
 * Зміни складу постачальника. Кожен рух товару і зміна залишку — в одній транзакції,
 * разом з оновленням пропозиції складу в пошуку.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { articles, stockBarcodes, stockItems, stockMovements } from '../db/schema.js';
import { background } from '../runtime.js';
import type { Notifier } from '../notify/notifier.js';
import { findArticlesByNumbers } from '../suppliers/feed.js';
import { getCatalogBuilder } from '../suppliers/catalogBuilder.js';
import { lineNumbers, splitMatched, uniqueByArticle, type StockLine, type StockValues } from './importFile.js';
import { planImportUpdate, type ImportUpdate } from './importPlan.js';
import { itemViews, type StockItemRow } from './stockQueries.js';
import { availableQty, crossedBelowMinimum, guessSymbology, planMovement, StockRuleError, type MovementKind } from './rules.js';
import { ensureWarehouse, removeOffer, syncOffers, WRITE_CHUNK, type Tx } from './warehouse.js';

export interface StockActor {
  stationId: number;
  userId: number;
}

export interface MovementRequest {
  kind: MovementKind;
  qty: number;
  comment?: string | null;
  orderId?: number | null;
}

export interface StockItemFields {
  priceUah: number;
  costUah?: number | null;
  minQty?: number;
  location?: string | null;
}

export interface MatchedValues {
  articleId: number;
  line: StockValues;
}

export interface ImportOutcome {
  created: number;
  updated: number;
  /** Позиції, що через імпорт опустилися нижче мінімуму */
  crossedItemIds: number[];
}

/** Порушення, яке користувач може виправити сам: показуємо як є */
export class StockConflictError extends Error {
  constructor(
    message: string,
    readonly existingItemId?: number,
  ) {
    super(message);
  }
}

const INITIAL_STOCK_COMMENT = 'Початковий залишок';

async function lockItem(tx: Tx, stationId: number, itemId: number): Promise<StockItemRow | null> {
  const [row] = await tx
    .select()
    .from(stockItems)
    .where(and(eq(stockItems.id, itemId), eq(stockItems.stationId, stationId)))
    .for('update');
  return row ?? null;
}

async function writeMovement(tx: Tx, actor: StockActor, item: StockItemRow, request: MovementRequest) {
  const plan = planMovement(item, request);
  const [movement] = await tx
    .insert(stockMovements)
    .values({
      stockItemId: item.id,
      kind: request.kind,
      qty: plan.delta,
      qtyAfter: plan.qtyOnHandAfter,
      userId: actor.userId,
      orderId: request.orderId ?? null,
      comment: request.comment ?? null,
    })
    .returning();
  const [updated] = await tx
    .update(stockItems)
    .set({ qtyOnHand: plan.qtyOnHandAfter, updatedAt: new Date() })
    .where(eq(stockItems.id, item.id))
    .returning();
  await syncOffers(tx, await ensureWarehouse(tx, actor.stationId), [updated!]);
  const crossed = crossedBelowMinimum({ before: availableQty(item), after: availableQty(updated!), minQty: updated!.minQty });
  return { movement: movement!, item: updated!, crossedBelowMinimum: crossed };
}

/** Новий рух товару; null — позиції немає на складі кабінету */
export async function recordMovement(db: Db, actor: StockActor, itemId: number, request: MovementRequest) {
  return db.transaction(async (tx) => {
    const item = await lockItem(tx, actor.stationId, itemId);
    return item ? writeMovement(tx, actor, item, request) : null;
  });
}

async function assertArticleExists(db: Db, articleId: number): Promise<void> {
  const [article] = await db.select({ id: articles.id }).from(articles).where(eq(articles.id, articleId));
  if (!article) throw new StockRuleError('Деталь не знайдено в каталозі');
}

async function existingItemId(db: Db, stationId: number, articleId: number): Promise<number | null> {
  const [row] = await db
    .select({ id: stockItems.id })
    .from(stockItems)
    .where(and(eq(stockItems.stationId, stationId), eq(stockItems.articleId, articleId)));
  return row?.id ?? null;
}

/** Нова позиція складу; початковий залишок проводимо як надходження, щоб він був у журналі */
export async function createItem(db: Db, actor: StockActor, input: StockItemFields & { articleId: number; qtyOnHand?: number }): Promise<number> {
  await assertArticleExists(db, input.articleId);
  const { qtyOnHand = 0, ...fields } = input;
  return db.transaction(async (tx) => {
    const [item] = await tx
      .insert(stockItems)
      .values({ ...fields, stationId: actor.stationId })
      .onConflictDoNothing()
      .returning();
    if (!item) {
      const existing = await existingItemId(db, actor.stationId, input.articleId);
      throw new StockConflictError('Ця деталь уже є на складі', existing ?? undefined);
    }
    if (qtyOnHand > 0) await writeMovement(tx, actor, item, { kind: 'receipt', qty: qtyOnHand, comment: INITIAL_STOCK_COMMENT });
    else await syncOffers(tx, await ensureWarehouse(tx, actor.stationId), [item]);
    return item.id;
  });
}

/** Ціна, мінімум, місце; залишок змінюється лише рухом товару */
export async function updateItem(db: Db, stationId: number, itemId: number, fields: StockItemFields): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [item] = await tx
      .update(stockItems)
      .set({ ...fields, updatedAt: new Date() })
      .where(and(eq(stockItems.id, itemId), eq(stockItems.stationId, stationId)))
      .returning();
    if (!item) return false;
    await syncOffers(tx, await ensureWarehouse(tx, stationId), [item]);
    return true;
  });
}

export async function deleteItem(db: Db, stationId: number, itemId: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [item] = await tx
      .delete(stockItems)
      .where(and(eq(stockItems.id, itemId), eq(stockItems.stationId, stationId)))
      .returning({ articleId: stockItems.articleId });
    if (!item) return false;
    await removeOffer(tx, await ensureWarehouse(tx, stationId), item.articleId);
    return true;
  });
}

// ---------- імпорт ----------

async function insertMissingItems(tx: Tx, stationId: number, matched: MatchedValues[]): Promise<number> {
  let created = 0;
  for (let i = 0; i < matched.length; i += WRITE_CHUNK) {
    const inserted = await tx
      .insert(stockItems)
      .values(matched.slice(i, i + WRITE_CHUNK).map((m) => ({ stationId, articleId: m.articleId, priceUah: m.line.priceUah })))
      .onConflictDoNothing()
      .returning({ id: stockItems.id });
    created += inserted.length;
  }
  return created;
}

async function lockItemsByArticle(tx: Tx, stationId: number, articleIds: number[]): Promise<Map<number, StockItemRow>> {
  const rows = await tx
    .select()
    .from(stockItems)
    .where(and(eq(stockItems.stationId, stationId), inArray(stockItems.articleId, articleIds)))
    .for('update');
  return new Map(rows.map((r) => [r.articleId, r]));
}

async function writeImportUpdates(tx: Tx, actor: StockActor, updates: ImportUpdate[], comment: string): Promise<void> {
  const movements = updates.flatMap((u) => (u.movement ? [{ stockItemId: u.values.id, ...u.movement, userId: actor.userId, comment }] : []));
  for (let i = 0; i < movements.length; i += WRITE_CHUNK) await tx.insert(stockMovements).values(movements.slice(i, i + WRITE_CHUNK));
  // Одним запитом для всіх позицій: великі прайси не впираються в тисячі окремих UPDATE
  const values = JSON.stringify(updates.map((u) => u.values));
  await tx.execute(sql`
    update stock_items as s
    set qty_on_hand = v."qtyOnHand", min_qty = v."minQty", price_uah = v."priceUah", cost_uah = v."costUah", location = v.location, updated_at = now()
    from jsonb_to_recordset(${values}::jsonb) as v(id int, "qtyOnHand" int, "minQty" int, "priceUah" numeric, "costUah" numeric, location text)
    where s.id = v.id and s.station_id = ${actor.stationId}`);
}

/**
 * Рядки файлу залишків, уже зіставлені з каталогом: нові позиції створюємо, наявним — ціна й фактична кількість
 * (різниця йде в журнал як інвентаризація). Усе однією транзакцією.
 */
export async function applyStockLines(db: Db, actor: StockActor, rows: MatchedValues[], comment: string): Promise<ImportOutcome> {
  const matched = uniqueByArticle(rows);
  if (!matched.length) return { created: 0, updated: 0, crossedItemIds: [] };
  return db.transaction(async (tx) => {
    const created = await insertMissingItems(tx, actor.stationId, matched);
    const items = await lockItemsByArticle(
      tx,
      actor.stationId,
      matched.map((m) => m.articleId),
    );
    const planned = matched.map((m) => {
      const item = items.get(m.articleId)!;
      return { item, update: planImportUpdate(item, m.line) };
    });
    const updates = planned.map((p) => p.update);
    await writeImportUpdates(tx, actor, updates, comment);
    await syncOffers(
      tx,
      await ensureWarehouse(tx, actor.stationId),
      planned.map(({ item, update }) => ({ ...item, ...update.values })),
    );
    return {
      created,
      updated: matched.length - created,
      crossedItemIds: updates.filter((u) => u.crossedBelowMinimum).map((u) => u.values.id),
    };
  });
}

export interface FileImportOutcome extends ImportOutcome {
  total: number;
  /** Рядки без номера чи ціни */
  skipped: number;
  /** Не знайшли в каталозі — користувач зіставляє вручну або пропускає */
  unmatched: StockLine[];
}

/** Розібраний файл залишків (Excel/CSV): зіставлення з каталогом і запис зіставленого */
export async function importStockLines(
  db: Db,
  actor: StockActor,
  { lines, skipped }: { lines: StockLine[]; skipped: number },
  fileName: string,
): Promise<FileImportOutcome> {
  const candidates = await findArticlesByNumbers(db, lineNumbers(lines));
  const { matched, unmatched } = splitMatched(lines, candidates, { catalogFromFeeds: getCatalogBuilder() !== null });
  const outcome = await applyStockLines(db, actor, matched, `Імпорт: ${fileName}`);
  return { ...outcome, total: lines.length + skipped, skipped, unmatched };
}

// ---------- штрихкоди ----------

async function barcodeOwner(db: Db, stationId: number, code: string): Promise<string | null> {
  const [row] = await db
    .select({ brand: articles.brand, number: articles.number })
    .from(stockBarcodes)
    .innerJoin(stockItems, eq(stockItems.id, stockBarcodes.stockItemId))
    .innerJoin(articles, eq(articles.id, stockItems.articleId))
    .where(and(eq(stockBarcodes.stationId, stationId), eq(stockBarcodes.code, code)));
  return row ? `${row.brand} ${row.number}` : null;
}

/** Код унікальний у межах складу: той самий штрихкод не може вести на дві позиції */
export async function addBarcode(db: Db, stationId: number, item: StockItemRow, code: string) {
  const owner = await barcodeOwner(db, stationId, code);
  if (owner) throw new StockConflictError(`Цей штрихкод уже прив’язано до ${owner}`);
  const [barcode] = await db
    .insert(stockBarcodes)
    .values({ stationId, stockItemId: item.id, code, symbology: guessSymbology(code) })
    .onConflictDoNothing()
    .returning({ id: stockBarcodes.id, code: stockBarcodes.code, symbology: stockBarcodes.symbology });
  if (!barcode) throw new StockConflictError('Цей штрихкод уже прив’язано до іншої позиції');
  return barcode;
}

export async function removeBarcode(db: Db, stationId: number, itemId: number, barcodeId: number): Promise<boolean> {
  const deleted = await db
    .delete(stockBarcodes)
    .where(and(eq(stockBarcodes.id, barcodeId), eq(stockBarcodes.stockItemId, itemId), eq(stockBarcodes.stationId, stationId)))
    .returning({ id: stockBarcodes.id });
  return deleted.length > 0;
}

// ---------- сповіщення ----------

/** Позиції щойно опустилися нижче мінімуму → Telegram постачальника, у фоні */
export function alertLowStock(db: Db, notifier: Notifier | null, stationId: number, itemIds: number[]): void {
  if (!notifier || !itemIds.length) return;
  const send = itemViews(db, stationId, itemIds).then((views) => notifier.stockLow(stationId, views));
  background(send, 'сповіщення про залишки');
}
