import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

export const DEFAULT_DATABASE_URL = 'postgresql://partscope:partscope@localhost:5433/partscope';

// .env має пріоритет над змінними Windows/системи: глобальний DATABASE_URL від іншого проєкту
// інакше тихо перебиває налаштування PartScope.
const systemDatabaseUrl = process.env.DATABASE_URL;
const fileDatabaseUrl = dotenv.config({ override: true, quiet: true }).parsed?.DATABASE_URL;

function int(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export const config = {
  databaseUrl: process.env.DATABASE_URL || DEFAULT_DATABASE_URL,
  databaseUrlSource: fileDatabaseUrl
    ? 'server/.env'
    : systemDatabaseUrl
      ? 'змінна середовища DATABASE_URL'
      : 'стандартна адреса (немає server/.env)',
  port: int(process.env.PORT, 4000),
  corsOrigins: (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  adminToken: process.env.ADMIN_TOKEN ?? '',
  /** Куди зберігати завантажені схеми */
  uploadDir: process.env.UPLOAD_DIR || fileURLToPath(new URL('../uploads', import.meta.url)),
  /** Ключ для шифрування паролів/ключів доступу до баз постачальників. Обов'язково змінити в продакшені. */
  appSecret: process.env.APP_SECRET || 'dev-only-secret-change-me',
  /** Secure-cookie лише по HTTPS */
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  /** Публічна адреса сайту — для посилань на сторінку запису */
  publicUrl: (process.env.PUBLIC_URL ?? 'http://localhost:5173').replace(/\/$/, ''),
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
  claudeModel: process.env.CLAUDE_MODEL || 'claude-sonnet-5-5',
  vinDecoder: (process.env.VIN_DECODER ?? 'nhtsa') as 'nhtsa' | 'off',
  /** Сповіщення. Без ключів працюють у мок-режимі: пишуться в журнал кабінету, нічого не надсилається. */
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN ?? '',
  turbosmsToken: process.env.TURBOSMS_TOKEN ?? '',
  turbosmsSender: process.env.TURBOSMS_SENDER ?? '',
  notifyMock: process.env.NOTIFY_MOCK === 'true',
  /** TecDoc (TecAlliance). Без ключа й номера провайдера вимкнено. */
  tecdoc: {
    apiKey: process.env.TECDOC_API_KEY ?? '',
    providerId: int(process.env.TECDOC_PROVIDER_ID, 0),
    country: (process.env.TECDOC_COUNTRY || 'ua').toLowerCase(),
    lang: (process.env.TECDOC_LANG || 'uk').toLowerCase(),
    url: process.env.TECDOC_URL || 'https://webservice.tecalliance.services/pegasus-3-0/services/TecdocToCatDLB.jsonEndpoint',
  },
};

/** «partscope@localhost:5433/partscope» — без пароля, для логів */
export function describeDatabase(url = config.databaseUrl): string {
  try {
    const u = new URL(url);
    return `${decodeURIComponent(u.username)}@${u.hostname}:${u.port || '5432'}${u.pathname}`;
  } catch {
    return '(некоректний DATABASE_URL)';
  }
}

/** Зрозуміле пояснення типових помилок підключення */
export function explainDbError(err: unknown): string | null {
  const e = (err as { cause?: { code?: string } })?.cause ?? (err as { code?: string });
  const target = `${describeDatabase()} (адреса взята з: ${config.databaseUrlSource})`;
  switch (e?.code) {
    case '28P01':
      return `Пароль не підійшов для ${target}.\nНа цьому порту відповідає інший Postgres, не контейнер PartScope. Запустіть \`docker compose up -d db\` у папці partscope і перевірте порт у server/.env (має бути 5433).`;
    case 'ECONNREFUSED':
      return `Немає з'єднання з ${target}.\nБаза не запущена: \`docker compose up -d db\` у папці partscope (Docker Desktop має бути увімкнений).`;
    case '3D000':
      return `Бази не існує: ${target}. Перевірте назву бази в DATABASE_URL.`;
    case '57P03':
      return `База ще стартує (${target}). Зачекайте кілька секунд і повторіть.`;
    default:
      return null;
  }
}
