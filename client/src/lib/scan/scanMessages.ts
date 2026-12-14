/** Короткі підписи до сканів у списку «Останні скани» */
import type { StockItem, StockMovement, StockScanMode } from '../../types';
import { signedQty } from '../format';

type MovementSummary = Pick<StockMovement, 'qty' | 'qtyAfter'>;

export interface FoundScan {
  item: Pick<StockItem, 'qtyOnHand' | 'location'>;
  movement: MovementSummary | null;
}

const onHand = (qty: number) => `на складі ${qty} шт`;

export function scanResultMessage(mode: StockScanMode, { item, movement }: FoundScan): string {
  if (mode === 'count') return '+1 до підрахунку';
  if (!movement) return [`На складі ${item.qtyOnHand} шт`, item.location].filter(Boolean).join(' · ');
  return `${signedQty(movement.qty)} шт · ${onHand(item.qtyOnHand)}`;
}

export function countSavedMessage(movement: MovementSummary): string {
  const difference = movement.qty === 0 ? 'без змін' : signedQty(movement.qty);
  return `Інвентаризація: ${movement.qtyAfter} шт (${difference})`;
}
