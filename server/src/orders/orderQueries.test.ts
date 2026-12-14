import { describe, expect, it } from 'vitest';
import { queryTexts, recordingDb } from '../../test/recordingDb.js';
import { internalItemCode } from '../stock/itemCode.js';
import { findOwnedOrder, lineLabel, listOrders, orderDetail, ordersOfClient, type OrderRow } from './orderQueries.js';

const STATION = 10;
const now = new Date('2026-12-01T10:00:00Z');
const order: OrderRow = {
  id: 7,
  supplierStationId: STATION,
  clientId: 3,
  buyerStationId: null,
  estimateId: null,
  bookingId: null,
  status: 'new',
  comment: null,
  createdAt: now,
  updatedAt: now,
};

describe('lineLabel', () => {
  it('бренд і номер деталі', () => {
    expect(lineLabel({ brand: 'BOSCH', number: '0986494100', name: 'Колодки' })).toBe('BOSCH 0986494100');
  });

  it('без деталі каталогу — назва рядка', () => {
    expect(lineLabel({ brand: null, number: null, name: 'Олива 5W-30' })).toBe('Олива 5W-30');
  });
});

describe('замовлення лише свого кабінету', () => {
  it('пошук за id обмежений кабінетом', async () => {
    const { db, log } = recordingDb(() => []);
    expect(await findOwnedOrder(db, STATION, 7)).toBeNull();
    expect(log[0]!.values).toEqual([7, STATION]);
  });

  it('список обмежений кабінетом', async () => {
    const { db, log } = recordingDb(() => []);
    await listOrders(db, STATION, {});
    expect(log[0]!.text).toContain('"supplier_orders"."supplier_station_id" = $');
  });

  it('фільтр за статусом', async () => {
    const { db, log } = recordingDb(() => []);
    await listOrders(db, STATION, { status: 'confirmed' });
    expect(log[0]!.values).toEqual(expect.arrayContaining([STATION, 'confirmed']));
  });

  it('номер замовлення в пошуку шукає за id', async () => {
    const { db, log } = recordingDb(() => []);
    await listOrders(db, STATION, { q: '№12' });
    expect(log[0]!.values).toContain(12);
  });

  it('сума й кількість рядків приходять числами', async () => {
    const { db } = recordingDb(() => [[7, 'new', null, 3, 'Гараж', null, null, null, null, now, now, '2', '450.50']]);
    const [summary] = await listOrders(db, STATION, {});
    expect([summary!.lineCount, summary!.totalUah]).toEqual([2, 450.5]);
  });
});

describe('картка замовлення', () => {
  const lineRow = [1, 5, 9, 'BOSCH', '0986494100', 'Колодки', 3, '100.10', 4, 'A-1'];

  it('рядки з сумою, залишком на складі й кодом етикетки', async () => {
    const { db } = recordingDb(({ text }) => (text.includes('from "supplier_order_lines"') ? [lineRow] : []));
    const detail = await orderDetail(db, order);
    expect(detail.lines[0]).toMatchObject({ qty: 3, priceUah: 100.1, totalUah: 300.3, available: 4, location: 'A-1', code: internalItemCode(5) });
  });

  it('загальна сума — до копійки', async () => {
    const { db } = recordingDb(({ text }) => (text.includes('from "supplier_order_lines"') ? [lineRow, lineRow] : []));
    expect((await orderDetail(db, order)).totalUah).toBe(600.6);
  });

  it('залишок беремо лише зі свого складу', async () => {
    const { db, log } = recordingDb(() => []);
    await orderDetail(db, order);
    const lines = log.find((q) => q.text.includes('from "supplier_order_lines"'))!;
    expect([lines.text, lines.values]).toEqual([expect.stringContaining('"stock_items"."station_id" = $'), expect.arrayContaining([STATION, 7])]);
  });

  it('нове замовлення можна змінювати, а наступні статуси — з правил', async () => {
    const { db } = recordingDb(() => []);
    expect(await orderDetail(db, order)).toMatchObject({ editable: true, nextStatuses: ['confirmed', 'cancelled'] });
  });

  it('клієнта шукаємо лише в базі свого кабінету', async () => {
    const { db, log } = recordingDb(() => []);
    await orderDetail(db, order);
    expect(queryTexts(log).find((t) => t.includes('from "clients"'))).toContain('"clients"."station_id" = $');
  });
});

describe('історія замовлень клієнта', () => {
  it('порожньо — нулі й без останнього замовлення', async () => {
    const { db } = recordingDb(() => []);
    expect(await ordersOfClient(db, STATION, { clientId: 3, periodDays: 30 })).toEqual({
      items: [],
      count: 0,
      totalUah: 0,
      periodDays: 30,
      lastOrder: null,
    });
  });

  it('сума за період без скасованих і лише свого кабінету', async () => {
    const { db, log } = recordingDb(() => []);
    await ordersOfClient(db, STATION, { clientId: 3, periodDays: 30 });
    const aggregate = queryTexts(log).find((t) => t.startsWith('select count('))!;
    expect(aggregate).toMatch(/"supplier_orders"\."status" <> \$\d+.*"supplier_orders"\."created_at" >= \$\d+/);
  });

  it('за весь час — без обмеження датою', async () => {
    const { db, log } = recordingDb(() => []);
    await ordersOfClient(db, STATION, { clientId: 3, periodDays: null });
    expect(queryTexts(log).find((t) => t.startsWith('select count('))).not.toContain('"created_at" >=');
  });

  it('кількість і сума — числами; останнє замовлення — найновіше', async () => {
    const summary = [7, 'handed_over', null, 3, 'Гараж', null, null, null, null, now, now, '1', '200.00'];
    const { db } = recordingDb(({ text }) => (text.startsWith('select count(') ? [['4', '1250.00']] : [summary]));
    expect(await ordersOfClient(db, STATION, { clientId: 3, periodDays: 90 })).toMatchObject({ count: 4, totalUah: 1250, lastOrder: { id: 7 } });
  });
});
