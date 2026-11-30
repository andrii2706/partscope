/**
 * Фільтри й сортування результатів пошуку. Стан живе в адресі сторінки (f.*, sort), тож посилання з фільтрами
 * можна надіслати чи відкрити в новій вкладці, а «Назад» у браузері повертає попередній стан.
 * Новий пошук (інший запит) починається без фільтрів.
 */
import type { ArticleCard, ResultGroup } from '../types';

export type Origin = 'oem' | 'analog';
export type SortKey = 'relevance' | 'price' | 'price_desc' | 'delivery';

export interface Filters {
  brands: string[];
  origin: Origin | null;
  inStock: boolean;
  /** Не довше N днів доставки */
  maxDays: number | null;
  priceMin: number | null;
  priceMax: number | null;
  /** Лише з підтвердженою сумісністю з обраним авто */
  fitsOnly: boolean;
  /** Типи деталей (коли запит знайшов кілька) */
  types: number[];
}

export const EMPTY_FILTERS: Filters = {
  brands: [],
  origin: null,
  inStock: false,
  maxDays: null,
  priceMin: null,
  priceMax: null,
  fitsOnly: false,
  types: [],
};

export const SORTS: Array<{ value: SortKey; label: string }> = [
  { value: 'relevance', label: 'Спочатку найкращі' },
  { value: 'price', label: 'Дешевші' },
  { value: 'price_desc', label: 'Дорожчі' },
  { value: 'delivery', label: 'Швидша доставка' },
];

export const DELIVERY_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0, label: 'Сьогодні' },
  { value: 1, label: 'До завтра' },
  { value: 3, label: 'До 3 днів' },
  { value: 7, label: 'До тижня' },
];

