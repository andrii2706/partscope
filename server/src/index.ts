import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, SetupError, type Server } from './bootstrap.js';
import { config, explainDbError } from './config.js';
import { db, pool } from './db/client.js';
import { startTelegramPolling } from './notify/telegramBot.js';
import { startFeedScheduler } from './suppliers/feed.js';

let server: Server;
try {
  server = await createServer();
} catch (err) {
  const hint = err instanceof SetupError ? err.message : explainDbError(err);
  console.error(hint ? `\n✖ ${hint}\n` : err);
  if (!hint) console.error('Можливо, не застосовано міграції: npm run db:setup');
  process.exit(1);
}
const { app, notifier, channels } = server;

// Продакшен (npm start → node dist/index.js): віддаємо зібраний фронтенд з того самого сервера.
// У розробці (npm run dev → tsx) client/dist НЕ віддаємо: там могла лишитися стара збірка,
// і в браузері на :4000 відкривалася б застаріла версія інтерфейсу.
const runningFromSource = fileURLToPath(import.meta.url).endsWith('.ts');
const serveClient = process.env.SERVE_CLIENT ? process.env.SERVE_CLIENT === 'true' : !runningFromSource;
const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (serveClient && existsSync(path.join(clientDist, 'index.html'))) {
  app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  console.log(`Фронтенд: ${clientDist}`);
} else {
  const devUrl = config.corsOrigins[0] ?? 'http://localhost:5173';
  app.get(/^(?!\/(api|uploads)\/).*/, (_req, res) => {
    res
      .type('html')
      .send(
        `<!doctype html><meta charset="utf-8"><title>PartScope API</title><body style="font:16px system-ui;margin:3rem;max-width:40rem">` +
          `<h1>Це API PartScope</h1><p>Інтерфейс у режимі розробки відкривайте тут: <a href="${devUrl}">${devUrl}</a> ` +
          `(у другому терміналі: <code>npm run dev:client</code>).</p></body>`,
      );
  });
}

// Підказки, якщо після оновлення забули db:seed
const [{ diagramCount, articleCount }] = (
  await pool.query<{ diagramCount: number; articleCount: number }>(
    'select (select count(*)::int from diagrams) as "diagramCount", (select count(*)::int from articles) as "articleCount"',
  )
).rows as [{ diagramCount: number; articleCount: number }];
if (diagramCount === 0) console.warn('⚠ У базі немає жодної схеми «де стоїть». Запустіть: npm run db:seed (або npm run db:seed -- --no-demo)');
if (articleCount === 0) console.warn('ℹ Каталог порожній: підключіть прайс постачальника (Кабінет СТО чи Адміністрування → Постачальники)');

if (process.env.FEED_SYNC !== 'off') startFeedScheduler(db);
// Вебхук (TELEGRAM_WEBHOOK_SECRET, як на Vercel) і polling одночасно не працюють — Telegram дозволяє щось одне
const stopBot =
  channels.telegramApi && notifier.botUsername && !config.telegramWebhookSecret ? startTelegramPolling(db, channels.telegramApi, notifier) : null;

const listener = app.listen(config.port, () => {
  console.log(`PartScope API: http://localhost:${config.port} (Claude: ${server.llm ? 'увімкнено' : 'вимкнено'})`);
});

const shutdown = () => {
  stopBot?.();
  listener.close(() => void pool.end().then(() => process.exit(0)));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
