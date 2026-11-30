import { background } from '../runtime.js';
import { eq } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { createBookingSafely, slotsForDay, SlotTakenError } from '../booking/slots.js';
import type { Db } from '../db/client.js';
import { stations } from '../db/schema.js';
import { zonedToUtc } from '../lib/time.js';
import type { Notifier } from '../notify/notifier.js';
import { HttpError, parse } from './util.js';

const slugParam = z.object({ slug: z.string().trim().min(1).max(60) });
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// Захист від спаму: не більше 5 онлайн-записів з однієї IP за годину
const recent = new Map<string, number[]>();
function rateLimit(ip: string) {
  const now = Date.now();
  const list = (recent.get(ip) ?? []).filter((t) => now - t < 3600_000);
  if (list.length >= 5) throw new HttpError(429, 'Забагато записів поспіль. Зателефонуйте на СТО.');
  list.push(now);
  recent.set(ip, list);
}

/** Публічна сторінка СТО: інформація, вільні години, онлайн-запис клієнта */
export function publicRoutes(db: Db, notifier: Notifier | null = null): Router {
  const r = Router();

  async function stationBySlug(slug: string) {
    const [s] = await db.select().from(stations).where(eq(stations.slug, slug));
    if (!s) throw new HttpError(404, 'СТО не знайдено');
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
    const slots = await slotsForDay(db, s, q.date, { forClients: true });
    // Клієнтам не показуємо, скільки саме вільних постів
    res.json({ date: q.date, slots: slots.filter((x) => x.free > 0).map(({ time, startAt }) => ({ time, startAt })) });
  });

  r.post('/stations/:slug/bookings', async (req, res) => {
    const s = await stationBySlug(parse(slugParam, req.params).slug);
    if (!s.onlineBooking) throw new HttpError(403, 'Онлайн-запис на цьому СТО вимкнено');
    const body = parse(
      z.object({
        date,
        time: z.string().regex(/^\d{2}:\d{2}$/),
        clientName: z.string().trim().min(2, 'вкажіть ім’я').max(80),
        clientPhone: z
          .string()
          .trim()
          .regex(/^[+\d][\d\s()-]{8,19}$/, 'вкажіть телефон, напр. +380 67 123 45 67'),
        carText: z.string().trim().min(2, 'вкажіть авто').max(120),
        comment: z.string().trim().max(1000).optional(),
      }),
      req.body,
    );
    rateLimit(req.ip ?? 'unknown');
    // Час має бути одним із вільних слотів, які ми самі запропонували
    const slots = await slotsForDay(db, s, body.date, { forClients: true });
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
          startAt: zonedToUtc(body.date, body.time, s.timezone),
          endAt: new Date(slot.endAt),
          status: 'new',
          source: 'online',
        },
        { enforceCapacity: true },
      );
      if (notifier) background(notifier.bookingCreated(b.id), 'сповіщення');
      res.status(201).json({ id: b.id, startAt: b.startAt, status: b.status });
    } catch (err) {
      if (err instanceof SlotTakenError) throw new HttpError(409, err.message);
      throw err;
    }
  });

  return r;
}
