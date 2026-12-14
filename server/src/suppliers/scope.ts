import { and, eq, or } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { stations, stationSuppliers, suppliers, WAREHOUSE_CONNECTOR, type StationKind } from '../db/schema.js';

export interface SupplierScopeRow {
  id: number;
  kind: 'catalog' | 'custom';
  connector: string;
  stationId: number | null;
  /** Тип кабінету, якому належить постачальник (для власних) */
  stationKind: StationKind | null;
}

/** Склад постачальника PartScope — його ціни й залишки бачать усі, як і каталог платформи */
export function isMarketplaceWarehouse(row: Pick<SupplierScopeRow, 'connector' | 'stationKind'>): boolean {
  return row.connector === WAREHOUSE_CONNECTOR && row.stationKind === 'shop';
}

/**
 * Чиї ціни показувати:
 *  - усім — постачальники з каталогу платформи й склади постачальників PartScope;
 *  - кабінету — ще й його власні постачальники.
 * Каталог і склади ввімкнені за замовчуванням, доки кабінет не вимкне їх (disabledIds).
 */
export function isSupplierVisible(row: SupplierScopeRow, viewerStationId: number | null, disabledIds: ReadonlySet<number>): boolean {
  if (viewerStationId !== null && row.stationId === viewerStationId) return true;
  if (disabledIds.has(row.id)) return false;
  return row.kind === 'catalog' || isMarketplaceWarehouse(row);
}

/** catalog — платформа; own — власний постачальник кабінету; ownStock — свій склад; marketplace — склад іншого постачальника */
export type OfferOrigin = 'catalog' | 'own' | 'ownStock' | 'marketplace';

export function offerOrigin(row: Pick<SupplierScopeRow, 'kind' | 'connector' | 'stationId'>, viewerStationId: number | null): OfferOrigin {
  if (row.kind === 'catalog') return 'catalog';
  const mine = viewerStationId !== null && row.stationId === viewerStationId;
  if (row.connector === WAREHOUSE_CONNECTOR) return mine ? 'ownStock' : 'marketplace';
  return 'own';
}

/** Вимкнути в себе можна лише спільних постачальників: каталог платформи й чужі склади */
export function canToggleSupplier(row: SupplierScopeRow, viewerStationId: number): boolean {
  if (row.stationId === viewerStationId) return false;
  return row.kind === 'catalog' || isMarketplaceWarehouse(row);
}

async function disabledSupplierIds(db: Db, stationId: number): Promise<Set<number>> {
  const rows = await db
    .select({ id: stationSuppliers.supplierId })
    .from(stationSuppliers)
    .where(and(eq(stationSuppliers.stationId, stationId), eq(stationSuppliers.enabled, false)));
  return new Set(rows.map((r) => r.id));
}

const scopeColumns = {
  id: suppliers.id,
  kind: suppliers.kind,
  connector: suppliers.connector,
  stationId: suppliers.stationId,
  stationKind: stations.kind,
};

export async function supplierScopeRow(db: Db, supplierId: number): Promise<SupplierScopeRow | null> {
  const [row] = await db
    .select(scopeColumns)
    .from(suppliers)
    .leftJoin(stations, eq(stations.id, suppliers.stationId))
    .where(eq(suppliers.id, supplierId));
  return row ?? null;
}

export async function visibleSupplierIds(db: Db, stationId: number | null | undefined): Promise<number[]> {
  const viewer = stationId ?? null;
  const candidates = await db
    .select(scopeColumns)
    .from(suppliers)
    .leftJoin(stations, eq(stations.id, suppliers.stationId))
    .where(or(eq(suppliers.kind, 'catalog'), eq(suppliers.connector, WAREHOUSE_CONNECTOR), viewer ? eq(suppliers.stationId, viewer) : undefined));
  const disabled = viewer ? await disabledSupplierIds(db, viewer) : new Set<number>();
  return candidates.filter((row) => isSupplierVisible(row, viewer, disabled)).map((row) => row.id);
}