const num = (v: string | null) => {
  if (v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

export function readFilters(p: URLSearchParams): Filters {
  const origin = p.get('f.origin');
  return {
    brands: p.getAll('f.brand').filter(Boolean),
    origin: origin === 'oem' || origin === 'analog' ? origin : null,
    inStock: p.get('f.stock') === '1',
    maxDays: num(p.get('f.days')),
    priceMin: num(p.get('f.pmin')),
    priceMax: num(p.get('f.pmax')),
    fitsOnly: p.get('f.fit') === '1',
    types: p
      .getAll('f.type')
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0),
  };
}

export function readSort(p: URLSearchParams): SortKey {
  const s = p.get('sort');
  return SORTS.some((x) => x.value === s) ? (s as SortKey) : 'relevance';
}

/** Записати фільтри в параметри (решту параметрів не чіпає) */
export function writeFilters(p: URLSearchParams, f: Filters): URLSearchParams {
  const next = new URLSearchParams(p);
  for (const k of [...next.keys()]) if (k.startsWith('f.')) next.delete(k);
  f.brands.forEach((b) => next.append('f.brand', b));
  if (f.origin) next.set('f.origin', f.origin);
  if (f.inStock) next.set('f.stock', '1');
  if (f.maxDays !== null) next.set('f.days', String(f.maxDays));
  if (f.priceMin !== null) next.set('f.pmin', String(f.priceMin));
  if (f.priceMax !== null) next.set('f.pmax', String(f.priceMax));
  if (f.fitsOnly) next.set('f.fit', '1');
  f.types.forEach((t) => next.append('f.type', String(t)));
  return next;
}

export function activeCount(f: Filters): number {
  return (
    f.brands.length +
    f.types.length +
    Number(!!f.origin) +
    Number(f.inStock) +
    Number(f.maxDays !== null) +
    Number(f.priceMin !== null || f.priceMax !== null) +
    Number(f.fitsOnly)
  );
}

type Dim = keyof Filters;

/** Чи проходить деталь фільтри (окрім виключеного виміру — для підрахунку варіантів у ньому) */
function passes(a: ArticleCard, f: Filters, ...skip: Dim[]): boolean {
  const off = (d: Dim) => skip.includes(d);
  const o = a.bestOffer;
  if (!off('brands') && f.brands.length && !f.brands.includes(a.brand)) return false;
  if (!off('origin') && f.origin && (f.origin === 'oem') !== a.isOem) return false;
  if (!off('inStock') && f.inStock && !(o && o.quantity > 0)) return false;
  if (!off('maxDays') && f.maxDays !== null && !(o && o.deliveryDays <= f.maxDays)) return false;
  if (!off('priceMin') && f.priceMin !== null && !(o && o.priceUah >= f.priceMin)) return false;
  if (!off('priceMax') && f.priceMax !== null && !(o && o.priceUah <= f.priceMax)) return false;
  if (!off('fitsOnly') && f.fitsOnly && a.fits !== true) return false;
  if (!off('types') && f.types.length && !f.types.includes(a.partTypeId)) return false;
  return true;
}

const priceOf = (a: ArticleCard) => a.bestOffer?.priceUah ?? Number.POSITIVE_INFINITY;

function sortItems(items: ArticleCard[], sort: SortKey): ArticleCard[] {
  if (sort === 'relevance') return items;
  const copy = [...items];
  if (sort === 'price') copy.sort((a, b) => priceOf(a) - priceOf(b));
  if (sort === 'price_desc') copy.sort((a, b) => (b.bestOffer?.priceUah ?? -1) - (a.bestOffer?.priceUah ?? -1));
  if (sort === 'delivery') copy.sort((a, b) => (a.bestOffer?.deliveryDays ?? 999) - (b.bestOffer?.deliveryDays ?? 999) || priceOf(a) - priceOf(b));
  return copy;
}

/** Деталі, з яких рахуються фільтри: усе за типом деталі + аналоги до знайдених номерів (самі номери лишаються завжди) */
function pool(groups: ResultGroup[]): ArticleCard[] {
  return groups.flatMap((g) => (g.kind === 'byNumber' ? g.items.flatMap((a) => a.analogs ?? []) : g.items));
}

export function applyFilters(groups: ResultGroup[], f: Filters, sort: SortKey): ResultGroup[] {
  return groups
    .filter((g) => g.kind === 'byNumber' || !f.types.length || (g.partTypeId !== null && f.types.includes(g.partTypeId)))
    .map((g) =>
      g.kind === 'byNumber'
        ? {
            ...g,
            items: g.items.map((a) => ({
              ...a,
              analogs:
                a.analogs &&
                sortItems(
                  a.analogs.filter((x) => passes(x, f)),
                  sort,
                ),
            })),
          }
        : {
            ...g,
            items: sortItems(
              g.items.filter((a) => passes(a, f)),
              sort,
            ),
          },
    );
}

export interface Facets {
  total: number;
  shown: number;
  brands: Array<{ name: string; count: number }>;
  origin: Record<Origin, number>;
  inStock: number;
  delivery: Record<number, number>;
  fits: number;
  /** Є деталі без підтвердженої сумісності (є сенс показувати перемикач) */
  hasFitInfo: boolean;
  price: { min: number; max: number } | null;
  types: Array<{ id: number; name: string; count: number }>;
  sides: boolean;
  axles: boolean;
}

/** Кількість деталей для кожного варіанта фільтра — з урахуванням інших вибраних фільтрів */
export function computeFacets(groups: ResultGroup[], f: Filters): Facets {
  const all = pool(groups);
  const by = (...skip: Dim[]) => all.filter((a) => passes(a, f, ...skip));

  const brandMap = new Map<string, number>();
  for (const a of by('brands')) brandMap.set(a.brand, (brandMap.get(a.brand) ?? 0) + 1);
  // Обрані бренди лишаються в списку навіть з нулем — щоб їх можна було зняти
  for (const b of f.brands) if (!brandMap.has(b)) brandMap.set(b, 0);

  const originItems = by('origin');
  const delivery: Record<number, number> = {};
  const deliveryItems = by('maxDays');
  for (const d of DELIVERY_OPTIONS) delivery[d.value] = deliveryItems.filter((a) => a.bestOffer && a.bestOffer.deliveryDays <= d.value).length;

  const priced = by('priceMin', 'priceMax')
    .map((a) => a.bestOffer?.priceUah)
    .filter((p): p is number => p !== undefined);

  const typeItems = by('types');
  const types = groups
    .filter((g) => g.kind === 'byPartType' && g.partTypeId !== null)
    .map((g) => ({ id: g.partTypeId!, name: g.title, count: typeItems.filter((a) => a.partTypeId === g.partTypeId).length }));

  return {
    total: all.length,
    shown: all.filter((a) => passes(a, f)).length,
    brands: [...brandMap].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    origin: { oem: originItems.filter((a) => a.isOem).length, analog: originItems.filter((a) => !a.isOem).length },
    inStock: by('inStock').filter((a) => a.bestOffer && a.bestOffer.quantity > 0).length,
    delivery,
    fits: by('fitsOnly').filter((a) => a.fits === true).length,
    hasFitInfo: all.some((a) => a.fits !== null),
    price: priced.length ? { min: Math.floor(Math.min(...priced)), max: Math.ceil(Math.max(...priced)) } : null,
    types: types.length > 1 ? types : [],
    // Сторона й вісь — уточнення пошуку за типом деталі; для пошуку за номером не показуємо
    sides: groups.some((g) => g.kind === 'byPartType' && g.items.some((a) => a.side !== null)),
    axles: groups.some((g) => g.kind === 'byPartType' && g.items.some((a) => a.axle !== null)),
  };
}
