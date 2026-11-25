/**
 * Telegram-бот: прив'язка чату СТО за кодом і кнопки «Підтвердити / Скасувати».
 * Працює через long polling (getUpdates) — не потрібен публічний HTTPS для вебхука.
 * Запускайте лише один екземпляр сервера з ботом: два процеси з getUpdates заважають один одному.
 */
import { and, eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { bookings, stations } from '../db/schema.js';
import type { TelegramApi, TgChat, TgUpdate } from './channels.js';
import { parseButtonData, parseStartCommand } from './format.js';
import { setBookingStatus, type Notifier } from './notifier.js';

export function chatTitle(chat: TgChat): string {
  return chat.title ?? ([chat.first_name, chat.last_name].filter(Boolean).join(' ') || (chat.username ? `@${chat.username}` : `чат ${chat.id}`));
}

/** Прив'язати чат до СТО за одноразовим кодом. Повертає id СТО або null. */
export async function linkChatByCode(db: Db, code: string, chatId: string, title: string): Promise<number | null> {
  const [s] = await db
    .update(stations)
    .set({ telegramChatId: chatId, telegramChatTitle: title, telegramLinkCode: null })
    .where(eq(stations.telegramLinkCode, code))
    .returning({ id: stations.id });
  return s?.id ?? null;
}

export async function handleUpdate(db: Db, api: TelegramApi, notifier: Notifier, u: TgUpdate): Promise<void> {
  if (u.message) {
    const chat = u.message.chat;
    const text = u.message.text?.trim();
    const code = parseStartCommand(text);
    if (code) {
      const stationId = await linkChatByCode(db, code, String(chat.id), chatTitle(chat));
      if (stationId) await notifier.telegramLinked(stationId);
      else await api.sendMessage(String(chat.id), 'Код недійсний або вже використаний. Відкрийте посилання з кабінету PartScope ще раз (Кабінет → Сповіщення).');
      return;
    }
    if (code === '') {
      await api.sendMessage(String(chat.id), 'Це бот сповіщень PartScope для СТО. Щоб підключити, відкрийте кабінет → «Сповіщення» → «Підключити Telegram».');
      return;
    }
    if (text && /^\/stop(?:@\w+)?$/.test(text)) {
      const off = await db
        .update(stations)
        .set({ telegramChatId: null, telegramChatTitle: null })
        .where(eq(stations.telegramChatId, String(chat.id)))
        .returning({ id: stations.id });
      await api.sendMessage(String(chat.id), off.length ? 'Сповіщення PartScope вимкнено для цього чату.' : 'Цей чат не підключено до жодного СТО.');
    }
    return;
  }

  const cq = u.callback_query;
  if (!cq) return;
  const parsed = parseButtonData(cq.data);
  const msg = cq.message;
  if (!parsed || !msg) return void (await api.answerCallbackQuery(cq.id, 'Невідома дія'));

  // Кнопку може натиснути лише чат, прив'язаний до СТО цього запису
  const [row] = await db
    .select({ booking: bookings, chatId: stations.telegramChatId })
    .from(bookings)
    .innerJoin(stations, eq(stations.id, bookings.stationId))
    .where(and(eq(bookings.id, parsed.bookingId)));
  if (!row || row.chatId !== String(msg.chat.id)) return void (await api.answerCallbackQuery(cq.id, 'Немає доступу до цього запису'));

  if (row.booking.status !== 'new') {
    const label = { confirmed: 'уже підтверджено', cancelled: 'уже скасовано', done: 'уже виконано', new: '' }[row.booking.status];
    return void (await api.answerCallbackQuery(cq.id, `Запис ${label}`));
  }
  const status = parsed.action === 'confirm' ? 'confirmed' : 'cancelled';
  await setBookingStatus(db, notifier, row.booking.stationId, row.booking.id, { status });
  const who = cq.from.first_name ?? cq.from.username ?? '';
  await api.answerCallbackQuery(cq.id, status === 'confirmed' ? 'Підтверджено' : 'Скасовано');
  // Прибираємо кнопки й дописуємо результат
  await api
    .editMessageText(msg.chat.id, msg.message_id, `${msg.text ?? ''}\n\n${status === 'confirmed' ? '✅ Підтверджено' : '❌ Скасовано'}${who ? ` (${who})` : ''}`)
    .catch(() => {});
}

export function startTelegramPolling(db: Db, api: TelegramApi, notifier: Notifier): () => void {
  let stopped = false;
  let offset = 0;
  const loop = async () => {
    while (!stopped) {
      try {
        const updates = await api.getUpdates(offset, 25);
        for (const u of updates) {
          offset = u.update_id + 1;
          await handleUpdate(db, api, notifier, u).catch((err) => console.error('Telegram update:', err));
        }
      } catch (err) {
        if (stopped) break;
        console.error('Telegram polling:', (err as Error).message);
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  };
  void loop();
  console.log(`Telegram-бот: @${notifier.botUsername ?? '?'} (polling)`);
  return () => {
    stopped = true;
  };
}
