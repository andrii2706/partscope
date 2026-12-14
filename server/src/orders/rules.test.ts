import { describe, expect, it } from 'vitest';
import type { SupplierOrderStatus } from '../db/schema.js';
import {
  assertLinesEditable,
  assertStatusChange,
  bookingPartsStatus,
  canChangeStatus,
  discountedPrice,
  nextStatuses,
  OrderRuleError,
  orderTotal,
  planStockChanges,
  stockEffect,
  type OrderStockLine,
  type StockLevelsRow,
} from './rules.js';

describe('статуси замовлення: переходи', () => {
  it.each<[SupplierOrderStatus, SupplierOrderStatus]>([
    ['new', 'confirmed'],
    ['new', 'cancelled'],
    ['confirmed', 'picked'],
    ['confirmed', 'handed_over'],
    ['confirmed', 'cancelled'],
    ['picked', 'handed_over'],
    ['picked', 'cancelled'],
  ])('%s → %s дозволено', (from, to) => {
    expect(canChangeStatus(from, to)).toBe(true);
  });

  it.each<[SupplierOrderStatus, SupplierOrderStatus]>([
    ['new', 'picked'],
    ['new', 'handed_over'],
    ['confirmed', 'new'],
    ['picked', 'confirmed'],
    ['handed_over', 'cancelled'],
    ['handed_over', 'new'],
    ['cancelled', 'new'],
    ['cancelled', 'confirmed'],
    ['new', 'new'],
  ])('%s → %s заборонено', (from, to) => {
    expect(canChangeStatus(from, to)).toBe(false);
  });

  it('видане й скасоване замовлення — кінцеві', () => {
    expect([nextStatuses('handed_over'), nextStatuses('cancelled')]).toEqual([[], []]);
  });

  it('заборонений перехід — зрозуміла помилка зі словами статусів', () => {
    expect(() => assertStatusChange('handed_over', 'cancelled')).toThrow(new OrderRuleError('Не можна змінити статус «Видано» → «Скасовано»'));
  });
});

describe('статуси замовлення: що відбувається зі складом', () => {
  it.each<[SupplierOrderStatus, SupplierOrderStatus, ReturnType<typeof stockEffect>]>([
    ['new', 'confirmed', 'reserve'],
    ['confirmed', 'picked', null],
    ['confirmed', 'handed_over', 'handOver'],
    ['picked', 'handed_over', 'handOver'],
    ['confirmed', 'cancelled', 'release'],
    ['picked', 'cancelled', 'release'],
    ['new', 'cancelled', null],
  ])('%s → %s: %s', (from, to, effect) => {
    expect(stockEffect(from, to)).toBe(effect);
  });
});

describe('рядки замовлення змінюються лише в новому замовленні', () => {
  it('нове — можна', () => {
    expect(() => assertLinesEditable('new')).not.toThrow();
  });

  it.each<SupplierOrderStatus>(['confirmed', 'picked', 'handed_over', 'cancelled'])('%s — 409-помилка правила', (status) => {
    expect(() => assertLinesEditable(status)).toThrow(OrderRuleError);
  });
});

const item = (o: Partial<StockLevelsRow> & { id: number }): StockLevelsRow => ({ qtyOnHand: 10, qtyReserved: 0, minQty: 0, ...o });
const line = (stockItemId: number | null, qty: number, label = 'BOSCH 0986494100'): OrderStockLine => ({ stockItemId, qty, label });
const stock = (...items: StockLevelsRow[]) => new Map(items.map((i) => [i.id, i]));

describe('підтвердження резервує товар', () => {
  it('резерв збільшується на кількість у замовленні', () => {
    const { changes } = planStockChanges('reserve', [line(1, 3)], stock(item({ id: 1, qtyReserved: 2 })));
    expect(changes).toEqual([{ itemId: 1, qtyOnHand: 10, qtyReserved: 5, saleQty: 0 }]);
  });

  it('два рядки однієї позиції — один сумарний резерв', () => {
    const { changes } = planStockChanges('reserve', [line(1, 3), line(1, 4)], stock(item({ id: 1 })));
    expect(changes).toEqual([{ itemId: 1, qtyOnHand: 10, qtyReserved: 7, saleQty: 0 }]);
  });

  it('рівно стільки, скільки доступно, — можна', () => {
    const { changes } = planStockChanges('reserve', [line(1, 4)], stock(item({ id: 1, qtyOnHand: 6, qtyReserved: 2 })));
    expect(changes[0]!.qtyReserved).toBe(6);
  });

  it('більше, ніж доступно, — помилка з назвою деталі й доступною кількістю', () => {
    expect(() => planStockChanges('reserve', [line(1, 5)], stock(item({ id: 1, qtyOnHand: 6, qtyReserved: 2 })))).toThrow(
      new OrderRuleError('Недостатньо на складі: BOSCH 0986494100 — доступно 4 шт, у замовленні 5 шт'),
    );
  });

  it('сума двох рядків понад доступне — помилка', () => {
    expect(() => planStockChanges('reserve', [line(1, 3), line(1, 3)], stock(item({ id: 1, qtyOnHand: 5 })))).toThrow(OrderRuleError);
  });

  it('рядок без позиції складу — помилка «немає на складі»', () => {
    expect(() => planStockChanges('reserve', [line(null, 1, 'MANN W 712/95')], stock())).toThrow(
      new OrderRuleError('Немає на складі: MANN W 712/95. Видаліть рядок або додайте товар на склад'),
    );
  });

  it('позицію видалили зі складу — та сама помилка', () => {
    expect(() => planStockChanges('reserve', [line(7, 1)], stock())).toThrow(/Немає на складі/);
  });

  it('резерв, що опускає доступне нижче мінімуму, — позначка для сповіщення', () => {
    const { crossedItemIds } = planStockChanges('reserve', [line(1, 2)], stock(item({ id: 1, qtyOnHand: 5, minQty: 4 })));
    expect(crossedItemIds).toEqual([1]);
  });

  it('уже нижче мінімуму — повторно не сповіщаємо', () => {
    const { crossedItemIds } = planStockChanges('reserve', [line(1, 1)], stock(item({ id: 1, qtyOnHand: 3, minQty: 4 })));
    expect(crossedItemIds).toEqual([]);
  });
});

