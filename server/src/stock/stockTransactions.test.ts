/**
 * Склад на рівні SQL: справжній drizzle (node-postgres) над клієнтом-записувачем.
 * Бази немає — перевіряємо, які запити йдуть і чи вони в одній транзакції.
 */
import { describe, expect, it } from 'vitest';
import { queryTexts as texts, recordingDb, type Responder } from '../../test/recordingDb.js';
import { visibleSupplierIds } from '../suppliers/scope.js';
import { applyStockLines, recordMovement } from './stockService.js';

const STATION = 10;
const ITEM_ID = 5;
const WAREHOUSE_ID = 99;

/** stock_items у порядку колонок схеми */
function itemRow(o: { qtyOnHand?: number; qtyReserved?: number; minQty?: number } = {}): unknown[] {
  const now = new Date();
  return [ITEM_ID, STATION, 1, o.qtyOnHand ?? 5, o.qtyReserved ?? 0, null, '100.00', o.minQty ?? 0, null, now, now];
}

/** Позиція складу кабінету + його склад-постачальник; рух повертає новий залишок */
function stockResponder(item: unknown[]): Responder {
  return ({ text }) => {
    if (/^select .* from "stock_items"/i.test(text)) return [item];
    if (/^insert into "stock_movements"/i.test(text)) return [[1, ITEM_ID, 'sale', -1, 4, 1, null, null, new Date()]];
    if (/^update "stock_items"/i.test(text)) return [item];
    if (/^select "id" from "suppliers"/i.test(text)) return [[WAREHOUSE_ID]];
    return [];
  };
}

const actor = { stationId: STATION, userId: 1 };

describe('рух товару: одна транзакція', () => {
  it('журнал, залишок і пропозиція в пошуку — між begin і commit', async () => {
    const { db, log } = recordingDb(stockResponder(itemRow()));
    await recordMovement(db, actor, ITEM_ID, { kind: 'sale', qty: 1 });
    const t = texts(log);
    const inside = t.slice(t.indexOf('begin') + 1, t.indexOf('commit'));
    expect(['insert into "stock_movements"', 'update "stock_items"', 'insert into "offers"'].every((s) => inside.some((q) => q.startsWith(s)))).toBe(
      true,
    );
  });

  it('позиція блокується на час руху (for update)', async () => {
    const { db, log } = recordingDb(stockResponder(itemRow()));
    await recordMovement(db, actor, ITEM_ID, { kind: 'sale', qty: 1 });
    expect(texts(log).some((q) => q.startsWith('select') && q.includes('from "stock_items"') && q.endsWith('for update'))).toBe(true);
  });

  it('продаж понад доступне — відкат і жодного запису в журнал', async () => {
    const { db, log } = recordingDb(stockResponder(itemRow({ qtyOnHand: 1 })));
    await expect(recordMovement(db, actor, ITEM_ID, { kind: 'sale', qty: 2 })).rejects.toThrow('Недостатньо на складі');
    expect(texts(log).filter((q) => q === 'rollback' || q.startsWith('insert'))).toEqual(['rollback']);
  });

  it('продаж записує в журнал від’ємну кількість', async () => {
    const { db, log } = recordingDb(stockResponder(itemRow({ qtyOnHand: 5 })));
    await recordMovement(db, actor, ITEM_ID, { kind: 'sale', qty: 2 });
    const insert = log.find((q) => q.text.startsWith('insert into "stock_movements"'))!;
    expect(insert.values).toEqual(expect.arrayContaining([-2, 3]));
  });

  it('позиція чужого кабінету — null, без запису', async () => {
    const { db, log } = recordingDb(() => []);
    expect(await recordMovement(db, actor, ITEM_ID, { kind: 'receipt', qty: 1 })).toBeNull();
    expect(texts(log).some((q) => q.startsWith('insert'))).toBe(false);
  });

  it('блокування шукає позицію лише свого кабінету', async () => {
    const { db, log } = recordingDb(() => []);
    await recordMovement(db, actor, ITEM_ID, { kind: 'receipt', qty: 1 });
    const lock = log.find((q) => q.text.endsWith('for update'))!;
    expect(lock.values).toEqual([ITEM_ID, STATION]);
  });

  it('продаж нижче мінімуму — позначка для сповіщення', async () => {
    const before = itemRow({ qtyOnHand: 3, minQty: 3 });
    const after = itemRow({ qtyOnHand: 2, minQty: 3 });
    const respond = stockResponder(before);
    const { db } = recordingDb((q) => (/^update "stock_items"/i.test(q.text) ? [after] : respond(q)));
    const result = await recordMovement(db, actor, ITEM_ID, { kind: 'sale', qty: 1 });
    expect(result?.crossedBelowMinimum).toBe(true);
  });
});

