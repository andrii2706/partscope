/**
 * Підключити Telegram-бота до сайту на Vercel (вебхук замість long polling).
 *   npm run telegram:webhook -- --env=.env.vercel          — встановити вебхук на PUBLIC_URL/api/telegram/webhook
 *   npm run telegram:webhook -- --env=.env.vercel --delete — прибрати (повернутися до polling на своєму сервері)
 * Потрібні TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET і PUBLIC_URL (адреса сайту на Vercel).
 */
import { config } from '../config.js';
import { TelegramApi } from '../notify/channels.js';

const fail = (msg: string) => {
  console.error(`✖ ${msg}`);
  process.exit(1);
};

if (!config.telegramBotToken) fail('Немає TELEGRAM_BOT_TOKEN');
const api = new TelegramApi(config.telegramBotToken);

if (process.argv.includes('--delete')) {
  await api.call('deleteWebhook', { drop_pending_updates: false });
  console.log('Вебхук прибрано. Сервер з polling (npm start) знову може отримувати оновлення.');
} else {
  if (!config.telegramWebhookSecret) fail('Немає TELEGRAM_WEBHOOK_SECRET (будь-який довгий випадковий рядок: латиниця, цифри, _ і -)');
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(config.telegramWebhookSecret)) fail('TELEGRAM_WEBHOOK_SECRET: лише латиниця, цифри, _ і -');
  if (!config.publicUrl.startsWith('https://')) fail(`PUBLIC_URL має бути https-адресою сайту (зараз: ${config.publicUrl})`);
  const url = `${config.publicUrl}/api/telegram/webhook`;
  await api.call('setWebhook', { url, secret_token: config.telegramWebhookSecret, allowed_updates: ['message', 'callback_query'] });
  const me = await api.getMe();
  console.log(`✓ Бот @${me.username} надсилає оновлення на ${url}`);
}
