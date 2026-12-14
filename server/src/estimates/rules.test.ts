import { describe, expect, it } from 'vitest';
import { ESTIMATE_STAGES, type EstimateStage } from '../db/schema.js';
import { assertEditable, assertStageChange, canChangeStage, EstimateRuleError, groupBySupplier, isEditable, type OrderLine } from './rules.js';

describe('canChangeStage', () => {
  it.each<[EstimateStage, EstimateStage]>([
    ['draft', 'agreed'],
    ['draft', 'ordering'],
    ['agreed', 'ordering'],
    ['agreed', 'in_progress'],
    ['agreed', 'draft'],
    ['ordering', 'in_progress'],
    ['in_progress', 'done'],
    ['done', 'in_progress'],
    ['cancelled', 'draft'],
  ])('%s → %s — можна', (from, to) => {
    expect(canChangeStage(from, to)).toBe(true);
  });

  it.each<[EstimateStage, EstimateStage]>([
    ['draft', 'done'],
    ['draft', 'in_progress'],
    ['done', 'cancelled'],
    ['cancelled', 'done'],
    ['agreed', 'agreed'],
  ])('%s → %s — не можна', (from, to) => {
    expect(canChangeStage(from, to)).toBe(false);
  });

  it.each(ESTIMATE_STAGES.filter((s) => s !== 'done' && s !== 'cancelled'))('з етапу %s можна скасувати', (stage) => {
    expect(canChangeStage(stage, 'cancelled')).toBe(true);
  });

  it('недозволений перехід — помилка з назвами етапів', () => {
    expect(() => assertStageChange('draft', 'done')).toThrow(/«Чернетка» → «Виконано»/);
  });
});

describe('isEditable', () => {
  it.each<EstimateStage>(['draft', 'agreed', 'ordering', 'in_progress'])('%s — рядки можна змінювати', (stage) => {
    expect(isEditable(stage)).toBe(true);
  });

  it.each<EstimateStage>(['done', 'cancelled'])('%s — закрито для змін', (stage) => {
    expect(isEditable(stage)).toBe(false);
    expect(() => assertEditable(stage)).toThrow(EstimateRuleError);
  });
});

const line = (overrides: Partial<OrderLine>): OrderLine => ({
  lineId: 1,
  articleId: 7,
  brand: 'MANN',
  number: 'W 712/95',
  name: 'Фільтр масляний',
  qty: 1,
  unitPriceUah: 320,
  supplier: { id: 3, name: 'Автодеталь', phone: null, inApp: false },
  ...overrides,
});

describe('groupBySupplier', () => {
  it('порожньо — без груп', () => {
    expect(groupBySupplier([])).toEqual([]);
  });

  it('рядки одного постачальника — одна група з сумою за закупівлею', () => {
    const groups = groupBySupplier([line({ lineId: 1, qty: 2, unitPriceUah: 320 }), line({ lineId: 2, unitPriceUah: 550 })]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ supplier: { id: 3 }, totalUah: 1190 });
    expect(groups[0]!.lines.map((l) => l.lineId)).toEqual([1, 2]);
  });

  it('групи за назвою постачальника, без постачальника — в кінці', () => {
    const groups = groupBySupplier([
      line({ lineId: 1, supplier: null }),
      line({ lineId: 2, supplier: { id: 9, name: 'Склад Б', phone: null, inApp: true } }),
      line({ lineId: 3, supplier: { id: 4, name: 'Автодеталь', phone: '+380671234567', inApp: false } }),
    ]);
    expect(groups.map((g) => g.supplier?.name ?? null)).toEqual(['Автодеталь', 'Склад Б', null]);
  });
});
