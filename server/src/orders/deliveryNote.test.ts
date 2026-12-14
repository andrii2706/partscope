import { describe, expect, it } from 'vitest';
import { deliveryNote } from './deliveryNote.js';
import type { OrderDetail } from './orderQueries.js';
import { OrderRuleError } from './rules.js';

const created = new Date('2026-12-01T08:00:00Z');
const handed = new Date('2026-12-03T15:30:00Z');
const now = new Date('2026-12-10T09:00:00Z');
const supplier = { name: 'Деталь', city: 'Київ', address: 'вул. Січова, 3', phone: '+380671234567' };

function detail(o: Partial<OrderDetail> = {}): OrderDetail {
  const line = {
    id: 1,
    stockItemId: 5,
    articleId: 9,
    brand: 'BOSCH',
    number: '0986494100',
    name: 'Колодки',
    qty: 2,
    priceUah: 100.5,
    available: 3,
    location: null,
    totalUah: 201,
    code: null,
  };
  return {
    order: {
      id: 12,
      supplierStationId: 10,
      clientId: 3,
      buyerStationId: null,
      estimateId: null,
      bookingId: null,
      status: 'confirmed',
      comment: null,
      createdAt: created,
      updatedAt: created,
    },
    client: { id: 3, name: 'Іван Петренко', phone: '+380501112233', city: 'Бровари', kind: 'private', discountPct: 0 },
    buyerStation: null,
    lines: [line, { ...line, id: 2, brand: null, number: null, name: 'Олива 5W-30', qty: 1, priceUah: 99.5, totalUah: 99.5 }],
    totalUah: 300.5,
    nextStatuses: [],
    editable: false,
    ...o,
  };
}

describe('видаткова накладна', () => {
  it('номер — номер замовлення', () => {
    expect(deliveryNote({ detail: detail(), supplier, now }).number).toBe(12);
  });

  it('рядки пронумеровано, одиниця — шт', () => {
    expect(deliveryNote({ detail: detail(), supplier, now }).lines.map((l) => [l.n, l.unit])).toEqual([
      [1, 'шт'],
      [2, 'шт'],
    ]);
  });

  it('разом: кількість і сума', () => {
    expect(deliveryNote({ detail: detail(), supplier, now })).toMatchObject({ totalQty: 3, totalUah: 300.5 });
  });

  it('покупець — клієнт з бази постачальника', () => {
    expect(deliveryNote({ detail: detail(), supplier, now }).buyer).toEqual({ name: 'Іван Петренко', phone: '+380501112233', city: 'Бровари' });
  });

  it('без клієнта — СТО, що замовило з кошторису', () => {
    const buyerStation = { id: 30, name: 'Гараж', phone: '+380631112233', city: 'Львів', address: null };
    expect(deliveryNote({ detail: detail({ client: null, buyerStation }), supplier, now }).buyer).toEqual({
      name: 'Гараж',
      phone: '+380631112233',
      city: 'Львів',
    });
  });

  it('без клієнта й СТО — роздрібний покупець', () => {
    expect(deliveryNote({ detail: detail({ client: null }), supplier, now }).buyer).toEqual({ name: 'Роздрібний покупець', phone: null, city: null });
  });

  it('видане замовлення — датою видачі', () => {
    const order = { ...detail().order, status: 'handed_over' as const, updatedAt: handed };
    expect(deliveryNote({ detail: detail({ order }), supplier, now }).issuedAt).toBe(handed);
  });

  it('ще не видане — сьогоднішньою датою', () => {
    expect(deliveryNote({ detail: detail(), supplier, now }).issuedAt).toBe(now);
  });

  it('продавець — кабінет постачальника', () => {
    expect(deliveryNote({ detail: detail(), supplier, now }).supplier).toEqual(supplier);
  });

  it('скасоване замовлення не друкуємо', () => {
    const order = { ...detail().order, status: 'cancelled' as const };
    expect(() => deliveryNote({ detail: detail({ order }), supplier, now })).toThrow(OrderRuleError);
  });

  it('порожнє замовлення не друкуємо', () => {
    expect(() => deliveryNote({ detail: detail({ lines: [] }), supplier, now })).toThrow('У замовленні немає товарів');
  });
});
