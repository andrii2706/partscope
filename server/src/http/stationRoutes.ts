import { adapterFor } from '../suppliers/api/adapters.js';
import { and, asc, desc, eq, ilike, ne, or, sql, type SQL } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireOwner, requireStationKind } from '../auth/session.js';
import { slotsForDay } from '../booking/slots.js';
import type { Db } from '../db/client.js';
import { bookings, cars, offers, stations, stationSuppliers, suppliers, users, WAREHOUSE_CONNECTOR } from '../db/schema.js';
import { findClientIdByPhone, findOwnedClient } from '../clients/clientService.js';
import { normalizePhone } from '../lib/phone.js';
import { updateWarehouseProfile } from '../stock/warehouse.js';
import { canToggleSupplier, supplierScopeRow } from '../suppliers/scope.js';
import { decryptJson, encryptJson, hashPassword } from '../lib/crypto.js';
import { bookingRoutes, type BookingDeps } from './bookingRoutes.js';
import { validateSearchUrl } from '../suppliers/stores.js';
import { assertPublicUrl, downloadFeed, FEED_FORMATS, guessMapping, parseFeed, syncSupplier, toFeedLines, type FeedAuth } from '../suppliers/feed.js';
import { HttpError, parse } from './util.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const time = z.string().regex(/^\d{2}:\d{2}$/, 'час у форматі ГГ:ХХ');
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'дата у форматі РРРР-ММ-ДД');

const workHoursSchema = z.record(
  z.enum(['1', '2', '3', '4', '5', '6', '7']),
  z
    .object({ open: time, close: time })
    .refine((h) => h.open < h.close, 'час відкриття має бути раніше закриття')
    .nullable(),
);

const carSchema = z.object({
  title: z.string().trim().min(2, 'вкажіть авто').max(120),
  plate: z.string().trim().max(20).optional().nullable(),
  vin: z.string().trim().max(20).optional().nullable(),
  modificationId: z.number().int().positive().optional().nullable(),
  year: z.number().int().min(1950).max(2100).optional().nullable(),
  mileageKm: z.number().int().min(0).max(5_000_000).optional().nullable(),
  ownerName: z.string().trim().max(80).optional().nullable(),
  ownerPhone: z.string().trim().max(40).optional().nullable(),
  clientId: z.number().int().positive().optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});
type CarInput = z.infer<typeof carSchema>;

const authSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }),
  z.object({ type: z.literal('bearer'), token: z.string().min(1).max(2000) }),
  z.object({ type: z.literal('header'), headerName: z.string().min(1).max(100), token: z.string().min(1).max(2000) }),
  z.object({ type: z.literal('basic'), username: z.string().min(1).max(200), password: z.string().min(1).max(500) }),
]);

const mappingSchema = z
  .object({
    brand: z.string().max(100).optional(),
    number: z.string().max(100).optional(),
    price: z.string().max(100).optional(),
    quantity: z.string().max(100).optional(),
    delivery: z.string().max(100).optional(),
    name: z.string().max(100).optional(),
    delimiter: z.string().max(2).optional(),
    itemsPath: z.string().max(200).optional(),
  })
  .partial();

/** Шаблон пошуку на сайті магазину ({number}) — для кнопки «Знайти на …» */
export const searchUrlSchema = z
  .string()
  .trim()
  .max(500)
  .nullable()
  .optional()
  .transform((v) => v || null)
  .superRefine((v, ctx) => {
    const err = v ? validateSearchUrl(v) : null;
    if (err) ctx.addIssue({ code: 'custom', message: err });
  });

/** API постачальника: запит ціни за номером ({number}, {brand}) і де в JSON-відповіді потрібні поля */
const fieldPath = z
  .string()
  .trim()
  .max(120)
  .optional()
  .transform((v) => v || undefined);
