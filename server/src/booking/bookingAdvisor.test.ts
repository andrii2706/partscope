import { describe, expect, it, vi } from 'vitest';
import type { ArticleOffer, FittingArticle, KitArticle } from '../catalog/maintenanceKit.js';
import { seedPartType, seedSearchService } from '../../test/seedSearch.js';
import { BookingPartsAdvisor, type PartPickSource } from './bookingAdvisor.js';

const CV_JOINT = seedPartType('cv-joint-outer');
const OIL_FILTER = seedPartType('oil-filter');

const article = (id: number, partTypeId: number, isOem = false): KitArticle => ({
  id,
  brand: isOem ? 'VAG' : 'GKN',
  number: `N${id}`,
  name: 'Деталь',
  partTypeName: 'Тип',
  isOem,
  partTypeId,
});
const offer = (articleId: number, priceUah: number): ArticleOffer => ({
  articleId,
  supplierId: 3,
  supplier: 'Автодеталь',
  priceUah,
  quantity: 2,
  deliveryDays: 1,
});

function fakeSource(overrides: Partial<PartPickSource> = {}): PartPickSource {
  return {
    modificationFuel: vi.fn(async () => 'petrol' as const),
    fittingArticles: vi.fn(async (): Promise<FittingArticle[]> => [{ ...article(11, OIL_FILTER.id), partTypeSlug: 'oil-filter' }]),
    articlesByName: vi.fn(async () => []),
    offersFor: vi.fn(async () => [offer(11, 250)]),
    fittingArticlesOfType: vi.fn(async () => [article(21, CV_JOINT.id, true), article(22, CV_JOINT.id)]),
    ...overrides,
  };
}

const advisorWith = (source: PartPickSource) => new BookingPartsAdvisor(source, seedSearchService());

describe('BookingPartsAdvisor.advise', () => {
  it('планове ТО з модифікацією — комплект ТО', async () => {
    const advice = await advisorWith(fakeSource()).advise({ kind: 'maintenance', problem: null, modificationId: 5, supplierIds: [3] });
    expect(advice.state).toBe('suggested');
    expect(advice.drafts.find((d) => d.label === 'Фільтр масляний')).toMatchObject({ source: 'kit', articleId: 11, partTypeId: OIL_FILTER.id });
  });

  it('планове ТО без авто з каталогу — підбирати нема з чого', async () => {
    const source = fakeSource();
    const advice = await advisorWith(source).advise({ kind: 'maintenance', problem: null, modificationId: null, supplierIds: [3] });
    expect(advice).toEqual({ state: 'empty', drafts: [] });
    expect(source.modificationFuel).not.toHaveBeenCalled();
  });

  it('поломка «граната ліва стукає» — зовнішній ШРКШ лівий, деталь у наявності найдешевша', async () => {
    const source = fakeSource({ offersFor: vi.fn(async () => [offer(21, 3100), offer(22, 1900)]) });
    const advice = await advisorWith(source).advise({ kind: 'repair', problem: 'граната ліва стукає', modificationId: 5, supplierIds: [3] });
    expect(advice.state).toBe('suggested');
    expect(advice.drafts).toEqual([expect.objectContaining({ source: 'folk', partTypeId: CV_JOINT.id, side: 'left', articleId: 22 })]);
    expect(source.fittingArticlesOfType).toHaveBeenCalledWith(5, CV_JOINT.id, { side: 'left', axle: null });
  });

  it('поломка без авто з каталогу — тип деталі без конкретного артикула', async () => {
    const source = fakeSource();
    const advice = await advisorWith(source).advise({ kind: 'repair', problem: 'граната ліва стукає', modificationId: null, supplierIds: [3] });
    expect(advice.drafts).toEqual([expect.objectContaining({ partTypeId: CV_JOINT.id, articleId: null })]);
    expect(source.fittingArticlesOfType).not.toHaveBeenCalled();
  });

  it('поломка з незрозумілим описом — «неоднозначно»', async () => {
    const advice = await advisorWith(fakeSource()).advise({ kind: 'repair', problem: 'стукає спереду справа', modificationId: 5, supplierIds: [3] });
    expect(advice).toEqual({ state: 'ambiguous', drafts: [] });
  });

  it('поломка без опису — «неоднозначно»', async () => {
    const advice = await advisorWith(fakeSource()).advise({ kind: 'repair', problem: '  ', modificationId: 5, supplierIds: [3] });
    expect(advice.state).toBe('ambiguous');
  });
});

describe('BookingPartsAdvisor.partOptions — «Швидкий підбір»', () => {
  it('деталі типу для авто: спершу найдешевша в наявності, з найкращими цінами', async () => {
    const source = fakeSource({ offersFor: vi.fn(async () => [offer(21, 3100), offer(22, 1900)]) });
    const options = await advisorWith(source).partOptions({ modificationId: 5, partTypeId: CV_JOINT.id, side: 'left', axle: null, supplierIds: [3] });
    expect(options.map((o) => [o.article.id, o.offers[0]?.priceUah])).toEqual([
      [22, 1900],
      [21, 3100],
    ]);
  });
});
