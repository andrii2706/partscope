import { background } from '../runtime.js';
import { eq } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import type { BookingPartsAdvisor } from '../booking/bookingAdvisor.js';
import { bookingClientId, modificationExists, refreshSuggestionsSafely } from '../booking/bookingService.js';
import { createBookingSafely, slotsForDay, SlotTakenError } from '../booking/slots.js';
import type { Db } from '../db/client.js';
import { stations } from '../db/schema.js';
import { publicEstimate } from '../estimates/estimateService.js';
import { zonedToUtc } from '../lib/time.js';
import type { Notifier } from '../notify/notifier.js';
import { bookingDetails, requireProblemForRepair } from './bookingSchemas.js';
import { HttpError, parse } from './util.js';

const slugParam = z.object({ slug: z.string().trim().min(1).max(60) });
/** Токен кошторису: base64url, див. estimateService */
const publicTokenParam = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/) });
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// Захист від спаму: обмежуємо кількість онлайн-записів з однієї IP за годину
const BOOKINGS_PER_IP = 5;
const RATE_WINDOW_MS = 3_600_000;
const recent = new Map<string, number[]>();
function rateLimit(ip: string) {
  const now = Date.now();
  const list = (recent.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (list.length >= BOOKINGS_PER_IP) throw new HttpError(429, 'Забагато записів поспіль. Зателефонуйте на СТО.');
  list.push(now);
  recent.set(ip, list);
}

const onlineBookingSchema = z
  .object({
    date,
    time: z.string().regex(/^\d{2}:\d{2}$/),
    clientName: z.string().trim().min(2, 'вкажіть ім’я').max(80),
    clientPhone: z
      .string()
      .trim()
      .regex(/^[+\d][\d\s()-]{8,19}$/, 'вкажіть телефон, напр. +380 67 123 45 67'),
    carText: z.string().trim().min(2, 'вкажіть авто').max(120),
    comment: z.string().trim().max(1000).optional(),
    ...bookingDetails,
    /** Старі сторінки запису не передають тип — це планове ТО */
    kind: bookingDetails.kind.default('maintenance'),
  })
  .superRefine(requireProblemForRepair);

export interface PublicDeps {
  notifier?: Notifier | null;
  /** Автопідбір деталей до нового запису; null — вимкнено */
  advisor?: BookingPartsAdvisor | null;
  /** Годинник для вільних годин (тести) */
  now?: () => Date;
}

/** Публічна сторінка СТО: інформація, вільні години, онлайн-запис клієнта */
export function publicRoutes(db: Db, { notifier = null, advisor = null, now = () => new Date() }: PublicDeps = {}): Router {
  const r = Router();

  /** Записатися на ремонт можна лише на СТО: сторінки постачальників не існує */
  async function stationBySlug(slug: string) {
    const [s] = await db.select().from(stations).where(eq(stations.slug, slug));
    if (s?.kind !== 'sto') throw new HttpError(404, 'СТО не знайдено');
    return s;
  }

  r.get('/stations/:slug', async (req, res) => {
    const s = await stationBySlug(parse(slugParam, req.params).slug);
    res.json({
      name: s.name,
      slug: s.slug,
      city: s.city,
      address: s.address,
      phone: s.phone,
      workHours: s.workHours,
      slotMinutes: s.slotMinutes,
      bookingDaysAhead: s.bookingDaysAhead,
      onlineBooking: s.onlineBooking,
      /** Клієнт отримає SMS, коли СТО підтвердить запис */
      clientSms: s.notify.clientSms,
    });
  });

  r.get('/stations/:slug/slots', async (req, res) => {
    const s = await stationBySlug(parse(slugParam, req.params).slug);
    const q = parse(z.object({ date }), req.query);
    if (!s.onlineBooking) return res.json({ date: q.date, slots: [] });
    const slots = await slotsForDay(db, s, q.date, { forClients: true, now: now() });
    // Клієнтам не показуємо, скільки саме вільних постів
    res.json({ date: q.date, slots: slots.filter((x) => x.free > 0).map(({ time, startAt }) => ({ time, startAt })) });
  });

  r.post('/stations/:slug/bookings', async (req, res) => {
    const s = await stationBySlug(parse(slugParam, req.params).slug);
    if (!s.onlineBooking) throw new HttpError(403, 'Онлайн-запис на цьому СТО вимкнено');
    const body = parse(onlineBookingSchema, req.body);
    if (body.modificationId && !(await modificationExists(db, body.modificationId))) throw new HttpError(400, 'Авто з каталогу не знайдено');
    rateLimit(req.ip ?? 'unknown');
    // Час має бути одним із вільних слотів, які ми самі запропонували
    const slots = await slotsForDay(db, s, body.date, { forClients: true, now: now() });
    const slot = slots.find((x) => x.time === body.time && x.free > 0);
    if (!slot) throw new HttpError(409, 'Цей час уже недоступний. Оберіть інший.');
    try {
      const b = await createBookingSafely(
        db,
        s.id,
        {
          clientName: body.clientName,
          clientPhone: body.clientPhone,
          carText: body.carText,
          comment: body.comment,
          kind: body.kind,
          problem: body.problem ?? null,
          mileageKm: body.mileageKm ?? null,
          modificationId: body.modificationId ?? null,
          vin: body.vin ?? null,
          clientId: await bookingClientId(db, s.id, { carClientId: null, phone: body.clientPhone }),
          startAt: zonedToUtc(body.date, body.time, s.timezone),
          endAt: new Date(slot.endAt),
          status: 'new',
          source: 'online',
        },
        { enforceCapacity: true },
      );
      if (notifier) background(notifier.bookingCreated(b.id), 'сповіщення');
      // Підбір деталей безкоштовний: ні пошуки клієнта, ні підписка СТО не списуються
      await refreshSuggestionsSafely(db, advisor, b);
      res.status(201).json({ id: b.id, startAt: b.startAt, status: b.status });
    } catch (err) {
      if (err instanceof SlotTakenError) throw new HttpError(409, err.message);
      throw err;
    }
  });

  /** Кошторис для клієнта за посиланням /e/<token>: лише перегляд і друк */
  r.get('/estimates/:token', async (req, res) => {
    const token = publicTokenParam.safeParse(req.params);
    const view = token.success ? await publicEstimate(db, token.data.token) : null;
    if (!view) throw new HttpError(404, 'Кошторис не знайдено');
    res.json(view);
  });

  return r;
}
