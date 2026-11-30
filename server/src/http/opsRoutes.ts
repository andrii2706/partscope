/**
 * Службові адреси для хостингу без постійного процесу (Vercel):
 * - /api/cron/feeds — оновлення прайсів за розкладом (Vercel Cron або будь-який зовнішній cron);
 * - /api/telegram/webhook — оновлення від Telegram-бота замість long polling.
 */
import { timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { config } from '../config.js';
import type { Db } from '../db/client.js';
import type { TelegramApi, TgUpdate } from '../notify/channels.js';
import type { Notifier } from '../notify/notifier.js';
import { handleUpdate } from '../notify/telegramBot.js';
import type { SearchService } from '../search/searchService.js';
import { syncDueFeeds } from '../suppliers/feed.js';
import { background } from '../runtime.js';

function sameSecret(given: string | undefined, expected: string): boolean {
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const bearer = (req: Request) => req.headers.authorization?.replace(/^Bearer\s+/i, '');

export function opsRoutes(db: Db, search: SearchService, notifier: Notifier, telegramApi: TelegramApi | null): Router {
  const r = Router();

  r.get('/cron/feeds', async (req, res) => {
    if (!sameSecret(bearer(req), config.cronSecret)) {
      res.status(401).json({ error: config.cronSecret ? 'Невірний ключ' : 'CRON_SECRET не задано' });
      return;
    }
    // Лишаємо запас до ліміту функції (300 с), щоб встигнути оновити пошук і відповісти
    const result = await syncDueFeeds(db, { deadline: Date.now() + 240_000 });
    if (result.synced > 0) await search.reload();
    res.json({ ok: true, ...result });
  });

  r.post('/telegram/webhook', (req, res) => {
    if (!telegramApi || !sameSecret(req.header('x-telegram-bot-api-secret-token'), config.telegramWebhookSecret)) {
      res.status(401).json({ error: 'Немає доступу' });
      return;
    }
    // Telegram чекає швидкої відповіді; обробка — після неї
    res.json({ ok: true });
    background(handleUpdate(db, telegramApi, notifier, req.body as TgUpdate), 'Telegram update');
  });

  return r;
}
