import { describe, expect, it } from 'vitest';
import {
  bestOffers,
  buildKit,
  kitSpecsFor,
  loadMaintenanceKit,
  pickKitArticle,
  type KitArticle,
  type KitCandidate,
  type KitOffer,
  type MaintenanceKitSource,
} from './maintenanceKit.js';

const article = (id: number, overrides: Partial<KitArticle> = {}): KitArticle => ({
  id,
  brand: 'MANN',
  number: `N${id}`,
  name: 'Фільтр',
  partTypeName: 'Фільтр масляний',
  isOem: false,
  partTypeId: 1,
  ...overrides,
});

const offer = (overrides: Partial<KitOffer> = {}): KitOffer => ({
  supplierId: 1,
  supplier: 'Автодеталь',
  priceUah: 300,
  quantity: 5,
  deliveryDays: 1,
  ...overrides,
});

const candidate = (id: number, offers: KitOffer[], overrides: Partial<KitArticle> = {}): KitCandidate => ({
  article: article(id, overrides),
  offers,
});

const keys = (fuel: Parameters<typeof kitSpecsFor>[0]) => kitSpecsFor(fuel).map((s) => s.key);

describe('kitSpecsFor', () => {
  it('бензин: олива, фільтри й свічки запалювання', () => {
    expect(keys('petrol')).toEqual(['engine-oil', 'oil-filter', 'air-filter', 'cabin-filter', 'fuel-filter', 'spark-plug']);
  });

  it('дизель: без свічок запалювання і без свічок розжарювання', () => {
    expect(keys('diesel')).toEqual(['engine-oil', 'oil-filter', 'air-filter', 'cabin-filter', 'fuel-filter']);
  });

  it('гібрид обслуговують як бензиновий', () => {
    expect(keys('hybrid')).toEqual(keys('petrol'));
  });

  it('електромобіль: лише фільтр салону', () => {
    expect(keys('electric')).toEqual(['cabin-filter']);
  });

  it('свічок — комплект на 4 циліндри', () => {
    expect(kitSpecsFor('petrol').find((s) => s.key === 'spark-plug')?.qty).toBe(4);
  });
});

describe('bestOffers', () => {
  it('лише в наявності, спершу дешевші, при рівній ціні — швидша доставка', () => {
    const offers = [
      offer({ supplierId: 1, priceUah: 400 }),
      offer({ supplierId: 2, priceUah: 300, deliveryDays: 3 }),
      offer({ supplierId: 3, priceUah: 300, deliveryDays: 0 }),
      offer({ supplierId: 4, priceUah: 100, quantity: 0 }),
    ];
    expect(bestOffers(offers).map((o) => o.supplierId)).toEqual([3, 2, 1]);
  });

  it('не більше трьох', () => {
    expect(bestOffers([offer(), offer(), offer(), offer()])).toHaveLength(3);
  });
});

describe('pickKitArticle', () => {
  it('немає кандидатів — null', () => {
    expect(pickKitArticle([])).toBeNull();
  });

  it('обирає деталь з найдешевшою пропозицією в наявності', () => {
    const picked = pickKitArticle([candidate(1, [offer({ priceUah: 500 })]), candidate(2, [offer({ priceUah: 350 })])]);
    expect(picked?.article.id).toBe(2);
  });

  it('деталь у наявності важливіша за дешевшу без наявності', () => {
    const picked = pickKitArticle([candidate(1, [offer({ priceUah: 100, quantity: 0 })]), candidate(2, [offer({ priceUah: 900 })])]);
    expect(picked?.article.id).toBe(2);
  });

  it('без пропозицій — оригінал як орієнтир', () => {
    const picked = pickKitArticle([candidate(1, []), candidate(2, [], { isOem: true })]);
    expect(picked?.article.id).toBe(2);
  });
});

describe('buildKit', () => {
  it('для кожної позиції — обрана деталь, найкращі ціни й кількість альтернатив', () => {
    const specs = kitSpecsFor('diesel').filter((s) => s.key === 'oil-filter');
    const [item] = buildKit(specs, new Map([['oil-filter', [candidate(1, [offer({ priceUah: 500 })]), candidate(2, [offer({ priceUah: 350 })])]]]));
    expect(item).toMatchObject({ key: 'oil-filter', label: 'Фільтр масляний', qty: 1, alternatives: 1 });
    expect(item!.article?.id).toBe(2);
    expect(item!.offers.map((o) => o.priceUah)).toEqual([350]);
  });

  it('деталь не знайдено — позиція лишається порожньою', () => {
    const [item] = buildKit(kitSpecsFor('electric'), new Map());
    expect(item).toMatchObject({ key: 'cabin-filter', article: null, offers: [], alternatives: 0 });
  });
});

function fakeSource(overrides: Partial<MaintenanceKitSource> = {}): MaintenanceKitSource & { calls: string[][] } {
  const calls: string[][] = [];
  return {
    calls,
    modificationFuel: async () => 'diesel',
    fittingArticles: async (_mod, slugs) => {
      calls.push(slugs);
      return [{ ...article(1), partTypeSlug: 'oil-filter' }];
    },
    articlesByName: async () => [article(5, { name: 'Масло моторне 5W-30 4л', partTypeName: 'Інші запчастини' })],
    offersFor: async () => [
      { articleId: 1, ...offer({ priceUah: 320 }) },
      { articleId: 5, ...offer({ priceUah: 1400 }) },
    ],
    ...overrides,
  };
}

describe('loadMaintenanceKit', () => {
  it('немає модифікації — null', async () => {
    expect(await loadMaintenanceKit(fakeSource({ modificationFuel: async () => null }), { modificationId: 9, supplierIds: [1] })).toBeNull();
  });

  it('деталі за застосовністю лише потрібних типів, олива — за назвою', async () => {
    const source = fakeSource();
    const kit = await loadMaintenanceKit(source, { modificationId: 9, supplierIds: [1] });
    expect(source.calls).toEqual([['oil-filter', 'air-filter', 'cabin-filter', 'fuel-filter']]);
    expect(kit?.fuel).toBe('diesel');
    expect(kit?.items.find((i) => i.key === 'oil-filter')?.article?.id).toBe(1);
    expect(kit?.items.find((i) => i.key === 'engine-oil')).toMatchObject({ article: { id: 5 }, offers: [{ priceUah: 1400 }] });
  });

  it('без видимих постачальників цін не шукаємо', async () => {
    const source = fakeSource({
      offersFor: async () => {
        throw new Error('не має викликатися');
      },
      articlesByName: async () => [],
    });
    const kit = await loadMaintenanceKit(source, { modificationId: 9, supplierIds: [] });
    expect(kit?.items.find((i) => i.key === 'oil-filter')?.offers).toEqual([]);
  });
});
