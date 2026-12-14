import { describe, expect, it } from 'vitest';
import { queryTexts, recordingDb, type Query, type Responder } from '../../test/recordingDb.js';
import { internalItemCode } from '../stock/itemCode.js';
import type { OrderRow } from './orderQueries.js';
import { addOrderLine, addScannedLine, createOrder, deleteOrderLine, OrderReferenceError, updateOrder, updateOrderLine } from './orderService.js';
import { OrderRuleError } from './rules.js';

const STATION = 10;
const ITEM_ID = 5;
const CLIENT_ID = 3;
const actor = { stationId: STATION, userId: 1 };
const now = new Date();

const order = (o: Partial<OrderRow> = {}): OrderRow => ({
  id: 7,
  supplierStationId: STATION,
  clientId: CLIENT_ID,
  buyerStationId: null,
  estimateId: null,
  bookingId: null,
  status: 'new',
  comment: null,
  createdAt: now,
  updatedAt: now,
  ...o,
});

/** Позиція складу для рядка: id, деталь, ціна, бренд, номер, назва */
const stockRow = [ITEM_ID, 1, '200.00', 'BOSCH', '0986494100', 'Колодки гальмівні'];
const orderRowArray = Object.values(order());

interface Fixture {
  stock?: unknown[][];
  discountPct?: number | null;
  existingLine?: { id: number; qty: number } | null;
  extra?: Responder;
}

function serviceDb(f: Fixture = {}) {
  return recordingDb((q) => {
    const fromExtra = f.extra?.(q);
    if (fromExtra?.length) return fromExtra;
    const { text } = q;
    if (text.startsWith('select') && text.includes('from "stock_items"')) return f.stock ?? [stockRow];
    if (text.startsWith('select') && text.includes('from "clients"')) return f.discountPct === null ? [] : [[f.discountPct ?? 0]];
    if (text.startsWith('select') && text.includes('from "supplier_order_lines"'))
      return f.existingLine ? [[f.existingLine.id, f.existingLine.qty]] : [];
    if (text.startsWith('insert into "supplier_orders"') || text.startsWith('update "supplier_orders"')) return [orderRowArray];
    if (text.startsWith('update "supplier_order_lines"') || text.startsWith('delete from "supplier_order_lines"')) return [[1]];
    return [];
  });
}

const insertOf = (log: Query[], table: string) => log.find((q) => q.text.startsWith(`insert into "${table}"`));
const writes = (log: Query[]) => queryTexts(log).filter((t) => /^(insert|update|delete)/.test(t));

