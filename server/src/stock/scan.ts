/** Сканування штрихкоду чи власної етикетки: знайти позицію свого складу й провести рух товару */
import { and, eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { stockBarcodes } from '../db/schema.js';
import { parseInternalItemCode } from './itemCode.js';
import { scanMovement, type ScanRequest } from './rules.js';
import { findOwnedItem, itemView, type StockItemView } from './stockQueries.js';
import { recordMovement, type StockActor } from './stockService.js';

export interface ScanInput extends ScanRequest {
  code: string;
}

type RecordedMovement = NonNullable<Awaited<ReturnType<typeof recordMovement>>>;

/** Невідомий код — звичайний результат сканування (не помилка): користувач прив’язує його до товару чи створює товар */
export type ScanOutcome =
  { found: false; code: string } | { found: true; item: StockItemView; movement: RecordedMovement['movement'] | null; crossedBelowMinimum: boolean };

const SCAN_COMMENT = 'Сканування';

/** Спершу прив’язаний штрихкод (явна прив’язка важливіша), далі внутрішній код етикетки PartScope */
async function findScannedItemId(db: Db, stationId: number, code: string): Promise<number | null> {
  const [barcode] = await db
    .select({ itemId: stockBarcodes.stockItemId })
    .from(stockBarcodes)
    .where(and(eq(stockBarcodes.stationId, stationId), eq(stockBarcodes.code, code)));
  if (barcode) return barcode.itemId;
  const internalId = parseInternalItemCode(code);
  if (internalId === null) return null;
  return (await findOwnedItem(db, stationId, internalId))?.id ?? null;
}

export async function scanStock(db: Db, actor: StockActor, scan: ScanInput): Promise<ScanOutcome> {
  const code = scan.code.trim();
  const movement = scanMovement(scan);
  const notFound: ScanOutcome = { found: false, code };
  const itemId = await findScannedItemId(db, actor.stationId, code);
  if (itemId === null) return notFound;
  const recorded = movement ? await recordMovement(db, actor, itemId, { ...movement, comment: SCAN_COMMENT }) : null;
  const item = await itemView(db, actor.stationId, itemId);
  if (!item) return notFound;
  return { found: true, item, movement: recorded?.movement ?? null, crossedBelowMinimum: recorded?.crossedBelowMinimum ?? false };
}
