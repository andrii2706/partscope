/**
 * QA: сканування не бачить чужого складу. Фейк віддає рядки лише тоді, коли запит фільтрує за кабінетом-власником,
 * тож тест падає, якщо пошук позиції чи штрихкоду забуде умову station_id.
 */
import { describe, expect, it } from 'vitest';
import { recordingDb, type Query } from '../../test/recordingDb.js';
import { internalItemCode } from './itemCode.js';
import { scanStock } from './scan.js';

const OWNER_STATION = 20;
const INTRUDER = { stationId: 10, userId: 7 };
const OWNER = { stationId: OWNER_STATION, userId: 1 };
const ITEM_ID = 5;
const BARCODE = '4006381333931';

const isWrite = (q: Query) => /^(insert|update|delete)/.test(q.text);

/** Позиція й штрихкод належать кабінету OWNER_STATION; без його id у параметрах запиту — порожньо */
function ownerOnlyDb() {
  const now = new Date();
  const itemRow = [ITEM_ID, OWNER_STATION, 1, 3, 0, null, '100.00', 0, null, now, now];
  const viewRow = [ITEM_ID, 1, 'BOSCH', '0986494100', 'Колодки', 'Колодки гальмівні', 3, 0, 0, null, '100.00', null, now, [BARCODE]];
  return recordingDb(({ text, values }) => {
    const filtersByOwner = values.includes(OWNER_STATION);
    if (!filtersByOwner) return [];
    if (text.includes('from "stock_barcodes"')) return values.includes(BARCODE) ? [[ITEM_ID]] : [];
    if (text.includes('from "stock_items" inner join')) return [viewRow];
    if (/^select .* from "stock_items"/.test(text)) return values.includes(ITEM_ID) ? [itemRow] : [];
    return [];
  });
}

describe('сканування: чужий склад', () => {
  it('власник знаходить позицію за своєю етикеткою', async () => {
    const { db } = ownerOnlyDb();
    expect((await scanStock(db, OWNER, { code: internalItemCode(ITEM_ID), mode: 'find' })).found).toBe(true);
  });

  it('етикетка чужої позиції — не знайдено', async () => {
    const { db } = ownerOnlyDb();
    expect(await scanStock(db, INTRUDER, { code: internalItemCode(ITEM_ID), mode: 'receipt' })).toEqual({
      found: false,
      code: internalItemCode(ITEM_ID),
    });
  });

  it('штрихкод чужого складу — не знайдено', async () => {
    const { db } = ownerOnlyDb();
    expect((await scanStock(db, INTRUDER, { code: BARCODE, mode: 'issue' })).found).toBe(false);
  });

  it('скан чужої етикетки нічого не пише', async () => {
    const { db, log } = ownerOnlyDb();
    await scanStock(db, INTRUDER, { code: internalItemCode(ITEM_ID), mode: 'receipt' });
    expect(log.filter(isWrite)).toHaveLength(0);
  });

  it('скан чужого штрихкоду нічого не пише', async () => {
    const { db, log } = ownerOnlyDb();
    await scanStock(db, INTRUDER, { code: BARCODE, mode: 'count', qty: 0 });
    expect(log.filter(isWrite)).toHaveLength(0);
  });
});

describe('сканування: код, схожий на етикетку', () => {
  it('зіпсована контрольна цифра — не шукаємо позицію за id', async () => {
    const { db, log } = ownerOnlyDb();
    const code = internalItemCode(ITEM_ID);
    const broken = code.slice(0, -1) + String((Number(code.at(-1)) + 1) % 10);
    await scanStock(db, OWNER, { code: broken, mode: 'find' });
    expect(log.some((q) => /^select .* from "stock_items"/.test(q.text))).toBe(false);
  });
});
