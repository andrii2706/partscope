import { describe, expect, it } from 'vitest';
import { formatMoney, nextStageAction, parseAmountInput, partLineName, publicEstimatePath, STAGE_VIEW, stageMoves } from './estimates';

describe('STAGE_VIEW — етап як знак і слово', () => {
  it('у кожного етапу є знак і назва', () => {
    for (const view of Object.values(STAGE_VIEW)) {
      expect(view.sign).toBeTruthy();
      expect(view.label).toBeTruthy();
    }
  });
});

describe('nextStageAction — головна дія кошторису', () => {
  it('чернетка → погодити з клієнтом', () => {
    expect(nextStageAction('draft')).toEqual({ kind: 'stage', to: 'agreed', label: 'Погоджено клієнтом' });
  });

  it('погоджено → замовити в постачальників', () => {
    expect(nextStageAction('agreed')).toEqual({ kind: 'order', label: 'Замовити в постачальників' });
  });

  it('у роботі → виконано', () => {
    expect(nextStageAction('in_progress')).toMatchObject({ to: 'done' });
  });

  it('виконано чи скасовано — головної дії немає', () => {
    expect(nextStageAction('done')).toBeNull();
    expect(nextStageAction('cancelled')).toBeNull();
  });
});

describe('stageMoves — інші переходи (як на сервері)', () => {
  it('без головної дії й без замовлення', () => {
    expect(stageMoves('agreed').map((m) => m.to)).toEqual(['draft', 'in_progress', 'cancelled']);
  });

  it('скасований — лише відновити як чернетку', () => {
    expect(stageMoves('cancelled').map((m) => m.to)).toEqual(['draft']);
  });

  it('виконаний — повернути в роботу', () => {
    expect(stageMoves('done')).toEqual([{ to: 'in_progress', label: 'Повернути в роботу' }]);
  });
});

describe('parseAmountInput — кількість чи ціна з поля', () => {
  it.each([
    ['1,5', 1.5],
    [' 320 ', 320],
    ['0.25', 0.25],
  ])('«%s» → %s', (text, value) => {
    expect(parseAmountInput(text)).toBe(value);
  });

  it.each(['', 'abc', '-1', '1.255'])('«%s» — не число для кошторису', (text) => {
    expect(parseAmountInput(text)).toBeNull();
  });
});

describe('formatMoney', () => {
  it('з копійками, якщо вони є', () => {
    expect(formatMoney(1234.5).replace(/\s/g, ' ')).toBe('1 234,50 ₴');
  });

  it('ціле — без копійок', () => {
    expect(formatMoney(800).replace(/\s/g, ' ')).toBe('800 ₴');
  });
});

describe('partLineName / publicEstimatePath', () => {
  it('назва рядка: тип, бренд, номер', () => {
    expect(partLineName({ partTypeName: 'Фільтр масляний', name: 'Filter', brand: 'MANN', number: 'W 712/95' })).toBe(
      'Фільтр масляний MANN W 712/95',
    );
  });

  it('нерозпізнана деталь з прайсу — назва з прайсу', () => {
    expect(partLineName({ partTypeName: 'Інші запчастини', name: 'Масло 5W-30 4л', brand: 'CASTROL', number: '15D633' })).toBe(
      'Масло 5W-30 4л CASTROL 15D633',
    );
  });

  it('посилання для клієнта', () => {
    expect(publicEstimatePath('abc_DEF-123')).toBe('/e/abc_DEF-123');
  });
});
