import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { feedFormatOf, guessStockMapping, readStockFile, splitMatched, toStockLines, uniqueByArticle, type StockLine } from './importFile.js';

const EXPORT_COLUMNS = ['Бренд', 'Номер', 'Назва', 'Кількість', 'Резерв', 'Доступно', 'Мін. залишок', 'Собівартість', 'Ціна', 'Місце', 'Штрихкоди'];

const line = (over: Partial<StockLine> = {}): StockLine => ({
  brand: 'TRW',
  number: 'GDB1550',
  name: null,
  priceUah: 1200,
  quantity: 3,
  costUah: null,
  minQty: null,
  location: null,
  ...over,
});

describe('колонки файлу залишків', () => {
  it('розпізнає колонки нашого ж експорту', () => {
    expect(guessStockMapping(EXPORT_COLUMNS)).toMatchObject({
      brand: 'Бренд',
      number: 'Номер',
      name: 'Назва',
      quantity: 'Кількість',
      price: 'Ціна',
      cost: 'Собівартість',
      minQty: 'Мін. залишок',
      location: 'Місце',
    });
  });

  it('англійські назви колонок', () => {
    expect(guessStockMapping(['brand', 'sku', 'price', 'qty', 'cost', 'min_qty', 'location'])).toMatchObject({
      number: 'sku',
      quantity: 'qty',
      cost: 'cost',
      minQty: 'min_qty',
      location: 'location',
    });
  });
});

describe('рядки залишків', () => {
  const mapping = guessStockMapping(['Бренд', 'Артикул', 'Ціна', 'Кількість', 'Собівартість', 'Мінімум', 'Комірка']);

  it('читає ціну, кількість, собівартість, мінімум і місце', () => {
    const rows = [{ Бренд: 'TRW', Артикул: 'GDB1550', Ціна: '1 234,50', Кількість: '4', Собівартість: '900', Мінімум: '2', Комірка: 'A-3' }];
    expect(toStockLines(rows, mapping).lines).toEqual([
      { brand: 'TRW', number: 'GDB1550', name: null, priceUah: 1234.5, quantity: 4, costUah: 900, minQty: 2, location: 'A-3' },
    ]);
  });

  it('пропускає рядки без номера або ціни й рахує їх', () => {
    const rows = [
      { Бренд: 'TRW', Артикул: '', Ціна: '100' },
      { Бренд: 'TRW', Артикул: 'X1', Ціна: '' },
      { Бренд: 'TRW', Артикул: 'X2', Ціна: '50' },
    ];
    const { lines, skipped } = toStockLines(rows, mapping);
    expect(lines.map((l) => l.number)).toEqual(['X2']);
    expect(skipped).toBe(2);
  });

  it('без колонки кількості не чіпає залишок (quantity = null)', () => {
    const noQty = guessStockMapping(['Артикул', 'Ціна']);
    expect(toStockLines([{ Артикул: 'X2', Ціна: '50' }], noQty).lines[0]!.quantity).toBeNull();
  });

  it('без колонок номера й ціни — зрозуміла помилка', () => {
    expect(() => toStockLines([{ a: '1' }], guessStockMapping(['a']))).toThrow(/номер/);
  });
});

describe('формат файлу за назвою', () => {
  it.each([
    ['stock.xlsx', 'xlsx'],
    ['Залишки.CSV', 'csv'],
    ['export.txt', 'csv'],
    ['price.xml', 'xml'],
    ['api.json', 'json'],
  ])('%s → %s', (name, format) => {
    expect(feedFormatOf(name)).toBe(format);
  });

  it('старий .xls просимо пересберегти', () => {
    expect(() => feedFormatOf('old.xls')).toThrow(/xlsx/);
  });

  it('невідомий формат — помилка', () => {
    expect(() => feedFormatOf('photo.pdf')).toThrow(/Excel|CSV/);
  });
});

describe('файл залишків цілком', () => {
  it('Excel-файл: заголовки першим рядком', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Склад');
    ws.addRow(['Бренд', 'Номер', 'Ціна', 'Кількість']);
    ws.addRow(['TRW', 'GDB1550', 1200, 5]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const { lines } = await readStockFile(buf, 'Склад.xlsx');
    expect(lines).toEqual([line({ quantity: 5 })]);
  });

  it('CSV з крапкою з комою', async () => {
    const { lines } = await readStockFile(Buffer.from('Бренд;Номер;Ціна;Кількість\nTRW;GDB1550;1200;5\n'), 'stock.csv');
    expect(lines).toEqual([line({ quantity: 5 })]);
  });
});

describe('розподіл на зіставлені й незіставлені', () => {
  const trw = { id: 11, brand: 'TRW', nn: 'GDB1550', partTypeId: 1, attrs: {} };

  it('зіставлений рядок отримує артикул каталогу', () => {
    const { matched, unmatched } = splitMatched([line()], new Map([['GDB1550', [trw]]]), { catalogFromFeeds: true });
    expect(matched).toEqual([{ articleId: 11, line: line() }]);
    expect(unmatched).toEqual([]);
  });

  it('номер з пробілами й дефісами нормалізується', () => {
    const { matched } = splitMatched([line({ number: 'gdb-1550' })], new Map([['GDB1550', [trw]]]), { catalogFromFeeds: true });
    expect(matched[0]!.articleId).toBe(11);
  });

  it('немає в каталозі — у незіставлені', () => {
    const missing = line({ number: 'NOPE1' });
    expect(splitMatched([missing], new Map(), { catalogFromFeeds: true }).unmatched).toEqual([missing]);
  });

  it('той самий артикул двічі — останній рядок перекриває попередній', () => {
    const { matched } = splitMatched([line({ quantity: 1 }), line({ quantity: 7 })], new Map([['GDB1550', [trw]]]), { catalogFromFeeds: true });
    expect(matched).toEqual([{ articleId: 11, line: line({ quantity: 7 }) }]);
  });
});

describe('один артикул — один рядок', () => {
  it('ручне зіставлення двох рядків з тією самою деталлю — лишається останній', () => {
    const first = { articleId: 11, line: line({ quantity: 1 }) };
    const second = { articleId: 11, line: line({ quantity: 4 }) };
    const other = { articleId: 12, line: line() };
    expect(uniqueByArticle([first, other, second])).toEqual([second, other]);
  });
});
