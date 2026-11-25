import { and, eq, notInArray, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { stationSuppliers, suppliers } from '../db/schema.js';

/**
 * Чиї ціни показувати:
 *  - гостю — усі постачальники з каталогу платформи;
 *  - СТО — постачальники з каталогу, яких воно не вимкнуло, плюс власні постачальники цього СТО.
 * Постачальник із каталогу ввімкнений за замовчуванням, доки СТО не вимкне його.
 */
export async function visibleSupplierIds(db: Db, stationId: number | null | undefined): Promise<number[]> {
  if (!stationId) {
    const rows = await db.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.kind, 'catalog'));
    return rows.map((r) => r.id);
  }
  const disabled = db
    .select({ id: stationSuppliers.supplierId })
    .from(stationSuppliers)
    .where(and(eq(stationSuppliers.stationId, stationId), eq(stationSuppliers.enabled, false)));
  const rows = await db
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(
      or(
        and(eq(suppliers.kind, 'catalog'), notInArray(suppliers.id, disabled)),
        and(eq(suppliers.kind, 'custom'), eq(suppliers.stationId, stationId), sql`true`),
      ),
    );
  return rows.map((r) => r.id);
}
