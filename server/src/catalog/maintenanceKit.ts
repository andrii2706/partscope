/**
 * Комплект планового ТО для модифікації авто: олива, фільтри, свічки (для бензину).
 * Тут — лише правила вибору; звідки беруться деталі й ціни, вирішує MaintenanceKitSource.
 */
import type { vehicleModifications } from '../db/schema.js';

export type Fuel = (typeof vehicleModifications.$inferSelect)['fuel'];

export type KitPartKey = 'engine-oil' | 'oil-filter' | 'air-filter' | 'cabin-filter' | 'fuel-filter' | 'spark-plug';

interface KitPartSpecBase {
  key: KitPartKey;
  label: string;
  qty: number;
  fuels: readonly Fuel[];
  /** Що перевірити майстру перед замовленням */
  note: string | null;
}

/** Деталь із підтвердженою застосовністю до модифікації (таблиця fitments) */
interface FitmentSpec extends KitPartSpecBase {
  match: 'fitment';
  partTypeSlug: string;
}

/** Олива в каталозі без застосовності: шукаємо в прайсах за назвою */
interface NameSpec extends KitPartSpecBase {
  match: 'name';
  nameTerms: readonly string[];
}

export type KitPartSpec = FitmentSpec | NameSpec;

const COMBUSTION: readonly Fuel[] = ['petrol', 'diesel', 'hybrid'];
const SPARK_IGNITION: readonly Fuel[] = ['petrol', 'hybrid'];
const ALL_FUELS: readonly Fuel[] = ['petrol', 'diesel', 'hybrid', 'electric'];
/** Найпоширеніший двигун — 4 циліндри; точну кількість майстер виправить у кошторисі */
const SPARK_PLUGS_PER_SET = 4;
const BEST_OFFERS_LIMIT = 3;

/** Свічки розжарювання до планового ТО не входять: їх міняють за станом */
export const MAINTENANCE_KIT: readonly KitPartSpec[] = [
  {
    key: 'engine-oil',
    label: 'Олива моторна',
    qty: 1,
    fuels: COMBUSTION,
    match: 'name',
    nameTerms: ['масло мотор', 'моторне масло', 'моторное масло', 'олива мотор', 'моторна олива', 'engine oil', 'motor oil'],
    note: 'Перевірте в’язкість, допуск виробника й об’єм системи',
  },
  { key: 'oil-filter', label: 'Фільтр масляний', qty: 1, fuels: COMBUSTION, match: 'fitment', partTypeSlug: 'oil-filter', note: null },
  { key: 'air-filter', label: 'Фільтр повітряний', qty: 1, fuels: COMBUSTION, match: 'fitment', partTypeSlug: 'air-filter', note: null },
  { key: 'cabin-filter', label: 'Фільтр салону', qty: 1, fuels: ALL_FUELS, match: 'fitment', partTypeSlug: 'cabin-filter', note: null },
  { key: 'fuel-filter', label: 'Фільтр паливний', qty: 1, fuels: COMBUSTION, match: 'fitment', partTypeSlug: 'fuel-filter', note: null },
  {
    key: 'spark-plug',
    label: 'Свічки запалювання',
    qty: SPARK_PLUGS_PER_SET,
    fuels: SPARK_IGNITION,
    match: 'fitment',
    partTypeSlug: 'spark-plug',
    note: 'Кількість — за числом циліндрів',
  },
];

export const kitSpecsFor = (fuel: Fuel): KitPartSpec[] => MAINTENANCE_KIT.filter((spec) => spec.fuels.includes(fuel));

export interface KitArticle {
  id: number;
  brand: string;
  number: string;
  name: string;
  partTypeName: string;
  isOem: boolean;
  partTypeId: number;
}

export interface KitOffer {
  supplierId: number;
  supplier: string;
  priceUah: number;
  quantity: number;
  deliveryDays: number;
}

export interface KitCandidate {
  article: KitArticle;
  offers: KitOffer[];
}

export interface KitItem {
  key: KitPartKey;
  label: string;
  qty: number;
  note: string | null;
  /** null — у каталозі немає деталі цього типу для авто */
  article: KitArticle | null;
  /** Найкращі пропозиції в наявності: спершу дешевші */
  offers: KitOffer[];
  /** Скільки ще деталей цього типу підходить */
  alternatives: number;
}

const byPriceThenDelivery = (a: KitOffer, b: KitOffer) => a.priceUah - b.priceUah || a.deliveryDays - b.deliveryDays;

export const bestOffers = (offers: readonly KitOffer[]): KitOffer[] =>
  offers
    .filter((o) => o.quantity > 0)
    .sort(byPriceThenDelivery)
    .slice(0, BEST_OFFERS_LIMIT);

const cheapestInStock = (candidate: KitCandidate): number => bestOffers(candidate.offers)[0]?.priceUah ?? Number.POSITIVE_INFINITY;

function compareCandidates(a: KitCandidate, b: KitCandidate): number {
  const [priceA, priceB] = [cheapestInStock(a), cheapestInStock(b)];
  if (priceA !== priceB) return priceA < priceB ? -1 : 1;
  return Number(b.article.isOem) - Number(a.article.isOem) || a.article.id - b.article.id;
}

