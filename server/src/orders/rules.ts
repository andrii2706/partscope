/**
 * Правила замовлень постачальнику: переходи статусів, що вони роблять зі складом, суми.
 * Чисті функції — без бази.
 */
import type { PartsStatus, SupplierOrderStatus } from '../db/schema.js';
import { availableQty, crossedBelowMinimum } from '../stock/rules.js';

/** Порушення правила замовлення (заборонений перехід, бракує товару) — 409, повідомлення показуємо як є */
export class OrderRuleError extends Error {}

export const STATUS_LABEL: Record<SupplierOrderStatus, string> = {
  new: 'Нове',
  confirmed: 'Підтверджено',
  picked: 'Зібрано',
  handed_over: 'Видано',
  cancelled: 'Скасовано',
};

const NEXT_STATUSES: Record<SupplierOrderStatus, readonly SupplierOrderStatus[]> = {
  new: ['confirmed', 'cancelled'],
  confirmed: ['picked', 'handed_over', 'cancelled'],
  picked: ['handed_over', 'cancelled'],
  handed_over: [],
  cancelled: [],
};

export const nextStatuses = (from: SupplierOrderStatus): readonly SupplierOrderStatus[] => NEXT_STATUSES[from];

export const canChangeStatus = (from: SupplierOrderStatus, to: SupplierOrderStatus): boolean => NEXT_STATUSES[from].includes(to);

export function assertStatusChange(from: SupplierOrderStatus, to: SupplierOrderStatus): void {
  if (!canChangeStatus(from, to)) throw new OrderRuleError(`Не можна змінити статус «${STATUS_LABEL[from]}» → «${STATUS_LABEL[to]}»`);
}

/** Склад за переходом: підтвердження резервує, видача списує продажем і знімає резерв, скасування знімає резерв */
export type StockEffect = 'reserve' | 'handOver' | 'release';

const RESERVED_STATUSES: ReadonlySet<SupplierOrderStatus> = new Set(['confirmed', 'picked']);

export function stockEffect(from: SupplierOrderStatus, to: SupplierOrderStatus): StockEffect | null {
  if (to === 'confirmed') return 'reserve';
  if (to === 'handed_over') return 'handOver';
  if (to === 'cancelled' && RESERVED_STATUSES.has(from)) return 'release';
  return null;
}

/** Склад і ціни замовлення фіксуються при підтвердженні — далі рядки не змінюються */
export function assertLinesEditable(status: SupplierOrderStatus): void {
  if (status !== 'new') throw new OrderRuleError(`Рядки можна змінювати лише в новому замовленні (зараз — «${STATUS_LABEL[status]}»)`);
}

// ===================== Склад =====================

export interface OrderStockLine {
  stockItemId: number | null;
  qty: number;
  /** Бренд і номер — для повідомлення про помилку */
  label: string;
}

export interface StockLevelsRow {
  id: number;
  qtyOnHand: number;
  qtyReserved: number;
  minQty: number;
}

export interface StockChange {
  itemId: number;
  qtyOnHand: number;
  qtyReserved: number;
  /** Скільки штук видано продажем (рух 'sale' у журналі); 0 — лише резерв */
  saleQty: number;
}

export interface StockPlan {
  changes: StockChange[];
  /** Позиції, у яких доступна кількість щойно опустилася нижче мінімуму */
  crossedItemIds: number[];
}

interface ItemDemand {
  item: StockLevelsRow;
  qty: number;
  label: string;
}

const missingStockMessage = (label: string) => `Немає на складі: ${label}. Видаліть рядок або додайте товар на склад`;

/** Кількість за позиціями складу: два рядки однієї позиції — одна сумарна потреба */
function demandByItem(lines: readonly OrderStockLine[], items: ReadonlyMap<number, StockLevelsRow>, effect: StockEffect): ItemDemand[] {
  const demand = new Map<number, ItemDemand>();
  for (const line of lines) {
    const item = line.stockItemId === null ? undefined : items.get(line.stockItemId);
    if (!item) {
      if (effect === 'release') continue;
      throw new OrderRuleError(missingStockMessage(line.label));
    }
    const entry = demand.get(item.id) ?? { item, qty: 0, label: line.label };
    entry.qty += line.qty;
    demand.set(item.id, entry);
  }
  return [...demand.values()];
}

function reserve({ item, qty, label }: ItemDemand): StockChange {
  const available = availableQty(item);
  if (qty > available) throw new OrderRuleError(`Недостатньо на складі: ${label} — доступно ${available} шт, у замовленні ${qty} шт`);
  return { itemId: item.id, qtyOnHand: item.qtyOnHand, qtyReserved: item.qtyReserved + qty, saleQty: 0 };
}

const releasedReserve = (item: StockLevelsRow, qty: number) => Math.max(0, item.qtyReserved - qty);

function handOver({ item, qty, label }: ItemDemand): StockChange {
  if (qty > item.qtyOnHand) throw new OrderRuleError(`Недостатньо на складі: ${label} — є ${item.qtyOnHand} шт, у замовленні ${qty} шт`);
  return { itemId: item.id, qtyOnHand: item.qtyOnHand - qty, qtyReserved: releasedReserve(item, qty), saleQty: qty };
}

function release({ item, qty }: ItemDemand): StockChange {
  return { itemId: item.id, qtyOnHand: item.qtyOnHand, qtyReserved: releasedReserve(item, qty), saleQty: 0 };
}

const APPLY: Record<StockEffect, (demand: ItemDemand) => StockChange> = { reserve, handOver, release };

/** Нові залишок і резерв позицій складу за переходом статусу; бракує товару — OrderRuleError */
export function planStockChanges(effect: StockEffect, lines: readonly OrderStockLine[], items: ReadonlyMap<number, StockLevelsRow>): StockPlan {
  const planned = demandByItem(lines, items, effect).map((demand) => ({ demand, change: APPLY[effect](demand) }));
  const crossedItemIds = planned
    .filter(({ demand: { item }, change }) => crossedBelowMinimum({ before: availableQty(item), after: availableQty(change), minQty: item.minQty }))
    .map(({ change }) => change.itemId);
  return { changes: planned.map((p) => p.change), crossedItemIds };
}

// ===================== Суми =====================

const KOPECKS = 100;
const toKopecks = (uah: number) => Math.round(uah * KOPECKS);

/** Сума рядків до копійки (цілочисельно, без похибок float) */
export function orderTotal(lines: ReadonlyArray<{ qty: number; priceUah: number }>): number {
  return lines.reduce((sum, line) => sum + toKopecks(line.priceUah) * line.qty, 0) / KOPECKS;
}

const FULL_PCT = 100;

/** Ціна для клієнта з його персональною знижкою, до копійки */
export function discountedPrice(priceUah: number, discountPct: number): number {
  return Math.round((toKopecks(priceUah) * (FULL_PCT - discountPct)) / FULL_PCT) / KOPECKS;
}

// ===================== Запис СТО =====================

/** Деталі запису СТО за статусами його замовлень: усі видані — «уже на СТО»; null — замовлень немає */
export function bookingPartsStatus(statuses: readonly SupplierOrderStatus[]): PartsStatus | null {
  if (!statuses.length) return null;
  const active = statuses.filter((s) => s !== 'cancelled');
  if (!active.length) return 'to_order';
  return active.every((s) => s === 'handed_over') ? 'at_station' : 'ordered';
}
