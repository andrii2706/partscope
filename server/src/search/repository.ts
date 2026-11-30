import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { ProdRange } from './production.js';
import type { Db } from '../db/client.js';
import {
  articleCrosses,
  articles,
  categories,
  fitments,
  offers,
  partAliases,
  partTypes,
  searchLogs,
  suppliers,
  vehicleMakes,
  vehicleModels,
  vehicleModifications,
} from '../db/schema.js';
import type { Axle, Side } from './parseQuery.js';
import type { AliasRecord } from './synonymIndex.js';
import type { ArticleRow, OfferSummary, PartTypeInfo, ResolvedVia } from './types.js';
import type { MakeRecord, ModelRecord } from './vehicleIndex.js';

const articleColumns = {
  id: articles.id,
  brand: articles.brand,
  number: articles.number,
  numberNormalized: articles.numberNormalized,
  partTypeId: articles.partTypeId,
  name: articles.name,
  side: articles.side,
  axle: articles.axle,
  isOem: articles.isOem,
  isDemo: articles.isDemo,
  attrs: articles.attrs,
};

export interface FitRange {
  prodFrom: number | null;
  prodTo: number | null;
}

export interface FitInfo extends FitRange {
  note: string | null;
}

/** Застосовність до модифікацій з урахуванням дати випуску */
function fitmentWhere(modificationIds: number[], production?: ProdRange | null): SQL {
  const mods = sql`fi.modification_id in (${sql.join(
    modificationIds.map((id) => sql`${id}`),
    sql`, `,
  )})`;
  if (!production) return mods;
  return sql`${mods} and (fi.prod_from is null or fi.prod_from <= ${production.to}) and (fi.prod_to is null or fi.prod_to >= ${production.from})`;
}

/** Умова на параметр варіанта: точне значення, «будь-яке, крім», або «збіг чи не вказано» */
export interface AttrCondition {
  key: string;
  value?: string;
  notValue?: string;
  /** Також деталі, у яких параметр не вказано (дані постачальника неповні) */
  orMissing?: boolean;
}

export interface ArticleFilter {
  partTypeIds: number[];
  /** Якщо задано — лише артикули з підтвердженою застосовністю до цих модифікацій */
  modificationIds?: number[];
  side?: Side;
  axle?: Axle;
  brand?: string;
  /** Параметри варіанта (ремонтний розмір, шліци, ABS…) */
  attrs?: AttrCondition[];
  /** Можлива дата випуску авто (РРРРММ): відсікає деталі, змінені до/після */
  production?: ProdRange | null;
  /** Чиї ціни враховувати при сортуванні (постачальники СТО або каталогу) */
  supplierIds: number[];
  limit: number;
}

export interface SearchLogEntry {
  query: string;
  queryType: 'number' | 'text' | 'mixed' | 'photo';
  resolvedVia: ResolvedVia;
  resolvedPartTypeId: number | null;
  modificationId: number | null;
  resultCount: number;
  latencyMs: number;
}

/** Усе, що пошуку потрібно від бази. Інтерфейс — щоб тести працювали без БД. */
export interface SearchRepository {
  loadAliases(): Promise<AliasRecord[]>;
  loadPartTypes(): Promise<PartTypeInfo[]>;
  loadBrands(): Promise<string[]>;
  loadVehicles(): Promise<{ makes: MakeRecord[]; models: ModelRecord[] }>;
  modificationIdsForModels(modelIds: number[]): Promise<number[]>;
  findByNumbers(numbers: string[]): Promise<ArticleRow[]>;
  findByNumberFuzzy(number: string, limit: number): Promise<ArticleRow[]>;
  findByPartTypes(filter: ArticleFilter): Promise<ArticleRow[]>;
  /** Які значення параметрів варіантів є серед деталей за фільтром: ключ → значення → кількість */
  variantStats(filter: ArticleFilter): Promise<Map<string, Map<string, number>>>;
  /** Запасний пошук за назвою товару з прайсу: усі слова мають бути в назві */
  findByName(terms: string[], supplierIds: number[], limit: number): Promise<ArticleRow[]>;
  analogsOf(articleIds: number[]): Promise<Map<number, ArticleRow[]>>;
  /** Які з деталей підходять до модифікацій (з урахуванням дати випуску) і з якими обмеженнями */
  fittingSet(articleIds: number[], modificationIds: number[], production?: ProdRange | null): Promise<Map<number, FitInfo>>;
  /** Обмеження за датою випуску серед деталей, що підходять: для питання «Коли випущено авто?» */
  productionStats(filter: ArticleFilter): Promise<FitRange[]>;
  offerSummaries(articleIds: number[], supplierIds: number[]): Promise<Map<number, OfferSummary>>;
  logSearch(entry: SearchLogEntry): Promise<void>;
}

