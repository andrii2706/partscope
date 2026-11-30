/**
 * Доповнення каталогу з TecDoc: OE-номери й аналоги (крос-номери) та застосовність до авто.
 * Викликається, коли деталь відкривають; результат кешується (за замовчуванням 30 днів).
 */
import { count, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import {
  articleCrosses,
  articles,
  fitments,
  partTypes,
  tecdocEnrichment,
  tecdocLinkages,
  vehicleMakes,
  vehicleModels,
  vehicleModifications,
} from '../db/schema.js';
import { foldText, normalizeNumber } from '../search/normalize.js';
import { isOemBrand } from '../suppliers/catalogBuilder.js';
import { fromTecDocCriteria } from '../variants/extract.js';
import { TecDocError, type LinkageLimit, type TecDocArticle, type TecDocClient, type TecDocVehicle } from './client.js';

export type EnrichStatus = 'ok' | 'not_found' | 'error';

export interface EnrichState {
  status: EnrichStatus | 'skipped';
  fetchedAt: string | null;
  message: string | null;
  oemCount: number;
  linkageCount: number;
  /** Чи змінився каталог (нові аналоги / авто) — клієнту варто перезавантажити деталь */
  changed: boolean;
}

const DAY = 86_400_000;
const brandKey = (b: string) => foldText(b).split(' ')[0] ?? '';
/** Як TecDoc пише марки → як у нашому довіднику */
const MAKE_SYNONYMS: Record<string, string> = { vw: 'volkswagen', mercedes: 'mercedes benz' };

/** Зіставлення авто TecDoc з нашими модифікаціями (евристика: марка, модель, покоління/роки, потужність) */
export interface OurModification {
  id: number;
  make: string;
  makeAliases: string[];
  model: string;
  generation: string | null;
  yearFrom: number;
  yearTo: number | null;
  powerHp: number | null;
  /** Об'єм двигуна, см³ (або з назви модифікації «2.0 TDI …») */
  displacementCc?: number | null;
  name?: string;
}

/** «1.4 TSI», «2.0 TDI (150 к.с.)» → 1.4 / 2.0 */
export function litresOf(text: string | null | undefined): number | null {
  const m = /(?:^|[^\d.,])(\d)[.,](\d)(?![\d])/.exec(` ${text ?? ''}`);
  return m ? Number(`${m[1]}.${m[2]}`) : null;
}

export function matchModifications(vehicle: TecDocVehicle, mods: OurModification[]): number[] {
  const tdMake = foldText(vehicle.make);
  const tdMakeKey = MAKE_SYNONYMS[tdMake.split(' ')[0] ?? ''] ?? tdMake;
  const modelText = ` ${foldText(`${vehicle.model} ${vehicle.description ?? ''}`)} `;
  const hp = vehicle.kw ? Math.round(vehicle.kw * 1.35962) : null;
  const vFrom = vehicle.yearFrom ?? 0;
  const vTo = vehicle.yearTo ?? 9999;
  const candidates = mods.flatMap((m) => {
    const makes = [m.make, ...m.makeAliases].map((x) => foldText(x));
    if (!makes.some((x) => x === tdMakeKey || x === tdMake)) return [];
    // «3 Series» у нас — «3 (F30, F80)» у TecDoc
    const model = foldText(m.model)
      .replace(/\bseries\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!model || !modelText.includes(` ${model} `)) return [];
    if (vFrom > (m.yearTo ?? 9999) || vTo < m.yearFrom) return [];
    const powerKnown = hp != null && m.powerHp != null;
    if (powerKnown && Math.abs(hp - m.powerHp!) > 6) return [];
    // Однакова потужність буває в різних моторів (1.4 TSI і 2.0 TDI — по 150 к.с.): звіряємо об'єм
    const ourLitres = m.displacementCc ? Math.round(m.displacementCc / 100) / 10 : litresOf(m.name);
    const tdLitres = litresOf(vehicle.description);
    if (ourLitres != null && tdLitres != null && Math.abs(ourLitres - tdLitres) > 0.15) return [];
    const gen = m.generation ? (foldText(m.generation).split(' ')[0] ?? '') : '';
    return [{ id: m.id, genFound: !!gen && modelText.includes(` ${gen} `), powerKnown, modelLen: model.length }];
  });
  // Є збіг покоління — беремо лише такі; інакше покладаємось на збіг потужності.
  // Серед кількох моделей («3» і «3 Gran Turismo») лишаємо найточнішу назву.
  const byGen = candidates.some((c) => c.genFound) ? candidates.filter((c) => c.genFound) : candidates.filter((c) => c.powerKnown);
  const longest = Math.max(0, ...byGen.map((c) => c.modelLen));
  return byGen.filter((c) => c.modelLen === longest).map((c) => c.id);
}

export class TecDocService {
  private readonly inflight = new Map<number, Promise<EnrichState>>();
  private lastError: string | null = null;
  private lastOkAt: Date | null = null;
  /** Простий запобіжник від вичерпання квоти: не більше N звернень за хвилину */
  private window: number[] = [];

  constructor(
    private readonly db: Db,
    private readonly client: TecDocClient,
    private readonly opts: { ttlDays?: number; perMinute?: number; onCatalogChanged?: () => void } = {},
  ) {}

  private ttl(status: EnrichStatus): number {
    return status === 'error' ? 3_600_000 : (this.opts.ttlDays ?? 30) * DAY;
  }

  async cached(articleId: number) {
    const [row] = await this.db.select().from(tecdocEnrichment).where(eq(tecdocEnrichment.articleId, articleId));
    return row ?? null;
  }

  isFresh(row: { fetchedAt: Date; status: EnrichStatus } | null): boolean {
    return !!row && Date.now() - row.fetchedAt.getTime() < this.ttl(row.status);
  }

  enrich(articleId: number, opts: { force?: boolean } = {}): Promise<EnrichState> {
    const running = this.inflight.get(articleId);
    if (running) return running;
    const p = this.run(articleId, opts.force ?? false).finally(() => this.inflight.delete(articleId));
    this.inflight.set(articleId, p);
    return p;
  }

  private takeSlot(): boolean {
    const now = Date.now();
    this.window = this.window.filter((t) => now - t < 60_000);
    if (this.window.length >= (this.opts.perMinute ?? 30)) return false;
    this.window.push(now);
    return true;
  }

  private async run(articleId: number, force: boolean): Promise<EnrichState> {
    const [article] = await this.db.select().from(articles).where(eq(articles.id, articleId));
    const none = { fetchedAt: null, oemCount: 0, linkageCount: 0, changed: false };
    if (!article) return { status: 'skipped', message: 'Деталь не знайдено', ...none };
    if (article.isDemo) return { status: 'skipped', message: 'Демо-деталь: вигаданий номер, у TecDoc не шукаємо', ...none };

    const cached = await this.cached(articleId);
    if (!force && cached && this.isFresh(cached)) return { ...view(cached), changed: false };
    if (!this.takeSlot()) {
      return cached
        ? { ...view(cached), changed: false }
        : { status: 'skipped', message: 'Забагато запитів до TecDoc, спробуйте за хвилину', ...none };
    }

    try {
      const result = article.isOem ? await this.fromOe(article) : await this.fromAftermarket(article);
      this.lastOkAt = new Date();
      this.lastError = null;
      const row = await this.save(articleId, result.found ? 'ok' : 'not_found', result.found ? null : 'У TecDoc такого номера не знайдено', result);
      if (result.created) this.opts.onCatalogChanged?.();
      return { ...view(row), changed: result.created > 0 || result.newCrosses > 0 || result.newFitments > 0 || result.linkages > 0 };
    } catch (e) {
      const message = e instanceof TecDocError ? e.message : 'Помилка під час звернення до TecDoc';
      if (!(e instanceof TecDocError)) console.error('TecDoc:', e);
      this.lastError = message;
      const row = await this.save(articleId, 'error', message, { oem: 0, linkages: 0 });
      return { ...view(row), changed: false };
    }
  }

  private async save(articleId: number, status: EnrichStatus, message: string | null, r: { oem: number; linkages: number }) {
    const values = { articleId, status, message, oemCount: r.oem, linkageCount: r.linkages, fetchedAt: new Date() };
    const [row] = await this.db
      .insert(tecdocEnrichment)
      .values(values)
      .onConflictDoUpdate({ target: tecdocEnrichment.articleId, set: values })
      .returning();
    return row!;
  }

  /** Неоригінальна деталь: шукаємо її в TecDoc, беремо OE-номери й авто */
  private async fromAftermarket(article: typeof articles.$inferSelect) {
    const found = (await this.client.findArticles(article.number)).filter(
      (a) => normalizeNumber(a.number) === article.numberNormalized && brandKey(a.brand) === brandKey(article.brand),
    );
    if (!found.length) return { found: false, oem: 0, linkages: 0, created: 0, newCrosses: 0, newFitments: 0 };
    await this.fillVariants(
      article,
      found.flatMap((a) => a.criteria),
    );
    const oe = dedupe(found.flatMap((a) => a.oemNumbers.map((o) => ({ ...o, oem: true }))));
    const crossRes = await this.linkAnalogs(article, oe);
    const ids = [...new Set(found.flatMap((a) => a.linkageTargetIds))].slice(0, 300);
    const vehicles = ids.length ? await this.client.vehicles(ids) : [];
    const limits = new Map(found.flatMap((a) => [...a.linkageLimits]));
    const newFitments = await this.saveVehicles(article.id, vehicles, limits);
    return { found: true, oem: oe.length, linkages: vehicles.length, ...crossRes, newFitments };
  }

  /** Параметри варіанта з критеріїв TecDoc (діаметр, шліци, ABS…), якщо в деталі їх ще немає */
  private async fillVariants(article: typeof articles.$inferSelect, criteria: Array<{ name: string; value: string }>) {
    if (!criteria.length) return;
    const [pt] = await this.db.select({ slug: partTypes.slug }).from(partTypes).where(eq(partTypes.id, article.partTypeId));
    if (!pt) return;
    const found = fromTecDocCriteria(pt.slug, criteria);
    const merged = { ...found, ...(article.attrs ?? {}) };
    if (Object.keys(merged).length === Object.keys(article.attrs ?? {}).length) return;
    await this.db.update(articles).set({ attrs: merged }).where(eq(articles.id, article.id));
    article.attrs = merged;
  }

  /** Оригінальна деталь: які неоригінальні артикули її замінюють */
  private async fromOe(article: typeof articles.$inferSelect) {
    const found: TecDocArticle[] = await this.client.findArticles(article.number, { by: 'oe', linkages: false });
    if (!found.length) return { found: false, oem: 0, linkages: 0, created: 0, newCrosses: 0, newFitments: 0 };
    const analogs = dedupe(found.map((a) => ({ brand: a.brand, number: a.number, oem: false })));
    const crossRes = await this.linkAnalogs(article, analogs);
    return { found: true, oem: analogs.length, linkages: 0, ...crossRes, newFitments: 0 };
  }

  /** Створює відсутні артикули-аналоги (того ж типу й позиції) і крос-зв'язки в обидва боки */
  private async linkAnalogs(article: typeof articles.$inferSelect, list: Array<{ brand: string; number: string; oem: boolean }>) {
    const items = list
      .map((x) => ({ ...x, brand: x.brand.trim().slice(0, 80), nn: normalizeNumber(x.number) }))
      .filter((x) => x.nn.length >= 3 && !(x.nn === article.numberNormalized && brandKey(x.brand) === brandKey(article.brand)))
      .slice(0, 200);
    if (!items.length) return { created: 0, newCrosses: 0 };

    const existing = await this.db
      .select({ id: articles.id, brand: articles.brand, nn: articles.numberNormalized })
      .from(articles)
      .where(inArray(articles.numberNormalized, [...new Set(items.map((i) => i.nn))]));
    const byKey = new Map(existing.map((e) => [`${brandKey(e.brand)}|${e.nn}`, e.id]));

    const missing = items.filter((i) => !byKey.has(`${brandKey(i.brand)}|${i.nn}`));
    let created = 0;
    if (missing.length) {
      const rows = await this.db
        .insert(articles)
        .values(
          missing.map((i) => ({
            brand: i.brand,
            number: i.number.trim().slice(0, 60),
            numberNormalized: i.nn,
            partTypeId: article.partTypeId,
            name: article.name,
            side: article.side,
            axle: article.axle,
            // аналог того самого варіанта: ті самі шліци, розмір, діаметр
            attrs: article.attrs ?? {},
            isOem: i.oem || isOemBrand(i.brand),
            isDemo: false,
          })),
        )
        .onConflictDoNothing()
        .returning({ id: articles.id, brand: articles.brand, nn: articles.numberNormalized });
      created = rows.length;
      for (const r of rows) byKey.set(`${brandKey(r.brand)}|${r.nn}`, r.id);
    }

    const analogIds = [...new Set(items.map((i) => byKey.get(`${brandKey(i.brand)}|${i.nn}`)).filter((x): x is number => !!x && x !== article.id))];
    if (!analogIds.length) return { created, newCrosses: 0 };
    const pairs = analogIds.flatMap((a) => [
      { articleId: article.id, analogId: a, source: 'tecdoc' },
      { articleId: a, analogId: article.id, source: 'tecdoc' },
    ]);
    const inserted = await this.db.insert(articleCrosses).values(pairs).onConflictDoNothing().returning({ a: articleCrosses.articleId });
    return { created, newCrosses: inserted.length };
  }

  private async saveVehicles(articleId: number, vehicles: TecDocVehicle[], limits = new Map<number, LinkageLimit>()): Promise<number> {
    await this.db.delete(tecdocLinkages).where(eq(tecdocLinkages.articleId, articleId));
    if (!vehicles.length) return 0;
    await this.db
      .insert(tecdocLinkages)
      .values(
        vehicles.map((v) => ({
          articleId,
          targetId: v.targetId,
          make: v.make.slice(0, 80),
          model: v.model.slice(0, 160),
          description: v.description?.slice(0, 200) ?? null,
          yearFrom: v.yearFrom,
          yearTo: v.yearTo,
          kw: v.kw,
          prodFrom: limits.get(v.targetId)?.prodFrom ?? null,
          prodTo: limits.get(v.targetId)?.prodTo ?? null,
          note: limits.get(v.targetId)?.note ?? null,
        })),
      )
      .onConflictDoNothing();

    const mods = await this.ourModifications();
    // Модифікація → обмеження за датою (зміни конструкції посеред випуску) з прив'язки TecDoc
    const byMod = new Map<number, LinkageLimit | null>();
    for (const v of vehicles) {
      for (const m of matchModifications(v, mods)) {
        const lim = limits.get(v.targetId) ?? null;
        const prev = byMod.get(m);
        // Кілька прив'язок на одну нашу модифікацію — беремо найширше обмеження
        byMod.set(
          m,
          prev === undefined
            ? lim
            : prev === null || lim === null
              ? null
              : {
                  prodFrom: prev.prodFrom === null || lim.prodFrom === null ? null : Math.min(prev.prodFrom, lim.prodFrom),
                  prodTo: prev.prodTo === null || lim.prodTo === null ? null : Math.max(prev.prodTo, lim.prodTo),
                  note: prev.note ?? lim.note,
                },
        );
      }
    }
    if (!byMod.size) return 0;
    const inserted = await this.db
      .insert(fitments)
      .values(
        [...byMod].map(([modificationId, lim]) => ({
          articleId,
          modificationId,
          source: 'tecdoc',
          prodFrom: lim?.prodFrom ?? null,
          prodTo: lim?.prodTo ?? null,
          note: lim?.note ?? null,
        })),
      )
      .onConflictDoNothing()
      .returning({ m: fitments.modificationId });
    return inserted.length;
  }

  private modsCache: { at: number; rows: OurModification[] } | null = null;
  private async ourModifications(): Promise<OurModification[]> {
    if (this.modsCache && Date.now() - this.modsCache.at < 600_000) return this.modsCache.rows;
    const rows = await this.db
      .select({
        id: vehicleModifications.id,
        make: vehicleMakes.name,
        makeAliases: vehicleMakes.aliases,
        model: vehicleModels.name,
        generation: vehicleModels.generation,
        yearFrom: vehicleModifications.yearFrom,
        yearTo: vehicleModifications.yearTo,
        powerHp: vehicleModifications.powerHp,
        displacementCc: vehicleModifications.displacementCc,
        name: vehicleModifications.name,
      })
      .from(vehicleModifications)
      .innerJoin(vehicleModels, eq(vehicleModels.id, vehicleModifications.modelId))
      .innerJoin(vehicleMakes, eq(vehicleMakes.id, vehicleModels.makeId));
    this.modsCache = { at: Date.now(), rows };
    return rows;
  }

  async status() {
    const [[e], [l]] = await Promise.all([
      this.db.select({ n: count() }).from(tecdocEnrichment).where(eq(tecdocEnrichment.status, 'ok')),
      this.db.select({ n: count() }).from(tecdocLinkages),
    ]);
    let ok: boolean | null = null;
    let message: string;
    try {
      await this.client.ping();
      ok = true;
      this.lastError = null;
      message = 'Підключено: TecDoc відповідає. Аналоги й застосовність підтягуються, коли деталь відкривають.';
    } catch (err) {
      ok = false;
      message = err instanceof TecDocError ? err.message : 'Помилка перевірки TecDoc';
    }
    return { configured: true, ok, message, enrichedArticles: e?.n ?? 0, linkages: l?.n ?? 0, lastOkAt: this.lastOkAt };
  }

  /** Авто з TecDoc для деталі (для показу як є) */
  linkagesOf(articleId: number) {
    return this.db
      .select({
        targetId: tecdocLinkages.targetId,
        make: tecdocLinkages.make,
        model: tecdocLinkages.model,
        description: tecdocLinkages.description,
        yearFrom: tecdocLinkages.yearFrom,
        yearTo: tecdocLinkages.yearTo,
        kw: tecdocLinkages.kw,
        prodFrom: tecdocLinkages.prodFrom,
        prodTo: tecdocLinkages.prodTo,
        note: tecdocLinkages.note,
      })
      .from(tecdocLinkages)
      .where(eq(tecdocLinkages.articleId, articleId))
      .orderBy(tecdocLinkages.make, tecdocLinkages.model, sql`${tecdocLinkages.yearFrom} nulls last`)
      .limit(300);
  }
}

function view(row: typeof tecdocEnrichment.$inferSelect): Omit<EnrichState, 'changed'> {
  return { status: row.status, fetchedAt: row.fetchedAt.toISOString(), message: row.message, oemCount: row.oemCount, linkageCount: row.linkageCount };
}

function dedupe<T extends { brand: string; number: string }>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter((x) => {
    const k = `${brandKey(x.brand)}|${normalizeNumber(x.number)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
