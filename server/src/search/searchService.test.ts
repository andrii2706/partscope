import { describe, expect, it, vi } from 'vitest';
import type { PartClassifier } from '../llm/claude.js';
import type { ArticleFilter, SearchLogEntry, SearchRepository } from './repository.js';
import { nameTerms, SearchService } from './searchService.js';
import type { ArticleRow, PartTypeInfo } from './types.js';

const types: PartTypeInfo[] = [
  { id: 1, slug: 'cv-joint-outer', name: 'ШРКШ зовнішній', categoryName: 'Трансмісія', hasSide: true, hasAxle: false },
  { id: 2, slug: 'stabilizer-link', name: 'Стійка стабілізатора', categoryName: 'Підвіска', hasSide: true, hasAxle: true },
  { id: 3, slug: 'ball-joint', name: 'Кульова опора', categoryName: 'Підвіска', hasSide: true, hasAxle: true },
];

const art = (id: number, partTypeId: number, brand: string, number: string, extra: Partial<ArticleRow> = {}): ArticleRow => ({
  id,
  brand,
  number,
  numberNormalized: number.replace(/\W/g, '').toUpperCase(),
  partTypeId,
  name: types.find((t) => t.id === partTypeId)!.name,
  side: null,
  axle: null,
  isOem: brand === 'VAG',
  isDemo: true,
  ...extra,
});

const ARTICLES = [
  art(1, 1, 'VAG', '5Q0 407 271', { side: 'left' }),
  art(2, 1, 'GKN Löbro', '305123', { side: 'left' }),
  art(3, 2, 'VAG', '5Q0 411 315', { side: 'left', axle: 'front' }),
  art(4, 2, 'Lemförder', '35070 01', { side: 'right', axle: 'front' }),
  art(5, 3, 'TRW', 'JBJ123', { side: 'left', axle: 'front' }),
];

/** Товар із прайсу, якого немає в словнику (тип «Інші запчастини») */
const PRICE_ONLY: ArticleRow[] = [{ ...art(6, 3, 'CASTROL', '15D633'), name: 'Масло моторне Edge 5W-30 4л', isDemo: false }];

