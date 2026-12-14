/**
 * «Замовити в постачальників» з кошторису СТО: постачальникам PartScope (їхнім складам) — вхідне замовлення
 * в застосунку, по одному на постачальника. Інші постачальники лишаються списком із телефонами.
 */
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { estimates, stations, stockItems, supplierOrderLines, supplierOrders, suppliers, WAREHOUSE_CONNECTOR } from '../db/schema.js';
import { ensureStationClient, type BuyerStation } from '../clients/clientService.js';
import type { EstimateRow } from '../estimates/estimateService.js';
import type { SupplierOrder } from '../estimates/rules.js';
import type { Tx } from '../stock/warehouse.js';
import { orderSizeColumns } from './orderQueries.js';
import { syncBookingPartsStatus } from './orderStatus.js';
import { discountedPrice } from './rules.js';

export interface DraftLine {
  articleId: number;
  brand: string | null;
  number: string | null;
  name: string;
  /** Цілі штуки: склад рахує штуками */
  qty: number;
  /** Ціна з кошторису — якщо деталі вже немає на складі постачальника */
  estimatePriceUah: number;
}

export interface EstimateOrderDraft {
  supplierStationId: number;
  lines: DraftLine[];
}

/**
 * Що замовити: групи постачальників PartScope, у яких ще немає незакритого замовлення з цього кошторису.
 * @param warehouses склад (id постачальника) → кабінет постачальника
 * @param alreadyOrdered кабінети постачальників, яким уже замовлено
 */
export function planEstimateOrders(
  groups: readonly SupplierOrder[],
  warehouses: ReadonlyMap<number, number>,
  alreadyOrdered: ReadonlySet<number>,
): EstimateOrderDraft[] {
  return groups.flatMap((group) => {
    const supplierStationId = group.supplier?.inApp ? warehouses.get(group.supplier.id) : undefined;
    if (supplierStationId === undefined || alreadyOrdered.has(supplierStationId)) return [];
    const lines = group.lines.flatMap((line): DraftLine[] =>
      line.articleId === null
        ? []
        : [
            {
              articleId: line.articleId,
              brand: line.brand,
              number: line.number,
              name: line.name,
              qty: Math.ceil(line.qty),
              estimatePriceUah: line.unitPriceUah,
            },
          ],
    );
    return lines.length ? [{ supplierStationId, lines }] : [];
  });
}

async function warehouseStations(tx: Tx, groups: readonly SupplierOrder[]): Promise<Map<number, number>> {
  const ids = groups.flatMap((g) => (g.supplier?.inApp ? [g.supplier.id] : []));
  if (!ids.length) return new Map();
  const rows = await tx
    .select({ id: suppliers.id, stationId: suppliers.stationId })
    .from(suppliers)
    .where(and(eq(suppliers.connector, WAREHOUSE_CONNECTOR), inArray(suppliers.id, ids)));
  return new Map(rows.flatMap((r) => (r.stationId === null ? [] : [[r.id, r.stationId] as const])));
}

const ofEstimate = (estimate: EstimateRow) => and(eq(supplierOrders.estimateId, estimate.id), eq(supplierOrders.buyerStationId, estimate.stationId));

/** Одночасні «Замовити» (подвійне натискання) чекають одне одного — замовлення не дублюються */
async function lockEstimate(tx: Tx, estimate: EstimateRow): Promise<void> {
  await tx
    .select({ id: estimates.id })
    .from(estimates)
    .where(and(eq(estimates.id, estimate.id), eq(estimates.stationId, estimate.stationId)))
    .for('update');
}

async function orderedSupplierStations(tx: Tx, estimate: EstimateRow): Promise<Set<number>> {
  const rows = await tx
    .select({ supplierStationId: supplierOrders.supplierStationId })
    .from(supplierOrders)
    .where(and(ofEstimate(estimate), ne(supplierOrders.status, 'cancelled')));
  return new Set(rows.map((r) => r.supplierStationId));
}

