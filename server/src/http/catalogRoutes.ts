import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import {
  articleCrosses,
  articles,
  categories,
  fitments,
  offers,
  partAliases,
  partTypes,
  suppliers,
  vehicleMakes,
  vehicleModels,
  vehicleModifications,
} from '../db/schema.js';
import { buildSearchUrl, STORE_PRESETS, storeHost } from '../suppliers/stores.js';
import { offerOrigin, visibleSupplierIds } from '../suppliers/scope.js';
import { stockOfArticle } from '../stock/stockQueries.js';
import { matchVin } from '../vin/vinService.js';
import type { TecDocService } from '../tecdoc/enrich.js';
import type { SupplierApiService } from '../suppliers/api/service.js';
import { describeVariants } from '../variants/extract.js';
import { HttpError, parse } from './util.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });

export function catalogRoutes(db: Db, opts: { vinRemote: boolean; tecdoc?: TecDocService | null; supplierApi?: SupplierApiService | null }): Router {
  const tecdoc = opts.tecdoc ?? null;
  const r = Router();

  // ---------- Авто ----------
  /** Марки з назвами для пошуку (аліаси) і кількістю поколінь моделей — для вибору авто */
  r.get('/vehicles/makes', async (_req, res) => {
    const [makes, counts] = await Promise.all([
      db
        .select({ id: vehicleMakes.id, name: vehicleMakes.name, country: vehicleMakes.country, aliases: vehicleMakes.aliases })
        .from(vehicleMakes)
        .orderBy(asc(vehicleMakes.name)),
      db
        .select({ makeId: vehicleModels.makeId, n: sql<number>`count(*)::int` })
        .from(vehicleModels)
        .groupBy(vehicleModels.makeId),
    ]);
    const byMake = new Map(counts.map((c) => [c.makeId, c.n]));
    res.json(makes.map((m) => ({ ...m, modelCount: byMake.get(m.id) ?? 0 })));
  });

  const modelColumns = {
    id: vehicleModels.id,
    makeId: vehicleModels.makeId,
    name: vehicleModels.name,
    generation: vehicleModels.generation,
    yearFrom: vehicleModels.yearFrom,
    yearTo: vehicleModels.yearTo,
    aliases: vehicleModels.aliases,
  };
  // Аліас з «@» (лише разом з маркою) — службова позначка пошуку, у списку не потрібна
  const cleanModel = <T extends { aliases: string[] }>(m: T): T => ({ ...m, aliases: m.aliases.map((a) => a.replace(/^@/, '')) });

  r.get('/vehicles/models', async (req, res) => {
    const { makeId } = parse(z.object({ makeId: z.coerce.number().int().positive() }), req.query);
    const rows = await db
      .select(modelColumns)
      .from(vehicleModels)
      .where(eq(vehicleModels.makeId, makeId))
      .orderBy(asc(vehicleModels.name), asc(vehicleModels.yearFrom));
    res.json(rows.map(cleanModel));
  });

  r.get('/vehicles/models/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const [row] = await db.select(modelColumns).from(vehicleModels).where(eq(vehicleModels.id, id));
    if (!row) throw new HttpError(404, 'Модель не знайдено');
    res.json(cleanModel(row));
  });

  r.get('/vehicles/modifications', async (req, res) => {
    const { modelId } = parse(z.object({ modelId: z.coerce.number().int().positive() }), req.query);
    res.json(
      await db
        .select()
        .from(vehicleModifications)
        .where(eq(vehicleModifications.modelId, modelId))
        .orderBy(asc(vehicleModifications.fuel), asc(vehicleModifications.powerHp)),
    );
  });

  /** Повна назва модифікації для «чіпа» обраного авто */
  r.get('/vehicles/modifications/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const [row] = await db
      .select({
        id: vehicleModifications.id,
        name: vehicleModifications.name,
        modelId: vehicleModels.id,
        model: vehicleModels.name,
        generation: vehicleModels.generation,
        make: vehicleMakes.name,
        yearFrom: vehicleModifications.yearFrom,
        yearTo: vehicleModifications.yearTo,
      })
      .from(vehicleModifications)
      .innerJoin(vehicleModels, eq(vehicleModels.id, vehicleModifications.modelId))
      .innerJoin(vehicleMakes, eq(vehicleMakes.id, vehicleModels.makeId))
      .where(eq(vehicleModifications.id, id));
    if (!row) throw new HttpError(404, 'Модифікацію не знайдено');
    res.json({
      ...row,
      label: [row.make, row.model, row.generation, row.name].filter(Boolean).join(' '),
    });
  });

  r.post('/vehicles/vin', async (req, res) => {
    const { vin } = parse(z.object({ vin: z.string().trim().min(1).max(40) }), req.body);
    res.json(await matchVin(db, vin, opts.vinRemote));
  });

  // ---------- Каталог ----------
  r.get('/part-types', async (_req, res) => {
    const rows = await db
      .select({
        id: partTypes.id,
        name: partTypes.name,
        categoryId: categories.id,
        categoryName: categories.name,
        aliasCount: sql<number>`(select count(*)::int from part_aliases pa where pa.part_type_id = "part_types"."id")`,
      })
      .from(partTypes)
      .innerJoin(categories, eq(categories.id, partTypes.categoryId))
      .orderBy(asc(categories.sortOrder), asc(partTypes.name));
    res.json(rows);
  });

  r.get('/articles/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const [article] = await db
      .select({
        id: articles.id,
        brand: articles.brand,
        number: articles.number,
        name: articles.name,
        side: articles.side,
        axle: articles.axle,
        isOem: articles.isOem,
        isDemo: articles.isDemo,
        specs: articles.specs,
        attrs: articles.attrs,
        partTypeId: articles.partTypeId,
        partTypeSlug: partTypes.slug,
        partTypeName: partTypes.name,
      })
      .from(articles)
      .innerJoin(partTypes, eq(partTypes.id, articles.partTypeId))
      .where(eq(articles.id, id));
    if (!article) throw new HttpError(404, 'Артикул не знайдено');
    const supplierIds = await visibleSupplierIds(db, req.auth?.stationId);
    // Свіжі ціни з API постачальників (якщо такі підключені); довго не чекаємо
    if (opts.supplierApi && !article.isDemo) await opts.supplierApi.refresh({ number: article.number, brand: article.brand }, supplierIds);

    const [analogs, fits, articleOffers] = await Promise.all([
      db
        .select({ id: articles.id, brand: articles.brand, number: articles.number, isOem: articles.isOem })
        .from(articleCrosses)
        .innerJoin(articles, eq(articles.id, articleCrosses.analogId))
        .where(eq(articleCrosses.articleId, id))
        .orderBy(sql`${articles.isOem} desc`, asc(articles.brand)),
      db
        .select({
          modificationId: vehicleModifications.id,
          make: vehicleMakes.name,
          model: vehicleModels.name,
          generation: vehicleModels.generation,
          modification: vehicleModifications.name,
          yearFrom: vehicleModifications.yearFrom,
          yearTo: vehicleModifications.yearTo,
          source: fitments.source,
          prodFrom: fitments.prodFrom,
          prodTo: fitments.prodTo,
          note: fitments.note,
        })
        .from(fitments)
        .innerJoin(vehicleModifications, eq(vehicleModifications.id, fitments.modificationId))
        .innerJoin(vehicleModels, eq(vehicleModels.id, vehicleModifications.modelId))
        .innerJoin(vehicleMakes, eq(vehicleMakes.id, vehicleModels.makeId))
        .where(eq(fitments.articleId, id))
        .orderBy(asc(vehicleMakes.name), asc(vehicleModels.name), asc(vehicleModifications.name)),
      supplierIds.length
        ? db
            .select({
              supplierId: offers.supplierId,
              supplier: suppliers.name,
              supplierKind: suppliers.kind,
              supplierConnector: suppliers.connector,
              supplierStationId: suppliers.stationId,
              priceUah: offers.priceUah,
              quantity: offers.quantity,
              deliveryDays: offers.deliveryDays,
              updatedAt: offers.updatedAt,
            })
            .from(offers)
            .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
            .where(and(eq(offers.articleId, id), inArray(offers.supplierId, supplierIds)))
            .orderBy(asc(offers.priceUah))
        : Promise.resolve([]),
    ]);

    // «Знайти на Exist.ua / DOK.ua …» — магазини з шаблоном пошуку серед видимих постачальників
    const storeRows = supplierIds.length
      ? await db
          .select({ id: suppliers.id, name: suppliers.name, website: suppliers.website, searchUrl: suppliers.searchUrl })
          .from(suppliers)
          .where(and(inArray(suppliers.id, supplierIds), isNotNull(suppliers.searchUrl)))
          .orderBy(asc(suppliers.name))
      : [];
    const seen = new Set<string>();
    const storeLinks = storeRows.flatMap((r) => {
      const url = buildSearchUrl(r.searchUrl!, { number: article.number, brand: article.brand });
      const key = storeHost(r.website) ?? r.name.toLowerCase();
      if (!url || seen.has(key)) return [];
      seen.add(key);
      return [{ supplierId: r.id, name: r.name, url }];
    });

    // TecDoc: що вже підтягнуто і чи варто оновити (клієнт тоді викличе POST …/tecdoc)
    let tecdocInfo: unknown = { enabled: false };
    if (tecdoc && !article.isDemo) {
      const [cached, linkages] = await Promise.all([tecdoc.cached(id), tecdoc.linkagesOf(id)]);
      tecdocInfo = {
        enabled: true,
        status: cached?.status ?? null,
        message: cached?.message ?? null,
        fetchedAt: cached?.fetchedAt ?? null,
        stale: !tecdoc.isFresh(cached),
        linkages,
      };
    }

    // Параметри варіанта (шліци, ремонтний розмір…) — ті самі, що й в асистенті пошуку
    const variants = describeVariants(article.partTypeSlug, article.attrs);
    const viewer = req.auth?.stationId ?? null;
    const offersWithOrigin = articleOffers.map(({ supplierConnector, supplierStationId, ...o }) => ({
      ...o,
      origin: offerOrigin({ kind: o.supplierKind, connector: supplierConnector, stationId: supplierStationId }, viewer),
    }));
    // Постачальнику — скільки цієї деталі в нього на складі
    const myStock = req.auth?.stationKind === 'shop' && viewer ? await stockOfArticle(db, viewer, id) : null;
    res.json({ ...article, variants, analogs, fitments: fits, offers: offersWithOrigin, myStock, storeLinks, tecdoc: tecdocInfo });
  });

  /** Підтягнути з TecDoc аналоги й застосовність (кешується; без ключа — 404) */
  r.post('/articles/:id/tecdoc', async (req, res) => {
    const { id } = parse(idParam, req.params);
    if (!tecdoc) throw new HttpError(404, 'TecDoc не підключено');
    res.json(await tecdoc.enrich(id));
  });

  /** Кошик: актуальні ціни постачальників для обраних позицій */
  r.post('/cart/quote', async (req, res) => {
    const { articleIds } = parse(z.object({ articleIds: z.array(z.number().int().positive()).max(200) }), req.body);
    if (articleIds.length === 0) return res.json({ items: [] });
    const supplierIds = await visibleSupplierIds(db, req.auth?.stationId);
    const items = await db
      .select({
        id: articles.id,
        brand: articles.brand,
        number: articles.number,
        name: articles.name,
        isOem: articles.isOem,
        isDemo: articles.isDemo,
        partTypeName: partTypes.name,
      })
      .from(articles)
      .innerJoin(partTypes, eq(partTypes.id, articles.partTypeId))
      .where(inArray(articles.id, articleIds));
    const offerRows = supplierIds.length
      ? await db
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
          .where(and(inArray(offers.articleId, articleIds), inArray(offers.supplierId, supplierIds)))
          .orderBy(asc(offers.priceUah))
      : [];
    res.json({
      items: items.map((a) => ({ ...a, offers: offerRows.filter((o) => o.articleId === a.id) })),
    });
  });

  /** Приклади запитів для порожнього екрана: народні назви + реальні номери з бази */
  r.get('/examples', async (_req, res) => {
    const pickOne = async (slug: string, oem: boolean, brand?: string) => {
      const [row] = await db
        .select({ number: articles.number, brand: articles.brand })
        .from(articles)
        .innerJoin(partTypes, eq(partTypes.id, articles.partTypeId))
        .where(sql`${partTypes.slug} = ${slug} and ${articles.isOem} = ${oem}${brand ? sql` and ${articles.brand} = ${brand}` : sql``}`)
        .orderBy(articles.id)
        .limit(1);
      return row ? (oem ? row.number : `${row.brand} ${row.number}`) : null;
    };
    const pick = (
      await Promise.all([
        pickOne('brake-pads', true, 'VAG'),
        pickOne('oil-filter', false, 'Mann-Filter'),
        pickOne('control-arm', true, 'BMW'),
        pickOne('brake-pads', true, 'Toyota'),
        pickOne('stabilizer-link', true, 'Hyundai/Kia'),
      ])
    ).filter((x): x is string => !!x);
    res.json({
      folk: [
        'граната',
        'бендікс',
        'сайленти передніх важелів',
        'пильник шруса',
        'колодки на гольф 7',
        'стійка стабілізатора передня ліва',
        'граната на ланос',
        'амортизатори камрі 50',
        'ремінь грм логан',
        'дворники',
        'кишка інтеркулера',
      ],
      numbers: pick,
    });
  });

  /** Шаблони магазинів (Exist.ua, DOK.ua) для форми підключення постачальника */
  r.get('/stores/presets', (_req, res) => {
    res.json(STORE_PRESETS);
  });

  return r;
}
