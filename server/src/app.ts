import type { SupplierApiService } from './suppliers/api/service.js';
import { billingRoutes } from './http/billingRoutes.js';
import { BookingPartsAdvisor } from './booking/bookingAdvisor.js';
import { DrizzleMaintenanceKitSource } from './catalog/maintenanceKitSource.js';
import cors from 'cors';
import express, { type Express } from 'express';
import { loadSession } from './auth/session.js';
import { config } from './config.js';
import type { Db } from './db/client.js';
import { adminRoutes, requireAdmin } from './http/adminRoutes.js';
import { adminSupplierRoutes } from './http/adminSupplierRoutes.js';
import { authRoutes } from './http/authRoutes.js';
import { catalogRoutes } from './http/catalogRoutes.js';
import { clientRoutes } from './http/clientRoutes.js';
import { diagramAdminRoutes, diagramPublicRoutes } from './http/diagramRoutes.js';
import { estimateRoutes } from './http/estimateRoutes.js';
import { maintenanceKitRoutes } from './http/maintenanceKitRoutes.js';
import { myCarsRoutes } from './http/myCarsRoutes.js';
import { publicRoutes } from './http/publicRoutes.js';
import { searchRoutes } from './http/searchRoutes.js';
import { notifyRoutes } from './http/notifyRoutes.js';
import { stationRoutes } from './http/stationRoutes.js';
import { stockRoutes } from './http/stockRoutes.js';
import type { Notifier } from './notify/notifier.js';
import { errorHandler } from './http/util.js';
import type { PhotoReader } from './llm/claude.js';
import type { SearchService } from './search/searchService.js';
import type { TelegramApi } from './notify/channels.js';
import { opsRoutes } from './http/opsRoutes.js';
import { orderRoutes } from './http/orderRoutes.js';
import { onVercel } from './runtime.js';
import type { TecDocService } from './tecdoc/enrich.js';

export interface AppDeps {
  db: Db;
  search: SearchService;
  photoReader: PhotoReader | null;
  corsOrigins: string[];
  adminToken: string;
  vinRemote: boolean;
  notifier: Notifier;
  /** null — TecDoc не підключено (немає ключа) */
  tecdoc?: TecDocService | null;
  /** Ціни з API постачальників на вимогу */
  supplierApi?: SupplierApiService | null;
  /** Telegram-бот (для вебхука) */
  telegramApi?: TelegramApi | null;
}

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  // IP клієнта для лімітів: локально за власним проксі, на Vercel — з заголовків платформи
  app.set('trust proxy', onVercel ? true : 'loopback');
  app.use(cors({ origin: deps.corsOrigins, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  // Завантажені схеми. CSP забороняє будь-які скрипти, навіть якщо файл відкрити напряму.
  app.use(
    '/uploads',
    express.static(config.uploadDir, {
      maxAge: '7d',
      setHeaders: (res) => {
        res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:");
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    }),
  );

  app.use('/api', loadSession(deps.db));
  // Автопідбір деталей до записів: словник назв пошуку + каталог, без списання пошуків
  const bookingDeps = { notifier: deps.notifier, advisor: new BookingPartsAdvisor(new DrizzleMaintenanceKitSource(deps.db), deps.search) };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, llm: deps.search.llmEnabled, photo: deps.photoReader !== null });
  });
  app.use('/api', opsRoutes(deps.db, deps.search, deps.notifier, deps.telegramApi ?? null));
  app.use('/api/auth', authRoutes(deps.db));
  app.use('/api/me/cars', myCarsRoutes(deps.db));
  app.use('/api/station/notify', notifyRoutes(deps.db, deps.notifier));
  app.use('/api/station/stock', stockRoutes(deps.db, deps.notifier));
  app.use('/api/station/orders', orderRoutes(deps.db, deps.notifier));
  app.use('/api/station/clients', clientRoutes(deps.db));
  app.use('/api/station/estimates', estimateRoutes(deps.db));
  app.use('/api/station', stationRoutes(deps.db, bookingDeps));
  app.use('/api/public', publicRoutes(deps.db, bookingDeps));
  app.use('/api/billing', billingRoutes(deps.db));
  app.use('/api/catalog', maintenanceKitRoutes(deps.db));
  app.use('/api', searchRoutes(deps.db, deps.search, deps.photoReader, deps.supplierApi ?? null));
  app.use('/api', catalogRoutes(deps.db, { vinRemote: deps.vinRemote, tecdoc: deps.tecdoc ?? null, supplierApi: deps.supplierApi ?? null }));
  app.use('/api', diagramPublicRoutes(deps.db));
  app.use('/api/admin', adminRoutes(deps.db, deps.search, deps.adminToken, deps.tecdoc ?? null));
  app.use('/api/admin', requireAdmin(deps.adminToken), diagramAdminRoutes(deps.db));
  app.use('/api/admin', requireAdmin(deps.adminToken), adminSupplierRoutes(deps.db));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Не знайдено' });
  });
  app.use(errorHandler);
  return app;
}
