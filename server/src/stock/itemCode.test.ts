import { describe, expect, it } from 'vitest';
import { internalItemCode, parseInternalItemCode } from './itemCode.js';

describe('внутрішній код позиції для власних етикеток', () => {
  it('13 цифр із префіксом 29 (діапазон GS1 для внутрішнього обігу)', () => {
    expect(internalItemCode(5)).toMatch(/^29\d{11}$/);
  });

  it('остання цифра — контрольна цифра EAN-13', () => {
    expect(internalItemCode(5)).toBe('2900000000056');
  });

  it('великі id теж вміщаються', () => {
    expect(internalItemCode(1_234_567_890)).toBe('2912345678906');
  });

  it('код розбирається назад у id позиції', () => {
    expect(parseInternalItemCode(internalItemCode(4321))).toBe(4321);
  });

  it('пробіли довкола коду не заважають', () => {
    expect(parseInternalItemCode(` ${internalItemCode(7)} `)).toBe(7);
  });

  it.each([
    ['заводський EAN-13', '4006381333931'],
    ['хибна контрольна цифра', '2900000000055'],
    ['закоротко', '290000000005'],
    ['літери', '29000000000A9'],
    ['нульовий id', '2900000000001'],
  ])('%s — не внутрішній код', (_name, code) => {
    expect(parseInternalItemCode(code)).toBeNull();
  });
});