describe('нове замовлення вручну', () => {
  it('замовлення й рядки — в одній транзакції', async () => {
    const { db, log } = serviceDb();
    await createOrder(db, STATION, { clientId: CLIENT_ID, lines: [{ stockItemId: ITEM_ID, qty: 2 }] });
    const t = queryTexts(log);
    const inside = t.slice(t.indexOf('begin') + 1, t.indexOf('commit'));
    expect(['insert into "supplier_orders"', 'insert into "supplier_order_lines"'].every((s) => inside.some((q) => q.startsWith(s)))).toBe(true);
  });

  it('ціна рядка — з картки складу мінус знижка клієнта', async () => {
    const { db, log } = serviceDb({ discountPct: 10 });
    await createOrder(db, STATION, { clientId: CLIENT_ID, lines: [{ stockItemId: ITEM_ID, qty: 2 }] });
    expect(insertOf(log, 'supplier_order_lines')!.values).toEqual(expect.arrayContaining([2, '180']));
  });

  it('вказана ціна важливіша за ціну складу', async () => {
    const { db, log } = serviceDb({ discountPct: 10 });
    await createOrder(db, STATION, { lines: [{ stockItemId: ITEM_ID, qty: 1, priceUah: 150 }] });
    expect(insertOf(log, 'supplier_order_lines')!.values).toContain('150');
  });

  it('у рядку зберігаємо бренд, номер і назву деталі', async () => {
    const { db, log } = serviceDb();
    await createOrder(db, STATION, { lines: [{ stockItemId: ITEM_ID, qty: 1 }] });
    expect(insertOf(log, 'supplier_order_lines')!.values).toEqual(expect.arrayContaining(['BOSCH', '0986494100', 'Колодки гальмівні']));
  });

  it('та сама позиція двічі — один рядок із сумарною кількістю', async () => {
    const { db, log } = serviceDb();
    await createOrder(db, STATION, {
      lines: [
        { stockItemId: ITEM_ID, qty: 2 },
        { stockItemId: ITEM_ID, qty: 3 },
      ],
    });
    const insert = insertOf(log, 'supplier_order_lines')!;
    expect([insert.text.match(/\(default/g)?.length, insert.values]).toEqual([1, expect.arrayContaining([5])]);
  });

  it('чужий клієнт — 404-помилка, нічого не записано', async () => {
    const { db, log } = serviceDb({ discountPct: null });
    await expect(createOrder(db, STATION, { clientId: 99 })).rejects.toThrow(OrderReferenceError);
    expect(writes(log)).toEqual([]);
  });

  it('клієнта шукаємо в базі свого кабінету', async () => {
    const { db, log } = serviceDb();
    await createOrder(db, STATION, { clientId: CLIENT_ID });
    expect(log.find((q) => q.text.includes('from "clients"'))!.values).toEqual([CLIENT_ID, STATION]);
  });

  it('чужа позиція складу — 404-помилка, нічого не записано', async () => {
    const { db, log } = serviceDb({ stock: [] });
    await expect(createOrder(db, STATION, { lines: [{ stockItemId: 77, qty: 1 }] })).rejects.toThrow(OrderReferenceError);
    expect(writes(log)).toEqual([]);
  });

  it('позиції складу шукаємо лише свого кабінету', async () => {
    const { db, log } = serviceDb();
    await createOrder(db, STATION, { lines: [{ stockItemId: ITEM_ID, qty: 1 }] });
    expect(log.find((q) => q.text.includes('from "stock_items"'))!.values).toEqual(expect.arrayContaining([STATION, ITEM_ID]));
  });
});

describe('зміна замовлення', () => {
  it('коментар можна змінити в будь-якому статусі', async () => {
    const { db, log } = serviceDb();
    await updateOrder(db, order({ status: 'handed_over' }), { comment: 'Забрав водій' });
    expect(log.find((q) => q.text.startsWith('update "supplier_orders"'))!.values).toContain('Забрав водій');
  });

  it('клієнта після підтвердження змінити не можна', async () => {
    const { db } = serviceDb();
    await expect(updateOrder(db, order({ status: 'confirmed' }), { clientId: 4 })).rejects.toThrow(OrderRuleError);
  });

  it('чужий клієнт — 404-помилка', async () => {
    const { db } = serviceDb({ discountPct: null });
    await expect(updateOrder(db, order(), { clientId: 99 })).rejects.toThrow(OrderReferenceError);
  });
});

describe('рядки замовлення', () => {
  it('нова позиція — новий рядок', async () => {
    const { db, log } = serviceDb();
    await addOrderLine(db, order(), { stockItemId: ITEM_ID, qty: 1 });
    expect(insertOf(log, 'supplier_order_lines')).toBeDefined();
  });

  it('позиція вже є — додаємо кількість до наявного рядка', async () => {
    const { db, log } = serviceDb({ existingLine: { id: 4, qty: 2 } });
    await addOrderLine(db, order(), { stockItemId: ITEM_ID, qty: 1 });
    const update = log.find((q) => q.text.startsWith('update "supplier_order_lines"'))!;
    expect([update.values[0], insertOf(log, 'supplier_order_lines')]).toEqual([3, undefined]);
  });

  it('підтверджене замовлення — рядки не змінюються', async () => {
    const { db, log } = serviceDb();
    await expect(addOrderLine(db, order({ status: 'confirmed' }), { stockItemId: ITEM_ID, qty: 1 })).rejects.toThrow(OrderRuleError);
    expect(writes(log)).toEqual([]);
  });

  it('чужа позиція складу — 404-помилка', async () => {
    const { db } = serviceDb({ stock: [] });
    await expect(addOrderLine(db, order(), { stockItemId: 77, qty: 1 })).rejects.toThrow(OrderReferenceError);
  });

  it('зміна рядка обмежена цим замовленням', async () => {
    const { db, log } = serviceDb();
    await updateOrderLine(db, order(), 4, { qty: 2, priceUah: 199 });
    expect(log.find((q) => q.text.startsWith('update "supplier_order_lines"'))!.values).toEqual(expect.arrayContaining([2, '199', 4, 7]));
  });

  it('рядок іншого замовлення — false', async () => {
    const { db } = recordingDb(() => []);
    expect(await updateOrderLine(db, order(), 4, { qty: 2, priceUah: 199 })).toBe(false);
  });

  it('видалення рядка обмежене цим замовленням', async () => {
    const { db, log } = serviceDb();
    expect(await deleteOrderLine(db, order(), 4)).toBe(true);
    expect(log.find((q) => q.text.startsWith('delete from "supplier_order_lines"'))!.values).toEqual([4, 7]);
  });

  it('видалити рядок підтвердженого замовлення не можна', async () => {
    const { db } = serviceDb();
    await expect(deleteOrderLine(db, order({ status: 'picked' }), 4)).rejects.toThrow(OrderRuleError);
  });
});

describe('додати рядок скануванням', () => {
  const viewRow = [ITEM_ID, 1, 'BOSCH', '0986494100', 'Колодки', 'Колодки гальмівні', 4, 0, 0, null, '200.00', null, now, ['4006381333931']];
  const scanned: Responder = ({ text, values }) => {
    if (text.includes('from "stock_barcodes"')) return values.includes('4006381333931') ? [[ITEM_ID]] : [];
    if (text.includes('from "stock_items" inner join "articles"') && text.includes('stock_barcodes b')) return [viewRow];
    return [];
  };

  it('знайдений код — позиція в замовленні', async () => {
    const { db, log } = serviceDb({ extra: scanned });
    const outcome = await addScannedLine(db, actor, order(), { code: '4006381333931' });
    expect([outcome.found, insertOf(log, 'supplier_order_lines')!.values]).toEqual([true, expect.arrayContaining([ITEM_ID, 1])]);
  });

  it('скан не пише рух складу', async () => {
    const { db, log } = serviceDb({ extra: scanned });
    await addScannedLine(db, actor, order(), { code: '4006381333931' });
    expect(insertOf(log, 'stock_movements')).toBeUndefined();
  });

  it('внутрішній код етикетки теж додає позицію', async () => {
    const { db } = serviceDb({ extra: scanned });
    expect((await addScannedLine(db, actor, order(), { code: internalItemCode(ITEM_ID) })).found).toBe(true);
  });

  it('невідомий код — found: false, рядків не додано', async () => {
    const { db, log } = recordingDb(() => []);
    expect(await addScannedLine(db, actor, order(), { code: '5901234123457' })).toEqual({ found: false, code: '5901234123457' });
    expect(writes(log)).toEqual([]);
  });

  it('підтверджене замовлення — сканувати в нього не можна', async () => {
    const { db } = serviceDb({ extra: scanned });
    await expect(addScannedLine(db, actor, order({ status: 'confirmed' }), { code: '4006381333931' })).rejects.toThrow(OrderRuleError);
  });
});
