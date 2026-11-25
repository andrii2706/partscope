/**
 * Канали доставки: Telegram Bot API, TurboSMS і мок.
 * Мок нічого не надсилає — повідомлення лише потрапляє в журнал (і в консоль сервера).
 * Так сповіщення працюють «з коробки», поки немає ключів.
 */
import { buttonData, type Button, type ChannelKind } from './format.js';

export type Provider = 'telegram' | 'turbosms' | 'mock';
type FetchFn = typeof fetch;

export interface OutMessage {
  text: string;
  buttons?: Button[];
  bookingId?: number | null;
}

export interface Channel {
  readonly kind: ChannelKind;
  readonly provider: Provider;
  send(to: string, msg: OutMessage): Promise<{ externalId?: string }>;
}

export class ChannelError extends Error {}

// ---------------- Telegram ----------------

interface TgResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
}

export interface TgChat {
  id: number;
  type: string;
  title?: string;
  first_name?: string;
  last_name?: string;
  username?: string;
}

export interface TgMessage {
  message_id: number;
  chat: TgChat;
  text?: string;
}

export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  callback_query?: { id: string; data?: string; message?: TgMessage; from: { first_name?: string; username?: string } };
}

/** Мінімальний клієнт Telegram Bot API */
export class TelegramApi {
  constructor(
    private token: string,
    private fetchImpl: FetchFn = fetch,
  ) {}

  async call<T>(method: string, body: Record<string, unknown>, timeoutMs = 15_000): Promise<T> {
    const res = await this.fetchImpl(`https://api.telegram.org/bot${this.token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }))) as TgResponse<T>;
    if (!data.ok) throw new ChannelError(`Telegram: ${data.description ?? `HTTP ${res.status}`}`);
    return data.result as T;
  }

  getMe() {
    return this.call<{ username: string }>('getMe', {});
  }

  sendMessage(chatId: string, text: string, buttons?: Button[], bookingId?: number | null) {
    return this.call<TgMessage>('sendMessage', {
      chat_id: chatId,
      text,
      link_preview_options: { is_disabled: true },
      ...(buttons?.length && bookingId
        ? { reply_markup: { inline_keyboard: [buttons.map((b) => ({ text: b.text, callback_data: buttonData(b.action, bookingId) }))] } }
        : {}),
    });
  }

  getUpdates(offset: number, timeoutSec: number) {
    return this.call<TgUpdate[]>(
      'getUpdates',
      { offset, timeout: timeoutSec, allowed_updates: ['message', 'callback_query'] },
      (timeoutSec + 10) * 1000,
    );
  }

  answerCallbackQuery(id: string, text: string) {
    return this.call<boolean>('answerCallbackQuery', { callback_query_id: id, text });
  }

  editMessageText(chatId: number, messageId: number, text: string) {
    return this.call<unknown>('editMessageText', { chat_id: chatId, message_id: messageId, text, link_preview_options: { is_disabled: true } });
  }
}

export class TelegramChannel implements Channel {
  readonly kind = 'telegram' as const;
  readonly provider = 'telegram' as const;
  constructor(private api: TelegramApi) {}
  async send(to: string, msg: OutMessage) {
    const m = await this.api.sendMessage(to, msg.text, msg.buttons, msg.bookingId);
    return { externalId: String(m.message_id) };
  }
}

// ---------------- TurboSMS ----------------

interface TurboResponse {
  response_code: number;
  response_status: string;
  response_result: { phone: string; response_code: number; message_id: string | null; response_status: string }[] | null;
}

/** https://turbosms.ua/api.html — POST message/send.json, Authorization: Bearer <token> */
export class TurboSmsChannel implements Channel {
  readonly kind = 'sms' as const;
  readonly provider = 'turbosms' as const;
  constructor(
    private token: string,
    private sender: string,
    private fetchImpl: FetchFn = fetch,
  ) {}

  /** Тіло запиту — окремо, щоб перевірити в тестах */
  static body(to: string, sender: string, text: string) {
    return { recipients: [to], sms: { sender, text } };
  }

  async send(to: string, msg: OutMessage) {
    // Тайм-аут не ставимо свідомо: TurboSMS радить чекати відповіді, інакше повтор може дати дубль SMS.
    const res = await this.fetchImpl('https://api.turbosms.ua/message/send.json', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${this.token}` },
      body: JSON.stringify(TurboSmsChannel.body(to, this.sender, msg.text)),
    });
    const data = (await res.json().catch(() => null)) as TurboResponse | null;
    if (!data) throw new ChannelError(`TurboSMS: HTTP ${res.status}`);
    const r = data.response_result?.[0];
    if (!r?.message_id) throw new ChannelError(`TurboSMS: ${r?.response_status ?? data.response_status} (${r?.response_code ?? data.response_code})`);
    return { externalId: r.message_id };
  }
}

// ---------------- Мок ----------------

export class MockChannel implements Channel {
  readonly provider = 'mock' as const;
  constructor(
    readonly kind: ChannelKind,
    private log: (line: string) => void = (l) => console.log(l),
  ) {}
  private seq = 0;
  async send(to: string, msg: OutMessage) {
    this.log(`[мок ${this.kind} → ${to}] ${msg.text.replace(/\n+/g, ' ⏎ ')}`);
    return { externalId: `mock-${Date.now()}-${++this.seq}` };
  }
}

export interface Channels {
  telegram: Channel;
  sms: Channel;
  telegramApi: TelegramApi | null;
}

export interface ChannelConfig {
  telegramBotToken: string;
  turbosmsToken: string;
  turbosmsSender: string;
  /** Примусово мок, навіть якщо ключі задані */
  notifyMock: boolean;
}

export function createChannels(cfg: ChannelConfig, fetchImpl: FetchFn = fetch): Channels {
  const tgLive = !cfg.notifyMock && !!cfg.telegramBotToken;
  const smsLive = !cfg.notifyMock && !!cfg.turbosmsToken && !!cfg.turbosmsSender;
  const telegramApi = tgLive ? new TelegramApi(cfg.telegramBotToken, fetchImpl) : null;
  return {
    telegramApi,
    telegram: telegramApi ? new TelegramChannel(telegramApi) : new MockChannel('telegram'),
    sms: smsLive ? new TurboSmsChannel(cfg.turbosmsToken, cfg.turbosmsSender, fetchImpl) : new MockChannel('sms'),
  };
}
