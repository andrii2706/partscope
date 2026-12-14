import { describe, expect, it } from 'vitest';
import { clientUnitPrice, estimateTotals, lineTotal, type PricedLine } from './totals.js';

const part = (qty: number, unitPriceUah: number): PricedLine => ({ kind: 'part', qty, unitPriceUah });
const labour = (qty: number, unitPriceUah: number): PricedLine => ({ kind: 'labour', qty, unitPriceUah });

describe('clientUnitPrice', () => {
  it('без націнки — ціна як є', () => {
    expect(clientUnitPrice(part(1, 320), 0)).toBe(320);
  });

  it('націнка додається до ціни деталі', () => {
    expect(clientUnitPrice(part(1, 1000), 15)).toBe(1150);
  });

  it('округлює до копійки, половину — вгору', () => {
    expect(clientUnitPrice(part(1, 10.5), 5)).toBe(11.03);
  });

  it('дробова націнка', () => {
    expect(clientUnitPrice(part(1, 19.99), 12.5)).toBe(22.49);
  });

  it('робота без націнки, навіть якщо вона задана', () => {
    expect(clientUnitPrice(labour(1, 800), 20)).toBe(800);
  });
});

describe('lineTotal', () => {
  it('кількість × ціна для клієнта', () => {
    expect(lineTotal(part(4, 250), 10)).toBe(1100);
  });

  it('дробові нормогодини', () => {
    expect(lineTotal(labour(1.5, 333.33), 0)).toBe(500);
  });

  it('нульова кількість — 0', () => {
    expect(lineTotal(part(0, 250), 10)).toBe(0);
  });

  it('без похибок двійкових дробів: 0.1 + 0.2', () => {
    expect(lineTotal(part(3, 0.1), 0)).toBe(0.3);
  });
});

describe('estimateTotals', () => {
  it('порожній кошторис — нулі', () => {
    expect(estimateTotals([], 10)).toEqual({ partsCostUah: 0, markupUah: 0, partsUah: 0, labourUah: 0, totalUah: 0 });
  });

  it('деталі з націнкою, робота окремо, разом', () => {
    const totals = estimateTotals([part(1, 1000), part(2, 250), labour(2, 600)], 10);
    expect(totals).toEqual({ partsCostUah: 1500, markupUah: 150, partsUah: 1650, labourUah: 1200, totalUah: 2850 });
  });

  it('разом — сума округлених рядків, як у документі', () => {
    const totals = estimateTotals([part(1, 10.5), part(1, 10.5)], 5);
    expect(totals.partsUah).toBe(22.06);
    expect(totals.totalUah).toBe(22.06);
  });

  it('націнка — різниця між ціною для клієнта і закупівлею', () => {
    const totals = estimateTotals([part(3, 19.99)], 12.5);
    expect(totals.partsCostUah).toBe(59.97);
    expect(totals.partsUah).toBe(67.47);
    expect(totals.markupUah).toBe(7.5);
  });
});
