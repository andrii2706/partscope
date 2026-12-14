import { describe, expect, it } from 'vitest';
import type { OrderSummary, PlacedOrder, SupplierOrderStatus } from '../types';
import {
  buyerLabel,
  ORDER_PERIODS,
  ORDER_STATUS_ORDER,
  ORDER_STATUS_VIEW,
  orderActions,
  parseQtyInput,
  periodOfDays,
  placedOrderFor,
} from './orders';

describe('статус замовлення: знак і слово', () => {
  it.each(ORDER_STATUS_ORDER)('%s має знак і слово', (status) => {
    const view = ORDER_STATUS_VIEW[status];
    expect([view.sign.length > 0, view.label.length > 0]).toEqual([true, true]);
  });

  it('нове — «● Нове»', () => {
    expect(`${ORDER_STATUS_VIEW.new.sign} ${ORDER_STATUS_VIEW.new.label}`).toBe('● Нове');
  });
});

describe('дії за статусом: одна головна кнопка', () => {
  it.each<[SupplierOrderStatus, SupplierOrderStatus | null]>([
    ['new', 'confirmed'],
    ['confirmed', 'picked'],
    ['picked', 'handed_over'],
    ['handed_over', null],
    ['cancelled', null],
  ])('%s → головна дія %s', (status, to) => {
    expect(orderActions(status).primary?.to ?? null).toBe(to);
  });

  it('підтверджене можна видати одразу, не збираючи', () => {
    expect(orderActions('confirmed').secondary.map((a) => a.to)).toContain('handed_over');
  });

  it('скасувати можна до видачі', () => {
    expect((['new', 'confirmed', 'picked'] as const).every((s) => orderActions(s).secondary.some((a) => a.to === 'cancelled'))).toBe(true);
  });

  it('видане й скасоване — без дій', () => {
    expect([orderActions('handed_over'), orderActions('cancelled')]).toEqual([
      { primary: null, secondary: [] },
      { primary: null, secondary: [] },
    ]);
  });

  it('скасування — небезпечна дія', () => {
    expect(orderActions('new').secondary.find((a) => a.to === 'cancelled')?.danger).toBe(true);
  });
});

describe('кількість у рядку', () => {
  it.each([
    ['3', 3],
    [' 12 ', 12],
    ['0', null],
    ['1,5', null],
    ['-2', null],
    ['', null],
    ['abc', null],
  ])('«%s» → %s', (text, value) => {
    expect(parseQtyInput(text)).toBe(value);
  });
});

const summary = (o: Partial<OrderSummary> = {}): OrderSummary => ({
  id: 1,
  status: 'new',
  comment: null,
  clientId: null,
  clientName: null,
  buyerStationId: null,
  buyerName: null,
  estimateId: null,
  bookingId: null,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
  lineCount: 0,
  totalUah: 0,
  ...o,
});

describe('хто покупець', () => {
  it('клієнт з бази', () => {
    expect(buyerLabel(summary({ clientName: 'Іван', buyerName: 'Гараж' }))).toBe('Іван');
  });

  it('СТО без картки клієнта', () => {
    expect(buyerLabel(summary({ buyerName: 'Гараж' }))).toBe('Гараж');
  });

  it('нікого — роздрібний покупець', () => {
    expect(buyerLabel(summary())).toBe('Роздрібний покупець');
  });
});

describe('періоди суми замовлень у картці клієнта', () => {
  it('типовий — 30 днів, є «за весь час»', () => {
    expect([ORDER_PERIODS[0]!.value, ORDER_PERIODS.at(-1)!.value]).toEqual(['30', 'all']);
  });
});

describe('замовлення кошторису для групи постачальника', () => {
  const placed: PlacedOrder = {
    id: 40,
    status: 'confirmed',
    supplierStationId: 20,
    supplierName: 'Деталь',
    supplierId: 99,
    createdAt: '',
    updatedAt: '',
    lineCount: 1,
    totalUah: 100,
  };

  it('за складом постачальника', () => {
    expect(placedOrderFor(99, [placed])?.id).toBe(40);
  });

  it('скасоване не показуємо, якщо є нове', () => {
    const fresh = { ...placed, id: 41, status: 'new' as const };
    expect(placedOrderFor(99, [{ ...placed, status: 'cancelled' }, fresh])?.id).toBe(41);
  });

  it('немає — null', () => {
    expect(placedOrderFor(1, [placed])).toBeNull();
  });
});

describe('період з відповіді сервера', () => {
  it.each<[number | null, string]>([
    [30, '30'],
    [365, '365'],
    [null, 'all'],
    [7, '30'],
  ])('%s днів → %s', (days, period) => {
    expect(periodOfDays(days)).toBe(period);
  });
});
