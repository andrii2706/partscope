/** Читання складу постачальника: список із фільтрами, картка позиції, журнал, експорт. Усе — лише в межах свого кабінету. */
import { and, asc, desc, eq, ilike, inArray, like, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { articles, partTypes, stockBarcodes, stockItems, stockMovements, users } from '../db/schema.js';
import { normalizeNumber } from '../search/normalize.js';
import type { StockExportRow } from './exportFile.js';
import { internalItemCode, parseInternalItemCode } from './itemCode.js';
import { availableQty, stockState, type StockState } from './rules.js';

export type StockItemRow = typeof stockItems.$inferSelect;

/** Фільтр списку: стан позиції або «потребує уваги» (закінчується чи немає) */
export const STOCK_FILTERS = ['ok', 'low', 'out', 'attention'] as const;
export type StockFilter = (typeof STOCK_FILTERS)[number];

export interface StockItemView {
  id: number;
  articleId: number;
  brand: string;
  number: string;
  name: string;
  partTypeName: string;
  qtyOnHand: number;
  qtyReserved: number;
  available: number;
  minQty: number;
  state: StockState;
  costUah: number | null;
  priceUah: number;
  location: string | null;
  barcodes: string[];
  /** Внутрішній код для власної етикетки (QR чи Code 128) */
  code: string;
  updatedAt: Date;
}

const LIST_LIMIT = 500;
const JOURNAL_LIMIT = 200;
const LOOKUP_LIMIT = 20;
const MIN_NUMBER_SEARCH = 3;

const available = sql`greatest(${stockItems.qtyOnHand} - ${stockItems.qtyReserved}, 0)`;

/** Ті самі межі, що й stockState() */
const FILTER_CONDITION: Record<StockFilter, SQL> = {
  out: sql`${available} = 0`,
  low: sql`${available} > 0 and ${available} < ${stockItems.minQty}`,
  ok: sql`${available} > 0 and ${available} >= ${stockItems.minQty}`,
  attention: sql`${available} < greatest(${stockItems.minQty}, 1)`,
};

const itemColumns = {
  id: stockItems.id,
  articleId: stockItems.articleId,
  brand: articles.brand,
  number: articles.number,
  name: articles.name,
  partTypeName: partTypes.name,
  qtyOnHand: stockItems.qtyOnHand,
  qtyReserved: stockItems.qtyReserved,
  minQty: stockItems.minQty,
  costUah: stockItems.costUah,
  priceUah: stockItems.priceUah,
  location: stockItems.location,
  updatedAt: stockItems.updatedAt,
  barcodes: sql<string[]>`coalesce((select array_agg(b.code order by b.id) from stock_barcodes b where b.stock_item_id = ${stockItems.id}), '{}')`,
};

type ItemRow = Omit<StockItemView, 'available' | 'state' | 'code'>;

function toView(row: ItemRow): StockItemView {
  return { ...row, available: availableQty(row), state: stockState(row), code: internalItemCode(row.id) };
}

function selectItems(db: Db) {
  return db
    .select(itemColumns)
    .from(stockItems)
    .innerJoin(articles, eq(articles.id, stockItems.articleId))
    .innerJoin(partTypes, eq(partTypes.id, articles.partTypeId));
}

/** Пошук по складу: бренд, номер (без пробілів і дефісів), назва, місце, точний штрихкод або код власної етикетки */
function searchCondition(q: string): SQL {
  const pattern = `%${q}%`;
  const number = normalizeNumber(q);
  const labelItemId = parseInternalItemCode(q);
  return or(
    ilike(articles.brand, pattern),
    ilike(articles.name, pattern),
    ilike(stockItems.location, pattern),
    number ? like(articles.numberNormalized, `%${number}%`) : undefined,
    labelItemId ? eq(stockItems.id, labelItemId) : undefined,
    sql`exists (select 1 from stock_barcodes b where b.stock_item_id = ${stockItems.id} and b.code = ${q})`,
  )!;
}

export async function listItems(db: Db, stationId: number, opts: { q?: string; filter?: StockFilter } = {}): Promise<StockItemView[]> {
  const rows = await selectItems(db)
    .where(
      and(eq(stockItems.stationId, stationId), opts.q ? searchCondition(opts.q) : undefined, opts.filter ? FILTER_CONDITION[opts.filter] : undefined),
    )
    .orderBy(asc(articles.brand), asc(articles.number))
    .limit(LIST_LIMIT);
  return rows.map(toView);
}

export async function itemViews(db: Db, stationId: number, ids: number[]): Promise<StockItemView[]> {
  if (!ids.length) return [];
  const rows = await selectItems(db).where(and(eq(stockItems.stationId, stationId), inArray(stockItems.id, ids)));
  return rows.map(toView);
}

export async function itemView(db: Db, stationId: number, id: number): Promise<StockItemView | null> {
  const [view] = await itemViews(db, stationId, [id]);
  return view ?? null;
}

/** Позиція свого складу або null — чужі й неіснуючі однаково «не знайдено» */
export async function findOwnedItem(db: Db, stationId: number, id: number): Promise<StockItemRow | null> {
  const [row] = await db
    .select()
    .from(stockItems)
    .where(and(eq(stockItems.id, id), eq(stockItems.stationId, stationId)));
  return row ?? null;
}

export async function itemBarcodes(db: Db, itemId: number) {
  return db
    .select({ id: stockBarcodes.id, code: stockBarcodes.code, symbology: stockBarcodes.symbology })
    .from(stockBarcodes)
    .where(eq(stockBarcodes.stockItemId, itemId))
    .orderBy(asc(stockBarcodes.id));
}

export async function itemMovements(db: Db, itemId: number) {
  return db
    .select({
      id: stockMovements.id,
      kind: stockMovements.kind,
      qty: stockMovements.qty,
      qtyAfter: stockMovements.qtyAfter,
      comment: stockMovements.comment,
      orderId: stockMovements.orderId,
      userName: users.name,
      createdAt: stockMovements.createdAt,
    })
    .from(stockMovements)
    .leftJoin(users, eq(users.id, stockMovements.userId))
    .where(eq(stockMovements.stockItemId, itemId))
    .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
    .limit(JOURNAL_LIMIT);
}

export async function exportRows(db: Db, stationId: number): Promise<StockExportRow[]> {
  return selectItems(db).where(eq(stockItems.stationId, stationId)).orderBy(asc(articles.brand), asc(articles.number));
}

export function isNumberSearchable(q: string): boolean {
  return normalizeNumber(q).length >= MIN_NUMBER_SEARCH;
}

/** Деталі каталогу за початком номера — для ручного зіставлення рядків імпорту й нових позицій */
export async function lookupArticles(db: Db, stationId: number, q: string) {
  return db
    .select({
      id: articles.id,
      brand: articles.brand,
      number: articles.number,
      name: articles.name,
      partTypeName: partTypes.name,
      stockItemId: sql<number | null>`(select s.id from stock_items s where s.article_id = ${articles.id} and s.station_id = ${stationId})`,
    })
    .from(articles)
    .innerJoin(partTypes, eq(partTypes.id, articles.partTypeId))
    .where(like(articles.numberNormalized, `${normalizeNumber(q)}%`))
    .orderBy(asc(articles.numberNormalized), asc(articles.brand))
    .limit(LOOKUP_LIMIT);
}

/** Скільки цієї деталі на складі кабінету — для позначки «У вас на складі» в картці деталі */
export async function stockOfArticle(db: Db, stationId: number, articleId: number) {
  const [row] = await db
    .select({ itemId: stockItems.id, qtyOnHand: stockItems.qtyOnHand, qtyReserved: stockItems.qtyReserved, location: stockItems.location })
    .from(stockItems)
    .where(and(eq(stockItems.stationId, stationId), eq(stockItems.articleId, articleId)));
  return row ? { itemId: row.itemId, qtyOnHand: row.qtyOnHand, available: availableQty(row), location: row.location } : null;
}
