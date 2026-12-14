import { describe, expect, it } from 'vitest';
import { guessClientMapping, readClientFile, toClientLines } from './importFile.js';
import { CLIENT_TEXT_LIMITS } from './clientRules.js';

const csv = (text: string) => Buffer.from(text, 'utf8');

describe('guessClientMapping — колонки таблиці клієнтів', () => {
  it('впізнає українські назви колонок', () => {
    expect(guessClientMapping(['Ім’я', 'Телефон', 'Email', 'Місто', 'Примітка', 'Мітки', 'Знижка', 'Тип'])).toEqual({
      name: 'Ім’я',
      phone: 'Телефон',
      email: 'Email',
      city: 'Місто',
      notes: 'Примітка',
      tags: 'Мітки',
      discount: 'Знижка',
      kind: 'Тип',
    });
  });

  it('впізнає англійські й російські назви', () => {
    expect(guessClientMapping(['Name', 'Phone', 'Город'])).toMatchObject({ name: 'Name', phone: 'Phone', city: 'Город' });
  });

  it('колонка «Тип клієнта» перед «Ім’я клієнта» не стає ім’ям', () => {
    expect(guessClientMapping(['Тип клієнта', 'Ім’я клієнта', 'Телефон'])).toMatchObject({ name: 'Ім’я клієнта', kind: 'Тип клієнта' });
  });
});

describe('toClientLines', () => {
  const mapping = { name: 'name', phone: 'phone', discount: 'discount', tags: 'tags', kind: 'kind' };

  it('нормалізує телефон, мітки й знижку', () => {
    const { lines } = toClientLines([{ name: ' Іван ', phone: '067 123 45 67', discount: '5,5', tags: 'опт; VIP', kind: 'СТО' }], mapping);
    expect(lines).toEqual([
      {
        row: 2,
        name: 'Іван',
        phone: '+380671234567',
        email: null,
        city: null,
        notes: null,
        tags: ['опт', 'VIP'],
        discountPct: 5.5,
        kind: 'sto',
      },
    ]);
  });

  it('ім’я й місто обрізаються до тих самих меж, що й у формі клієнта', () => {
    const [line] = toClientLines([{ name: 'І'.repeat(200), city: 'К'.repeat(200) }], { name: 'name', city: 'city' }).lines;
    expect([line!.name!.length, line!.city!.length]).toEqual([CLIENT_TEXT_LIMITS.name, CLIENT_TEXT_LIMITS.city]);
  });

  it('порожній тип — null: збережений тип клієнта не змінюємо', () => {
    expect(toClientLines([{ name: 'Іван', kind: '' }], mapping).lines[0]?.kind).toBeNull();
  });

  it('без імені — рядок лишається з телефоном, ім’я null (збережене ім’я не затираємо)', () => {
    expect(toClientLines([{ name: '', phone: '0671234567' }], mapping).lines[0]).toMatchObject({ name: null, phone: '+380671234567' });
  });

  it('рядок без імені й телефону — пропускаємо мовчки', () => {
    const result = toClientLines([{ name: '', phone: '' }], mapping);
    expect(result.lines).toEqual([]);
    expect(result.rejected).toEqual([]);
  });

  it('некоректний телефон — рядок відхилено з номером рядка файлу', () => {
    const result = toClientLines([{ name: 'Іван', phone: '12' }], mapping);
    expect(result.lines).toEqual([]);
    expect(result.rejected).toEqual([{ row: 2, reason: 'некоректний телефон «12»' }]);
  });

  it('некоректний email — рядок відхилено', () => {
    expect(toClientLines([{ name: 'Іван', email: 'ivan' }], { name: 'name', email: 'email' }).rejected).toEqual([
      { row: 2, reason: 'некоректний email «ivan»' },
    ]);
  });

  it('email, довший за межу форми клієнта, — рядок відхилено, а не обрізано', () => {
    const email = `${'a'.repeat(CLIENT_TEXT_LIMITS.email)}@x.ua`;
    const { lines, rejected } = toClientLines([{ name: 'Іван', email }], { name: 'name', email: 'email' });
    expect(lines).toEqual([]);
    expect(rejected[0]?.reason).toContain('email');
  });

  it('email на межі форми клієнта — приймає', () => {
    const email = `${'a'.repeat(CLIENT_TEXT_LIMITS.email - '@x.ua'.length)}@x.ua`;
    expect(toClientLines([{ name: 'Іван', email }], { name: 'name', email: 'email' }).lines[0]?.email).toBe(email);
  });

  it.each([
    ['більше 100', '120'],
    ['від’ємна', '-1'],
  ])('знижка %s — рядок відхилено', (_name, discount) => {
    expect(toClientLines([{ name: 'Іван', discount }], mapping).rejected).toHaveLength(1);
  });

  it('межі знижки 0 і 100 — приймає', () => {
    const { lines } = toClientLines(
      [
        { name: 'А', discount: '0' },
        { name: 'Б', discount: '100' },
      ],
      mapping,
    );
    expect(lines.map((l) => l.discountPct)).toEqual([0, 100]);
  });

  it('без колонки імені й телефону — зрозуміла помилка', () => {
    expect(() => toClientLines([{ x: '1' }], {})).toThrow(/ім’ям або телефоном/);
  });
});

describe('readClientFile', () => {
  it('читає CSV з крапкою з комою', async () => {
    const { lines } = await readClientFile(csv('Ім’я;Телефон;Місто\nОлена;+380 50 000 00 01;Львів\n'), 'clients.csv');
    expect(lines).toMatchObject([{ name: 'Олена', phone: '+380500000001', city: 'Львів' }]);
  });

  it('непідтримуваний файл — помилка', async () => {
    await expect(readClientFile(csv('x'), 'clients.pdf')).rejects.toThrow(/Excel/);
  });
});