export class DrizzleSearchRepository implements SearchRepository {
  constructor(private readonly db: Db) {}

  async loadAliases(): Promise<AliasRecord[]> {
    const rows = await this.db
      .select({
        partTypeId: partAliases.partTypeId,
        alias: partAliases.alias,
        normalized: partAliases.normalized,
        weight: partAliases.weight,
      })
      .from(partAliases);
    // Технічна назва типу теж є синонімом
    const types = await this.db.select({ id: partTypes.id, name: partTypes.name }).from(partTypes);
    return [...rows, ...types.map((t) => ({ partTypeId: t.id, alias: t.name }))];
  }

  async loadPartTypes(): Promise<PartTypeInfo[]> {
    return this.db
      .select({
        id: partTypes.id,
        slug: partTypes.slug,
        name: partTypes.name,
        categoryName: categories.name,
        hasSide: partTypes.hasSide,
        hasAxle: partTypes.hasAxle,
      })
      .from(partTypes)
      .innerJoin(categories, eq(categories.id, partTypes.categoryId))
      .orderBy(categories.sortOrder, partTypes.name);
  }

  async loadBrands(): Promise<string[]> {
    const rows = await this.db.selectDistinct({ brand: articles.brand }).from(articles);
    return rows.map((r) => r.brand);
  }

  async loadVehicles() {
    const makes = await this.db.select({ id: vehicleMakes.id, name: vehicleMakes.name, aliases: vehicleMakes.aliases }).from(vehicleMakes);
    const models = await this.db
      .select({
        id: vehicleModels.id,
        makeId: vehicleModels.makeId,
        name: vehicleModels.name,
        generation: vehicleModels.generation,
        yearFrom: vehicleModels.yearFrom,
        yearTo: vehicleModels.yearTo,
        aliases: vehicleModels.aliases,
      })
      .from(vehicleModels);
    return { makes, models };
  }

  async modificationIdsForModels(modelIds: number[]): Promise<number[]> {
    if (modelIds.length === 0) return [];
    const rows = await this.db
      .select({ id: vehicleModifications.id })
      .from(vehicleModifications)
      .where(inArray(vehicleModifications.modelId, modelIds));
    return rows.map((r) => r.id);
  }

  async findByNumbers(numbers: string[]): Promise<ArticleRow[]> {
    if (numbers.length === 0) return [];
    return this.db
      .select(articleColumns)
      .from(articles)
      .where(inArray(articles.numberNormalized, numbers))
      .orderBy(sql`${articles.isOem} desc`, articles.brand);
  }

  async findByNumberFuzzy(number: string, limit: number): Promise<ArticleRow[]> {
    // Префікс («8K0407» без суфікса) або схожість pg_trgm (переставлені/пропущені символи)
    return this.db
      .select(articleColumns)
      .from(articles)
      .where(sql`(${articles.numberNormalized} like ${number + '%'} or similarity(${articles.numberNormalized}, ${number}) > 0.45)`)
      .orderBy(sql`similarity(${articles.numberNormalized}, ${number}) desc`)
      .limit(limit);
  }

