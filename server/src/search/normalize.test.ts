import { describe, expect, it } from 'vitest';
import { foldText, looksLikePartNumber, normalizeNumber, normalizeText, stem, trigramSimilarity } from './normalize.js';
import { extractNumbers, extractPosition, foldedTokens } from './parseQuery.js';

describe('normalizeNumber', () => {
  it('прибирає пробіли, дефіси, крапки та регістр', () => {
    expect(normalizeNumber('5Q0 698-151.a')).toBe('5Q0698151A');
    expect(normalizeNumber('13.0460-7184.2')).toBe('13046071842');
  });

  it('замінює кириличні двійники латиницею', () => {
    // «К» і «В» тут кириличні
    expect(normalizeNumber('8К0 407 151 В')).toBe('8K0407151B');
    expect(normalizeNumber('нu 6002 z')).toBe('HU6002Z');
  });

  it('розпізнає номер', () => {
    expect(looksLikePartNumber('8K0407151B')).toBe(true);
    expect(looksLikePartNumber('2018')).toBe(false);
    expect(looksLikePartNumber('GOLF')).toBe(false);
  });
});

describe('foldText / stem', () => {
  it('зводить укр/рос варіанти', () => {
    expect(foldText('Пыльник ШРУСа')).toBe(foldText('пильник шруса'));
    expect(foldText("Сайлент-блок п'ятий")).toBe('саилент блок пятии');
  });

  it('відмінки зводяться до однієї основи', () => {
    expect(stem(foldText('гранату'))).toBe(stem(foldText('граната')));
    expect(stem(foldText('амортизатори'))).toBe(stem(foldText('амортизатор')));
  });

  it('службові слова прибираються', () => {
    expect(normalizeText('треба колодки для гольфа')).toBe(normalizeText('колодки гольфа'));
  });

  it('триграмна схожість', () => {
    expect(trigramSimilarity('саилентблок', 'саиленблок')).toBeGreaterThan(0.6);
    expect(trigramSimilarity('колодк', 'радиатор')).toBeLessThan(0.2);
  });
});

describe('extractNumbers', () => {
  it('склеює номер, розбитий пробілами', () => {
    const r = extractNumbers('Lemförder 38137 01');
    expect(r.numbers).toContain('3813701');
    expect(r.rest).toBe('Lemförder');
  });

  it('кілька номерів і текст', () => {
    const r = extractNumbers('колодки 8K0698151 та GDB1550');
    expect(r.numbers).toEqual(expect.arrayContaining(['8K0698151', 'GDB1550']));
    expect(r.rest).toBe('колодки та');
  });

  it('модель і рік не є номерами', () => {
    const r = extractNumbers('колодки гольф 7 2015');
    expect(r.numbers).toEqual([]);
    expect(r.rest).toBe('колодки гольф 7 2015');
  });

  it('«а4» з кириличною «а» лишається в тексті', () => {
    expect(extractNumbers('сайлент а4 б8').numbers).toEqual([]);
  });
});

describe('extractPosition', () => {
  it('сторона і вісь', () => {
    const r = extractPosition(foldedTokens('передній лівий амортизатор'));
    expect(r).toMatchObject({ side: 'left', axle: 'front' });
    expect(r.tokens).toEqual(['амортизатор']);
  });

  it('російською', () => {
    expect(extractPosition(foldedTokens('задние правые колодки'))).toMatchObject({ side: 'right', axle: 'rear' });
  });
});

describe('позиція польською й німецькою', () => {
  it('пол.', () => {
    expect(extractPosition(foldedTokens('wahacz przedni lewy'))).toMatchObject({ side: 'left', axle: 'front', tokens: ['wahacz'] });
  });
  it('нім.', () => {
    expect(extractPosition(foldedTokens('Querlenker vorne rechts'))).toMatchObject({ side: 'right', axle: 'front', tokens: ['querlenker'] });
  });
  it('англ. «links» — це не «ліва»', () => {
    expect(extractPosition(foldedTokens('drop links')).side).toBeUndefined();
  });
});