/** Спершу деталі в наявності, від найдешевшої; далі ті, яких ніде немає, — оригінал першим */
export const rankKitCandidates = (candidates: readonly KitCandidate[]): KitCandidate[] => [...candidates].sort(compareCandidates);

/** Деталь у наявності з найдешевшою ціною; якщо купити ніде — оригінал як орієнтир */
export function pickKitArticle(candidates: readonly KitCandidate[]): KitCandidate | null {
  return rankKitCandidates(candidates)[0] ?? null;
}

export function buildKit(specs: readonly KitPartSpec[], candidatesByKey: ReadonlyMap<KitPartKey, KitCandidate[]>): KitItem[] {
  return specs.map((spec) => {
    const candidates = candidatesByKey.get(spec.key) ?? [];
    const picked = pickKitArticle(candidates);
    return {
      key: spec.key,
      label: spec.label,
      qty: spec.qty,
      note: spec.note,
      article: picked?.article ?? null,
      offers: picked ? bestOffers(picked.offers) : [],
      alternatives: Math.max(candidates.length - 1, 0),
    };
  });
}

// ===================== Завантаження з бази =====================

export type FittingArticle = KitArticle & { partTypeSlug: string };
export type ArticleOffer = KitOffer & { articleId: number };

/** Що комплекту ТО потрібно від бази; інтерфейс — щоб правила перевірялися без БД */
export interface MaintenanceKitSource {
  /** null — модифікації немає в каталозі */
  modificationFuel(modificationId: number): Promise<Fuel | null>;
  fittingArticles(modificationId: number, partTypeSlugs: string[]): Promise<FittingArticle[]>;
  /** Деталі, у назві яких є хоч одне зі слів і які продають видимі постачальники */
  articlesByName(terms: readonly string[], supplierIds: number[]): Promise<KitArticle[]>;
  offersFor(articleIds: number[], supplierIds: number[]): Promise<ArticleOffer[]>;
}

export interface MaintenanceKit {
  modificationId: number;
  fuel: Fuel;
  items: KitItem[];
}

/** Оливу без цін не показуємо: за назвою в каталозі знайдеться що завгодно */
async function articlesByName(source: MaintenanceKitSource, spec: NameSpec, supplierIds: number[]): Promise<KitArticle[]> {
  return supplierIds.length ? source.articlesByName(spec.nameTerms, supplierIds) : [];
}

async function candidateArticles(source: MaintenanceKitSource, specs: readonly KitPartSpec[], query: KitQuery) {
  const fitmentSpecs = specs.filter((s): s is FitmentSpec => s.match === 'fitment');
  const fitting = fitmentSpecs.length
    ? await source.fittingArticles(
        query.modificationId,
        fitmentSpecs.map((s) => s.partTypeSlug),
      )
    : [];
  const articlesByKey = new Map<KitPartKey, KitArticle[]>();
  for (const spec of specs) {
    const found =
      spec.match === 'fitment' ? fitting.filter((a) => a.partTypeSlug === spec.partTypeSlug) : await articlesByName(source, spec, query.supplierIds);
    articlesByKey.set(spec.key, found);
  }
  return articlesByKey;
}

type OfferSource = Pick<MaintenanceKitSource, 'offersFor'>;

/** Пропозиції видимих постачальників за деталями */
export async function offersByArticle(source: OfferSource, articleIds: number[], supplierIds: number[]): Promise<Map<number, KitOffer[]>> {
  const byArticle = new Map<number, KitOffer[]>();
  if (!articleIds.length || !supplierIds.length) return byArticle;
  for (const { articleId, ...offer } of await source.offersFor(articleIds, supplierIds)) {
    byArticle.set(articleId, [...(byArticle.get(articleId) ?? []), offer]);
  }
  return byArticle;
}

/** Деталі разом із пропозиціями видимих постачальників */
export async function candidatesWithOffers(source: OfferSource, articles: readonly KitArticle[], supplierIds: number[]): Promise<KitCandidate[]> {
  const offers = await offersByArticle(
    source,
    articles.map((a) => a.id),
    supplierIds,
  );
  return articles.map((article) => ({ article, offers: offers.get(article.id) ?? [] }));
}

export interface KitQuery {
  modificationId: number;
  /** Чиї ціни показувати (див. suppliers/scope.ts) */
  supplierIds: number[];
}

export async function loadMaintenanceKit(source: MaintenanceKitSource, query: KitQuery): Promise<MaintenanceKit | null> {
  const fuel = await source.modificationFuel(query.modificationId);
  if (!fuel) return null;
  const specs = kitSpecsFor(fuel);
  const articlesByKey = await candidateArticles(source, specs, query);
  const articleIds = [...new Set([...articlesByKey.values()].flat().map((a) => a.id))];
  const offers = await offersByArticle(source, articleIds, query.supplierIds);
  const candidatesByKey = new Map(
    [...articlesByKey].map(([key, articles]) => [key, articles.map((article) => ({ article, offers: offers.get(article.id) ?? [] }))]),
  );
  return { modificationId: query.modificationId, fuel, items: buildKit(specs, candidatesByKey) };
}
