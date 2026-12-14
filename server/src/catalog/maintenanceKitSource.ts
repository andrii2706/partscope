/** Комплект ТО з бази: застосовність (fitments), каталог і пропозиції постачальників */
import { and, asc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { articles, fitments, offers, partTypes, suppliers, vehicleModifications } from '../db/schema.js';
import type { PartPosition } from '../search/parseQuery.js';
import type { ArticleOffer, FittingArticle, Fuel, KitArticle, MaintenanceKitSource } from './maintenanceKit.js';

/** Олив у прайсах багато — показуємо найдешевші */
const NAME_MATCH_LIMIT = 20;
/** Деталей одного типу для авто більше не показуємо у «Швидкому підборі» */
const TYPE_MATCH_LIMIT = 30;

const kitArticleColumns = {
  id: articles.id,
  brand: articles.brand,
  number: articles.number,
  name: articles.name,
  partTypeName: partTypes.name,
  isOem: articles.isOem,
  partTypeId: articles.partTypeId,
};

const likePattern = (term: string) => `%${term.toLowerCase().replace(/[\\%_]/g, '\\$&')}%`;

const supplierList = (ids: number[]) =>
  sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  );

export class DrizzleMaintenanceKitSource implements MaintenanceKitSource {
  constructor(private readonly db: Db) {}

  async modificationFuel(modificationId: number): Promise<Fuel | null> {
    const [row] = await this.db
      .select({ fuel: vehicleModifications.fuel })
      .from(vehicleModifications)
      .where(eq(vehicleModifications.id, modificationId));
    return row?.fuel ?? null;
  }

  async fittingArticles(modificationId: number, partTypeSlugs: string[]): Promise<FittingArticle[]> {
    return this.db
      .select({ ...kitArticleColumns, partTypeSlug: partTypes.slug })
      .from(fitments)
      .innerJoin(articles, eq(articles.id, fitments.articleId))
      .innerJoin(partTypes, eq(partTypes.id, articles.partTypeId))
      .where(and(eq(fitments.modificationId, modificationId), inArray(partTypes.slug, partTypeSlugs)))
      .orderBy(asc(articles.id));
  }

  /** Деталі типу з застосовністю до авто; сторона й вісь — збіг або деталь без них (підходить на обидві) */
  async fittingArticlesOfType(modificationId: number, partTypeId: number, position: PartPosition): Promise<KitArticle[]> {
    return this.db
      .select(kitArticleColumns)
      .from(fitments)
      .innerJoin(articles, eq(articles.id, fitments.articleId))
      .innerJoin(partTypes, eq(partTypes.id, articles.partTypeId))
      .where(
        and(
          eq(fitments.modificationId, modificationId),
          eq(articles.partTypeId, partTypeId),
          position.side ? or(isNull(articles.side), eq(articles.side, position.side)) : undefined,
          position.axle ? or(isNull(articles.axle), eq(articles.axle, position.axle)) : undefined,
        ),
      )
      .orderBy(asc(articles.id))
      .limit(TYPE_MATCH_LIMIT);
  }

  async articlesByName(terms: readonly string[], supplierIds: number[]): Promise<KitArticle[]> {
    const nameMatches = or(...terms.map((term) => sql`lower(${articles.name}) like ${likePattern(term)}`));
    const minPrice = sql`(select min(o.price_uah) from offers o
      where o.article_id = ${articles.id} and o.quantity > 0 and o.supplier_id in (${supplierList(supplierIds)}))`;
    return this.db
      .select(kitArticleColumns)
      .from(articles)
      .innerJoin(partTypes, eq(partTypes.id, articles.partTypeId))
      .where(and(nameMatches, sql`${minPrice} is not null`))
      .orderBy(sql`${minPrice} asc`, asc(articles.id))
      .limit(NAME_MATCH_LIMIT);
  }

  async offersFor(articleIds: number[], supplierIds: number[]): Promise<ArticleOffer[]> {
    return this.db
      .select({
        articleId: offers.articleId,
        supplierId: offers.supplierId,
        supplier: suppliers.name,
        priceUah: offers.priceUah,
        quantity: offers.quantity,
        deliveryDays: offers.deliveryDays,
      })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(and(inArray(offers.articleId, articleIds), inArray(offers.supplierId, supplierIds), gt(offers.quantity, 0)))
      .orderBy(asc(offers.priceUah));
  }
}
