import { describe, expect, it } from 'vitest';
import { addDays, weekdayOf, zonedDateInfo, zonedToUtc } from '../lib/time.js';
import { assertPublicUrl, guessMapping, parseCsv, parseJson, toFeedLines } from './feed.js';

describe('прайс постачальника', () => {
  it('CSV з крапкою з комою, лапками і BOM', () => {
    const rows = parseCsv('﻿Виробник;Артикул;Ціна, грн;Наявність\nTRW;GDB1550;"1 234,50";>10\nBOSCH;"0 986 494 123";899;0\n');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ Виробник: 'TRW', 'Ціна, грн': '1 234,50' });
  });

  it('вгадує колонки українською й англійською', () => {
    expect(guessMapping(['Виробник', 'Артикул', 'Ціна, грн', 'Наявність'])).toEqual({
      brand: 'Виробник',
      number: 'Артикул',
      price: 'Ціна, грн',
      quantity: 'Наявність',
    });
    expect(guessMapping(['brand', 'partNumber', 'price', 'stock'])).toMatchObject({ number: 'partNumber', quantity: 'stock' });
  });

  it('перетворює ціни й наявність', () => {
    const rows = parseCsv('brand;number;price;qty\nTRW;GDB1550;1 234,50;>10\nX;Y1;;5\nB;C1;100;є\n');
    const lines = toFeedLines(rows, guessMapping(Object.keys(rows[0]!)), 2);
    expect(lines).toEqual([
      { brand: 'TRW', number: 'GDB1550', price: 1234.5, quantity: 10, deliveryDays: 2 },
      { brand: 'B', number: 'C1', price: 100, quantity: 1, deliveryDays: 2 },
    ]);
  });

  it('JSON-API: знаходить масив позицій', () => {
    expect(parseJson('{"ok":true,"items":[{"sku":"A1","price":10}]}')).toEqual([{ sku: 'A1', price: 10 }]);
    expect(parseJson('{"data":{"rows":[{"a":1}]}}', 'data.rows')).toEqual([{ a: 1 }]);
  });

  it('не пускає у внутрішню мережу', async () => {
    await expect(assertPublicUrl('http://127.0.0.1/price.csv')).rejects.toThrow(/внутрішню/);
    await expect(assertPublicUrl('http://192.168.1.5/x')).rejects.toThrow(/внутрішню/);
    await expect(assertPublicUrl('file:///etc/passwd')).rejects.toThrow(/http/);
  });
});

describe('час СТО (Europe/Kyiv)', () => {
  it('зимовий і літній час', () => {
    expect(zonedToUtc('2026-11-19', '10:00', 'Europe/Kyiv').toISOString()).toBe('2026-11-19T08:00:00.000Z');
    expect(zonedToUtc('2026-07-01', '10:00', 'Europe/Kyiv').toISOString()).toBe('2026-07-01T07:00:00.000Z');
  });

  it('день тижня і дата в поясі СТО', () => {
    expect(weekdayOf('2026-11-22')).toBe(7); // неділя
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    // 23:30 UTC 19.11 — це вже 20.11 у Києві
    expect(zonedDateInfo(new Date('2026-11-19T23:30:00Z'), 'Europe/Kyiv')).toMatchObject({ date: '2026-11-20', weekday: 5 });
  });
});
