import { asc, eq, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { offers, suppliers } from '../db/schema.js';
import { encryptJson } from '../lib/crypto.js';
import { assertPublicUrl, downloadFeed, FEED_FORMATS, guessMapping, parseFeed, syncSupplier, toFeedLines, type FeedAuth } from '../suppliers/feed.js';
import { apiConfigSchema, apiPreviewSchema, checkConnector, previewApi, searchUrlSchema } from './stationRoutes.js';
import { decryptJson } from '../lib/crypto.js';
import { HttpError, parse } from './util.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });

const authSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }),
  z.object({ type: z.literal('bearer'), token: z.string().min(1).max(2000) }),
  z.object({ type: z.literal('header'), headerName: z.string().min(1).max(100), token: z.string().min(1).max(2000) }),
  z.object({ type: z.literal('basic'), username: z.string().min(1).max(200), password: z.string().min(1).max(500) }),
]);

const schema = z
  .object({
    name: z.string().trim().min(2).max(120),
    city: z.string().trim().max(80).nullable().optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    website: z.string().trim().max(200).nullable().optional(),
    description: z.string().trim().max(500).nullable().optional(),
    connector: z.enum(['feed', 'link', 'api']).default('feed'),
    apiConfig: apiConfigSchema.nullable().optional(),
    feedUrl: z
      .string()
      .trim()
      .max(2000)
      .nullable()
      .optional()
      .transform((v) => v || null)
      .refine((v) => !v || URL.canParse(v), 'некоректне посилання'),
    searchUrl: searchUrlSchema,
    feedFormat: z.enum(FEED_FORMATS).default('csv'),
    feedMapping: z.record(z.string(), z.string()).default({}),
    auth: authSchema.optional(),
    defaultDeliveryDays: z.number().int().min(0).max(60).default(1),
    syncEveryHours: z.number().int().min(1).max(168).default(6),
  })
  .superRefine(checkConnector);

/** Список постачальників платформи («ті, що ми пропонуємо» СТО) */
export function adminSupplierRoutes(db: Db): Router {
  const r = Router();

  r.get('/suppliers', async (_req, res) => {
    const rows = await db
      .select({
        s: suppliers,
        offerCount: sql<number>`(select count(*)::int from offers o where o.supplier_id = "suppliers"."id")`,
      })
      .from(suppliers)
      .where(eq(suppliers.kind, 'catalog'))
      .orderBy(asc(suppliers.name));
    res.json(
      rows.map(({ s, offerCount }) => {
        const { credentialsEnc, ...rest } = s;
        return { ...rest, hasCredentials: !!credentialsEnc, offerCount };
      }),
    );
  });

  r.post('/suppliers/api-preview', async (req, res) => {
    const body = parse(apiPreviewSchema, req.body);
    const auth = body.auth ? parse(authSchema, body.auth) : null;
    let stored: string | null = null;
    if (body.supplierId) {
      const [s] = await db.select({ c: suppliers.credentialsEnc }).from(suppliers).where(eq(suppliers.id, body.supplierId));
      stored = s?.c ?? null;
    }
    res.json(await previewApi(db, { ...body, auth }, stored));
  });

  r.post('/suppliers/preview', async (req, res) => {
    const body = parse(
      z.object({
        supplierId: z.number().int().positive().optional(),
        feedUrl: z.string().trim().url(),
        feedFormat: z.enum(FEED_FORMATS),
        feedMapping: z.record(z.string(), z.string()).default({}),
        auth: authSchema.optional(),
      }),
      req.body,
    );
    let auth: FeedAuth | null = body.auth ?? null;
    if (!auth && body.supplierId) {
      const [s] = await db.select({ c: suppliers.credentialsEnc }).from(suppliers).where(eq(suppliers.id, body.supplierId));
      auth = decryptJson<FeedAuth>(s?.c);
    }
    try {
      const raw = await downloadFeed({ feedUrl: body.feedUrl, auth });
      const { rows, columns } = await parseFeed(raw, body.feedFormat, body.feedMapping);
      const mapping = { ...guessMapping(columns), ...body.feedMapping };
      let valid = 0;
      try {
        valid = toFeedLines(rows, mapping, 1).length;
      } catch {
        valid = 0;
      }
      res.json({ columns, sample: rows.slice(0, 5), total: rows.length, guessedMapping: mapping, validLines: valid });
    } catch (err) {
      throw new HttpError(400, (err as Error).message);
    }
  });

  r.post('/suppliers', async (req, res) => {
    const body = parse(schema, req.body);
    if (body.feedUrl)
      await assertPublicUrl(body.feedUrl).catch((e: Error) => {
        throw new HttpError(400, e.message);
      });
    const { auth, ...rest } = body;
    const [s] = await db
      .insert(suppliers)
      .values({ ...rest, kind: 'catalog', credentialsEnc: auth && auth.type !== 'none' ? encryptJson(auth) : null })
      .returning({ id: suppliers.id });
    res.status(201).json(s);
  });

  r.put('/suppliers/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const body = parse(schema, req.body);
    if (body.feedUrl)
      await assertPublicUrl(body.feedUrl).catch((e: Error) => {
        throw new HttpError(400, e.message);
      });
    const { auth, ...rest } = body;
    const set: Partial<typeof suppliers.$inferInsert> = { ...rest };
    if (auth) set.credentialsEnc = auth.type === 'none' ? null : encryptJson(auth);
    // Перейшли на «лише посилання» — старі ціни з прайсу більше не актуальні
    if (rest.connector === 'link') await db.delete(offers).where(eq(offers.supplierId, id));
    const [s] = await db.update(suppliers).set(set).where(eq(suppliers.id, id)).returning({ id: suppliers.id });
    if (!s) throw new HttpError(404, 'Постачальника не знайдено');
    res.json(s);
  });

  r.delete('/suppliers/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const d = await db.delete(suppliers).where(eq(suppliers.id, id)).returning({ id: suppliers.id });
    if (!d.length) throw new HttpError(404, 'Постачальника не знайдено');
    res.json({ ok: true });
  });

  r.post('/suppliers/:id/sync', async (req, res) => {
    const { id } = parse(idParam, req.params);
    try {
      res.json(await syncSupplier(db, id));
    } catch (err) {
      throw new HttpError(400, (err as Error).message);
    }
  });

  return r;
}