export const apiConfigSchema = z.object({
  adapter: z
    .string()
    .regex(/^[a-z0-9-]{2,40}$/)
    .default('generic-json'),
  method: z.enum(['GET', 'POST']).default('GET'),
  url: z
    .string()
    .trim()
    .max(2000)
    .refine((v) => URL.canParse(v.replaceAll('{number}', 'X').replaceAll('{brand}', 'X')), 'некоректна адреса API')
    .refine((v) => v.startsWith('https://') || v.startsWith('http://'), 'адреса має починатися з https://'),
  body: z
    .string()
    .max(4000)
    .optional()
    .nullable()
    .transform((v) => v || undefined),
  itemsPath: fieldPath,
  fields: z.object({ brand: fieldPath, number: fieldPath, name: fieldPath, price: fieldPath, quantity: fieldPath, delivery: fieldPath }),
  priceFactor: z.number().positive().max(1000).optional(),
  cacheMinutes: z.number().int().min(0).max(1440).optional(),
});

/** feed — потрібне посилання на прайс; link — лише посилання на пошук у магазині; api — налаштування запиту */
export function checkConnector(
  b: { connector: 'feed' | 'link' | 'api'; feedUrl?: string | null; searchUrl?: string | null; apiConfig?: z.infer<typeof apiConfigSchema> | null },
  ctx: z.RefinementCtx,
) {
  if (b.connector === 'feed' && !b.feedUrl) ctx.addIssue({ code: 'custom', path: ['feedUrl'], message: 'вкажіть посилання на прайс' });
  if (b.connector === 'link' && !b.searchUrl) ctx.addIssue({ code: 'custom', path: ['searchUrl'], message: 'вкажіть шаблон пошуку на сайті' });
  if (b.connector === 'api') {
    if (!b.apiConfig) ctx.addIssue({ code: 'custom', path: ['apiConfig'], message: 'налаштуйте API' });
    else {
      if (b.apiConfig.method === 'GET' && !b.apiConfig.url.includes('{number}'))
        ctx.addIssue({ code: 'custom', path: ['apiConfig', 'url'], message: 'у GET-адресі має бути {number}' });
      if (!b.apiConfig.fields.number || !b.apiConfig.fields.price)
        ctx.addIssue({ code: 'custom', path: ['apiConfig', 'fields'], message: 'вкажіть, де у відповіді номер і ціна' });
    }
  }
}

/** Перевірка API: запит за зразковим номером, показати відповідь і розібрані позиції */
export async function previewApi(
  db: Db,
  body: { apiConfig: z.infer<typeof apiConfigSchema>; auth?: FeedAuth | null; sampleNumber: string; sampleBrand?: string | null },
  storedCredentials: string | null | undefined,
) {
  const auth = body.auth ?? decryptJson<FeedAuth>(storedCredentials);
  try {
    const r = await adapterFor(body.apiConfig.adapter).query(body.apiConfig, auth, { number: body.sampleNumber, brand: body.sampleBrand }, 1);
    return { itemsFound: r.itemsFound, lines: r.lines.slice(0, 10), rawSample: r.rawSample };
  } catch (err) {
    throw new HttpError(400, (err as Error).message);
  }
}

export const apiPreviewSchema = z.object({
  supplierId: z.number().int().positive().optional(),
  apiConfig: apiConfigSchema,
  auth: z.any().optional(),
  sampleNumber: z.string().trim().min(3, 'вкажіть номер для перевірки').max(60),
  sampleBrand: z.string().trim().max(60).optional().nullable(),
});

const supplierSchema = z
  .object({
    name: z.string().trim().min(2, 'вкажіть назву').max(120),
    city: z.string().trim().max(80).optional().nullable(),
    phone: z.string().trim().max(40).optional().nullable(),
    website: z.string().trim().max(200).optional().nullable(),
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
    feedMapping: mappingSchema.default({}),
    /** Не передано — лишити збережені дані доступу */
    auth: authSchema.optional(),
    defaultDeliveryDays: z.number().int().min(0).max(60).default(1),
    syncEveryHours: z.number().int().min(1).max(168).default(6),
  })
  .superRefine(checkConnector);

