import { describe, expect, it, vi } from 'vitest';
import { parseArticles, parseLinkageLimit, parseVehicles, TecDocClient, TecDocError, yearMonthOf, yearOf } from './client.js';
import { litresOf, matchModifications, type OurModification } from './enrich.js';

const CFG = { apiKey: 'k3y', providerId: 123, country: 'ua', lang: 'uk', url: 'https://tecdoc.example/pegasus-3-0/x.jsonEndpoint' };

const ARTICLES_BODY = {
  totalMatchingArticles: 1,
  articles: [
    {
      dataSupplierId: 35,
      articleNumber: '35070 01',
      mfrId: 35,
      mfrName: 'LEMFÖRDER',
      genericArticles: [{ genericArticleId: 3229, genericArticleDescription: 'Тяга / стійка, стабілізатор' }],
      oemNumbers: [
        { articleNumber: '5Q0 411 315', mfrName: 'VW' },
        { articleNumber: '5Q0411315A', mfrName: 'AUDI' },
        { articleNumber: '', mfrName: 'SKODA' },
      ],
      articleCriteria: [
        { criteriaDescription: 'Довжина', criteriaUnitDescription: 'мм', formattedValue: '285' },
        { criteriaDescription: 'Сторона встановлення', formattedValue: 'Передня вісь' },
      ],
      linkages: [
        {
          linkageTargetTypeId: 2,
          linkageTargetType: 'P',
          linkageTargetId: 111,
          linkageCriteria: [
            { criteriaDescription: 'з року випуску', rawValue: '201506', formattedValue: '06.2015' },
            { criteriaDescription: 'до номера шасі', formattedValue: 'FE-123456' },
          ],
        },
        { linkageTargetType: 'P', linkageTargetId: 111 },
        { linkageTargetType: 'O', linkageTargetId: 999 },
        { linkageTargetId: 222 },
      ],
    },
    { articleNumber: 'X' }, // без бренду — відкидається
  ],
};

describe('TecDoc: розбір відповідей', () => {
  it('артикули: OE-номери, легкові авто без дублів', () => {
    const [a, ...rest] = parseArticles(ARTICLES_BODY);
    expect(rest).toHaveLength(0);
    expect(a).toMatchObject({ brand: 'LEMFÖRDER', number: '35070 01', genericName: 'Тяга / стійка, стабілізатор', linkageTargetIds: [111, 222] });
    expect(a!.linkageLimits.get(111)).toEqual({ prodFrom: 201506, prodTo: null, note: 'до номера шасі: FE-123456' });
    expect(a!.linkageLimits.has(222)).toBe(false);
    expect(parseLinkageLimit([{ criteriaDescription: 'Year of construction to', rawValue: '2017' }])).toEqual({
      prodFrom: null,
      prodTo: 201712,
      note: null,
    });
    expect(yearMonthOf('06/2015')).toBe(201506);
    expect(yearMonthOf('2015-6')).toBeNull();
    expect(a!.criteria).toEqual([
      { name: 'Довжина [мм]', value: '285' },
      { name: 'Сторона встановлення', value: 'Передня вісь' },
    ]);
    expect(a!.oemNumbers).toEqual([
      { number: '5Q0 411 315', brand: 'VW' },
      { number: '5Q0411315A', brand: 'AUDI' },
    ]);
  });

  it('авто: різні назви полів і формати років', () => {
    const v = parseVehicles({
      linkageTargets: [
        {
          linkageTargetId: 111,
          mfrName: 'VW',
          vehicleModelSeriesName: 'GOLF VII (5G1, BQ1, BE1, BE2)',
          description: '1.4 TSI',
          beginYearMonth: '2012-08',
          endYearMonth: '2020-08',
          kiloWattsFrom: 103,
        },
        { carId: 222, manuName: 'AUDI', modelName: 'A4 B9 (8W2, 8WC)', yearOfConstrFrom: 201505, powerKwFrom: '140' },
        { linkageTargetId: 333 },
      ],
    });
    expect(v).toEqual([
      { targetId: 111, make: 'VW', model: 'GOLF VII (5G1, BQ1, BE1, BE2)', description: '1.4 TSI', yearFrom: 2012, yearTo: 2020, kw: 103 },
      { targetId: 222, make: 'AUDI', model: 'A4 B9 (8W2, 8WC)', description: null, yearFrom: 2015, yearTo: null, kw: 140 },
    ]);
    expect(yearOf('abc')).toBeNull();
    expect(parseArticles(null)).toEqual([]);
    expect(parseVehicles('x')).toEqual([]);
  });
});

