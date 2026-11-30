/**
 * Збирає сервер: перевірка бази, пошук у пам'яті, сповіщення, TecDoc, Express.
 * Спільне для звичайного запуску (index.ts) і функції Vercel (vercel.ts).
 */
import type { Express } from 'express';
import { createApp } from './app.js';
import { config, describeDatabase } from './config.js';
import { db } from './db/client.js';
import { pendingMigrations } from './db/migrationStatus.js';
import { ClaudeService } from './llm/claude.js';
import { createChannels, type Channels } from './notify/channels.js';
import { Notifier } from './notify/notifier.js';
import { DrizzleSearchRepository } from './search/repository.js';
import { SearchService } from './search/searchService.js';
import { SupplierApiService } from './suppliers/api/service.js';
import { ensureOtherPartType, setCatalogBuilder } from './suppliers/catalogBuilder.js';
import { TecDocClient } from './tecdoc/client.js';
import { TecDocService } from './tecdoc/enrich.js';

export class SetupError extends Error {}

export interface Server {
  app: Express;
  search: SearchService;
  notifier: Notifier;
  channels: Channels;
  llm: boolean;
}

export async function createServer(opts: { log?: (msg: string) => void } = {}): Promise<Server> {
  const log = opts.log ?? console.log;
  const claude = config.anthropicApiKey ? new ClaudeService(config.anthropicApiKey, config.claudeModel) : null;
  const search = new SearchService(new DrizzleSearchRepository(db), claude);
  log(`База: ${describeDatabase()} (адреса з: ${config.databaseUrlSource})`);

  const pending = await pendingMigrations(db);
  if (pending.length > 0) {
    throw new SetupError(
      `Базу не оновлено: не застосовано міграції ${pending.join(', ')}.\n` +
        '  Виконайте: npm run db:migrate (потім за потреби npm run db:seed) — для Vercel з DATABASE_URL продакшен-бази',
    );
  }

  // Каталог із прайсів: нові деталі з рядків прайсу, тип визначає словник пошуку
  const otherTypeId = await ensureOtherPartType(db);
  await search.reload();
  let reloadTimer: NodeJS.Timeout | null = null;
  setCatalogBuilder({
    otherTypeId,
    variants: (partTypeId, name) => search.variantsFromName(partTypeId, name),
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
    console.warn('⚠ ADMIN_TOKEN не задано або стандартний — змініть його');
  }

  const channels = createChannels(config);
  const notifier = new Notifier(db, channels, config.publicUrl);
  await notifier.init();
  log(
    `Сповіщення: Telegram — ${channels.telegram.provider === 'mock' ? 'мок' : 'бот'}, SMS — ${channels.sms.provider === 'mock' ? 'мок' : 'TurboSMS'}`,
  );

  let tecdoc: TecDocService | null = null;
  if (config.tecdoc.apiKey && config.tecdoc.providerId) {
    try {
      tecdoc = new TecDocService(db, new TecDocClient(config.tecdoc), {
        onCatalogChanged: () => void search.reload().catch((e) => console.error('reload:', e)),
      });
      log(`TecDoc: підключено (провайдер ${config.tecdoc.providerId}, країна ${config.tecdoc.country})`);
    } catch (e) {
      console.warn('⚠ TecDoc не підключено:', e instanceof Error ? e.message : e);
    }
  } else {
    log('TecDoc: не підключено (немає TECDOC_API_KEY / TECDOC_PROVIDER_ID)');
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
    supplierApi: new SupplierApiService(db),
    telegramApi: channels.telegramApi,
  });
  return { app, search, notifier, channels, llm: !!claude };
}