/** Те, що віддаємо на фронт: без зашифрованих даних доступу */
function publicSupplier(s: typeof suppliers.$inferSelect) {
  const { credentialsEnc, ...rest } = s;
  return { ...rest, hasCredentials: !!credentialsEnc };
}

const notWarehouse = ne(suppliers.connector, WAREHOUSE_CONNECTOR);

const MIN_PHONE_SEARCH_DIGITS = 3;

/** Модель, номер, VIN, власник; телефон — за цифрами, бо збережений нормалізованим (+380…) */
function carSearch(q: string): SQL {
  const like = `%${q}%`;
  const conditions = [
    ilike(cars.title, like),
    ilike(cars.plate, like),
    ilike(cars.vin, like),
    ilike(cars.ownerName, like),
    ilike(cars.ownerPhone, like),
  ];
  const digits = q.replace(/\D/g, '');
  if (digits.length >= MIN_PHONE_SEARCH_DIGITS) conditions.push(sql`regexp_replace(${cars.ownerPhone}, '[^0-9]', '', 'g') like ${`%${digits}%`}`);
  return or(...conditions)!;
}

/** Авто клієнтів, записи та вільні години — робота СТО, кабінету постачальника вони не потрібні */
const STO_ONLY_PATHS = ['/cars', '/bookings', '/slots'];

