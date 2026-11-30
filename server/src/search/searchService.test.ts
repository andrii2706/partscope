import { describe, expect, it, vi } from 'vitest';
import type { PartClassifier } from '../llm/claude.js';
import type { ArticleFilter, SearchLogEntry, SearchRepository } from './repository.js';
import { nameTerms, SearchService } from './searchService.js';
import type { FitRange } from './repository.js';
import type { ProdRange } from './production.js';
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
  attrs: {},
  ...extra,
});

const matchAttrs = (a: ArticleRow, f: ArticleFilter) =>
  (f.attrs ?? []).every((c) => {
    const v = a.attrs[c.key];
    if (v === undefined) return !!c.orMissing;
    return c.value !== undefined ? v === c.value : c.notValue !== undefined ? v !== c.notValue : true;
  });

const ARTICLES = [
  art(1, 1, 'VAG', '5Q0 407 271', { side: 'left', attrs: { splinesOuter: '27', absTeeth: '48' } }),
  art(2, 1, 'GKN Löbro', '305123', { side: 'left', attrs: { splinesOuter: '30', absTeeth: '48' } }),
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
    makes: [
      { id: 1, name: 'Volkswagen', aliases: ['фольксваген'] },
      { id: 2, name: 'Kia', aliases: ['кіа'] },
    ],
    models: [
      { id: 10, makeId: 1, name: 'Golf', generation: 'VII', yearFrom: 2012, yearTo: 2020, aliases: ['гольф 7'] },
      { id: 20, makeId: 2, name: 'Sportage', generation: 'QL', yearFrom: 2015, yearTo: 2021, aliases: ['спортейдж 4', 'спортейдж'] },
    ],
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
        (!f.modificationIds?.length || (a.id !== 2 && this.fitsDate(a.id, f.production))) && // артикул 2 «не підходить» до авто
        matchAttrs(a, f),
    );
  variantStats = async (f: ArticleFilter) => {
    const out = new Map<string, Map<string, number>>();
    for (const a of await this.findByPartTypes(f))
      for (const [k, v] of Object.entries(a.attrs)) {
        const m = out.get(k) ?? new Map<string, number>();
        m.set(v, (m.get(v) ?? 0) + 1);
        out.set(k, m);
      }
    return out;
  };
  analogsOf = async (ids: number[]) => {
    const m = new Map<number, ArticleRow[]>();
    if (ids.includes(1)) m.set(1, [ARTICLES[1]!]);
    return m;
  };
  findByName = async (terms: string[]) =>
    PRICE_ONLY.filter((a) =>
      terms.every(
        (t) =>
          a.name
            .toLowerCase()
            .replace(/[^\p{L}\p{N}]/gu, '')
            .includes(t) || a.name.toLowerCase().includes(t),
      ),
    );
  /** Обмеження за датою випуску: id → { prodFrom, prodTo } (для обраного авто) */
  fitRanges = new Map<number, FitRange>();
  private fitsDate = (id: number, p?: ProdRange | null) => {
    const r = this.fitRanges.get(id);
    return !p || !r || ((r.prodFrom === null || r.prodFrom <= p.to) && (r.prodTo === null || r.prodTo >= p.from));
  };
  fittingSet = async (ids: number[], _mods: number[], p?: ProdRange | null) =>
    new Map(
      ids
        .filter((id) => id !== 2 && this.fitsDate(id, p))
        .map(
          (id) => [id, { prodFrom: this.fitRanges.get(id)?.prodFrom ?? null, prodTo: this.fitRanges.get(id)?.prodTo ?? null, note: null }] as const,
        ),
    );
  productionStats = async (f: ArticleFilter) =>
    (await this.findByPartTypes(f)).map((a) => this.fitRanges.get(a.id) ?? { prodFrom: null, prodTo: null });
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

  it('лише марка (з відмінком) — деталі для її моделей і питання, яка модель', async () => {
    const repo = new FakeRepo();
    const s = new SearchService(repo, null);
    const r = await s.search({ q: 'граната на фольксвагена' });
    expect(r.interpretation.vehicle?.makeName).toBe('Volkswagen');
    expect(r.clarifications.find((c) => c.type === 'vehicle')).toMatchObject({
      question: 'Яка модель Volkswagen?',
      options: [{ modelId: 10, label: 'Golf VII (2012–2020)' }],
    });
    expect(r.groups[0]?.items[0]?.fits).toBe(true);
  });

  it('назва авто, схожа на параметр деталі («спортейдж» ≈ «спорт»), не губиться', async () => {
    const s = new SearchService(new FakeRepo(), null);
    const r = await s.search({ q: 'граната спортейдж 4' });
    expect(r.interpretation.vehicle?.models.map((m) => m.id)).toEqual([20]);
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
        attrs: {},
      });
    });

    it('сторона лише для деталей, у яких вона буває', async () => {
      const s = new SearchService(new FakeRepo(), null);
      await s.ready();
      // ШРКШ має сторону, але не вісь
      expect(s.classifyName('ШРУС наружный левый передний GKN 305123')).toEqual({ partTypeId: 1, side: 'left', axle: null, attrs: {} });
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

  describe('асистент: варіанти деталі', () => {
    it('ШРКШ: питає кількість шліців і зубів ABS, з підказкою як порахувати', async () => {
      const r = await new SearchService(new FakeRepo(), null).search({ q: 'граната ліва' });
      const v = r.clarifications.filter((c) => c.type === 'variant');
      expect(v.map((c) => c.type === 'variant' && c.key)).toEqual(['splinesOuter', 'absTeeth']);
      const splines = v[0]!;
      if (splines.type !== 'variant') throw new Error();
      expect(splines.allowInput).toBe(true);
      expect(splines.hint).toMatch(/порахуйте шліци/i);
      expect(splines.options.find((o) => o.value === '27')?.count).toBe(1);
      expect(splines.options.find((o) => o.value === '30')?.count).toBe(1);
    });

    it('шліци з запиту фільтрують і не питаються вдруге', async () => {
      const r = await new SearchService(new FakeRepo(), null).search({ q: 'граната ліва 27 шліців abs 48' });
      expect(r.groups[0]?.items.map((i) => i.id)).toEqual([1]);
      expect(r.interpretation.variants.map((v) => v.key).sort()).toEqual(['absTeeth', 'splinesOuter']);
      expect(r.clarifications.some((c) => c.type === 'variant')).toBe(false);
      expect(r.groups[0]?.items[0]?.variants.map((c) => c.text)).toEqual(['зовн. шліців 27', 'ABS 48']);
      // «abs» у запиті — параметр, а не датчик ABS
      expect(r.interpretation.partTypes[0]?.id).toBe(1);
    });

    it('відповідь з уточнення: значення і «не знаю»', async () => {
      const s = new SearchService(new FakeRepo(), null);
      const r = await s.search({ q: 'граната', side: 'left', attrs: { splinesOuter: '30', absTeeth: '?' } });
      expect(r.groups[0]?.items.map((i) => i.id)).toEqual([2]);
      expect(r.clarifications.some((c) => c.type === 'variant')).toBe(false);
      const junk = await s.search({ q: 'граната', side: 'left', attrs: { splinesOuter: 'drop table', notAKey: '1' } });
      expect(junk.groups[0]?.items).toHaveLength(2);
    });

    it('варіанта немає — пояснення, а не чужі деталі', async () => {
      const r = await new SearchService(new FakeRepo(), null).search({ q: 'граната ліва 33 шліца' });
      expect(r.total).toBe(0);
      expect(r.message).toMatch(/Такого варіанта .*зовн/);
    });
  });

  describe('асистент: зміни конструкції протягом випуску', () => {
    // Дві стійки для одного авто: стара до 05.2015, нова з 06.2015
    const repoWithChange = () => {
      const repo = new FakeRepo();
      ARTICLES.push(art(9, 2, 'TRW', 'JTS999', { side: 'left', axle: 'front' }));
      repo.fitRanges.set(3, { prodFrom: null, prodTo: 201505 });
      repo.fitRanges.set(9, { prodFrom: 201506, prodTo: null });
      return repo;
    };
    const cleanup = () => {
      const i = ARTICLES.findIndex((a) => a.id === 9);
      if (i >= 0) ARTICLES.splice(i, 1);
    };

    it('питає дату випуску з точкою зміни й варіантами «до/з»', async () => {
      try {
        const r = await new SearchService(repoWithChange(), null).search({ q: 'стійка стабілізатора передня ліва', modificationId: 1 });
        const c = r.clarifications.find((x) => x.type === 'production');
        expect(c).toMatchObject({ type: 'production', breakpoints: [201506] });
        if (c?.type !== 'production') throw new Error();
        expect(c.options.map((o) => o.label)).toEqual(['до 05.2015', 'з 06.2015']);
        expect(c.hint).toMatch(/табличці/);
        expect(r.groups[0]?.items.map((i) => [i.id, i.fitNote])).toEqual(
          expect.arrayContaining([
            [3, 'до 05.2015'],
            [9, 'з 06.2015'],
          ]),
        );
      } finally {
        cleanup();
      }
    });

    it('дата випуску відсікає непридатну деталь і більше не питається', async () => {
      try {
        const r = await new SearchService(repoWithChange(), null).search({
          q: 'стійка стабілізатора передня ліва',
          modificationId: 1,
          production: { from: 201609, to: 201609 },
        });
        expect(r.groups[0]?.items.map((i) => i.id)).toEqual([9]);
        expect(r.clarifications.some((c) => c.type === 'production')).toBe(false);
        expect(r.interpretation.production?.label).toBe('випуск 09.2016');
      } finally {
        cleanup();
      }
    });

    it('дата в тексті запиту: «2014 р.в.»; «не знаю» — без питання', async () => {
      try {
        const s = new SearchService(repoWithChange(), null);
        const r = await s.search({ q: 'стійка стабілізатора передня ліва 2014 р.в.', modificationId: 1 });
        expect(r.groups[0]?.items.map((i) => i.id)).toEqual([3]);
        const u = await s.search({ q: 'стійка стабілізатора передня ліва', modificationId: 1, productionUnknown: true });
        expect(u.clarifications.some((c) => c.type === 'production')).toBe(false);
        expect(u.groups[0]?.items).toHaveLength(2);
        // рік без місяця, а зміна посеред року — питаємо місяць
        const y = await s.search({ q: 'стійка стабілізатора передня ліва', modificationId: 1, production: { from: 201501, to: 201512 } });
        const c = y.clarifications.find((x) => x.type === 'production');
        if (c?.type !== 'production') throw new Error('немає питання');
        expect(c.options.map((o) => o.label)).toEqual(['до 05.2015', 'з 06.2015']);
      } finally {
        cleanup();
      }
    });
  });
});