describe('видача списує товар і знімає резерв', () => {
  it('залишок і резерв зменшуються, продаж — на кількість рядка', () => {
    const { changes } = planStockChanges('handOver', [line(1, 3)], stock(item({ id: 1, qtyOnHand: 10, qtyReserved: 3 })));
    expect(changes).toEqual([{ itemId: 1, qtyOnHand: 7, qtyReserved: 0, saleQty: 3 }]);
  });

  it('резерв не стає від’ємним, якщо його вже зняли вручну', () => {
    const { changes } = planStockChanges('handOver', [line(1, 3)], stock(item({ id: 1, qtyOnHand: 10, qtyReserved: 1 })));
    expect(changes[0]!.qtyReserved).toBe(0);
  });

  it('фактично менше, ніж у замовленні, — помилка, а не від’ємний залишок', () => {
    expect(() => planStockChanges('handOver', [line(1, 3)], stock(item({ id: 1, qtyOnHand: 2, qtyReserved: 3 })))).toThrow(
      new OrderRuleError('Недостатньо на складі: BOSCH 0986494100 — є 2 шт, у замовленні 3 шт'),
    );
  });

  it('продаж понад знятий резерв опускає доступне нижче мінімуму — позначка для сповіщення', () => {
    const levels = item({ id: 1, qtyOnHand: 5, qtyReserved: 0, minQty: 4 });
    const { crossedItemIds } = planStockChanges('handOver', [line(1, 2)], stock(levels));
    expect(crossedItemIds).toEqual([1]);
  });

  it('рядок без позиції складу при видачі — помилка', () => {
    expect(() => planStockChanges('handOver', [line(null, 1)], stock())).toThrow(/Немає на складі/);
  });
});

describe('скасування знімає резерв', () => {
  it('резерв зменшується, залишок не змінюється', () => {
    const { changes } = planStockChanges('release', [line(1, 3)], stock(item({ id: 1, qtyOnHand: 10, qtyReserved: 5 })));
    expect(changes).toEqual([{ itemId: 1, qtyOnHand: 10, qtyReserved: 2, saleQty: 0 }]);
  });

  it('рядки без позиції складу й видалені позиції пропускаємо', () => {
    const { changes } = planStockChanges('release', [line(null, 1), line(9, 1)], stock());
    expect(changes).toEqual([]);
  });

  it('скасування не сповіщає про залишки', () => {
    const { crossedItemIds } = planStockChanges('release', [line(1, 1)], stock(item({ id: 1, qtyOnHand: 2, qtyReserved: 1, minQty: 5 })));
    expect(crossedItemIds).toEqual([]);
  });
});

describe('суми замовлення', () => {
  it('сума рядків до копійки без похибок float', () => {
    expect(
      orderTotal([
        { qty: 3, priceUah: 0.1 },
        { qty: 1, priceUah: 0.2 },
      ]),
    ).toBe(0.5);
  });

  it('порожнє замовлення — 0', () => {
    expect(orderTotal([])).toBe(0);
  });

  it('знижка клієнта округлюється до копійки', () => {
    expect(discountedPrice(333.33, 10)).toBe(300);
  });

  it('без знижки — та сама ціна', () => {
    expect(discountedPrice(512.4, 0)).toBe(512.4);
  });

  it('знижка 100 % — безкоштовно', () => {
    expect(discountedPrice(100, 100)).toBe(0);
  });
});

describe('статус деталей запису СТО за його замовленнями', () => {
  it('є незакрите замовлення — «замовлено»', () => {
    expect(bookingPartsStatus(['handed_over', 'confirmed'])).toBe('ordered');
  });

  it('усі видані — «уже на СТО»', () => {
    expect(bookingPartsStatus(['handed_over', 'handed_over'])).toBe('at_station');
  });

  it('скасовані не заважають: решта видана — «уже на СТО»', () => {
    expect(bookingPartsStatus(['handed_over', 'cancelled'])).toBe('at_station');
  });

  it('усі скасовані — знову «треба замовити»', () => {
    expect(bookingPartsStatus(['cancelled'])).toBe('to_order');
  });

  it('замовлень немає — статус не чіпаємо', () => {
    expect(bookingPartsStatus([])).toBeNull();
  });
});
