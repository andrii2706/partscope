import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

export const DEFAULT_DATABASE_URL = 'postgresql://partscope:partscope@localhost:5436/partscope';

// .env має пріоритет над змінними Windows/системи: глобальний DATABASE_URL від іншого проєкту
// інакше тихо перебиває налаштування PartScope.
const systemDatabaseUrl = process.env.DATABASE_URL;
// «--env=.env.vercel» — команди бази (migrate, seed) для продакшен-бази без правки server/.env
const envArg = process.argv.find((a) => a.startsWith('--env='))?.slice('--env='.length);
const envFile = envArg ? findEnvFile(envArg) : '.env';
const fileDatabaseUrl = loadEnvFile(envFile)?.DATABASE_URL;
if (envArg && !fileDatabaseUrl) {
  // Явно просили іншу базу (напр. продакшен на Vercel) — не можна тихо піти в локальну
  console.error(
    `\n✖ У файлі ${envArg} немає рядка DATABASE_URL=… (шукали в ${process.cwd()} і в корені проєкту).\n` +
      `  Створіть server/${envArg} з одним рядком: DATABASE_URL=postgresql://…\n` +
      '  У Windows перевірте, що файл не збережено як «.env.vercel.txt» (Блокнот додає .txt — у «Зберегти як» оберіть «Усі файли»).\n',
  );
  process.exit(1);
}

/**
 * Як dotenv.config з override, але читає й UTF-16: PowerShell 5 («echo … > файл», Out-File) пише саме так,
 * і звичайний dotenv такий файл мовчки не бачить.
 */
function loadEnvFile(file: string): Record<string, string> | null {
  if (!existsSync(file)) return null;
  const buf = readFileSync(file);
  const text =
    buf[0] === 0xff && buf[1] === 0xfe
      ? buf.subarray(2).toString('utf16le')
      : buf[0] === 0xfe && buf[1] === 0xff
        ? Buffer.from(buf.subarray(2)).swap16().toString('utf16le')
        : buf.toString('utf8').replace(/^\uFEFF/, '');
  const parsed = dotenv.parse(text);
  for (const [k, v] of Object.entries(parsed)) process.env[k] = v;
  return parsed;
}

/** server/<файл>, або корінь проєкту, або той самий файл з .txt (Блокнот у Windows) */
function findEnvFile(name: string): string {
  const candidates = [name, path.join('..', name), `${name}.txt`, path.join('..', `${name}.txt`)];
  return candidates.find((f) => existsSync(f)) ?? name;
}

function int(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Адреса продакшену на Vercel (без ручного PUBLIC_URL) */
const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null;

export const config = {
  // POSTGRES_URL — так змінну називають деякі інтеграції Vercel (Supabase, Neon)
  databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || DEFAULT_DATABASE_URL,
  databaseUrlSource: fileDatabaseUrl
    ? path.relative(path.resolve('..'), path.resolve(envFile)).replace(/\\/g, '/')
    : systemDatabaseUrl
      ? 'змінна середовища DATABASE_URL'
      : 'стандартна адреса (немає server/.env)',
  port: int(process.env.PORT, 4000),
  corsOrigins: (process.env.CORS_ORIGIN ?? vercelUrl ?? 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  adminToken: process.env.ADMIN_TOKEN ?? '',
  /** Куди зберігати завантажені схеми */
  uploadDir: process.env.UPLOAD_DIR || fileURLToPath(new URL('../uploads', import.meta.url)),
  /** Ключ для шифрування паролів/ключів доступу до баз постачальників. Обов'язково змінити в продакшені. */
  appSecret: process.env.APP_SECRET || 'dev-only-secret-change-me',
  /** Secure-cookie лише по HTTPS */
  cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : !!process.env.VERCEL,
  /** Публічна адреса сайту — для посилань на сторінку запису */
  publicUrl: (process.env.PUBLIC_URL ?? vercelUrl ?? 'http://localhost:5173').replace(/\/$/, ''),
  /** Vercel Cron надсилає «Authorization: Bearer <CRON_SECRET>» */
  cronSecret: process.env.CRON_SECRET ?? '',
  /** Секрет вебхука Telegram (заголовок X-Telegram-Bot-Api-Secret-Token) */
  telegramWebhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET ?? '',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
  claudeModel: process.env.CLAUDE_MODEL || 'claude-sonnet-5-5',
  vinDecoder: (process.env.VIN_DECODER ?? 'nhtsa') as 'nhtsa' | 'off',
  /** Сповіщення. Без ключів працюють у мок-режимі: пишуться в журнал кабінету, нічого не надсилається. */
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN ?? '',
  turbosmsToken: process.env.TURBOSMS_TOKEN ?? '',
  turbosmsSender: process.env.TURBOSMS_SENDER ?? '',
  notifyMock: process.env.NOTIFY_MOCK === 'true',
  /** Оплата пакетів і підписки: test — без реальних грошей (LiqPay/Monobank — після підключення) */
  paymentProvider: (process.env.PAYMENT_PROVIDER || 'test').toLowerCase(),
  /** Пошук без лімітів (розробка, внутрішня перевірка) */
  billingOff: process.env.BILLING === 'off',
  /** TecDoc (TecAlliance). Без ключа й номера провайдера вимкнено. */
  tecdoc: {
    apiKey: process.env.TECDOC_API_KEY ?? '',
    providerId: int(process.env.TECDOC_PROVIDER_ID, 0),
    country: (process.env.TECDOC_COUNTRY || 'ua').toLowerCase(),
    lang: (process.env.TECDOC_LANG || 'uk').toLowerCase(),
    url: process.env.TECDOC_URL || 'https://webservice.tecalliance.services/pegasus-3-0/services/TecdocToCatDLB.jsonEndpoint',
  },
};

/** «partscope@localhost:5436/partscope» — без пароля, для логів */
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
  if (process.env.VERCEL) {
    if (!process.env.DATABASE_URL) return 'Не задано DATABASE_URL: Vercel → Settings → Environment Variables (або підключіть базу в Storage).';
    if (e?.code === '28P01') return `Пароль бази не підійшов (${describeDatabase()}). Перевірте DATABASE_URL у налаштуваннях Vercel.`;
    if (e?.code === 'ECONNREFUSED' || e?.code === 'ENOTFOUND' || e?.code === 'ETIMEDOUT')
      return `Немає з'єднання з базою ${describeDatabase()}. Перевірте DATABASE_URL у налаштуваннях Vercel.`;
  }
  switch (e?.code) {
    case '28P01':
      return `Пароль не підійшов для ${target}.\nНа цьому порту відповідає інший Postgres, не контейнер PartScope. Запустіть \`docker compose up -d db\` у папці partscope і перевірте порт у server/.env (має бути 5436).`;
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
