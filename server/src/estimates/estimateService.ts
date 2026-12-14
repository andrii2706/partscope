/** Кошториси СТО: кожен кабінет бачить і змінює лише свої; клієнт — лише за публічним токеном */
import { randomBytes } from 'node:crypto';
import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { articles, bookings, cars, clients, estimateLines, estimates, stations, suppliers, type EstimateStage } from '../db/schema.js';
import { isMarketplaceWarehouse } from '../suppliers/scope.js';
import {
  assertEditable,
  assertStageChange,
  canChangeStage,
  EstimateRuleError,
  groupBySupplier,
  isEditable,
  type OrderLine,
  type SupplierOrder,
} from './rules.js';
import { estimateTotals } from './totals.js';
import { pricedLines, publicLines, type DetailLine, type PublicLine } from './view.js';

export type EstimateRow = typeof estimates.$inferSelect;

/** Авто, клієнт, запис, деталь чи постачальник не належать кабінету (або їх немає) — 404 */
export class EstimateReferenceError extends Error {}

const DEFAULT_TITLE = 'Кошторис';
const PUBLIC_TOKEN_BYTES = 18;
const LIST_LIMIT = 300;
const ORDERING: EstimateStage = 'ordering';

const ownEstimate = (stationId: number, id: number) => and(eq(estimates.id, id), eq(estimates.stationId, stationId));

export async function findOwnedEstimate(db: Db, stationId: number, id: number): Promise<EstimateRow | null> {
  const [row] = await db.select().from(estimates).where(ownEstimate(stationId, id));
  return row ?? null;
}

// ===================== Список =====================

export interface EstimateFilter {
  stage?: EstimateStage;
  q?: string;
}

const containsPattern = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

function searchCondition(q: string): SQL {
  const like = containsPattern(q);
  return or(ilike(estimates.title, like), ilike(cars.title, like), ilike(cars.plate, like), ilike(clients.name, like))!;
}

const summaryColumns = {
  id: estimates.id,
  title: estimates.title,
  stage: estimates.stage,
  markupPct: estimates.markupPct,
  carId: estimates.carId,
  carTitle: cars.title,
  carPlate: cars.plate,
  clientId: estimates.clientId,
  clientName: clients.name,
  createdAt: estimates.createdAt,
  updatedAt: estimates.updatedAt,
};

async function summaries(db: Db, where: SQL | undefined) {
  const rows = await db
    .select(summaryColumns)
    .from(estimates)
    .leftJoin(cars, eq(cars.id, estimates.carId))
    .leftJoin(clients, eq(clients.id, estimates.clientId))
    .where(where)
    .orderBy(desc(estimates.updatedAt))
    .limit(LIST_LIMIT);
  const totals = await totalsByEstimate(db, rows);
  return rows.map((row) => ({ ...row, totalUah: totals.get(row.id) ?? 0 }));
}

async function totalsByEstimate(db: Db, rows: ReadonlyArray<{ id: number; markupPct: number }>): Promise<Map<number, number>> {
  if (!rows.length) return new Map();
  const lines = await db
    .select({ estimateId: estimateLines.estimateId, kind: estimateLines.kind, qty: estimateLines.qty, unitPriceUah: estimateLines.unitPriceUah })
    .from(estimateLines)
    .where(
      inArray(
        estimateLines.estimateId,
        rows.map((r) => r.id),
      ),
    );
  return new Map(
    rows.map((row) => [
      row.id,
      estimateTotals(
        lines.filter((l) => l.estimateId === row.id),
        row.markupPct,
      ).totalUah,
    ]),
  );
}

export function listEstimates(db: Db, stationId: number, filter: EstimateFilter) {
  const conditions = [eq(estimates.stationId, stationId)];
  if (filter.stage) conditions.push(eq(estimates.stage, filter.stage));
  if (filter.q) conditions.push(searchCondition(filter.q));
  return summaries(db, and(...conditions));
}

/** Історія в картці клієнта: кошториси на нього самого і на його авто */
export function estimatesOfClient(db: Db, stationId: number, clientId: number) {
  const ofClientCars = sql`${estimates.carId} in (select c.id from cars c where c.client_id = ${clientId})`;
  return summaries(db, and(eq(estimates.stationId, stationId), or(eq(estimates.clientId, clientId), ofClientCars)));
}

// ===================== Створення й зміни =====================

export interface EstimateLinks {
  carId?: number | null;
  clientId?: number | null;
  bookingId?: number | null;
}

export interface EstimateInput extends EstimateLinks {
  title?: string | null;
  markupPct?: number;
  notes?: string | null;
}

const newPublicToken = () => randomBytes(PUBLIC_TOKEN_BYTES).toString('base64url');

