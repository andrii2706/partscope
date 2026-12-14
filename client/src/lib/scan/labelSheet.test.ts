import { describe, expect, it } from 'vitest';
import { expandLabels, LABEL_LAYOUTS, MAX_LABELS, pageRule } from './labelSheet';

const item = (id: number, qtyOnHand: number) => ({ id, qtyOnHand });

describe('етикетки: скільки друкувати', () => {
  it('по одній на позицію', () => {
    expect(expandLabels([item(1, 5), item(2, 3)], 'one').map((i) => i.id)).toEqual([1, 2]);
  });

  it('по одній на кожну штуку на складі', () => {
    expect(expandLabels([item(1, 3), item(2, 1)], 'perUnit').map((i) => i.id)).toEqual([1, 1, 1, 2]);
  });

  it('позиція без залишку — все одно одна етикетка (для полиці)', () => {
    expect(expandLabels([item(1, 0)], 'perUnit')).toHaveLength(1);
  });

  it(`не більше ${MAX_LABELS} етикеток за раз`, () => {
    expect(expandLabels([item(1, MAX_LABELS + 50)], 'perUnit')).toHaveLength(MAX_LABELS);
  });
});

describe('етикетки: розмір сторінки для друку', () => {
  it('A4 — аркуш наліпок', () => {
    expect(pageRule(LABEL_LAYOUTS.a4)).toBe('@page { size: A4 portrait; margin: 8mm 6mm; }');
  });

  it('термопринтер — сторінка 58×40 мм без полів', () => {
    expect(pageRule(LABEL_LAYOUTS.thermal)).toBe('@page { size: 58mm 40mm; margin: 0; }');
  });
});
