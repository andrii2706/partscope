import { describe, expect, it } from 'vitest';
import { clientKindFor, MAX_TAGS, normalizeTags, parseClientKind, splitTags } from './clientRules.js';

describe('clientKindFor — тип клієнта залежить від кабінету', () => {
  it('у СТО клієнт завжди приватна особа (власник авто)', () => {
    expect(clientKindFor('sto', 'shop')).toBe('private');
  });

  it('постачальник обирає тип покупця', () => {
    expect(clientKindFor('shop', 'sto')).toBe('sto');
  });

  it('постачальник без вибору — приватна особа', () => {
    expect(clientKindFor('shop', undefined)).toBe('private');
  });
});

describe('normalizeTags', () => {
  it('прибирає пробіли й порожні мітки', () => {
    expect(normalizeTags(['  опт ', '', '   ', 'VIP'])).toEqual(['опт', 'VIP']);
  });

  it('стискає пробіли всередині', () => {
    expect(normalizeTags(['постійний    клієнт'])).toEqual(['постійний клієнт']);
  });

  it('однакові мітки без огляду на регістр — одна, перша за написанням', () => {
    expect(normalizeTags(['VIP', 'vip', 'Vip'])).toEqual(['VIP']);
  });

  it(`не більше ${MAX_TAGS} міток`, () => {
    const many = Array.from({ length: MAX_TAGS + 5 }, (_, i) => `мітка ${i}`);
    expect(normalizeTags(many)).toHaveLength(MAX_TAGS);
  });
});

describe('splitTags — мітки з клітинки файлу', () => {
  it('розділяє комою й крапкою з комою', () => {
    expect(splitTags('опт, VIP; Київ')).toEqual(['опт', 'VIP', 'Київ']);
  });

  it('порожня клітинка — без міток', () => {
    expect(splitTags('')).toEqual([]);
  });
});

describe('parseClientKind — тип покупця з файлу', () => {
  it.each([
    ['СТО', 'sto'],
    ['сто', 'sto'],
    ['sto', 'sto'],
    ['Магазин', 'shop'],
    ['shop', 'shop'],
    ['Приватна особа', 'private'],
    ['', 'private'],
    ['щось інше', 'private'],
  ])('%s → %s', (input, expected) => expect(parseClientKind(input)).toBe(expected));
});