async function ownedCar(db: Db, stationId: number, carId: number) {
  const [car] = await db
    .select({ id: cars.id, title: cars.title, clientId: cars.clientId })
    .from(cars)
    .where(and(eq(cars.id, carId), eq(cars.stationId, stationId)));
  if (!car) throw new EstimateReferenceError('Авто не знайдено');
  return car;
}

async function assertOwnedClient(db: Db, stationId: number, clientId: number): Promise<void> {
  const [client] = await db
    .select({ id: clients.id })
    .from(clients)
    .where(and(eq(clients.id, clientId), eq(clients.stationId, stationId)));
  if (!client) throw new EstimateReferenceError('Клієнта не знайдено');
}

async function assertOwnedBooking(db: Db, stationId: number, bookingId: number): Promise<void> {
  const [booking] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.id, bookingId), eq(bookings.stationId, stationId)));
  if (!booking) throw new EstimateReferenceError('Запис не знайдено');
}

/** Перевіряє, що авто, клієнт і запис — цього кабінету; клієнта, якщо не вказано, бере з авто */
async function resolveLinks(db: Db, stationId: number, links: EstimateLinks) {
  const car = links.carId ? await ownedCar(db, stationId, links.carId) : null;
  if (links.clientId) await assertOwnedClient(db, stationId, links.clientId);
  if (links.bookingId) await assertOwnedBooking(db, stationId, links.bookingId);
  const clientId = links.clientId === undefined ? (car?.clientId ?? undefined) : links.clientId;
  return { car, clientId };
}

export async function createEstimate(db: Db, stationId: number, input: EstimateInput): Promise<EstimateRow> {
  const { car, clientId } = await resolveLinks(db, stationId, input);
  const [created] = await db
    .insert(estimates)
    .values({
      stationId,
      carId: car?.id ?? null,
      clientId: clientId ?? null,
      bookingId: input.bookingId ?? null,
      title: input.title || car?.title || DEFAULT_TITLE,
      markupPct: input.markupPct ?? 0,
      notes: input.notes ?? null,
      publicToken: newPublicToken(),
    })
    .returning();
  return created!;
}

async function saveEstimate(db: Db, estimate: EstimateRow, values: Partial<EstimateRow>): Promise<EstimateRow> {
  const [saved] = await db
    .update(estimates)
    .set({ ...values, updatedAt: new Date() })
    .where(ownEstimate(estimate.stationId, estimate.id))
    .returning();
  return saved!;
}

export async function updateEstimate(db: Db, estimate: EstimateRow, patch: EstimateInput): Promise<EstimateRow> {
  assertEditable(estimate.stage);
  const { clientId } = await resolveLinks(db, estimate.stationId, patch);
  const { title, ...rest } = patch;
  return saveEstimate(db, estimate, { ...rest, ...(title ? { title } : {}), ...(clientId !== undefined ? { clientId } : {}) });
}

/** Будь-яка зміна рядків — кошторис «оновлено» (список сортується за цим) */
export const touchEstimate = (db: Db, estimate: EstimateRow) => saveEstimate(db, estimate, {});

export async function deleteEstimate(db: Db, estimate: EstimateRow): Promise<void> {
  await db.delete(estimates).where(ownEstimate(estimate.stationId, estimate.id));
}

export async function changeStage(db: Db, estimate: EstimateRow, stage: EstimateStage): Promise<EstimateRow> {
  assertStageChange(estimate.stage, stage);
  return saveEstimate(db, estimate, { stage });
}

// ===================== Картка кошторису =====================

const detailLineColumns = {
  id: estimateLines.id,
  kind: estimateLines.kind,
  articleId: estimateLines.articleId,
  supplierId: estimateLines.supplierId,
  supplierName: suppliers.name,
  brand: articles.brand,
  number: articles.number,
  name: estimateLines.name,
  qty: estimateLines.qty,
  unitPriceUah: estimateLines.unitPriceUah,
  position: estimateLines.position,
};

export function detailLines(db: Db, estimateId: number): Promise<DetailLine[]> {
  return db
    .select(detailLineColumns)
    .from(estimateLines)
    .leftJoin(articles, eq(articles.id, estimateLines.articleId))
    .leftJoin(suppliers, eq(suppliers.id, estimateLines.supplierId))
    .where(eq(estimateLines.estimateId, estimateId))
    .orderBy(asc(estimateLines.position), asc(estimateLines.id));
}

async function estimateCar(db: Db, estimate: Pick<EstimateRow, 'carId' | 'stationId'>) {
  if (!estimate.carId) return null;
  const [car] = await db
    .select({ id: cars.id, title: cars.title, plate: cars.plate, vin: cars.vin, modificationId: cars.modificationId, mileageKm: cars.mileageKm })
    .from(cars)
    .where(and(eq(cars.id, estimate.carId), eq(cars.stationId, estimate.stationId)));
  return car ?? null;
}

