/**
 * Правила складу постачальника: доступна кількість, стан позиції, рух товару.
 * Чисті функції — без бази, щоб їх легко перевіряти.
 */

import type { BARCODE_SYMBOLOGIES, STOCK_MOVEMENT_KINDS } from '../db/schema.js';

export type MovementKind = (typeof STOCK_MOVEMENT_KINDS)[number];
export type Symbology = (typeof BARCODE_SYMBOLOGIES)[number];

/** ok — в наявності; low — закінчується (доступно менше мінімуму); out — немає в наявності */
export const STOCK_STATES = ['ok', 'low', 'out'] as const;
export type StockState = (typeof STOCK_STATES)[number];

export interface StockLevels {
  qtyOnHand: number;
  qtyReserved: number;
  minQty: number;
}

export interface MovementInput {
  kind: MovementKind;
  /** Для інвентаризації (count) — фактична кількість; для решти — скільки штук */
  qty: number;
}

export interface MovementPlan {
  /** Зі знаком: + надходження, − видача */
  delta: number;
  qtyOnHandAfter: number;
}

/** Порушення правил складу: повідомлення можна показати користувачу як є */
export class StockRuleError extends Error {}

const INCOMING: ReadonlySet<MovementKind> = new Set(['receipt', 'return']);

export function availableQty(levels: Pick<StockLevels, 'qtyOnHand' | 'qtyReserved'>): number {
  return Math.max(0, levels.qtyOnHand - levels.qtyReserved);
}

export function stockState(levels: StockLevels): StockState {
  const available = availableQty(levels);
  if (available <= 0) return 'out';
  if (available < levels.minQty) return 'low';
  return 'ok';
}

export function planMovement(levels: Pick<StockLevels, 'qtyOnHand' | 'qtyReserved'>, input: MovementInput): MovementPlan {
  if (!Number.isInteger(input.qty)) throw new StockRuleError('Кількість має бути цілим числом');
  if (input.kind === 'count') return planCount(levels.qtyOnHand, input.qty);
  if (input.qty < 1) throw new StockRuleError('Кількість — щонайменше 1 шт');
  if (INCOMING.has(input.kind)) return { delta: input.qty, qtyOnHandAfter: levels.qtyOnHand + input.qty };
  return planOutgoing(levels, input.qty);
}

function planCount(qtyOnHand: number, counted: number): MovementPlan {
  if (counted < 0) throw new StockRuleError('Фактична кількість не може бути від’ємною');
  return { delta: counted - qtyOnHand, qtyOnHandAfter: counted };
}

function planOutgoing(levels: Pick<StockLevels, 'qtyOnHand' | 'qtyReserved'>, qty: number): MovementPlan {
  const available = availableQty(levels);
  if (qty > available) throw new StockRuleError(`Недостатньо на складі: доступно ${available} шт`);
  return { delta: -qty, qtyOnHandAfter: levels.qtyOnHand - qty };
}

/** Доступна кількість щойно опустилася нижче мінімуму (сповіщаємо лише в цей момент, а не щоразу) */
export function crossedBelowMinimum({ before, after, minQty }: { before: number; after: number; minQty: number }): boolean {
  return minQty > 0 && before >= minQty && after < minQty;
}

const SYMBOLOGY_BY_DIGITS: Record<number, Symbology> = { 13: 'ean13', 12: 'upca', 8: 'ean8' };

/** Тип штрихкоду за самим кодом: цифрові EAN/UPC за довжиною, решта — Code 128 */
export function guessSymbology(code: string): Symbology {
  if (/^\d+$/.test(code)) return SYMBOLOGY_BY_DIGITS[code.length] ?? 'code128';
  return 'code128';
}

/** Режим сканування: прихід, видача (продаж), інвентаризація або просто знайти позицію */
export const SCAN_MODES = ['receipt', 'issue', 'count', 'find'] as const;
export type ScanMode = (typeof SCAN_MODES)[number];

export interface ScanRequest {
  mode: ScanMode;
  /** Прихід і видача — скільки штук (типово 1); інвентаризація — фактична кількість */
  qty?: number;
}

const UNITS_PER_SCAN = 1;
const SCAN_MOVEMENT_KIND: Record<Exclude<ScanMode, 'find' | 'count'>, MovementKind> = { receipt: 'receipt', issue: 'sale' };

/** Який рух записати за скан; null — режим «Пошук», нічого не змінюємо */
export function scanMovement({ mode, qty }: ScanRequest): MovementInput | null {
  if (mode === 'find') return null;
  if (mode === 'count') {
    if (qty === undefined) throw new StockRuleError('Для інвентаризації вкажіть фактичну кількість');
    return { kind: 'count', qty };
  }
  return { kind: SCAN_MOVEMENT_KIND[mode], qty: qty ?? UNITS_PER_SCAN };
}