describe('імпорт залишків: одна транзакція й лише свій склад', () => {
  const line = { priceUah: 120, quantity: 7, costUah: null, minQty: null, location: null };

  function importDb() {
    return recordingDb(({ text }) => {
      if (/^insert into "stock_items"/i.test(text)) return [];
      if (/^select .* from "stock_items"/i.test(text)) return [itemRow({ qtyOnHand: 2 })];
      if (/^select "id" from "suppliers"/i.test(text)) return [[WAREHOUSE_ID]];
      return [];
    });
  }

  it('масове оновлення обмежене складом кабінету', async () => {
    const { db, log } = importDb();
    await applyStockLines(db, actor, [{ articleId: 1, line }], 'Імпорт');
    const update = log.find((q) => q.text.includes('jsonb_to_recordset'))!;
    expect(update.text).toMatch(/s\.station_id = \$\d/);
  });

  it('масове оновлення отримує id кабінету як параметр', async () => {
    const { db, log } = importDb();
    await applyStockLines(db, actor, [{ articleId: 1, line }], 'Імпорт');
    expect(log.find((q) => q.text.includes('jsonb_to_recordset'))!.values).toContain(STATION);
  });

  it('різниця з файлом іде в журнал як інвентаризація', async () => {
    const { db, log } = importDb();
    await applyStockLines(db, actor, [{ articleId: 1, line }], 'Імпорт');
    const insert = log.find((q) => q.text.startsWith('insert into "stock_movements"'))!;
    expect(insert.values).toEqual(expect.arrayContaining(['count', 5, 7]));
  });

  it('усе між begin і commit', async () => {
    const { db, log } = importDb();
    await applyStockLines(db, actor, [{ articleId: 1, line }], 'Імпорт');
    const t = texts(log);
    expect([t[0], t[t.length - 1]]).toEqual(['begin', 'commit']);
  });
});

describe('visibleSupplierIds: склади постачальників у пошуку для всіх', () => {
  const rows: unknown[][] = [
    [1, 'catalog', 'feed', null, null],
    [2, 'custom', 'stock', 20, 'shop'],
    [3, 'custom', 'feed', 20, 'shop'],
    [4, 'custom', 'feed', STATION, 'sto'],
  ];
  const respond: Responder = ({ text }) => (/from "suppliers"/.test(text) ? rows : []);

  it('гість бачить каталог і склад постачальника, але не його власний прайс', async () => {
    const { db } = recordingDb(respond);
    expect(await visibleSupplierIds(db, null)).toEqual([1, 2]);
  });

  it('СТО бачить ще й своїх постачальників', async () => {
    const { db } = recordingDb(respond);
    expect(await visibleSupplierIds(db, STATION)).toEqual([1, 2, 4]);
  });

  it('вимкнений СТО склад постачальника зникає з його пошуку', async () => {
    const { db } = recordingDb((q) => (/from "station_suppliers"/.test(q.text) ? [[2]] : respond(q)));
    expect(await visibleSupplierIds(db, STATION)).toEqual([1, 4]);
  });
});
