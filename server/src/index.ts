import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TecDocClient } from './tecdoc/client.js';
import { TecDocService } from './tecdoc/enrich.js';
import { createApp } from './app.js';
import { startFeedScheduler } from './suppliers/feed.js';
import { ensureOtherPartType, setCatalogBuilder } from './suppliers/catalogBuilder.js';
import { createChannels } from './notify/channels.js';
import { Notifier } from './notify/notifier.js';
import { startTelegramPolling } from './notify/telegramBot.js';
import { config, describeDatabase, explainDbError } from './config.js';
import { db, pool } from './db/client.js';
import { ClaudeService } from './llm/claude.js';
import { DrizzleSearchRepository } from './search/repository.js';
import { SearchService } from './search/searchService.js';

const claude = config.anthropicApiKey ? new ClaudeService(config.anthropicApiKey, config.claudeModel) : null;
const search = new SearchService(new DrizzleSearchRepository(db), claude);
console.log(`База: ${describeDatabase()} (адреса з: ${config.databaseUrlSource})`);
try {
  await search.reload();
} catch (err) {
  const hint = explainDbError(err);
  console.error(hint ? `\n✖ ${hint}\n` : err);
  if (!hint) console.error('Можливо, не застосовано міграції: npm run db:setup');
  process.exit(1);
}

// Каталог із прайсів: нові деталі з рядків прайсу, тип визначає словник пошуку
const otherTypeId = await ensureOtherPartType(db);
await search.reload();
let reloadTimer: NodeJS.Timeout | null = null;
setCatalogBuilder({
  otherTypeId,
  classify: (name) => {
    const c = search.classifyName(name);
    return c ? { ...c, recognized: true } : { partTypeId: otherTypeId, side: null, axle: null, recognized: false };
  },
  // Нові бренди мають одразу розпізнаватися в пошуку; кілька прайсів підряд — одне перезавантаження
  onCreated: () => {
    if (reloadTimer) clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => void search.reload().catch((e) => console.error('reload:', e)), 2000);
  },
});

if (!config.adminToken || config.adminToken === 'change-me') {
  console.warn('⚠ ADMIN_TOKEN не задано або стандартний — змініть його в .env');
}

const channels = createChannels(config);
const notifier = new Notifier(db, channels, config.publicUrl);
await notifier.init();
console.log(`Сповіщення: Telegram — ${channels.telegram.provider === 'mock' ? 'мок' : 'бот'}, SMS — ${channels.sms.provider === 'mock' ? 'мок' : 'TurboSMS'}`);

let tecdoc: TecDocService | null = null;
if (config.tecdoc.apiKey && config.tecdoc.providerId) {
  try {
    tecdoc = new TecDocService(db, new TecDocClient(config.tecdoc), {
      onCatalogChanged: () => void search.reload().catch((e) => console.error('reload:', e)),
    });
    console.log(`TecDoc: підключено (провайдер ${config.tecdoc.providerId}, країна ${config.tecdoc.country})`);
  } catch (e) {
    console.warn('⚠ TecDoc не підключено:', e instanceof Error ? e.message : e);
  }
} else {
  console.log('TecDoc: не підключено (немає TECDOC_API_KEY / TECDOC_PROVIDER_ID)');
}

const app = createApp({
  db,
  search,
  photoReader: claude,
  corsOrigins: config.corsOrigins,
  adminToken: config.adminToken,
  vinRemote: config.vinDecoder === 'nhtsa',
  notifier,
  tecdoc,
});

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
const stopBot = channels.telegramApi && notifier.botUsername ? startTelegramPolling(db, channels.telegramApi, notifier) : null;

const server = app.listen(config.port, () => {
  console.log(`PartScope API: http://localhost:${config.port} (Claude: ${claude ? 'увімкнено' : 'вимкнено'})`);
});

const shutdown = () => {
  stopBot?.();
  server.close(() => void pool.end().then(() => process.exit(0)));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
