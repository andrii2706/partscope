import { Badge } from '../../../components/ui';
import type { StockFilter, StockMovementKind, StockState } from '../../../types';

export { TOUCH } from '../../../components/ui';

const STATE_VIEW: Record<StockState, { sign: string; label: string; tone: 'ok' | 'warn' | 'danger' }> = {
  ok: { sign: '●', label: 'В наявності', tone: 'ok' },
  low: { sign: '●', label: 'Закінчується', tone: 'warn' },
  out: { sign: '○', label: 'Немає в наявності', tone: 'danger' },
};

export function StockStateBadge({ state }: { state: StockState }) {
  const view = STATE_VIEW[state];
  return (
    <Badge tone={view.tone}>
      <span aria-hidden>{view.sign}</span> {view.label}
    </Badge>
  );
}

export const FILTERS: Array<{ value: StockFilter | null; label: string }> = [
  { value: null, label: 'Усі' },
  { value: 'attention', label: 'Дозамовити' },
  { value: 'low', label: '● Закінчується' },
  { value: 'out', label: '○ Немає' },
];

export const MOVEMENT_LABEL: Record<StockMovementKind, string> = {
  receipt: 'Надходження',
  sale: 'Продаж',
  return: 'Повернення',
  writeoff: 'Списання',
  count: 'Інвентаризація',
};

export const MOVEMENT_KINDS = Object.keys(MOVEMENT_LABEL) as StockMovementKind[];

/** Порожнє поле форми → null, інакше число */
export function numberOrNull(value: string): number | null {
  const trimmed = value.trim().replace(',', '.');
  return trimmed === '' ? null : Number(trimmed);
}
