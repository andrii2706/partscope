import { describe, expect, it } from 'vitest';
import { guessClientMapping, type ClientMapping } from './importFile.js';

type Field = keyof ClientMapping;

/** Колонка кожного поля, крім імені, зі словом «клієнта» — загальне слово, що є й у назві колонки імені */
const SUFFIXED: Array<[Exclude<Field, 'name'>, string]> = [
  ['phone', 'Телефон клієнта'],
  ['email', 'Email клієнта'],
  ['city', 'Місто клієнта'],
  ['notes', 'Примітка клієнта'],
  ['tags', 'Мітки клієнта'],
  ['discount', 'Знижка клієнта'],
  ['kind', 'Тип клієнта'],
];
const NAME_COLUMN = 'Ім’я клієнта';

const columnsMappedTwice = (mapping: ClientMapping) => {
  const columns = Object.values(mapping);
  return columns.filter((column, index) => columns.indexOf(column) !== index);
};

describe('guessClientMapping: «… клієнта» у кожному полі', () => {
  it.each(SUFFIXED)('%s: колонка «%s» перед колонкою імені — не ім’я', (field, header) => {
    expect(guessClientMapping([header, NAME_COLUMN])).toEqual({ [field]: header, name: NAME_COLUMN });
  });

  it.each(SUFFIXED)('%s: колонка «%s» після колонки імені — не ім’я', (field, header) => {
    expect(guessClientMapping([NAME_COLUMN, header])).toEqual({ [field]: header, name: NAME_COLUMN });
  });

  it.each(SUFFIXED)('%s: без колонки імені «%s» не стає ім’ям', (field, header) => {
    expect(guessClientMapping([header])).toEqual({ [field]: header });
  });

  it('усі поля з «клієнта» у зворотному порядку — кожне на своєму місці', () => {
    const columns = [...SUFFIXED.map(([, header]) => header), NAME_COLUMN].reverse();
    expect(guessClientMapping(columns)).toEqual({ ...Object.fromEntries(SUFFIXED), name: NAME_COLUMN });
  });
});

describe('guessClientMapping: порядок колонок і рівні збігу', () => {
  it.each([
    [['Телефон клієнта', 'Ім’я клієнта'], { phone: 'Телефон клієнта', name: 'Ім’я клієнта' }],
    [['Email клієнта', 'ПІБ клієнта', 'Телефон'], { email: 'Email клієнта', name: 'ПІБ клієнта', phone: 'Телефон' }],
    [['Місто покупця', 'Покупець (назва)', 'Телефон'], { city: 'Місто покупця', name: 'Покупець (назва)', phone: 'Телефон' }],
    [['Client phone', 'Client e-mail', 'Client name'], { phone: 'Client phone', email: 'Client e-mail', name: 'Client name' }],
    [['Телефон покупця', 'Покупець'], { phone: 'Телефон покупця', name: 'Покупець' }],
    [['Знижка контрагента, %', 'Контрагент'], { discount: 'Знижка контрагента, %', name: 'Контрагент' }],
    [['Населений пункт клієнта', 'Клієнт'], { city: 'Населений пункт клієнта', name: 'Клієнт' }],
  ])('%j → %j', (columns, expected) => {
    expect(guessClientMapping(columns)).toEqual(expected);
  });

  it('колонка лише з загальним словом стає ім’ям, коли іншої колонки імені немає', () => {
    expect(guessClientMapping(['Телефон', 'Клієнт (повністю)'])).toEqual({ phone: 'Телефон', name: 'Клієнт (повністю)' });
  });

  it('колонка, що належить точнішому полю, не стає ім’ям, навіть якщо те поле вже зайняте', () => {
    expect(guessClientMapping(['Телефон', 'Телефон клієнта'])).toEqual({ phone: 'Телефон' });
  });

  it('точна назва колонки важить більше за входження слова', () => {
    expect(guessClientMapping(['Телефон клієнта', 'Телефон']).phone).toBe('Телефон');
  });

  it('слово має починатися з ключового: «Готель» не телефон', () => {
    expect(guessClientMapping(['Готель', 'Ім’я'])).toEqual({ name: 'Ім’я' });
  });

  it('кожна колонка — щонайбільше одному полю', () => {
    const mapping = guessClientMapping(['Назва групи', 'Тип клієнта', 'Контрагент', 'Тел. клієнта', 'Коментар до клієнта']);
    expect(columnsMappedTwice(mapping)).toEqual([]);
  });
});
