import { describe, expect, it } from 'vitest';
import type { KitItem, MaintenanceKit } from '../catalog/maintenanceKit.js';
import type { ProblemClause, ProblemMatch } from '../search/searchService.js';
import {
  confidentMatch,
  kitAdvice,
  positionLabel,
  repairAdvice,
  suggestionLines,
  SUGGESTION_MIN_CONFIDENCE,
  type SuggestionView,
} from './partSuggestions.js';

const match = (partTypeId: number, score: number, extra: Partial<ProblemMatch> = {}): ProblemMatch => ({
  partTypeId,
  score,
  matchedAlias: 'граната',
  partTypeName: `Тип ${partTypeId}`,
  side: null,
  axle: null,
  ...extra,
});
const clause = (...matches: ProblemMatch[]): ProblemClause => ({ text: 'опис', matches });

describe('confidentMatch — поріг впевненості', () => {
  it('поріг — 0.8', () => {
    expect(SUGGESTION_MIN_CONFIDENCE).toBe(0.8);
  });

  it('рівно на порозі — деталь визнано', () => {
    expect(confidentMatch([match(1, SUGGESTION_MIN_CONFIDENCE)])?.partTypeId).toBe(1);
  });

  it('трохи нижче порогу — ні', () => {
    expect(confidentMatch([match(1, SUGGESTION_MIN_CONFIDENCE - 0.001)])).toBeNull();
  });

  it('два близькі кандидати («стукає стійка»: амортизатор чи стійка стабілізатора) — неоднозначно', () => {
    expect(confidentMatch([match(1, 1), match(2, 0.95)])).toBeNull();
  });

  it('другий кандидат помітно слабший — береться перший', () => {
    expect(confidentMatch([match(1, 1), match(2, 0.9)])?.partTypeId).toBe(1);
  });

  it('без кандидатів — null', () => {
    expect(confidentMatch([])).toBeNull();
  });
});

describe('repairAdvice — підказки за описом поломки', () => {
  it('впевнений збіг — підказка «folk» зі стороною й упевненістю', () => {
    const advice = repairAdvice([clause(match(7, 1, { side: 'left' }))]);
    expect(advice).toEqual({
      state: 'suggested',
      drafts: [{ source: 'folk', partTypeId: 7, articleId: null, label: 'Тип 7', side: 'left', axle: null, qty: 1, confidence: 1 }],
    });
  });

  it('нічого впевненого — «неоднозначно» без підказок', () => {
    expect(repairAdvice([clause(match(1, 0.6))])).toEqual({ state: 'ambiguous', drafts: [] });
  });

  it('опис без жодної деталі — теж «неоднозначно»', () => {
    expect(repairAdvice([clause()])).toEqual({ state: 'ambiguous', drafts: [] });
  });

  it('одна несправність зрозуміла, інша ні — підказка лише для зрозумілої', () => {
    const advice = repairAdvice([clause(match(1, 1)), clause(match(2, 0.5))]);
    expect(advice.drafts.map((d) => d.partTypeId)).toEqual([1]);
    expect(advice.state).toBe('suggested');
  });

  it('та сама деталь з тією ж стороною двічі — одна підказка', () => {
    const advice = repairAdvice([clause(match(1, 1, { side: 'left' })), clause(match(1, 0.9, { side: 'left' }))]);
    expect(advice.drafts).toHaveLength(1);
  });

  it('та сама деталь з різних боків — дві підказки', () => {
    const advice = repairAdvice([clause(match(1, 1, { side: 'left' })), clause(match(1, 1, { side: 'right' }))]);
    expect(advice.drafts.map((d) => d.side)).toEqual(['left', 'right']);
  });
});

describe('suggestionLines — підказки рядками кошторису', () => {
  const suggestion = (extra: Partial<SuggestionView> = {}): SuggestionView => ({
    id: 1,
    source: 'folk',
    partTypeId: 7,
    partTypeName: 'ШРКШ зовнішній',
    articleId: 22,
    article: { brand: 'GKN', number: '305123', name: 'ШРКШ' },
    label: 'ШРКШ зовнішній',
    side: 'left',
    axle: null,
    qty: 1,
    confidence: 1,
    ...extra,
  });
  const offers = new Map([[22, [{ supplierId: 3, supplier: 'Автодеталь', priceUah: 1900, quantity: 2, deliveryDays: 1 }]]]);

  it('деталь із ціною — найкраща пропозиція, назва з позицією, брендом і номером', () => {
    expect(suggestionLines([suggestion()], offers)).toEqual([
      { kind: 'part', articleId: 22, supplierId: 3, name: 'ШРКШ зовнішній, зліва GKN 305123', qty: 1, unitPriceUah: 1900 },
    ]);
  });

  it('деталь без цін — без постачальника, ціна 0', () => {
    expect(suggestionLines([suggestion()], new Map())[0]).toMatchObject({ articleId: 22, supplierId: null, unitPriceUah: 0 });
  });

  it('лише тип деталі — рядок-нагадування без артикула', () => {
    const line = suggestionLines([suggestion({ articleId: null, article: null, side: 'right', axle: 'front' })], offers)[0];
    expect(line).toEqual({ kind: 'part', articleId: null, supplierId: null, name: 'ШРКШ зовнішній, спереду справа', qty: 1, unitPriceUah: 0 });
  });
});

describe('positionLabel', () => {
  it.each([
    [null, null, ''],
    ['left', null, 'зліва'],
    [null, 'rear', 'ззаду'],
    ['right', 'front', 'спереду справа'],
  ] as const)('%s / %s → «%s»', (side, axle, label) => {
    expect(positionLabel({ side, axle })).toBe(label);
  });
});

const kitItem = (key: KitItem['key'], article: KitItem['article'], qty = 1): KitItem => ({
  key,
  label: `Позиція ${key}`,
  qty,
  note: null,
  article,
  offers: [],
  alternatives: 0,
});
const article = (id: number, partTypeId: number) => ({
  id,
  partTypeId,
  brand: 'MANN',
  number: `W${id}`,
  name: 'Фільтр',
  partTypeName: 'Фільтр',
  isOem: false,
});

describe('kitAdvice — планове ТО', () => {
  it('кожна позиція комплекту — підказка «kit» з деталлю й кількістю', () => {
    const kit: MaintenanceKit = {
      modificationId: 5,
      fuel: 'petrol',
      items: [kitItem('oil-filter', article(11, 3)), kitItem('spark-plug', article(12, 4), 4)],
    };
    expect(kitAdvice(kit)).toEqual({
      state: 'suggested',
      drafts: [
        { source: 'kit', partTypeId: 3, articleId: 11, label: 'Позиція oil-filter', side: null, axle: null, qty: 1, confidence: 1 },
        { source: 'kit', partTypeId: 4, articleId: 12, label: 'Позиція spark-plug', side: null, axle: null, qty: 4, confidence: 1 },
      ],
    });
  });

  it('позиція без деталі в каталозі лишається підказкою без артикула', () => {
    const kit: MaintenanceKit = { modificationId: 5, fuel: 'petrol', items: [kitItem('engine-oil', null)] };
    expect(kitAdvice(kit).drafts[0]).toMatchObject({ partTypeId: null, articleId: null, label: 'Позиція engine-oil' });
  });

  it('модифікація невідома — підказок немає («empty»)', () => {
    expect(kitAdvice(null)).toEqual({ state: 'empty', drafts: [] });
  });
});