async function buyerStation(tx: Tx, stationId: number): Promise<BuyerStation> {
  const [station] = await tx
    .select({ id: stations.id, name: stations.name, phone: stations.phone, city: stations.city })
    .from(stations)
    .where(eq(stations.id, stationId));
  return station!;
}

async function supplierStock(tx: Tx, supplierStationId: number, articleIds: number[]) {
  const rows = await tx
    .select({ id: stockItems.id, articleId: stockItems.articleId, priceUah: stockItems.priceUah })
    .from(stockItems)
    .where(and(eq(stockItems.stationId, supplierStationId), inArray(stockItems.articleId, articleIds)));
  return new Map(rows.map((r) => [r.articleId, r]));
}

async function createDraftOrder(tx: Tx, estimate: EstimateRow, buyer: BuyerStation, draft: EstimateOrderDraft): Promise<void> {
  const client = await ensureStationClient(tx, draft.supplierStationId, buyer);
  const stock = await supplierStock(
    tx,
    draft.supplierStationId,
    draft.lines.map((l) => l.articleId),
  );
  const [order] = await tx
    .insert(supplierOrders)
    .values({
      supplierStationId: draft.supplierStationId,
      clientId: client.id,
      buyerStationId: estimate.stationId,
      estimateId: estimate.id,
      bookingId: estimate.bookingId,
      comment: `Кошторис «${estimate.title}»`,
    })
    .returning({ id: supplierOrders.id });
  await tx.insert(supplierOrderLines).values(
    draft.lines.map(({ estimatePriceUah, ...line }) => {
      const item = stock.get(line.articleId);
      return {
        ...line,
        orderId: order!.id,
        stockItemId: item?.id ?? null,
        priceUah: item ? discountedPrice(item.priceUah, client.discountPct) : estimatePriceUah,
      };
    }),
  );
}

export interface PlacedOrder {
  id: number;
  status: (typeof supplierOrders.$inferSelect)['status'];
  supplierStationId: number;
  supplierName: string;
  /** Склад постачальника в пошуку — щоб зіставити з групою «Замовити в постачальників» */
  supplierId: number | null;
  createdAt: Date;
  updatedAt: Date;
  lineCount: number;
  totalUah: number;
}

/** Замовлення постачальникам PartScope з цього кошторису: статус видно СТО */
export function estimateSupplierOrders(db: Db, estimate: EstimateRow): Promise<PlacedOrder[]> {
  return db
    .select({
      id: supplierOrders.id,
      status: supplierOrders.status,
      supplierStationId: supplierOrders.supplierStationId,
      supplierName: stations.name,
      supplierId: suppliers.id,
      createdAt: supplierOrders.createdAt,
      updatedAt: supplierOrders.updatedAt,
      ...orderSizeColumns,
    })
    .from(supplierOrders)
    .innerJoin(stations, eq(stations.id, supplierOrders.supplierStationId))
    .leftJoin(suppliers, and(eq(suppliers.stationId, supplierOrders.supplierStationId), eq(suppliers.connector, WAREHOUSE_CONNECTOR)))
    .where(ofEstimate(estimate))
    .orderBy(asc(supplierOrders.id));
}

/**
 * Створює замовлення постачальникам PartScope (повторний виклик не дублює) і ставить деталям запису «замовлено».
 * СТО з'являється в базі клієнтів постачальника. Повертає всі замовлення кошторису.
 */
export async function placeEstimateOrders(db: Db, estimate: EstimateRow, groups: readonly SupplierOrder[]): Promise<PlacedOrder[]> {
  if (groups.some((g) => g.supplier?.inApp))
    await db.transaction(async (tx) => {
      await lockEstimate(tx, estimate);
      const drafts = planEstimateOrders(groups, await warehouseStations(tx, groups), await orderedSupplierStations(tx, estimate));
      if (!drafts.length) return;
      const buyer = await buyerStation(tx, estimate.stationId);
      for (const draft of drafts) await createDraftOrder(tx, estimate, buyer, draft);
      if (estimate.bookingId) await syncBookingPartsStatus(tx, { bookingId: estimate.bookingId, buyerStationId: estimate.stationId });
    });
  return estimateSupplierOrders(db, estimate);
}
