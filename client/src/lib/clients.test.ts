import { describe, expect, it } from 'vitest';
import { formatPhone, parseDiscountInput, parseTagsInput, tagsInputText } from './clients';

describe('formatPhone — телефон для показу', () => {
  it('український номер — групами', () => {
    expect(formatPhone('+380671234567')).toBe('+380 67 123 45 67');
  });

  it('іноземний номер — як є', () => {
    expect(formatPhone('+48600123456')).toBe('+48600123456');
  });

  it('немає телефону — порожньо', () => {
    expect(formatPhone(null)).toBe('');
  });
});

describe('parseTagsInput — мітки з поля через кому', () => {
  it('розділяє комою, прибирає пробіли й порожні', () => {
    expect(parseTagsInput(' опт, VIP ,, ')).toEqual(['опт', 'VIP']);
  });

  it('повтори без огляду на регістр — одна мітка', () => {
    expect(parseTagsInput('VIP, vip')).toEqual(['VIP']);
  });

  it('порожнє поле — без міток', () => {
    expect(parseTagsInput('')).toEqual([]);
  });

  it('туди й назад — той самий текст', () => {
    expect(tagsInputText(parseTagsInput('опт, VIP'))).toBe('опт, VIP');
  });
});

describe('parseDiscountInput — знижка з поля форми', () => {
  it('кома — десятковий знак', () => {
    expect(parseDiscountInput('5,5')).toBe(5.5);
  });

  it('порожнє поле — без знижки', () => {
    expect(parseDiscountInput(' ')).toBe(0);
  });

  it.each(['abc', '-1', '101', '5%5'])('«%s» — не знижка', (text) => {
    expect(parseDiscountInput(text)).toBeNull();
  });

  it.each([['0', 0], ['100', 100]])('межа «%s» допустима', (text, value) => {
    expect(parseDiscountInput(text)).toBe(value);
  });
});
