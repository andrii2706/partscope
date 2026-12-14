import { describe, expect, it } from 'vitest';
import type { KitItem } from '../catalog/maintenanceKit.js';
import { kitLines, pricedLines, publicLines, type DetailLine } from './view.js';

const detailLine = (overrides: Partial<DetailLine> = {}): DetailLine => ({
  id: 1,
  kind: 'part',
  articleId: 3,
  supplierId: 2,
  supplierName: 'Автодеталь',
  brand: 'MANN',
  number: 'W 712/95',
  name: 'Фільтр масляний',
  qty: 2,
  unitPriceUah: 300,
  position: 1,
  ...overrides,
});

describe('pricedLines', () => {
  it('ціна для клієнта й сума рядка поруч із закупівлею', () => {
    const [line] = pricedLines([detailLine()], 10);
    expect(line).toMatchObject({ unitPriceUah: 300, clientUnitPriceUah: 330, totalUah: 660 });
  });
});

describe('publicLines', () => {
  it('клієнт бачить лише свою ціну — без закупівлі й постачальника', () => {
    const [line] = publicLines([detailLine()], 10);
    expect(line).toEqual({ kind: 'part', name: 'Фільтр масляний', brand: 'MANN', number: 'W 712/95', qty: 2, unitPriceUah: 330, totalUah: 660 });
  });

  it('робота — без націнки', () => {
    const [line] = publicLines([detailLine({ kind: 'labour', articleId: null, brand: null, number: null, qty: 1.5, unitPriceUah: 600 })], 10);
    expect(line).toMatchObject({ unitPriceUah: 600, totalUah: 900 });
  });
});

const kitItem = (overrides: Partial<KitItem> = {}): KitItem => ({
  key: 'oil-filter',
  label: 'Фільтр масляний',
  qty: 1,
  note: null,
  article: { id: 3, brand: 'MANN', number: 'W 712/95', name: 'Фільтр', partTypeName: 'Фільтр масляний', isOem: false, partTypeId: 1 },
  offers: [{ supplierId: 2, supplier: 'Автодеталь', priceUah: 320, quantity: 4, deliveryDays: 0 }],
  alternatives: 0,
  ...overrides,
});

describe('kitLines', () => {
  it('деталь комплекту — рядок з найдешевшою пропозицією', () => {
    const { lines } = kitLines([kitItem()]);
    expect(lines).toEqual([{ kind: 'part', articleId: 3, supplierId: 2, name: 'Фільтр масляний MANN W 712/95', qty: 1, unitPriceUah: 320 }]);
  });

  it('без пропозицій — рядок без постачальника й з нульовою ціною', () => {
    const { lines } = kitLines([kitItem({ offers: [] })]);
    expect(lines[0]).toMatchObject({ supplierId: null, unitPriceUah: 0 });
  });

  it('позиції без деталі в каталозі — окремим списком', () => {
    const result = kitLines([kitItem({ key: 'cabin-filter', label: 'Фільтр салону', article: null, offers: [] }), kitItem()]);
    expect(result.missing).toEqual(['Фільтр салону']);
    expect(result.lines).toHaveLength(1);
  });

  it('кількість з комплекту (свічки — 4)', () => {
    const { lines } = kitLines([kitItem({ key: 'spark-plug', label: 'Свічки запалювання', qty: 4 })]);
    expect(lines[0]!.qty).toBe(4);
  });
});
