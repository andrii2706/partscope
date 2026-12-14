import { describe, expect, it } from 'vitest';
import { estimateTitleFor, missingProblem, suggestionInputsChanged } from './bookingRules.js';

const booking = { kind: 'repair' as const, problem: 'граната ліва стукає', modificationId: 5 };

describe('suggestionInputsChanged — коли перерахувати підбір', () => {
  it('нічого з важливого не змінилось — ні', () => {
    expect(suggestionInputsChanged(booking, { ...booking })).toBe(false);
  });

  it.each([
    ['тип запису', { kind: 'maintenance' as const }],
    ['опис', { problem: 'скрипить ремінь' }],
    ['авто з каталогу', { modificationId: 6 }],
  ])('змінився %s — так', (_, change) => {
    expect(suggestionInputsChanged(booking, { ...booking, ...change })).toBe(true);
  });
});

describe('missingProblem — поломка без опису', () => {
  it.each([
    [{ kind: 'repair' as const, problem: null }, true],
    [{ kind: 'repair' as const, problem: '  ' }, true],
    [{ kind: 'repair' as const, problem: 'стук' }, false],
    [{ kind: 'maintenance' as const, problem: null }, false],
  ])('%o → %s', (input, expected) => {
    expect(missingProblem(input)).toBe(expected);
  });
});

describe('estimateTitleFor — назва кошторису із запису', () => {
  it('планове ТО', () => {
    expect(estimateTitleFor({ kind: 'maintenance', problem: null })).toBe('Планове ТО');
  });

  it('поломка — з описом клієнта', () => {
    expect(estimateTitleFor({ kind: 'repair', problem: 'граната ліва стукає' })).toBe('Ремонт: граната ліва стукає');
  });

  it('довгий опис обрізаємо до 80 символів із трикрапкою', () => {
    const title = estimateTitleFor({ kind: 'repair', problem: 'стук '.repeat(40) });
    expect(title.length).toBe(80);
    expect(title.endsWith('…')).toBe(true);
  });
});
