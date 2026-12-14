import { describe, expect, it } from 'vitest';
import { pgErrorCode } from './pgError.js';

describe('pgErrorCode', () => {
  it('помилка драйвера — її код', () => {
    expect(pgErrorCode(Object.assign(new Error('x'), { code: '23505' }))).toBe('23505');
  });

  it('drizzle загортає помилку драйвера в cause — код з неї', () => {
    expect(pgErrorCode(new Error('Failed query', { cause: Object.assign(new Error('x'), { code: '42P01' }) }))).toBe('42P01');
  });

  it('не помилка бази — undefined', () => {
    expect(pgErrorCode(new Error('x'))).toBeUndefined();
    expect(pgErrorCode(null)).toBeUndefined();
  });
});
