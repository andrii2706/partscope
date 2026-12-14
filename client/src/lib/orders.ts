import type { OrderSummary, PlacedOrder, SupplierOrderStatus } from '../types';

type StatusTone = 'neutral' | 'accent' | 'ok' | 'warn';

/** Статус замовлення: знак + слово (не лише колір) */
export const ORDER_STATUS_VIEW: Record<SupplierOrderStatus, { sign: string; label: string; tone: StatusTone }> = {
  new: { sign: '●', label: 'Нове', tone: 'accent' },
  confirmed: { sign: '●', label: 'Підтверджено', tone: 'warn' },
  picked: { sign: '●', label: 'Зібрано', tone: 'ok' },
  handed_over: { sign: '✓', label: 'Видано', tone: 'neutral' },
  cancelled: { sign: '×', label: 'Скасовано', tone: 'neutral' },
};

export const ORDER_STATUS_ORDER: SupplierOrderStatus[] = ['new', 'confirmed', 'picked', 'handed_over', 'cancelled'];

export interface OrderAction {
  to: SupplierOrderStatus;
  label: string;
  danger?: boolean;
}

const CANCEL: OrderAction = { to: 'cancelled', label: 'Скасувати замовлення', danger: true };
const HAND_OVER: OrderAction = { to: 'handed_over', label: 'Видати' };

/** Ті самі переходи, що й на сервері (orders/rules.ts): головна дія — одна кнопка, решта — другорядні */
const ACTIONS: Record<SupplierOrderStatus, { primary: OrderAction | null; secondary: OrderAction[] }> = {
  new: { primary: { to: 'confirmed', label: 'Підтвердити й зарезервувати' }, secondary: [CANCEL] },
  confirmed: { primary: { to: 'picked', label: 'Зібрано' }, secondary: [{ ...HAND_OVER, label: 'Видати одразу' }, CANCEL] },
  picked: { primary: HAND_OVER, secondary: [CANCEL] },
  handed_over: { primary: null, secondary: [] },
  cancelled: { primary: null, secondary: [] },
};

export const orderActions = (status: SupplierOrderStatus) => ACTIONS[status];

/** «3» → 3; нуль, дріб, від'ємне чи не число — null */
export function parseQtyInput(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const qty = Number(trimmed);
  return qty >= 1 ? qty : null;
}

const RETAIL_BUYER = 'Роздрібний покупець';

export const buyerLabel = (order: Pick<OrderSummary, 'clientName' | 'buyerName'>): string => order.clientName ?? order.buyerName ?? RETAIL_BUYER;

export type OrderPeriod = '30' | '90' | '365' | 'all';

/** Період суми замовлень у картці клієнта; перший — типовий (як на сервері) */
export const ORDER_PERIODS: Array<{ value: OrderPeriod; label: string }> = [
  { value: '30', label: '30 днів' },
  { value: '90', label: '90 днів' },
  { value: '365', label: 'Рік' },
  { value: 'all', label: 'Увесь час' },
];

/** Період із відповіді сервера (днів; null — увесь час); невідомий — типовий */
export function periodOfDays(days: number | null): OrderPeriod {
  if (days === null) return 'all';
  return ORDER_PERIODS.find((p) => p.value === String(days))?.value ?? ORDER_PERIODS[0]!.value;
}

/** Замовлення кошторису в цього постачальника: незакрите важливіше за скасоване */
export function placedOrderFor(supplierId: number, placed: readonly PlacedOrder[]): PlacedOrder | null {
  const own = placed.filter((p) => p.supplierId === supplierId);
  return own.find((p) => p.status !== 'cancelled') ?? own.at(-1) ?? null;
}

export const orderNumber = (id: number) => `№ ${id}`;
