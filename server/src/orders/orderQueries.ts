/** Читання замовлень постачальника: список, картка, історія клієнта. Усе — лише в межах свого кабінету */
import { and, asc, desc, eq, gte, ilike, ne, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { clients, stations, stockItems, supplierOrderLines, supplierOrders, type SupplierOrderStatus } from '../db/schema.js';
import { daysFromNow } from '../lib/time.js';
import { internalItemCode } from '../stock/itemCode.js';
import { nextStatuses, orderTotal } from './rules.js';

export type OrderRow = typeof supplierOrders.$inferSelect;
export type OrderLineRow = typeof supplierOrderLines.$inferSelect;

const LIST_LIMIT = 300;
const CLIENT_HISTORY_LIMIT = 50;

/** «BOSCH 0986494100»; рядок без деталі каталогу — його назва */
export const lineLabel = (line: Pick<OrderLineRow, 'brand' | 'number' | 'name'>): string =>
  line.brand && line.number ? `${line.brand} ${line.number}` : line.name;

const ownOrder = (stationId: number, id: number) => and(eq(supplierOrders.id, id), eq(supplierOrders.supplierStationId, stationId));

export async function findOwnedOrder(db: Db, stationId: number, id: number): Promise<OrderRow | null> {
  const [row] = await db.select().from(supplierOrders).where(ownOrder(stationId, id));
  return row ?? null;
}

// ===================== Список =====================

/** Сума рядків у базі — numeric, без похибок float */
const orderSum = sql<number>`coalesce((select sum(l.qty * l.price_uah) from supplier_order_lines l where l.order_id = ${supplierOrders.id}), 0)`;

/** Кількість рядків і сума замовлення — числами */
export const orderSizeColumns = {
  lineCount: sql<number>`(select count(*) from supplier_order_lines l where l.order_id = ${supplierOrders.id})`.mapWith(Number),
  totalUah: orderSum.mapWith(Number),
};

const summaryColumns = {
  id: supplierOrders.id,
  status: supplierOrders.status,
  comment: supplierOrders.comment,
  clientId: supplierOrders.clientId,
  clientName: clients.name,
  buyerStationId: supplierOrders.buyerStationId,
  buyerName: stations.name,
  estimateId: supplierOrders.estimateId,
  bookingId: supplierOrders.bookingId,
  createdAt: supplierOrders.createdAt,
  updatedAt: supplierOrders.updatedAt,
  ...orderSizeColumns,
};

export type OrderSummary = Awaited<ReturnType<typeof summaries>>[number];

function summaries(db: Db, where: SQL | undefined, limit: number) {
  return db
    .select(summaryColumns)
    .from(supplierOrders)
    .leftJoin(clients, eq(clients.id, supplierOrders.clientId))
    .leftJoin(stations, eq(stations.id, supplierOrders.buyerStationId))
    .where(where)
    .orderBy(desc(supplierOrders.createdAt), desc(supplierOrders.id))
    .limit(limit);
}

export interface OrderFilter {
  status?: SupplierOrderStatus;
  q?: string;
}

const containsPattern = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

/** Ім'я клієнта, назва СТО-покупця, коментар або номер замовлення («12», «№12») */
function searchCondition(q: string): SQL {
  const like = containsPattern(q);
  const orderNumber = /^№?\s*(\d{1,9})$/.exec(q)?.[1];
  return or(
    ilike(clients.name, like),
    ilike(stations.name, like),
    ilike(supplierOrders.comment, like),
    orderNumber ? eq(supplierOrders.id, Number(orderNumber)) : undefined,
  )!;
}

export function listOrders(db: Db, stationId: number, filter: OrderFilter) {
  const conditions = [eq(supplierOrders.supplierStationId, stationId)];
  if (filter.status) conditions.push(eq(supplierOrders.status, filter.status));
  if (filter.q) conditions.push(searchCondition(filter.q));
  return summaries(db, and(...conditions), LIST_LIMIT);
}

// ===================== Картка =====================

async function detailLines(db: Db, order: OrderRow) {
  const rows = await db
    .select({
      id: supplierOrderLines.id,
      stockItemId: supplierOrderLines.stockItemId,
      articleId: supplierOrderLines.articleId,
      brand: supplierOrderLines.brand,
      number: supplierOrderLines.number,
      name: supplierOrderLines.name,
      qty: supplierOrderLines.qty,
      priceUah: supplierOrderLines.priceUah,
      available: sql<number | null>`greatest(${stockItems.qtyOnHand} - ${stockItems.qtyReserved}, 0)`,
      location: stockItems.location,
    })
    .from(supplierOrderLines)
    .leftJoin(stockItems, and(eq(stockItems.id, supplierOrderLines.stockItemId), eq(stockItems.stationId, order.supplierStationId)))
    .where(eq(supplierOrderLines.orderId, order.id))
    .orderBy(asc(supplierOrderLines.id));
  return rows.map((line) => ({
    ...line,
    available: line.available === null ? null : Number(line.available),
    totalUah: orderTotal([line]),
    code: line.stockItemId ? internalItemCode(line.stockItemId) : null,
  }));
}

export type OrderDetailLine = Awaited<ReturnType<typeof detailLines>>[number];

async function orderClient(db: Db, order: OrderRow) {
  if (!order.clientId) return null;
  const [client] = await db
    .select({ id: clients.id, name: clients.name, phone: clients.phone, city: clients.city, kind: clients.kind, discountPct: clients.discountPct })
    .from(clients)
    .where(and(eq(clients.id, order.clientId), eq(clients.stationId, order.supplierStationId)));
  return client ?? null;
}

async function buyerStation(db: Db, order: OrderRow) {
  if (!order.buyerStationId) return null;
  const [station] = await db
    .select({ id: stations.id, name: stations.name, phone: stations.phone, city: stations.city, address: stations.address })
    .from(stations)
    .where(eq(stations.id, order.buyerStationId));
  return station ?? null;
}

export async function orderDetail(db: Db, order: OrderRow) {
  const lines = await detailLines(db, order);
  return {
    order,
    client: await orderClient(db, order),
    buyerStation: await buyerStation(db, order),
    lines,
    totalUah: orderTotal(lines),
    nextStatuses: nextStatuses(order.status),
    editable: order.status === 'new',
  };
}

export type OrderDetail = Awaited<ReturnType<typeof orderDetail>>;

// ===================== Історія клієнта =====================

export interface ClientOrderPeriod {
  clientId: number;
  /** За скільки останніх днів рахувати кількість і суму; null — за весь час */
  periodDays: number | null;
}

async function clientTotals(db: Db, stationId: number, { clientId, periodDays }: ClientOrderPeriod) {
  const [row] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number), totalUah: sql<number>`coalesce(sum(${orderSum}), 0)`.mapWith(Number) })
    .from(supplierOrders)
    .where(
      and(
        eq(supplierOrders.supplierStationId, stationId),
        eq(supplierOrders.clientId, clientId),
        ne(supplierOrders.status, 'cancelled'),
        periodDays === null ? undefined : gte(supplierOrders.createdAt, daysFromNow(-periodDays)),
      ),
    );
  return { count: row?.count ?? 0, totalUah: row?.totalUah ?? 0 };
}

/** Картка клієнта постачальника: останні замовлення, кількість і сума за період (без скасованих) */
export async function ordersOfClient(db: Db, stationId: number, period: ClientOrderPeriod) {
  const where = and(eq(supplierOrders.supplierStationId, stationId), eq(supplierOrders.clientId, period.clientId));
  const items = await summaries(db, where, CLIENT_HISTORY_LIMIT);
  return { items, ...(await clientTotals(db, stationId, period)), periodDays: period.periodDays, lastOrder: items[0] ?? null };
}
