import { describe, expect, it } from 'vitest';
import { stockCsv, stockXlsx, type StockExportRow } from './exportFile.js';
import { readStockFile } from './importFile.js';

const row = (over: Partial<StockExportRow> = {}): StockExportRow => ({
  brand: 'TRW',
  number: 'GDB1550',
  name: 'Колодки гальмівні',
  qtyOnHand: 5,
  qtyReserved: 1,
  minQty: 2,
  costUah: 900.5,
  priceUah: 1200,
  location: 'A-3',
  barcodes: ['4006381333931'],
  ...over,
});

describe('експорт складу в CSV', () => {
  it('з BOM, щоб Excel прочитав кирилицю', () => {
    expect(stockCsv([row()]).startsWith('﻿')).toBe(true);
  });

  it('заголовки українською через крапку з комою', () => {
    const [header] = stockCsv([]).replace('﻿', '').split('\r\n');
    expect(header).toBe('Бренд;Номер;Назва;Кількість;Резерв;Доступно;Мін. залишок;Собівартість;Ціна;Місце;Штрихкоди');
  });

  it('дробові гроші з комою, порожнє — порожньо', () => {
    const [, line] = stockCsv([row({ costUah: null, location: null })]).split('\r\n');
    expect(line).toBe('TRW;GDB1550;Колодки гальмівні;5;1;4;2;;1200;;4006381333931');
    expect(stockCsv([row()]).split('\r\n')[1]).toContain(';900,5;');
  });

  it('лапки навколо значень з розділювачем чи лапками', () => {
    const [, line] = stockCsv([row({ name: 'Колодки "TRW"; передні' })]).split('\r\n');
    expect(line).toContain(';"Колодки ""TRW""; передні";');
  });

  it('файл експорту можна знову імпортувати', async () => {
    const { lines } = await readStockFile(Buffer.from(stockCsv([row()])), 'склад.csv');
    expect(lines).toEqual([
      { brand: 'TRW', number: 'GDB1550', name: 'Колодки гальмівні', priceUah: 1200, quantity: 5, costUah: 900.5, minQty: 2, location: 'A-3' },
    ]);
  });
});

describe('експорт складу в Excel', () => {
  it('файл експорту можна знову імпортувати', async () => {
    const { lines } = await readStockFile(await stockXlsx([row()]), 'склад.xlsx');
    expect(lines[0]).toMatchObject({ number: 'GDB1550', priceUah: 1200, quantity: 5, minQty: 2, location: 'A-3' });
  });
});