export function stationRoutes(db: Db, deps: BookingDeps = {}): Router {
  const r = Router();
  r.use(requireAuth);
  r.use(STO_ONLY_PATHS, requireStationKind('sto'));
  const sid = (req: Express.Request) => req.auth!.stationId!;

  // ===================== Кабінет: профіль і працівники =====================

  r.get('/', async (req, res) => {
    const [station] = await db
      .select()
      .from(stations)
      .where(eq(stations.id, sid(req)));
    const { telegramLinkCode, ...rest } = station!;
    res.json(rest);
  });

  r.put('/', requireOwner, async (req, res) => {
    const body = parse(
      z.object({
        name: z.string().trim().min(2).max(120),
        city: z.string().trim().max(80).nullable().optional(),
        address: z.string().trim().max(200).nullable().optional(),
        phone: z.string().trim().max(40).nullable().optional(),
        workHours: workHoursSchema,
        slotMinutes: z
          .number()
          .int()
          .refine((v) => [15, 30, 45, 60, 90, 120].includes(v), 'тривалість: 15–120 хв'),
        bays: z.number().int().min(1).max(50),
        bookingDaysAhead: z.number().int().min(1).max(90),
        onlineBooking: z.boolean(),
      }),
      req.body,
    );
    const [station] = await db
      .update(stations)
      .set(body)
      .where(eq(stations.id, sid(req)))
      .returning();
    await updateWarehouseProfile(db, sid(req), body);
    const { telegramLinkCode, ...rest } = station!;
    res.json(rest);
  });

  r.get('/staff', async (req, res) => {
    res.json(
      await db
        .select({ id: users.id, name: users.name, email: users.email, role: users.role, createdAt: users.createdAt })
        .from(users)
        .where(eq(users.stationId, sid(req)))
        .orderBy(asc(users.createdAt)),
    );
  });

  r.post('/staff', requireOwner, async (req, res) => {
    const body = parse(
      z.object({
        name: z.string().trim().min(2).max(80),
        email: z.string().trim().toLowerCase().email('некоректний email'),
        password: z.string().min(8, 'пароль — щонайменше 8 символів').max(200),
      }),
      req.body,
    );
    const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, body.email));
    if (exists) throw new HttpError(409, 'Користувач із таким email уже є');
    const [u] = await db
      .insert(users)
      .values({ stationId: sid(req), name: body.name, email: body.email, passwordHash: await hashPassword(body.password), role: 'staff' })
      .returning({ id: users.id, name: users.name, email: users.email, role: users.role });
    res.status(201).json(u);
  });

  r.delete('/staff/:id', requireOwner, async (req, res) => {
    const { id } = parse(idParam, req.params);
    if (id === req.auth!.userId) throw new HttpError(400, 'Не можна видалити себе');
    const deleted = await db
      .delete(users)
      .where(and(eq(users.id, id), eq(users.stationId, sid(req)), eq(users.role, 'staff')))
      .returning({ id: users.id });
    if (!deleted.length) throw new HttpError(404, 'Працівника не знайдено');
    res.json({ ok: true });
  });

  // ===================== Авто клієнтів =====================

  // Підзапити з явними іменами таблиць: Drizzle не кваліфікує колонки в запитах без JOIN
  const carLabel = sql<string | null>`(select concat_ws(' ', mk.name, md.name, md.generation, vm.name)
      from vehicle_modifications vm
      join vehicle_models md on md.id = vm.model_id
      join vehicle_makes mk on mk.id = md.make_id
      where vm.id = "cars"."modification_id")`;

  async function currentCarClientId(req: Express.Request, carId: number): Promise<number | null> {
    const [car] = await db
      .select({ clientId: cars.clientId })
      .from(cars)
      .where(and(eq(cars.id, carId), eq(cars.stationId, sid(req))));
    return car?.clientId ?? null;
  }

  /** clientId не передали: авто лишається за своїм клієнтом, інакше шукаємо клієнта за телефоном власника. null — явно без клієнта */
  async function resolveCarClientId(req: Express.Request, car: CarInput, carId?: number): Promise<number | null> {
    if (car.clientId !== undefined) return car.clientId;
    const current = carId ? await currentCarClientId(req, carId) : null;
    if (current) return current;
    const phone = normalizePhone(car.ownerPhone);
    return phone ? findClientIdByPhone(db, sid(req), phone) : null;
  }

  /** Клієнт авто має бути з цього кабінету; ім'я й телефон власника авто беремо з його картки (картка без телефону набраний не стирає) */
  async function withClientOwner(req: Express.Request, car: CarInput, carId?: number): Promise<CarInput> {
    const clientId = await resolveCarClientId(req, car, carId);
    if (!clientId) return car;
    const client = await findOwnedClient(db, sid(req), clientId);
    if (!client) throw new HttpError(404, 'Клієнта не знайдено');
    return { ...car, clientId, ownerName: client.name, ownerPhone: client.phone ?? car.ownerPhone };
  }

  r.get('/cars', async (req, res) => {
    const { q } = parse(z.object({ q: z.string().trim().max(100).optional() }), req.query);
    const conds = [eq(cars.stationId, sid(req))];
    if (q) conds.push(carSearch(q));
    const rows = await db
      .select({
        id: cars.id,
        title: cars.title,
        plate: cars.plate,
        vin: cars.vin,
        year: cars.year,
        mileageKm: cars.mileageKm,
        ownerName: cars.ownerName,
        ownerPhone: cars.ownerPhone,
        clientId: cars.clientId,
        modificationId: cars.modificationId,
        catalogLabel: carLabel,
        nextBooking: sql<
          string | null
        >`(select min(b.start_at) from bookings b where b.car_id = "cars"."id" and b.start_at > now() and b.status <> 'cancelled')`,
      })
      .from(cars)
      .where(and(...conds))
      .orderBy(desc(cars.createdAt))
      .limit(500);
    res.json(rows);
  });

  r.get('/cars/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const [car] = await db
      .select({ car: cars, catalogLabel: carLabel })
      .from(cars)
      .where(and(eq(cars.id, id), eq(cars.stationId, sid(req))));
    if (!car) throw new HttpError(404, 'Авто не знайдено');
    const history = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.carId, id), eq(bookings.stationId, sid(req))))
      .orderBy(desc(bookings.startAt));
    res.json({ ...car.car, catalogLabel: car.catalogLabel, bookings: history });
  });

  r.post('/cars', async (req, res) => {
    const body = await withClientOwner(req, parse(carSchema, req.body));
    const [car] = await db
      .insert(cars)
      .values({ ...body, stationId: sid(req) })
      .returning();
    res.status(201).json(car);
  });

  r.put('/cars/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const body = await withClientOwner(req, parse(carSchema, req.body), id);
    const [car] = await db
      .update(cars)
      .set(body)
      .where(and(eq(cars.id, id), eq(cars.stationId, sid(req))))
      .returning();
    if (!car) throw new HttpError(404, 'Авто не знайдено');
    res.json(car);
  });

  r.delete('/cars/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const deleted = await db
      .delete(cars)
      .where(and(eq(cars.id, id), eq(cars.stationId, sid(req))))
      .returning({ id: cars.id });
    if (!deleted.length) throw new HttpError(404, 'Авто не знайдено');
    res.json({ ok: true });
  });

  // ===================== Записи =====================

  r.use('/bookings', bookingRoutes(db, deps));

  r.get('/slots', async (req, res) => {
    const [station] = await db
      .select()
      .from(stations)
      .where(eq(stations.id, sid(req)));
    const q = parse(z.object({ date }), req.query);
    res.json({ date: q.date, slots: await slotsForDay(db, station!, q.date, { forClients: false }) });
  });

  // ===================== Постачальники =====================

  /** Власний постачальник кабінету, якого можна редагувати; склад кабінету ведеться в розділі «Склад» */
  const ownEditableSupplier = (req: Express.Request, id: number) =>
    and(eq(suppliers.id, id), eq(suppliers.stationId, sid(req)), eq(suppliers.kind, 'custom'), notWarehouse);

  r.get('/suppliers', async (req, res) => {
    const stationId = sid(req);
    const offerCount = sql<number>`(select count(*)::int from offers o where o.supplier_id = "suppliers"."id")`;
    const enabledHere = and(eq(stationSuppliers.supplierId, suppliers.id), eq(stationSuppliers.stationId, stationId));
    const catalog = await db
      .select({ supplier: suppliers, enabled: stationSuppliers.enabled, offerCount })
      .from(suppliers)
      .leftJoin(stationSuppliers, enabledHere)
      .where(eq(suppliers.kind, 'catalog'))
      .orderBy(asc(suppliers.name));
    // Склади інших постачальників PartScope: їхні залишки й ціни в пошуку, як у каталогу
    const marketplace = await db
      .select({ supplier: suppliers, enabled: stationSuppliers.enabled, offerCount })
      .from(suppliers)
      .innerJoin(stations, and(eq(stations.id, suppliers.stationId), eq(stations.kind, 'shop')))
      .leftJoin(stationSuppliers, enabledHere)
      .where(and(eq(suppliers.connector, WAREHOUSE_CONNECTOR), ne(suppliers.stationId, stationId)))
      .orderBy(asc(suppliers.name));
    const own = await db
      .select({ supplier: suppliers, offerCount })
      .from(suppliers)
      .where(and(eq(suppliers.kind, 'custom'), eq(suppliers.stationId, stationId), notWarehouse))
      .orderBy(asc(suppliers.name));
    const shared = (c: (typeof catalog)[number]) => ({ ...publicSupplier(c.supplier), enabled: c.enabled ?? true, offerCount: c.offerCount });
    res.json({
      catalog: catalog.map(shared),
      marketplace: marketplace.map(shared),
      own: own.map((c) => ({ ...publicSupplier(c.supplier), enabled: true, offerCount: c.offerCount })),
    });
  });

  r.put('/suppliers/:id/enabled', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { enabled } = parse(z.object({ enabled: z.boolean() }), req.body);
    const s = await supplierScopeRow(db, id);
    if (!s || !canToggleSupplier(s, sid(req))) throw new HttpError(404, 'Постачальника не знайдено в каталозі');
    await db
      .insert(stationSuppliers)
      .values({ stationId: sid(req), supplierId: id, enabled })
      .onConflictDoUpdate({ target: [stationSuppliers.stationId, stationSuppliers.supplierId], set: { enabled } });
    res.json({ ok: true });
  });

  r.post('/suppliers/api-preview', async (req, res) => {
    const body = parse(apiPreviewSchema, req.body);
    const auth = body.auth ? parse(authSchema, body.auth) : null;
    let stored: string | null = null;
    if (body.supplierId) {
      const [s] = await db
        .select({ c: suppliers.credentialsEnc })
        .from(suppliers)
        .where(and(eq(suppliers.id, body.supplierId), eq(suppliers.stationId, sid(req))));
      stored = s?.c ?? null;
    }
    res.json(await previewApi(db, { ...body, auth }, stored));
  });

  /** Перевірка підключення: завантажити базу постачальника й показати перші рядки та колонки */
  r.post('/suppliers/preview', async (req, res) => {
    const body = parse(
      z.object({
        supplierId: z.number().int().positive().optional(),
        feedUrl: z.string().trim().url('некоректне посилання'),
        feedFormat: z.enum(FEED_FORMATS),
        feedMapping: mappingSchema.default({}),
        auth: authSchema.optional(),
      }),
      req.body,
    );
    let auth: FeedAuth | null = body.auth ?? null;
    if (!auth && body.supplierId) {
      const [s] = await db
        .select({ credentialsEnc: suppliers.credentialsEnc })
        .from(suppliers)
        .where(and(eq(suppliers.id, body.supplierId), eq(suppliers.stationId, sid(req))));
      const { decryptJson } = await import('../lib/crypto.js');
      auth = decryptJson<FeedAuth>(s?.credentialsEnc);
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
    const body = parse(supplierSchema, req.body);
    if (body.feedUrl)
      await assertPublicUrl(body.feedUrl).catch((e: Error) => {
        throw new HttpError(400, e.message);
      });
    const { auth, ...rest } = body;
    const [s] = await db
      .insert(suppliers)
      .values({
        ...rest,
        kind: 'custom',
        stationId: sid(req),
        credentialsEnc: auth && auth.type !== 'none' ? encryptJson(auth) : null,
      })
      .returning();
    res.status(201).json(publicSupplier(s!));
  });

  r.put('/suppliers/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const body = parse(supplierSchema, req.body);
    if (body.feedUrl)
      await assertPublicUrl(body.feedUrl).catch((e: Error) => {
        throw new HttpError(400, e.message);
      });
    const { auth, ...rest } = body;
    const set: Partial<typeof suppliers.$inferInsert> = { ...rest };
    if (auth) set.credentialsEnc = auth.type === 'none' ? null : encryptJson(auth);
    const [s] = await db.update(suppliers).set(set).where(ownEditableSupplier(req, id)).returning();
    if (!s) throw new HttpError(404, 'Постачальника не знайдено');
    // Перейшли на «лише посилання» — старі ціни з прайсу більше не актуальні
    if (rest.connector === 'link') await db.delete(offers).where(eq(offers.supplierId, id));
    res.json(publicSupplier(s));
  });

  r.delete('/suppliers/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const deleted = await db.delete(suppliers).where(ownEditableSupplier(req, id)).returning({ id: suppliers.id });
    if (!deleted.length) throw new HttpError(404, 'Постачальника не знайдено');
    res.json({ ok: true });
  });

  r.post('/suppliers/:id/sync', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const [s] = await db.select({ id: suppliers.id }).from(suppliers).where(ownEditableSupplier(req, id));
    if (!s) throw new HttpError(404, 'Постачальника не знайдено');
    try {
      res.json(await syncSupplier(db, id));
    } catch (err) {
      throw new HttpError(400, (err as Error).message);
    }
  });

  return r;
}