class FakeRepo implements SearchRepository {
  logs: SearchLogEntry[] = [];
  loadAliases = async () => [
    { partTypeId: 1, alias: 'граната' },
    { partTypeId: 1, alias: 'шрус' },
    { partTypeId: 2, alias: 'стійка стабілізатора' },
    { partTypeId: 3, alias: 'кульова' },
  ];
  loadPartTypes = async () => types;
  loadBrands = async () => [...new Set(ARTICLES.map((a) => a.brand))];
  loadVehicles = async () => ({
    makes: [{ id: 1, name: 'Volkswagen', aliases: ['фольксваген'] }],
    models: [{ id: 10, makeId: 1, name: 'Golf', generation: 'VII', yearFrom: 2012, yearTo: 2020, aliases: ['гольф 7'] }],
  });
  modificationIdsForModels = async (ids: number[]) => (ids.includes(10) ? [100] : []);
  findByNumbers = async (nums: string[]) => ARTICLES.filter((a) => nums.includes(a.numberNormalized));
  findByNumberFuzzy = async (n: string) => ARTICLES.filter((a) => a.numberNormalized.startsWith(n));
  findByPartTypes = async (f: ArticleFilter) =>
    ARTICLES.filter(
      (a) =>
        f.partTypeIds.includes(a.partTypeId) &&
        (!f.side || !a.side || a.side === f.side) &&
        (!f.axle || !a.axle || a.axle === f.axle) &&
        (!f.brand || a.brand === f.brand) &&
        (!f.modificationIds?.length || a.id !== 2), // артикул 2 «не підходить» до авто
    );
  analogsOf = async (ids: number[]) => {
    const m = new Map<number, ArticleRow[]>();
    if (ids.includes(1)) m.set(1, [ARTICLES[1]!]);
    return m;
  };
  findByName = async (terms: string[]) =>
    PRICE_ONLY.filter((a) => terms.every((t) => a.name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').includes(t) || a.name.toLowerCase().includes(t)));
  fittingSet = async (ids: number[]) => new Set(ids.filter((id) => id !== 2));
  offerSummaries = async () => new Map();
  logSearch = async (e: SearchLogEntry) => {
    this.logs.push(e);
  };
}

describe('SearchService', () => {
  it('народна назва + сторона + авто', async () => {
    const repo = new FakeRepo();
    const s = new SearchService(repo, null);
    const r = await s.search({ q: 'граната ліва на гольф 7' });
    expect(r.resolvedVia).toBe('dictionary');
    expect(r.interpretation.side).toBe('left');
    expect(r.interpretation.vehicle?.models[0]?.id).toBe(10);
    expect(r.groups[0]?.items.map((i) => i.id)).toEqual([1]);
    expect(r.groups[0]?.items[0]?.fits).toBe(true);
    expect(repo.logs[0]).toMatchObject({ resolvedVia: 'dictionary', resolvedPartTypeId: 1 });
  });

  it('номер з кириличними літерами і аналоги', async () => {
    const s = new SearchService(new FakeRepo(), null);
    const r = await s.search({ q: '5Q0 4О7 271' }); // «О» кирилична
    expect(r.resolvedVia).toBe('number');
    expect(r.groups[0]?.items[0]?.analogs?.map((a) => a.brand)).toEqual(['GKN Löbro']);
  });

  it('бренд у запиті фільтрує результати', async () => {
    const s = new SearchService(new FakeRepo(), null);
    const r = await s.search({ q: 'lemforder стійка стабілізатора' });
    expect(r.interpretation.brand).toBe('Lemförder');
    expect(r.groups[0]?.items.every((i) => i.brand === 'Lemförder')).toBe(true);
  });

  it('Claude викликається лише коли словник не впорався, і чужі id відкидаються', async () => {
    const classify = vi.fn<PartClassifier['classify']>(async () => ({
      partTypeIds: [2, 3],
      side: null,
      axle: 'front',
      question: 'Стук при повороті чи на ямах?',
    }));
    const s = new SearchService(new FakeRepo(), { classify });

    await s.search({ q: 'граната' });
    expect(classify).not.toHaveBeenCalled();

    const r = await s.search({ q: 'стукає спереду на ямах' });
    expect(classify).toHaveBeenCalledOnce();
    expect(r.resolvedVia).toBe('llm');
    expect(r.clarifications[0]).toMatchObject({ type: 'partType', question: 'Стук при повороті чи на ямах?' });
    expect(r.groups.map((g) => g.partTypeId)).toEqual([2, 3]);
  });

  it('помилка Claude не ламає пошук', async () => {
    const s = new SearchService(new FakeRepo(), {
      classify: async () => {
        throw new Error('network');
      },
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await s.search({ q: 'щось незрозуміле зовсім' });
    expect(r.total).toBe(0);
    expect(r.message).toBeTruthy();
  });

  describe('тип деталі з назви в прайсі (каталог із прайсів)', () => {
    it('назва з брендом, номером, авто й позицією', async () => {
      const s = new SearchService(new FakeRepo(), null);
      await s.ready();
      expect(s.classifyName('Стійка стабілізатора передня ліва Lemförder 35070 01 VW Golf 7')).toEqual({
        partTypeId: 2,
        side: 'left',
        axle: 'front',
      });
    });

    it('сторона лише для деталей, у яких вона буває', async () => {
      const s = new SearchService(new FakeRepo(), null);
      await s.ready();
      // ШРКШ має сторону, але не вісь
      expect(s.classifyName('ШРУС наружный левый передний GKN 305123')).toEqual({ partTypeId: 1, side: 'left', axle: null });
    });

    it('невідоме — null (піде в «Інші запчастини»)', async () => {
      const s = new SearchService(new FakeRepo(), null);
      await s.ready();
      expect(s.classifyName('Мастило універсальне 400 мл')).toBeNull();
      expect(s.classifyName('TRW 12345')).toBeNull();
    });
  });

  it('запасний пошук у назвах товарів із прайсів', async () => {
    const s = new SearchService(new FakeRepo(), null);
    const r = await s.search({ q: 'масла 5w30' });
    expect(r.groups[0]).toMatchObject({ title: 'Збіг у назвах товарів', partTypeId: null });
    expect(r.groups[0]?.items.map((i) => i.brand)).toEqual(['CASTROL']);
    expect(nameTerms('Масло моторне 5W-30')).toEqual(['масл', 'мотор', '5w', '30']);
  });

  it('запит зрозуміло, але деталей такого типу ще немає в каталозі', async () => {
    const repo = new FakeRepo();
    repo.findByPartTypes = async () => [];
    const r = await new SearchService(repo, null).search({ q: 'граната' });
    expect(r.total).toBe(0);
    expect(r.message).toMatch(/Запит зрозуміли, але таких деталей у каталозі поки немає/);
  });
});