  private conditions(f: ArticleFilter): SQL[] {
    const conds: SQL[] = [inArray(articles.partTypeId, f.partTypeIds)];
    for (const c of f.attrs ?? []) {
      const v = sql`${articles.attrs} ->> ${c.key}`;
      const cond = c.value !== undefined ? sql`${v} = ${c.value}` : c.notValue !== undefined ? sql`${v} <> ${c.notValue}` : sql`${v} is not null`;
      conds.push(c.orMissing ? sql`(${cond} or ${v} is null)` : cond);
    }
    // Деталь без сторони (напр. комплект колодок) підходить для будь-якої сторони
    if (f.side) conds.push(sql`(${articles.side} is null or ${articles.side} = ${f.side})`);
    if (f.axle) conds.push(sql`(${articles.axle} is null or ${articles.axle} = ${f.axle})`);
    if (f.brand) conds.push(sql`lower(${articles.brand}) = lower(${f.brand})`);
    if (f.modificationIds && f.modificationIds.length > 0) {
      conds.push(sql`exists (select 1 from fitments fi where fi.article_id = "articles"."id" and ${fitmentWhere(f.modificationIds, f.production)})`);
    }
    return conds;
  }

  async productionStats(f: ArticleFilter): Promise<FitRange[]> {
    if (f.partTypeIds.length === 0 || !f.modificationIds?.length) return [];
    const rows = await this.db.execute(
      sql`select distinct fi.prod_from as "prodFrom", fi.prod_to as "prodTo" from fitments fi
          where fi.article_id in (select ${articles.id} from ${articles} where ${and(...this.conditions(f))})
            and ${fitmentWhere(f.modificationIds, f.production)}`,
    );
    return (rows.rows as Array<{ prodFrom: number | null; prodTo: number | null }>).map((r) => ({
      prodFrom: r.prodFrom === null ? null : Number(r.prodFrom),
      prodTo: r.prodTo === null ? null : Number(r.prodTo),
    }));
  }

  async variantStats(f: ArticleFilter): Promise<Map<string, Map<string, number>>> {
    const out = new Map<string, Map<string, number>>();
    if (f.partTypeIds.length === 0) return out;
    const rows = await this.db
      .select({ key: sql<string>`kv.key`, value: sql<string>`kv.value`, n: sql<number>`count(*)::int` })
      .from(articles)
      .innerJoin(sql`lateral jsonb_each_text(${articles.attrs}) as kv`, sql`true`)
      .where(and(...this.conditions(f)))
      .groupBy(sql`kv.key`, sql`kv.value`);
    for (const r of rows) {
      const m = out.get(r.key) ?? new Map<string, number>();
      m.set(r.value, Number(r.n));
      out.set(r.key, m);
    }
    return out;
  }

  async findByPartTypes(f: ArticleFilter): Promise<ArticleRow[]> {
    if (f.partTypeIds.length === 0) return [];
    const conds = this.conditions(f);
    // Спершу те, що є в наявності й дешевше — так працює прилавок
    // Явні імена таблиць: Drizzle не кваліфікує колонки в запитах без JOIN,
    // і «id» у підзапиті інакше означав би offers.id
    const supplierFilter = f.supplierIds.length
      ? sql`and o.supplier_id in (${sql.join(
          f.supplierIds.map((id) => sql`${id}`),
          sql`, `,
        )})`
      : sql`and false`;
    const minPrice = sql`(select min(o.price_uah) from offers o where o.article_id = "articles"."id" and o.quantity > 0 ${supplierFilter})`;
    return this.db
      .select(articleColumns)
      .from(articles)
      .where(and(...conds))
      .orderBy(sql`${minPrice} asc nulls last`, articles.id)
      .limit(f.limit);
  }

