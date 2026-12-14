import type { StockValues } from './importFile.js';
import { availableQty, crossedBelowMinimum, planMovement } from './rules.js';

export interface ImportableItem {
  id: number;
  qtyOnHand: number;
  qtyReserved: number;
  minQty: number;
  costUah: number | null;
  priceUah: number;
  location: string | null;
}

export interface ImportUpdate {
  values: Omit<ImportableItem, 'qtyReserved'>;
  /** Інвентаризація на різницю між файлом і обліком; null — кількість не змінилась або її немає у файлі */
  movement: { kind: 'count'; qty: number; qtyAfter: number } | null;
  crossedBelowMinimum: boolean;
}

/** Рядок файлу залишків для наявної позиції: ціна й фактична кількість; порожні поля файлу не стирають збережене */
export function planImportUpdate(item: ImportableItem, line: StockValues): ImportUpdate {
  const counted = line.quantity === null ? null : planMovement(item, { kind: 'count', qty: line.quantity });
  const qtyOnHand = counted?.qtyOnHandAfter ?? item.qtyOnHand;
  const minQty = line.minQty ?? item.minQty;
  const values = {
    id: item.id,
    qtyOnHand,
    minQty,
    priceUah: line.priceUah,
    costUah: line.costUah ?? item.costUah,
    location: line.location ?? item.location,
  };
  const movement = counted && counted.delta !== 0 ? { kind: 'count' as const, qty: counted.delta, qtyAfter: qtyOnHand } : null;
  const crossed = crossedBelowMinimum({ before: availableQty(item), after: availableQty({ ...item, qtyOnHand }), minQty });
  return { values, movement, crossedBelowMinimum: crossed };
}