describe('TecDoc: клієнт', () => {
  it('надсилає ключ, провайдера, країну й мову', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(ARTICLES_BODY), { status: 200 }));
    const c = new TecDocClient(CFG, fetchMock as unknown as typeof fetch);
    const res = await c.findArticles('3507001');
    expect(res).toHaveLength(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(new URL(url).searchParams.get('api_key')).toBe('k3y');
    const body = JSON.parse(String(init.body));
    expect(body.getArticles).toMatchObject({
      provider: 123,
      lang: 'uk',
      articleCountry: 'ua',
      searchQuery: '3507001',
      searchType: 0,
      includeOEMNumbers: true,
    });
  });

  it('пошук за OE-номером — searchType 1', async () => {
    const fetchMock = vi.fn(async () => new Response('{"articles":[]}'));
    await new TecDocClient(CFG, fetchMock as unknown as typeof fetch).findArticles('5Q0411315', { by: 'oe', linkages: false });
    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.getArticles).toMatchObject({ searchType: 1, includeLinkages: false });
  });

  it('помилки: ключ, статус у тілі, мережа, не-https', async () => {
    const mk = (r: () => Promise<Response>) => new TecDocClient(CFG, vi.fn(r) as unknown as typeof fetch);
    await expect(mk(async () => new Response('', { status: 401 })).ping()).rejects.toThrow(/ключ/);
    await expect(mk(async () => new Response('{"status":400,"statusText":"Invalid provider"}')).ping()).rejects.toThrow(/Invalid provider/);
    await expect(
      mk(async () => {
        throw new TypeError('fetch failed');
      }).ping(),
    ).rejects.toBeInstanceOf(TecDocError);
    await expect(mk(async () => new Response('<html>')).ping()).rejects.toThrow(/не JSON/);
    expect(() => new TecDocClient({ ...CFG, url: 'http://tecdoc.example/x' })).toThrow(/https/);
  });

  it('авто запитуються пачками по 25', async () => {
    const fetchMock = vi.fn(async () => new Response('{"linkageTargets":[]}'));
    await new TecDocClient(CFG, fetchMock as unknown as typeof fetch).vehicles(Array.from({ length: 60 }, (_, i) => i + 1));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe('TecDoc: зіставлення авто з довідником', () => {
  const mod = (
    id: number,
    make: string,
    model: string,
    generation: string | null,
    yearFrom: number,
    yearTo: number | null,
    powerHp: number | null,
  ): OurModification => ({
    id,
    make,
    makeAliases: [],
    model,
    generation,
    yearFrom,
    yearTo,
    powerHp,
  });
  const MODS = [
    mod(1, 'Volkswagen', 'Golf', 'VII (Mk7)', 2012, 2020, 140),
    mod(2, 'Volkswagen', 'Golf', 'VII (Mk7)', 2012, 2020, 150),
    mod(3, 'Volkswagen', 'Golf', 'VI (Mk6)', 2008, 2013, 122),
    mod(4, 'BMW', '3 Series', 'F30', 2011, 2019, 184),
    mod(5, 'BMW', '3 Series Gran Turismo', 'F34', 2013, 2020, 184),
    mod(6, 'Skoda', 'Octavia', 'A7', 2012, 2020, 150),
  ];
  const v = (make: string, model: string, kw: number | null, yearFrom = 2014, yearTo: number | null = 2018) => ({
    targetId: 1,
    make,
    model,
    description: null,
    yearFrom,
    yearTo,
    kw,
  });

  it('однакова потужність, різні мотори: звіряємо об’єм', () => {
    const golf = [
      { ...mod(10, 'Volkswagen', 'Golf', 'VII (Mk7)', 2012, 2020, 150), name: '2.0 TDI (150 к.с.)' },
      { ...mod(11, 'Volkswagen', 'Golf', 'VII (Mk7)', 2012, 2020, 150), displacementCc: 1395 },
    ];
    expect(matchModifications({ ...v('VW', 'GOLF VII (5G1)', 110), description: '1.4 TSI' }, golf)).toEqual([11]);
    expect(matchModifications({ ...v('VW', 'GOLF VII (5G1)', 110), description: '2.0 TDI' }, golf)).toEqual([10]);
    expect(litresOf('1.8 TSI')).toBe(1.8);
    expect(litresOf('2,0 TDI 4motion')).toBe(2);
    expect(litresOf('A4 B9 2018')).toBeNull();
  });

  it('марка VW → Volkswagen, покоління й потужність', () => {
    expect(matchModifications(v('VW', 'GOLF VII (5G1, BQ1)', 103), MODS)).toEqual([1]); // 103 кВт ≈ 140 к.с.
    expect(matchModifications(v('VW', 'GOLF VII (5G1, BQ1)', null), MODS)).toEqual([1, 2]);
    expect(matchModifications(v('VW', 'GOLF VI (5K1)', 90, 2009, 2012), MODS)).toEqual([3]);
  });

  it('«3 Series» ↔ «3 (F30)», і Gran Turismo не плутається з седаном', () => {
    expect(matchModifications(v('BMW', '3 (F30, F80)', 135), MODS)).toEqual([4]);
    expect(matchModifications(v('BMW', '3 Gran Turismo (F34)', 135), MODS)).toEqual([5]);
  });

  it('без збігу покоління потрібен збіг потужності; роки мають перетинатися', () => {
    expect(matchModifications(v('SKODA', 'OCTAVIA III (5E3)', 110), MODS)).toEqual([6]);
    expect(matchModifications(v('SKODA', 'OCTAVIA III (5E3)', null), MODS)).toEqual([]);
    expect(matchModifications(v('VW', 'GOLF VII (5G1)', 103, 2021, null), MODS)).toEqual([]);
    expect(matchModifications(v('OPEL', 'ASTRA K', 110), MODS)).toEqual([]);
  });
});