  async findByName(terms: string[], supplierIds: number[], limit: number): Promise<ArticleRow[]> {
    if (terms.length === 0) return [];
    // Слово з цифрами («5w30») порівнюємо з назвою без розділювачів («5W-30»), решту — як підрядок
    const conds = terms.map((t) =>
      /\d/.test(t)
        ? sql`regexp_replace(lower(${articles.name}), '[^[:alnum:]]', '', 'g') like ${'%' + t.replace(/[%_\\]/g, '') + '%'}`
        : sql`lower(${articles.name}) like ${'%' + t.replace(/[%_\\]/g, '') + '%'}`,
    );
    const supplierFilter = supplierIds.length
      ? sql`and o.supplier_id in (${sql.join(
          supplierIds.map((id) => sql`${id}`),
          sql`, `,
        )})`
      : sql`and false`;
    const minPrice = sql`(select min(o.price_uah) from offers o where o.article_id = "articles"."id" and o.quantity > 0 ${supplierFilter})`;
    return this.db
      .select(articleColumns)
      .from(articles)
      .where(and(...conds))
      .orderBy(sql`${minPrice} asc nulls last`, articles.id)
      .limit(limit);
  }

  async analogsOf(articleIds: number[]): Promise<Map<number, ArticleRow[]>> {
    const map = new Map<number, ArticleRow[]>();
    if (articleIds.length === 0) return map;
    const rows = await this.db
      .select({ sourceId: articleCrosses.articleId, ...articleColumns })
      .from(articleCrosses)
      .innerJoin(articles, eq(articles.id, articleCrosses.analogId))
      .where(inArray(articleCrosses.articleId, articleIds))
      .orderBy(sql`${articles.isOem} desc`, articles.brand);
    for (const { sourceId, ...row } of rows) {
      const list = map.get(sourceId) ?? [];
      list.push(row);
      map.set(sourceId, list);
    }
    return map;
  }

  async fittingSet(articleIds: number[], modificationIds: number[], production?: ProdRange | null): Promise<Map<number, FitInfo>> {
    const out = new Map<number, FitInfo>();
    if (articleIds.length === 0 || modificationIds.length === 0) return out;
    const rows = await this.db
      .select({ id: fitments.articleId, prodFrom: fitments.prodFrom, prodTo: fitments.prodTo, note: fitments.note })
      .from(fitments)
      .where(
        and(
          inArray(fitments.articleId, articleIds),
          inArray(fitments.modificationId, modificationIds),
          production
            ? sql`(${fitments.prodFrom} is null or ${fitments.prodFrom} <= ${production.to}) and (${fitments.prodTo} is null or ${fitments.prodTo} >= ${production.from})`
            : undefined,
        ),
      );
    for (const r of rows) {
      const prev = out.get(r.id);
      // Кілька модифікацій — беремо найширше обмеження
      out.set(
        r.id,
        prev
          ? {
              prodFrom: prev.prodFrom === null || r.prodFrom === null ? null : Math.min(prev.prodFrom, r.prodFrom),
              prodTo: prev.prodTo === null || r.prodTo === null ? null : Math.max(prev.prodTo, r.prodTo),
              note: prev.note ?? r.note,
            }
          : { prodFrom: r.prodFrom, prodTo: r.prodTo, note: r.note },
      );
    }
    return out;
  }

  async offerSummaries(articleIds: number[], supplierIds: number[]): Promise<Map<number, OfferSummary>> {
    const map = new Map<number, OfferSummary>();
    if (articleIds.length === 0 || supplierIds.length === 0) return map;
    const rows = await this.db
      .select({
        articleId: offers.articleId,
        supplier: suppliers.name,
        priceUah: offers.priceUah,
        quantity: offers.quantity,
        deliveryDays: offers.deliveryDays,
      })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(and(inArray(offers.articleId, articleIds), inArray(offers.supplierId, supplierIds), sql`${offers.quantity} > 0`))
      .orderBy(offers.priceUah);
    for (const r of rows) {
      const prev = map.get(r.articleId);
      if (!prev) {
        map.set(r.articleId, {
          priceUah: r.priceUah,
          quantity: r.quantity,
          deliveryDays: r.deliveryDays,
          supplier: r.supplier,
          offersCount: 1,
        });
      } else {
        prev.offersCount += 1;
      }
    }
    return map;
  }

  async logSearch(entry: SearchLogEntry): Promise<void> {
    await this.db.insert(searchLogs).values(entry);
  }
}
