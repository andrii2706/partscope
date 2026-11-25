import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { guessMapping, parseFeed, parseXml, toFeedLines } from './feed.js';
import { buildSearchUrl, STORE_PRESETS, storeHost, validateSearchUrl } from './stores.js';

const YML = `<?xml version="1.0" encoding="UTF-8"?>
<yml_catalog date="2026-11-19 10:00">
  <shop>
    <name>Тест</name>
    <categories><category id="1">Гальма</category></categories>
    <offers>
      <offer id="11" available="true"><vendor>TRW</vendor><vendorCode>GDB1550</vendorCode><price>1250.50</price><name>Колодки</name></offer>
      <offer id="12" available="false"><vendor>Bosch</vendor><vendorCode>0 986 494 524</vendorCode><price>980</price><name>Колодки</name></offer>
      <offer id="13" available="true"><vendor>Febi</vendor><vendorCode>21907</vendorCode><price currency="UAH">310</price></offer>
    </offers>
  </shop>
</yml_catalog>`;

describe('XML / YML прайс', () => {
  it('знаходить позиції сам і вгадує колонки', async () => {
    const { rows, columns } = await parseFeed(YML, 'xml', {});
    expect(rows).toHaveLength(3);
    expect(columns).toEqual(expect.arrayContaining(['vendor', 'vendorCode', 'price', 'available']));
    const m = guessMapping(columns);
    expect(m).toMatchObject({ brand: 'vendor', number: 'vendorCode', price: 'price', quantity: 'available' });
    const lines = toFeedLines(rows, m, 2);
    expect(lines[0]).toMatchObject({ brand: 'TRW', number: 'GDB1550', price: 1250.5, quantity: 1 });
    expect(lines[1]!.quantity).toBe(0);
    // ціна з атрибутом валюти
    expect(lines[2]!.price).toBe(310);
  });

  it('позиції в атрибутах і явний шлях', () => {
    const xml = `<price><items><item brand="TRW" code="GDB1550" price="1200" qty="4"/><item brand="ATE" code="13.0460" price="900" qty="0"/></items></price>`;
    const rows = parseXml(xml, 'price.items.item');
    expect(rows).toEqual([
      { brand: 'TRW', code: 'GDB1550', price: '1200', qty: '4' },
      { brand: 'ATE', code: '13.0460', price: '900', qty: '0' },
    ]);
  });

  it('не розкриває сутності (захист від XML-бомб)', () => {
    const bomb = `<?xml version="1.0"?><!DOCTYPE r [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]><r><i><n>&b;</n></i><i><n>x</n></i></r>`;
    const rows = parseXml(bomb);
    expect(rows[0]!.n!.length).toBeLessThan(20);
  });

  it('зрозуміла помилка, якщо позицій немає', () => {
    expect(() => parseXml('<a><b>1</b></a>')).toThrow(/не знайдено списку позицій/);
  });
});

describe('Excel (.xlsx) прайс', () => {
  async function xlsx(rows: unknown[][]): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Прайс');
    for (const r of rows) ws.addRow(r);
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  it('заголовки з першого заповненого рядка, числа й формули', async () => {
    const buf = await xlsx([
      ['Прайс Exist для СТО', null],
      [],
      ['Виробник', 'Артикул', 'Ціна', 'Кількість', 'Термін'],
      ['TRW', 'GDB1550', 1250.5, 3, 1],
      ['Bosch', '0 986 494 524', { formula: '900+80', result: 980 }, '>10', 2],
    ]);
    const { rows, columns } = await parseFeed(buf, 'xlsx', {});
    expect(columns).toEqual(['Виробник', 'Артикул', 'Ціна', 'Кількість', 'Термін']);
    const lines = toFeedLines(rows, guessMapping(columns), 1);
    expect(lines).toEqual([
      { brand: 'TRW', number: 'GDB1550', price: 1250.5, quantity: 3, deliveryDays: 1 },
      { brand: 'Bosch', number: '0 986 494 524', price: 980, quantity: 10, deliveryDays: 2 },
    ]);
  });

  it('старий .xls чи інший файл — зрозуміла помилка', async () => {
    await expect(parseFeed(Buffer.from('not an excel file'), 'xlsx', {})).rejects.toThrow(/\.xlsx/);
  });
});

describe('CSV у Windows-1251', () => {
  it('розкодовує кирилицю', async () => {
    const text = 'Бренд;Артикул;Ціна\nTRW;GDB1550;1200\n';
    const cp1251 = Buffer.from(
      [...text].map((ch) => {
        const c = ch.charCodeAt(0);
        if (c < 128) return c;
        const map: Record<string, number> = { Б: 0xc1, р: 0xf0, е: 0xe5, н: 0xed, д: 0xe4, А: 0xc0, т: 0xf2, и: 0xe8, к: 0xea, у: 0xf3, л: 0xeb, Ц: 0xd6, і: 0xb3, а: 0xe0 };
        return map[ch] ?? 0x3f;
      }),
    );
    const { columns } = await parseFeed(cp1251, 'csv', {});
    expect(columns).toEqual(['Бренд', 'Артикул', 'Ціна']);
  });
});

describe('посилання на магазини', () => {
  it('шаблони Exist.ua і DOK.ua валідні', () => {
    expect(STORE_PRESETS.map((p) => p.name)).toEqual(['Exist.ua', 'DOK.ua']);
    for (const p of STORE_PRESETS) expect(validateSearchUrl(p.searchUrl)).toBeNull();
  });

  it('підставляє номер і бренд з кодуванням', () => {
    expect(buildSearchUrl('https://shop.ua/search?q={number}&b={brand}', { number: '0 986 494 524', brand: 'Bosch & Co' })).toBe(
      'https://shop.ua/search?q=0%20986%20494%20524&b=Bosch%20%26%20Co',
    );
    expect(buildSearchUrl(STORE_PRESETS[0]!.searchUrl, { number: 'GDB1550', brand: 'TRW' })).toBe('https://www.google.com/search?q=site%3Aexist.ua+GDB1550');
  });

  it('відхиляє небезпечні шаблони', () => {
    expect(validateSearchUrl('http://shop.ua/?q={number}')).toMatch(/https/);
    expect(validateSearchUrl('javascript:alert({number})')).toMatch(/https|Некоректне/);
    expect(validateSearchUrl('https://shop.ua/search')).toMatch(/\{number\}/);
    expect(buildSearchUrl('javascript:alert({number})', { number: '1', brand: 'x' })).toBeNull();
  });

  it('один магазин — одне посилання', () => {
    expect(storeHost('https://www.exist.ua/uk/')).toBe('exist.ua');
    expect(storeHost('https://exist.ua')).toBe('exist.ua');
    expect(storeHost(null)).toBeNull();
  });
});
