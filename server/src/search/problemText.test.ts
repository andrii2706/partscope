import { describe, expect, it } from 'vitest';
import { foldText } from './normalize.js';
import { isSymptomWord, problemClauses, withoutSymptoms } from './problemText.js';
import { seedAliasesOf } from '../seed/aliasRecords.js';
import { CATEGORIES } from '../seed/partTypes.js';

const folded = (text: string) => foldText(text).split(' ');

describe('problemClauses', () => {
  it('ділить опис на частини за розділовими знаками й сполучниками', () => {
    expect(problemClauses('Граната ліва стукає, скрипять колодки. І тече масло')).toEqual(['Граната ліва стукає', 'скрипять колодки', 'тече масло']);
  });

  it('сполучники «і», «й», «та» розділяють дві несправності', () => {
    expect(problemClauses('стукає граната та скрипить ремінь')).toEqual(['стукає граната', 'скрипить ремінь']);
  });

  it('порожній чи лише з розділових знаків опис — без частин', () => {
    expect(problemClauses('  ,. ;  ')).toEqual([]);
  });
});

describe('withoutSymptoms', () => {
  it('прибирає звуки й поведінку авто, лишає назву деталі', () => {
    expect(withoutSymptoms(folded('граната стукає при повороті'))).toEqual(['граната']);
  });

  it('прибирає різні форми: скрипить, скрип, тече, вібрує, гуде', () => {
    for (const word of ['скрипить', 'скрип', 'тече', 'вібрує', 'гуде', 'стукіт', 'хрустить', 'деренчить']) {
      expect(isSymptomWord(foldText(word)), word).toBe(true);
    }
  });

  it('жодне слово зі словника назв деталей не вважається симптомом', () => {
    const aliasTokens = CATEGORIES.flatMap((c) => c.types)
      .flatMap((t) => seedAliasesOf(t))
      .flatMap((a) => folded(a.alias));
    expect(aliasTokens.filter(isSymptomWord)).toEqual([]);
  });
});
