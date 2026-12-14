/**
 * Сканування на рівні SQL: справжній drizzle над клієнтом-записувачем, що веде залишок у пам'яті.
 */
import { describe, expect, it } from 'vitest';
import { recordingDb, type Query } from '../../test/recordingDb.js';
import { internalItemCode } from './itemCode.js';
import { scanStock } from './scan.js';
import { listItems } from './stockQueries.js';

const STATION = 10;
const ITEM_ID = 5;
const WAREHOUSE_ID = 99;
const BARCODE = '4006381333931';
const actor = { stationId: STATION, userId: 1 };

const isMovementInsert = (q: Query) => q.text.startsWith('insert into "stock_movements"');

/** Склад з однією позицією: штрихкод BARCODE, залишок змінюється кожним рухом */
function warehouseDb({ qtyOnHand = 0, barcodes = [BARCODE] }: { qtyOnHand?: number; barcodes?: string[] } = {}) {
  let qty = qtyOnHand;
  const now = new Date();
  const itemRow = () => [ITEM_ID, STATION, 1, qty, 0, null, '100.00', 0, null, now, now];
  const viewRow = () => [ITEM_ID, 1, 'BOSCH', '0986494100', 'Колодки', 'Колодки гальмівні', qty, 0, 0, null, '100.00', null, now, barcodes];

  const recording = recordingDb((q) => {
    const { text, values } = q;
    if (text.includes('from "stock_barcodes"')) return barcodes.includes(String(values[1])) ? [[ITEM_ID]] : [];
    if (text.includes('from "stock_items" inner join')) return [viewRow()];
    if (/^select .* from "stock_items"/.test(text)) return values.includes(ITEM_ID) ? [itemRow()] : [];
    if (isMovementInsert(q)) {
      qty = values[3] as number;
      return [[recording.log.filter(isMovementInsert).length, ITEM_ID, values[1], values[2], qty, 1, null, values[6], now]];
    }
    if (text.startsWith('update "stock_items"')) return [itemRow()];
    if (text.startsWith('select "id" from "suppliers"')) return [[WAREHOUSE_ID]];
    return [];
  });
  return { ...recording, journal: () => recording.log.filter(isMovementInsert) };
}

async function scanTimes(times: number, scan: () => Promise<unknown>) {
  for (let i = 0; i < times; i++) await scan();
}

describe('сканування: прихід', () => {
  it('10 сканів приходу додають 10 шт', async () => {
    const { db } = warehouseDb();
    await scanTimes(9, () => scanStock(db, actor, { code: BARCODE, mode: 'receipt' }));
    const last = await scanStock(db, actor, { code: BARCODE, mode: 'receipt' });
    expect(last.found && last.item.qtyOnHand).toBe(10);
  });

  it('10 сканів приходу — 10 рядків у журналі', async () => {
    const { db, journal } = warehouseDb();
    await scanTimes(10, () => scanStock(db, actor, { code: BARCODE, mode: 'receipt' }));
    expect(journal()).toHaveLength(10);
  });

  it('у журналі видно, що рух зроблено скануванням', async () => {
    const { db, journal } = warehouseDb();
    await scanStock(db, actor, { code: BARCODE, mode: 'receipt' });
    expect(journal()[0]!.values).toContain('Сканування');
  });

  it('прихід з кількістю — стільки штук одним рухом', async () => {
    const { db } = warehouseDb({ qtyOnHand: 2 });
    const result = await scanStock(db, actor, { code: BARCODE, mode: 'receipt', qty: 6 });
    expect(result.found && result.item.qtyOnHand).toBe(8);
  });
});

describe('сканування: видача й інвентаризація', () => {
  it('видача списує 1 шт продажем', async () => {
    const { db, journal } = warehouseDb({ qtyOnHand: 3 });
    await scanStock(db, actor, { code: BARCODE, mode: 'issue' });
    expect(journal()[0]!.values.slice(1, 4)).toEqual(['sale', -1, 2]);
  });

  it('видача з порожньої полиці — помилка, журнал не змінюється', async () => {
    const { db, journal } = warehouseDb({ qtyOnHand: 0 });
    await expect(scanStock(db, actor, { code: BARCODE, mode: 'issue' })).rejects.toThrow('Недостатньо на складі');
    expect(journal()).toHaveLength(0);
  });

  it('інвентаризація записує різницю з фактом', async () => {
    const { db, journal } = warehouseDb({ qtyOnHand: 5 });
    await scanStock(db, actor, { code: BARCODE, mode: 'count', qty: 3 });
    expect(journal()[0]!.values.slice(1, 4)).toEqual(['count', -2, 3]);
  });

  it('скан повертає записаний рух', async () => {
    const { db } = warehouseDb({ qtyOnHand: 5 });
    const result = await scanStock(db, actor, { code: BARCODE, mode: 'issue' });
    expect(result.found && result.movement?.kind).toBe('sale');
  });
});

describe('сканування: пошук коду', () => {
  it('режим «Пошук» знаходить позицію без руху', async () => {
    const { db, journal } = warehouseDb({ qtyOnHand: 4 });
    const result = await scanStock(db, actor, { code: BARCODE, mode: 'find' });
    expect([result.found, journal().length]).toEqual([true, 0]);
  });

  it('внутрішній код етикетки веде на позицію без прив’язаного штрихкоду', async () => {
    const { db } = warehouseDb({ barcodes: [] });
    const result = await scanStock(db, actor, { code: internalItemCode(ITEM_ID), mode: 'find' });
    expect(result.found && result.item.id).toBe(ITEM_ID);
  });

  it('невідомий код — found: false з самим кодом', async () => {
    const { db } = warehouseDb();
    expect(await scanStock(db, actor, { code: '5901234123457', mode: 'receipt' })).toEqual({ found: false, code: '5901234123457' });
  });

  it('невідомий код нічого не пише в журнал', async () => {
    const { db, journal } = warehouseDb();
    await scanStock(db, actor, { code: '5901234123457', mode: 'receipt' });
    expect(journal()).toHaveLength(0);
  });

  it('внутрішній код чужої позиції — не знайдено', async () => {
    const { db } = warehouseDb({ barcodes: [] });
    expect((await scanStock(db, actor, { code: internalItemCode(ITEM_ID + 1), mode: 'find' })).found).toBe(false);
  });

  it('штрихкод шукаємо лише на своєму складі', async () => {
    const { db, log } = warehouseDb();
    await scanStock(db, actor, { code: BARCODE, mode: 'find' });
    expect(log.find((q) => q.text.includes('from "stock_barcodes"'))!.values).toEqual([STATION, BARCODE]);
  });

  it('пробіли довкола коду зі сканера відкидаємо', async () => {
    const { db } = warehouseDb();
    expect((await scanStock(db, actor, { code: ` ${BARCODE}\t`, mode: 'find' })).found).toBe(true);
  });
});

describe('сканування: позиція у відповіді', () => {
  it('має внутрішній код для власної етикетки', async () => {
    const { db } = warehouseDb();
    const result = await scanStock(db, actor, { code: BARCODE, mode: 'find' });
    expect(result.found && result.item.code).toBe(internalItemCode(ITEM_ID));
  });
});

describe('пошук по складу за кодом етикетки', () => {
  it('внутрішній код у рядку пошуку шукає позицію за id', async () => {
    const { db, log } = recordingDb(() => []);
    await listItems(db, STATION, { q: internalItemCode(ITEM_ID) });
    expect(log[0]!.text).toMatch(/"stock_items"\."id" = \$\d/);
  });
});
