import { getPricing, pricingSchema, setPricing } from '../billing/pricing.js';
import { timingSafeEqual } from 'node:crypto';
import { and, asc, desc, eq, gte, ilike, inArray, or, sql } from 'drizzle-orm';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { clearDemoData, demoStats } from '../maintenance/demoData.js';
import { partAliases, partTypes, payments, searchLogs } from '../db/schema.js';
import { normalizeText } from '../search/normalize.js';
import type { TecDocService } from '../tecdoc/enrich.js';
import type { SearchService } from '../search/searchService.js';
import { HttpError, parse } from './util.js';

export function requireAdmin(token: string) {
  const expected = Buffer.from(token);
  return (req: Request, _res: Response, next: NextFunction) => {
    const given = Buffer.from(String(req.header('x-admin-token') ?? ''));
    if (!token || given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new HttpError(401, 'Потрібен токен адміністратора');
    }
    next();
  };
}

const aliasKinds = ['technical', 'folk', 'sto', 'ru', 'en', 'pl', 'de', 'typo'] as const;

/**
 * Адмінка словника. Цикл навчання: промахи пошуку та запити, які розібрав Claude →
 * адміністратор підтверджує тип → запит стає синонімом → наступного разу працює без Claude.
 */
export function adminRoutes(db: Db, service: SearchService, adminToken: string, tecdoc: TecDocService | null = null): Router {
  const r = Router();
  r.use(requireAdmin(adminToken));

  /** Тарифи: безкоштовні пошуки, пакети, підписка */
  r.get('/pricing', async (_req, res) => {
    res.json(await getPricing(db));
  });
  r.put('/pricing', async (req, res) => {
    const parsed = pricingSchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'Перевірте тарифи: ' + parsed.error.issues.map((i) => i.path.join('.')).join(', '));
    const ids = parsed.data.packs.map((p) => p.id);
    if (new Set(ids).size !== ids.length) throw new HttpError(400, 'Ідентифікатори пакетів мають бути різні');
    res.json(await setPricing(db, parsed.data));
  });

  /** Останні оплати (усі кабінети) */
  r.get('/payments', async (_req, res) => {
    const rows = await db
      .select({
        id: payments.id,
        createdAt: payments.createdAt,
        paidAt: payments.paidAt,
        title: payments.title,
        amountUah: payments.amountUah,
        status: payments.status,
        provider: payments.provider,
        ownerType: payments.ownerType,
        ownerId: payments.ownerId,
        owner: sql<string>`case when ${payments.ownerType} = 'station' then (select name from stations where id = ${payments.ownerId}) else (select email from users where id = ${payments.ownerId}) end`,
      })
      .from(payments)
      .orderBy(desc(payments.id))
      .limit(100);
    res.json(rows);
  });

  /** Стан підключення TecDoc */
  r.get('/tecdoc', async (_req, res) => {
    if (!tecdoc) {
      return res.json({ configured: false, ok: null, message: 'TecDoc не підключено', enrichedArticles: 0, linkages: 0 });
    }
    res.json(await tecdoc.status());
  });

  /** Демо-дані: скільки їх і видалення однією дією */
  r.get('/demo', async (_req, res) => {
    res.json(await demoStats(db));
  });

  r.post('/demo/clear', async (req, res) => {
    // Захист від випадкового натискання: треба надіслати слово-підтвердження
    if (req.body?.confirm !== 'ВИДАЛИТИ') throw new HttpError(400, 'Підтвердіть видалення словом ВИДАЛИТИ');
    const removed = await clearDemoData(db);
    await service.reload();
    res.json({ removed, now: await demoStats(db) });
  });

  r.get('/stats', async (_req, res) => {
    const since = sql`now() - interval '7 days'`;
    const [rows] = await db
      .select({
        total: sql<number>`count(*)::int`,
        byNumber: sql<number>`count(*) filter (where ${searchLogs.resolvedVia} = 'number')::int`,
        byDictionary: sql<number>`count(*) filter (where ${searchLogs.resolvedVia} = 'dictionary')::int`,
        byLlm: sql<number>`count(*) filter (where ${searchLogs.resolvedVia} = 'llm')::int`,
        misses: sql<number>`count(*) filter (where ${searchLogs.resultCount} = 0)::int`,
        avgLatencyMs: sql<number>`coalesce(avg(${searchLogs.latencyMs}), 0)::int`,
      })
      .from(searchLogs)
      .where(gte(searchLogs.createdAt, since));
    const [aliases] = await db.select({ n: sql<number>`count(*)::int` }).from(partAliases);
    res.json({ last7days: rows, aliasCount: aliases?.n ?? 0, llmEnabled: service.llmEnabled });
  });

  /** Запити, які варто розібрати: без результату або розпізнані лише через Claude */
  r.get('/misses', async (req, res) => {
    const { filter } = parse(z.object({ filter: z.enum(['open', 'all']).default('open') }), req.query);
    const conds = [inArray(searchLogs.queryType, ['text', 'mixed']), or(eq(searchLogs.resolvedVia, 'none'), eq(searchLogs.resolvedVia, 'llm'))];
    if (filter === 'open') conds.push(eq(searchLogs.reviewed, false));
    const rows = await db
      .select({
        query: searchLogs.query,
        resolvedVia: sql<string>`(array_agg(${searchLogs.resolvedVia} order by ${searchLogs.createdAt} desc))[1]`,
        partTypeId: sql<number | null>`(array_agg(${searchLogs.resolvedPartTypeId} order by ${searchLogs.createdAt} desc))[1]`,
        count: sql<number>`count(*)::int`,
        lastAt: sql<string>`max(${searchLogs.createdAt})`,
      })
      .from(searchLogs)
      .where(and(...conds))
      .groupBy(searchLogs.query)
      .orderBy(desc(sql`count(*)`), desc(sql`max(${searchLogs.createdAt})`))
      .limit(200);
    res.json(rows.map((r) => ({ ...r, partTypeName: r.partTypeId ? service.partTypeName(r.partTypeId) : null })));
  });

  /** Підтвердити: запит → синонім типу деталі */
  r.post('/misses/resolve', async (req, res) => {
    const body = parse(
      z.object({
        query: z.string().trim().min(1).max(200),
        partTypeId: z.number().int().positive(),
        alias: z.string().trim().min(2).max(120).optional(),
        kind: z.enum(aliasKinds).default('folk'),
      }),
      req.body,
    );
    const alias = body.alias ?? body.query;
    const normalized = normalizeText(alias);
    if (!normalized) throw new HttpError(400, 'Синонім порожній після нормалізації');
    await db
      .insert(partAliases)
      .values({ partTypeId: body.partTypeId, alias, normalized, kind: body.kind, source: 'search-log' })
      .onConflictDoNothing();
    await db.update(searchLogs).set({ reviewed: true }).where(eq(searchLogs.query, body.query));
    await service.reload();
    res.json({ ok: true, normalized });
  });

  r.post('/misses/dismiss', async (req, res) => {
    const { query } = parse(z.object({ query: z.string().trim().min(1).max(200) }), req.body);
    await db.update(searchLogs).set({ reviewed: true }).where(eq(searchLogs.query, query));
    res.json({ ok: true });
  });

  r.get('/aliases', async (req, res) => {
    const { partTypeId, q } = parse(
      z.object({ partTypeId: z.coerce.number().int().positive().optional(), q: z.string().trim().max(100).optional() }),
      req.query,
    );
    const conds = [];
    if (partTypeId) conds.push(eq(partAliases.partTypeId, partTypeId));
    if (q) conds.push(or(ilike(partAliases.alias, `%${q}%`), ilike(partTypes.name, `%${q}%`)));
    const rows = await db
      .select({
        id: partAliases.id,
        partTypeId: partAliases.partTypeId,
        partTypeName: partTypes.name,
        alias: partAliases.alias,
        normalized: partAliases.normalized,
        kind: partAliases.kind,
        source: partAliases.source,
      })
      .from(partAliases)
      .innerJoin(partTypes, eq(partTypes.id, partAliases.partTypeId))
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(asc(partTypes.name), asc(partAliases.alias))
      .limit(500);
    res.json(rows);
  });

  r.post('/aliases', async (req, res) => {
    const body = parse(
      z.object({
        partTypeId: z.number().int().positive(),
        alias: z.string().trim().min(2).max(120),
        kind: z.enum(aliasKinds).default('folk'),
      }),
      req.body,
    );
    const normalized = normalizeText(body.alias);
    if (!normalized) throw new HttpError(400, 'Синонім порожній після нормалізації');
    const [row] = await db
      .insert(partAliases)
      .values({ ...body, normalized, source: 'admin' })
      .onConflictDoNothing()
      .returning();
    if (!row) throw new HttpError(409, 'Такий синонім уже є для цього типу');
    await service.reload();
    res.status(201).json(row);
  });

  r.delete('/aliases/:id', async (req, res) => {
    const { id } = parse(z.object({ id: z.coerce.number().int().positive() }), req.params);
    const deleted = await db.delete(partAliases).where(eq(partAliases.id, id)).returning({ id: partAliases.id });
    if (deleted.length === 0) throw new HttpError(404, 'Синонім не знайдено');
    await service.reload();
    res.json({ ok: true });
  });

  return r;
}
