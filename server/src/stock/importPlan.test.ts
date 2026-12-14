import { describe, expect, it } from 'vitest';
import type { StockLine } from './importFile.js';
import { planImportUpdate, type ImportableItem } from './importPlan.js';

const item = (over: Partial<ImportableItem> = {}): ImportableItem => ({
  id: 7,
  qtyOnHand: 5,
  qtyReserved: 0,
  minQty: 0,
  costUah: 800,
  priceUah: 1000,
  location: 'A-1',
  ...over,
});

const line = (over: Partial<StockLine> = {}): StockLine => ({
  brand: 'TRW',
  number: 'GDB1550',
  name: null,
  priceUah: 1200,
  quantity: 5,
  costUah: null,
  minQty: null,
  location: null,
  ...over,
});

describe('що змінить рядок імпорту в позиції складу', () => {
  it('ціна з файлу замінює стару', () => {
    expect(planImportUpdate(item(), line()).values.priceUah).toBe(1200);
  });

  it('кількість у файлі — фактичний залишок: інвентаризація на різницю', () => {
    expect(planImportUpdate(item(), line({ quantity: 8 })).movement).toEqual({ kind: 'count', qty: 3, qtyAfter: 8 });
  });

  it('залишок оновлюється разом із рухом', () => {
    expect(planImportUpdate(item(), line({ quantity: 8 })).values.qtyOnHand).toBe(8);
  });

  it('та сама кількість — без руху', () => {
    expect(planImportUpdate(item(), line({ quantity: 5 })).movement).toBeNull();
  });

  it('без колонки кількості залишок не чіпаємо', () => {
    const plan = planImportUpdate(item(), line({ quantity: null }));
    expect(plan).toMatchObject({ movement: null, values: { qtyOnHand: 5 } });
  });

  it('порожні собівартість, мінімум і місце лишають збережені', () => {
    expect(planImportUpdate(item(), line()).values).toMatchObject({ costUah: 800, minQty: 0, location: 'A-1' });
  });

  it('задані у файлі собівартість, мінімум і місце замінюють збережені', () => {
    const values = planImportUpdate(item(), line({ costUah: 850, minQty: 2, location: 'B-4' })).values;
    expect(values).toMatchObject({ costUah: 850, minQty: 2, location: 'B-4' });
  });

  it('опустилися нижче мінімуму — позначка для сповіщення', () => {
    expect(planImportUpdate(item({ minQty: 3 }), line({ quantity: 2 })).crossedBelowMinimum).toBe(true);
  });

  it('новий мінімум із файлу теж враховується', () => {
    expect(planImportUpdate(item(), line({ quantity: 2, minQty: 3 })).crossedBelowMinimum).toBe(true);
  });

  it('нова позиція (була 0) не сповіщає', () => {
    expect(planImportUpdate(item({ qtyOnHand: 0, minQty: 3 }), line({ quantity: 1 })).crossedBelowMinimum).toBe(false);
  });
});
