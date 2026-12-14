import { describe, expect, it } from 'vitest';
import { availableQty, crossedBelowMinimum, guessSymbology, planMovement, scanMovement, StockRuleError, stockState } from './rules.js';

const item = (qtyOnHand: number, qtyReserved = 0, minQty = 0) => ({ qtyOnHand, qtyReserved, minQty });

describe('доступна кількість', () => {
  it('залишок мінус резерв', () => {
    expect(availableQty(item(10, 3))).toBe(7);
  });

  it('не буває від’ємною, навіть якщо резерв більший за залишок', () => {
    expect(availableQty(item(2, 5))).toBe(0);
  });
});

describe('стан позиції', () => {
  it('немає в наявності, коли доступно 0', () => {
    expect(stockState(item(0, 0, 0))).toBe('out');
  });

  it('немає в наявності, коли все в резерві', () => {
    expect(stockState(item(4, 4, 2))).toBe('out');
  });

  it('закінчується, коли доступно менше мінімуму', () => {
    expect(stockState(item(5, 1, 5))).toBe('low');
  });

  it('рівно мінімум — ще в наявності', () => {
    expect(stockState(item(5, 0, 5))).toBe('ok');
  });

  it('без мінімуму позиція в наявності, доки є хоч одна', () => {
    expect(stockState(item(1, 0, 0))).toBe('ok');
  });
});

describe('рух товару', () => {
  it('надходження додає', () => {
    expect(planMovement(item(3), { kind: 'receipt', qty: 5 })).toEqual({ delta: 5, qtyOnHandAfter: 8 });
  });

  it('повернення додає', () => {
    expect(planMovement(item(3), { kind: 'return', qty: 1 })).toEqual({ delta: 1, qtyOnHandAfter: 4 });
  });

  it('продаж зменшує', () => {
    expect(planMovement(item(3), { kind: 'sale', qty: 2 })).toEqual({ delta: -2, qtyOnHandAfter: 1 });
  });

  it('списання зменшує', () => {
    expect(planMovement(item(3), { kind: 'writeoff', qty: 3 })).toEqual({ delta: -3, qtyOnHandAfter: 0 });
  });

  it('інвентаризація ставить фактичну кількість і записує різницю', () => {
    expect(planMovement(item(7), { kind: 'count', qty: 4 })).toEqual({ delta: -3, qtyOnHandAfter: 4 });
  });

  it('інвентаризація без розбіжності — нульовий рух', () => {
    expect(planMovement(item(7), { kind: 'count', qty: 7 })).toEqual({ delta: 0, qtyOnHandAfter: 7 });
  });

  it('інвентаризація до нуля дозволена', () => {
    expect(planMovement(item(7), { kind: 'count', qty: 0 })).toEqual({ delta: -7, qtyOnHandAfter: 0 });
  });

  it('не продає більше, ніж доступно', () => {
    expect(() => planMovement(item(3), { kind: 'sale', qty: 4 })).toThrow(StockRuleError);
  });

  it('не продає зарезервоване', () => {
    expect(() => planMovement(item(5, 4), { kind: 'sale', qty: 2 })).toThrow(/доступно 1 шт/);
  });

  it.each(['receipt', 'sale', 'return', 'writeoff'] as const)('%s потребує кількості від 1', (kind) => {
    expect(() => planMovement(item(3), { kind, qty: 0 })).toThrow(StockRuleError);
  });

  it('інвентаризація не приймає від’ємну кількість', () => {
    expect(() => planMovement(item(3), { kind: 'count', qty: -1 })).toThrow(StockRuleError);
  });

  it('кількість лише ціла', () => {
    expect(() => planMovement(item(3), { kind: 'receipt', qty: 1.5 })).toThrow(StockRuleError);
  });
});

describe('перетин мінімуму (для сповіщення)', () => {
  it('було вище мінімуму, стало нижче — перетнули', () => {
    expect(crossedBelowMinimum({ before: 5, after: 4, minQty: 5 })).toBe(true);
  });

  it('було рівно мінімум, стало менше — перетнули', () => {
    expect(crossedBelowMinimum({ before: 3, after: 2, minQty: 3 })).toBe(true);
  });

  it('вже було нижче — не повторюємо', () => {
    expect(crossedBelowMinimum({ before: 2, after: 1, minQty: 3 })).toBe(false);
  });

  it('лишилось рівно мінімум — ще не перетнули', () => {
    expect(crossedBelowMinimum({ before: 6, after: 3, minQty: 3 })).toBe(false);
  });

  it('без мінімуму не сповіщаємо', () => {
    expect(crossedBelowMinimum({ before: 1, after: 0, minQty: 0 })).toBe(false);
  });

  it('надходження не сповіщає', () => {
    expect(crossedBelowMinimum({ before: 1, after: 10, minQty: 3 })).toBe(false);
  });
});

describe('тип штрихкоду за виглядом коду', () => {
  it.each([
    ['4006381333931', 'ean13'],
    ['96385074', 'ean8'],
    ['036000291452', 'upca'],
    ['GDB1550-TRW', 'code128'],
  ])('%s → %s', (code, symbology) => {
    expect(guessSymbology(code)).toBe(symbology);
  });
});

describe('скан → рух товару', () => {
  it('прихід без кількості — +1 шт', () => {
    expect(scanMovement({ mode: 'receipt' })).toEqual({ kind: 'receipt', qty: 1 });
  });

  it('видача без кількості — продаж 1 шт', () => {
    expect(scanMovement({ mode: 'issue' })).toEqual({ kind: 'sale', qty: 1 });
  });

  it('прихід із кількістю — стільки штук', () => {
    expect(scanMovement({ mode: 'receipt', qty: 4 })).toEqual({ kind: 'receipt', qty: 4 });
  });

  it('інвентаризація — фактична кількість', () => {
    expect(scanMovement({ mode: 'count', qty: 7 })).toEqual({ kind: 'count', qty: 7 });
  });

  it('інвентаризація може записати нуль', () => {
    expect(scanMovement({ mode: 'count', qty: 0 })).toEqual({ kind: 'count', qty: 0 });
  });

  it('інвентаризація без кількості — зрозуміла помилка', () => {
    expect(() => scanMovement({ mode: 'count' })).toThrow(StockRuleError);
  });

  it('пошук нічого не записує', () => {
    expect(scanMovement({ mode: 'find', qty: 3 })).toBeNull();
  });
});