async function estimateClient(db: Db, estimate: Pick<EstimateRow, 'clientId' | 'stationId'>) {
  if (!estimate.clientId) return null;
  const [client] = await db
    .select({ id: clients.id, name: clients.name, phone: clients.phone })
    .from(clients)
    .where(and(eq(clients.id, estimate.clientId), eq(clients.stationId, estimate.stationId)));
  return client ?? null;
}

export async function estimateDetail(db: Db, estimate: EstimateRow) {
  const lines = await detailLines(db, estimate.id);
  return {
    estimate,
    car: await estimateCar(db, estimate),
    client: await estimateClient(db, estimate),
    lines: pricedLines(lines, estimate.markupPct),
    totals: estimateTotals(lines, estimate.markupPct),
    editable: isEditable(estimate.stage),
  };
}

/** Модифікація авто кошторису — для комплекту ТО */
export async function estimateCarModification(db: Db, estimate: EstimateRow): Promise<number | null> {
  return (await estimateCar(db, estimate))?.modificationId ?? null;
}

// ===================== Замовлення в постачальників =====================

async function partLinesWithSuppliers(db: Db, estimateId: number): Promise<OrderLine[]> {
  const rows = await db
    .select({
      lineId: estimateLines.id,
      articleId: estimateLines.articleId,
      brand: articles.brand,
      number: articles.number,
      name: estimateLines.name,
      qty: estimateLines.qty,
      unitPriceUah: estimateLines.unitPriceUah,
      supplierId: suppliers.id,
      supplierName: suppliers.name,
      supplierPhone: suppliers.phone,
      supplierKind: suppliers.kind,
      supplierConnector: suppliers.connector,
      supplierStationId: suppliers.stationId,
      supplierStationKind: stations.kind,
    })
    .from(estimateLines)
    .leftJoin(articles, eq(articles.id, estimateLines.articleId))
    .leftJoin(suppliers, eq(suppliers.id, estimateLines.supplierId))
    .leftJoin(stations, eq(stations.id, suppliers.stationId))
    .where(and(eq(estimateLines.estimateId, estimateId), eq(estimateLines.kind, 'part')))
    .orderBy(asc(estimateLines.position), asc(estimateLines.id));
  return rows.map(
    ({ supplierId, supplierName, supplierPhone, supplierKind, supplierConnector, supplierStationId, supplierStationKind, ...line }) => ({
      ...line,
      supplier:
        supplierId && supplierName
          ? {
              id: supplierId,
              name: supplierName,
              phone: supplierPhone,
              inApp: isMarketplaceWarehouse({ connector: supplierConnector ?? '', stationKind: supplierStationKind }),
            }
          : null,
    }),
  );
}

/** Деталі погодженого кошторису, згруповані за постачальниками; етап — «Замовлення деталей» */
export async function orderFromSuppliers(db: Db, estimate: EstimateRow): Promise<{ estimate: EstimateRow; suppliers: SupplierOrder[] }> {
  const alreadyOrdering = estimate.stage === ORDERING;
  if (!alreadyOrdering && !canChangeStage(estimate.stage, ORDERING))
    throw new EstimateRuleError('Замовити деталі можна для чернетки чи погодженого кошторису');
  const saved = alreadyOrdering ? estimate : await saveEstimate(db, estimate, { stage: ORDERING });
  return { estimate: saved, suppliers: groupBySupplier(await partLinesWithSuppliers(db, estimate.id)) };
}

// ===================== Публічне посилання для клієнта =====================

export interface PublicEstimate {
  station: { name: string; city: string | null; address: string | null; phone: string | null };
  title: string;
  stage: EstimateStage;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  car: { title: string; plate: string | null } | null;
  client: { name: string } | null;
  lines: PublicLine[];
  totals: { partsUah: number; labourUah: number; totalUah: number };
}

export async function publicEstimate(db: Db, token: string): Promise<PublicEstimate | null> {
  const [found] = await db
    .select({
      estimate: estimates,
      station: { name: stations.name, city: stations.city, address: stations.address, phone: stations.phone, kind: stations.kind },
    })
    .from(estimates)
    .innerJoin(stations, eq(stations.id, estimates.stationId))
    .where(eq(estimates.publicToken, token));
  if (found?.station.kind !== 'sto') return null;
  const { estimate } = found;
  const { kind: _kind, ...station } = found.station;
  const lines = await detailLines(db, estimate.id);
  const car = await estimateCar(db, estimate);
  const client = await estimateClient(db, estimate);
  const { partsUah, labourUah, totalUah } = estimateTotals(lines, estimate.markupPct);
  return {
    station,
    title: estimate.title,
    stage: estimate.stage,
    notes: estimate.notes,
    createdAt: estimate.createdAt,
    updatedAt: estimate.updatedAt,
    car: car ? { title: car.title, plate: car.plate } : null,
    client: client ? { name: client.name } : null,
    lines: publicLines(lines, estimate.markupPct),
    totals: { partsUah, labourUah, totalUah },
  };
}
