import { describe, expect, it } from 'vitest';
import { breakpointsWithin, extractProduction, productionLabel, rangeLabel, sanitizeRange, segments } from './production.js';

describe('дата випуску', () => {
  it.each([
    ['помпа golf 7 06.2015', { from: 201506, to: 201506 }, 'помпа golf 7'],
    ['радіатор 3/2017 р.в.', { from: 201703, to: 201703 }, 'радіатор'],
    ['граната 2016 р.в.', { from: 201601, to: 201612 }, 'граната'],
    ['шрус випуск 2014 року', { from: 201401, to: 201412 }, 'шрус'],
    ['помпа 1.4 tsi', null, 'помпа 1.4 tsi'],
    ['0 986 494 525', null, '0 986 494 525'],
    ['колодки 2015', null, 'колодки 2015'],
  ])('%s', (q, range, rest) => {
    expect(extractProduction(q)).toEqual({ range, rest });
  });

  it('точки змін і проміжки', () => {
    const fits = [
      { prodFrom: null, prodTo: 201505 },
      { prodFrom: 201506, prodTo: 201710 },
      { prodFrom: 201711, prodTo: null },
    ];
    const all = { from: 190001, to: 299912 };
    expect(breakpointsWithin(fits, all)).toEqual([201506, 201711]);
    expect(segments([201506, 201711], all).map((s) => s.label)).toEqual(['до 05.2015', '06.2015 – 10.2017', 'з 11.2017']);
    // дата відома точно — змін «всередині» немає
    expect(breakpointsWithin(fits, { from: 201609, to: 201609 })).toEqual([]);
    // відомий лише 2017 рік, зміна в листопаді — треба уточнити
    expect(breakpointsWithin(fits, { from: 201701, to: 201712 })).toEqual([201711]);
  });

  it('підписи й перевірка вхідних даних', () => {
    expect(rangeLabel(201506, null)).toBe('з 06.2015');
    expect(rangeLabel(null, 201505)).toBe('до 05.2015');
    expect(rangeLabel(null, null)).toBeNull();
    expect(productionLabel({ from: 201601, to: 201612 })).toBe('випуск 2016 р.');
    expect(productionLabel({ from: 201506, to: 299912 })).toBe('випуск з 06.2015');
    expect(sanitizeRange({ from: 201513, to: 201601 })).toEqual({ from: 190001, to: 201601 });
    expect(sanitizeRange({ from: 201701, to: 201601 })).toBeNull();
    expect(sanitizeRange({})).toBeNull();
  });
});
