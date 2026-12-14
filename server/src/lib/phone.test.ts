import { describe, expect, it } from 'vitest';
import { normalizePhone, normalizeUaPhone, phoneSql } from './phone.js';

describe('normalizePhone — телефон клієнта в одному записі +<код країни><номер>', () => {
  it.each([
    ['+380 67 123 45 67', '+380671234567'],
    ['+38 (067) 123-45-67', '+380671234567'],
    ['067 123 45 67', '+380671234567'],
    ['0671234567', '+380671234567'],
    ['80671234567', '+380671234567'],
    ['380671234567', '+380671234567'],
    ['  +380671234567  ', '+380671234567'],
    ['+48 600 123 456', '+48600123456'],
    ['+1 (212) 555-0100', '+12125550100'],
  ])('%s → %s', (input, expected) => expect(normalizePhone(input)).toBe(expected));

  it.each([
    ['порожньо', ''],
    ['пробіли', '   '],
    ['null', null],
    ['undefined', undefined],
    ['закоротко', '1234567'],
    ['задовго', '1234567890123456'],
    ['український код із зайвою цифрою', '+380 67 123 45 678'],
    ['український код без цифри', '+380 67 123 45 6'],
    ['без цифр', 'немає'],
  ])('відкидає: %s', (_name, input) => expect(normalizePhone(input)).toBeNull());

  it('межі довжини: 8 і 15 цифр — приймає', () => {
    expect(normalizePhone('12345678')).toBe('+12345678');
    expect(normalizePhone('123456789012345')).toBe('+123456789012345');
  });
});

describe('normalizeUaPhone — номер для SMS-шлюзу', () => {
  it('український номер — без плюса', () => expect(normalizeUaPhone('067 123 45 67')).toBe('380671234567'));
  it('іноземний номер — null', () => expect(normalizeUaPhone('+48 600 123 456')).toBeNull());
});

describe('phoneSql — те саме правило мовою SQL', () => {
  it('підставляє вираз колонки', () => {
    expect(phoneSql('c.owner_phone')).toContain("coalesce(c.owner_phone, '')");
  });

  it('повторює всі гілки правила', () => {
    const text = phoneSql('x');
    expect(text).toContain("'^0[0-9]{9}$' THEN '+38' || d");
    expect(text).toContain("'^80[0-9]{9}$' THEN '+3' || d");
    expect(text).toContain("d LIKE '380%' AND length(d) <> 12 THEN NULL");
    expect(text).toContain("length(d) BETWEEN 8 AND 15 THEN '+' || d");
  });
});
