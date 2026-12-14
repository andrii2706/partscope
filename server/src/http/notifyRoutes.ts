import { and, desc, eq, lt } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireOwner } from '../auth/session.js';
import type { Db } from '../db/client.js';
import { bookings, notifications, stations } from '../db/schema.js';
import { newSessionToken } from '../lib/crypto.js';
import { normalizeUaPhone } from '../notify/format.js';
import type { Notifier } from '../notify/notifier.js';
import { HttpError, parse } from './util.js';

/**
 * /api/station/notify — налаштування сповіщень і журнал.
 * СТО отримує нові онлайн-записи, постачальник — «товар закінчується»; Telegram підключають однаково.
 */
export function notifyRoutes(db: Db, notifier: Notifier): Router {
  const r = Router();
  r.use(requireAuth);
  const sid = (req: Express.Request) => req.auth!.stationId!;

  async function station(id: number) {
    const [s] = await db.select().from(stations).where(eq(stations.id, id));
    if (!s) throw new HttpError(404, 'Кабінет не знайдено');
    return s;
  }

  async function state(id: number) {
    const s = await station(id);
    const modes = notifier.modes;
    return {
      settings: s.notify,
      telegram: {
        mode: modes.telegram === 'mock' ? 'mock' : 'live',
        linked: !!s.telegramChatId,
        chatTitle: s.telegramChatTitle,
        pending: !!s.telegramLinkCode,
        botUsername: notifier.botUsername,
      },
      sms: { mode: modes.sms === 'mock' ? 'mock' : 'live' },
    };
  }

  r.get('/', async (req, res) => {
    res.json(await state(sid(req)));
  });

  r.put('/settings', requireOwner, async (req, res) => {
    const body = parse(
      z.object({
        newBookingTelegram: z.boolean(),
        newBookingSms: z.boolean(),
        smsPhone: z
          .string()
          .trim()
          .max(40)
          .nullable()
          .transform((v) => v || null)
          .refine((v) => v === null || normalizeUaPhone(v) !== null, 'вкажіть український номер, напр. +380 67 123 45 67'),
        clientSms: z.boolean(),
        lowStockTelegram: z.boolean().optional(),
      }),
      req.body,
    );
    if (body.newBookingSms && !body.smsPhone) throw new HttpError(400, 'Вкажіть телефон для SMS або вимкніть SMS про нові записи');
    const current = await station(sid(req));
    await db
      .update(stations)
      .set({ notify: { ...current.notify, ...body } })
      .where(eq(stations.id, sid(req)));
    res.json(await state(sid(req)));
  });

  /** Посилання для прив'язки Telegram-чату: t.me/<bot>?start=<code> */
  r.post('/telegram/link', requireOwner, async (req, res) => {
    const code = newSessionToken()
      .token.replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 24);
    await db
      .update(stations)
      .set({ telegramLinkCode: code })
      .where(eq(stations.id, sid(req)));
    if (notifier.modes.telegram === 'mock') return res.json({ mode: 'mock', code, url: null });
    if (!notifier.botUsername) throw new HttpError(503, 'Telegram-бот недоступний: перевірте TELEGRAM_BOT_TOKEN на сервері');
    res.json({ mode: 'live', code, url: `https://t.me/${notifier.botUsername}?start=${code}` });
  });

  /** Мок-режим: імітує натискання «Start» у боті */
  r.post('/telegram/mock-link', requireOwner, async (req, res) => {
    if (notifier.modes.telegram !== 'mock') throw new HttpError(400, 'Бот підключено по-справжньому — відкрийте посилання в Telegram');
    await db
      .update(stations)
      .set({ telegramChatId: `mock-${sid(req)}`, telegramChatTitle: 'Тестовий чат (мок)', telegramLinkCode: null })
      .where(eq(stations.id, sid(req)));
    await notifier.telegramLinked(sid(req));
    res.json(await state(sid(req)));
  });

  r.delete('/telegram', requireOwner, async (req, res) => {
    await db
      .update(stations)
      .set({ telegramChatId: null, telegramChatTitle: null, telegramLinkCode: null })
      .where(eq(stations.id, sid(req)));
    res.json(await state(sid(req)));
  });

  r.post('/test', async (req, res) => {
    const plan = await notifier.test(sid(req));
    if (!plan.length) throw new HttpError(400, 'Нікуди надсилати: підключіть Telegram або вкажіть телефон для SMS');
    res.json({ sent: plan.length });
  });

  r.get('/log', async (req, res) => {
    const q = parse(
      z.object({ before: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(1).max(100).default(30) }),
      req.query,
    );
    const rows = await db
      .select({ n: notifications, bookingStatus: bookings.status })
      .from(notifications)
      .leftJoin(bookings, eq(bookings.id, notifications.bookingId))
      .where(and(eq(notifications.stationId, sid(req)), q.before ? lt(notifications.id, q.before) : undefined))
      .orderBy(desc(notifications.id))
      .limit(q.limit);
    res.json(rows.map((r) => ({ ...r.n, bookingStatus: r.bookingStatus })));
  });

  return r;
}
