import { describe, expect, it } from 'vitest';
import type { Db } from '../db/client.js';
import { DEFAULT_NOTIFY } from '../db/schema.js';
import { Notifier } from './notifier.js';
import { zonedToUtc } from '../lib/time.js';
import { createChannels, MockChannel, TelegramApi, TelegramChannel, TurboSmsChannel } from './channels.js';
import {
  formatWhen,
  formatWhenShort,
  normalizeUaPhone,
  parseButtonData,
  parseStartCommand,
  planLowStock,
  planNewBooking,
  planStatusChange,
  planTest,
  type BookingLike,
  type StationLike,
} from './format.js';

const station: StationLike = {
  name: 'Гараж',
  address: 'вул. Стрийська, 1',
  phone: '+380 67 000 00 00',
  timezone: 'Europe/Kyiv',
  notify: { ...DEFAULT_NOTIFY },
  telegramChatId: '12345',
};

const booking: BookingLike = {
  id: 7,
  clientName: 'Іван',
  clientPhone: '067 111 22 33',
  carText: 'Octavia A7',
  comment: 'стук спереду',
  startAt: zonedToUtc('2026-11-19', '09:00', 'Europe/Kyiv'),
  source: 'online',
};

/** Фейковий fetch: запам'ятовує запити й повертає заготовлену відповідь */
function fakeFetch(reply: unknown, status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(reply), { status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { fn, calls, body: (i = 0) => JSON.parse(String(calls[i]!.init.body)) };
}

describe('normalizeUaPhone', () => {
  it.each([
    ['+38 (067) 123-45-67', '380671234567'],
    ['067 123 45 67', '380671234567'],
    ['380671234567', '380671234567'],
    ['80671234567', '380671234567'],
  ])('%s → %s', (input, out) => expect(normalizeUaPhone(input)).toBe(out));

  it.each(['', '12345', '+48 600 123 456', null])('відкидає %s', (input) => expect(normalizeUaPhone(input)).toBeNull());
});

describe('дата в поясі СТО', () => {
  it('Київ, а не UTC', () => {
    expect(formatWhen(booking.startAt, 'Europe/Kyiv')).toBe('чт, 19 листопада, 09:00');
    expect(formatWhenShort(booking.startAt, 'Europe/Kyiv')).toBe('19.11 о 09:00');
  });
});

describe('план сповіщень', () => {
  it('новий онлайн-запис → Telegram з кнопками', () => {
    const [m, ...rest] = planNewBooking(station, booking, 'https://partscope.ua');
    expect(rest).toHaveLength(0);
    expect(m).toMatchObject({ channel: 'telegram', recipient: '12345', audience: 'station' });
    expect(m!.text).toContain('чт, 19 листопада, 09:00');
    expect(m!.text).toContain('Іван · 067 111 22 33');
    expect(m!.text).toContain('https://partscope.ua/cabinet?date=2026-11-19');
    expect(m!.buttons?.map((b) => b.action)).toEqual(['confirm', 'cancel']);
  });

  it('поломка: у Telegram — «Поломка» й опис клієнта, пробіг', () => {
    const [m] = planNewBooking(station, { ...booking, kind: 'repair', problem: 'граната ліва стукає', mileageKm: 182000 }, '');
    expect(m!.text).toContain('🔧 Поломка: граната ліва стукає');
    expect(m!.text).toContain('Пробіг: 182 000 км');
  });

  it('планове ТО: у Telegram — «Планове ТО»', () => {
    const [m] = planNewBooking(station, { ...booking, kind: 'maintenance' }, '');
    expect(m!.text).toContain('🛠 Планове ТО');
  });

  it('+ SMS на телефон СТО, якщо увімкнено', () => {
    const s = { ...station, notify: { ...DEFAULT_NOTIFY, newBookingSms: true, smsPhone: '+380 50 000 00 01' } };
    const plan = planNewBooking(s, booking, '');
    expect(plan.map((m) => m.channel)).toEqual(['telegram', 'sms']);
    expect(plan[1]).toMatchObject({ recipient: '380500000001', text: 'Новий запис 19.11 о 09:00: Іван, 067 111 22 33, Octavia A7' });
  });

  it('Telegram не прив’язано — нічого не шлемо', () => {
    expect(planNewBooking({ ...station, telegramChatId: null }, booking, '')).toEqual([]);
  });

  it('записи, які СТО створило саме, не сповіщають СТО', () => {
    expect(planNewBooking(station, { ...booking, source: 'manual' }, '')).toEqual([]);
  });

  it('клієнту SMS лише якщо увімкнено, і лише на підтвердження/скасування', () => {
    expect(planStatusChange(station, booking, 'confirmed')).toEqual([]);
    const s = { ...station, notify: { ...DEFAULT_NOTIFY, clientSms: true } };
    const [m] = planStatusChange(s, booking, 'confirmed');
    expect(m).toMatchObject({ channel: 'sms', audience: 'client', recipient: '380671112233', event: 'booking_confirmed' });
    expect(m!.text).toBe('Гараж: запис на 19.11 о 09:00 підтверджено. вул. Стрийська, 1 Тел. +380 67 000 00 00');
    expect(planStatusChange(s, booking, 'cancelled')[0]!.text).toContain('скасовано');
    expect(planStatusChange(s, booking, 'done')).toEqual([]);
  });

  it('некоректний номер клієнта → recipient null (журнал покаже помилку)', () => {
    const s = { ...station, notify: { ...DEFAULT_NOTIFY, clientSms: true } };
    const [m] = planStatusChange(s, { ...booking, clientPhone: '+48 600 123 456' }, 'confirmed');
    expect(m!.recipient).toBeNull();
    expect(m!.recipientRaw).toBe('+48 600 123 456');
  });

  it('тест — на всі налаштовані канали', () => {
    expect(planTest({ ...station, notify: { ...DEFAULT_NOTIFY, smsPhone: '0501234567' } }).map((m) => m.channel)).toEqual(['telegram', 'sms']);
    expect(planTest({ ...station, telegramChatId: null })).toEqual([]);
  });
});

describe('команди Telegram', () => {
  it('/start з кодом', () => {
    expect(parseStartCommand('/start abc123')).toBe('abc123');
    expect(parseStartCommand('/start@PartScopeBot abc123')).toBe('abc123');
    expect(parseStartCommand('/start')).toBe('');
    expect(parseStartCommand('привіт')).toBeNull();
    expect(parseStartCommand('/start abc; drop')).toBeNull();
  });
  it('кнопки', () => {
    expect(parseButtonData('confirm:42')).toEqual({ action: 'confirm', bookingId: 42 });
    expect(parseButtonData('cancel:7')).toEqual({ action: 'cancel', bookingId: 7 });
    expect(parseButtonData('delete:7')).toBeNull();
    expect(parseButtonData(undefined)).toBeNull();
  });
});

describe('Telegram Bot API', () => {
  it('sendMessage з кнопками', async () => {
    const f = fakeFetch({ ok: true, result: { message_id: 99, chat: { id: 1, type: 'private' } } });
    const ch = new TelegramChannel(new TelegramApi('TOKEN', f.fn));
    const r = await ch.send('12345', { text: 'Привіт', buttons: [{ text: '✅', action: 'confirm' }], bookingId: 7 });
    expect(r.externalId).toBe('99');
    expect(f.calls[0]!.url).toBe('https://api.telegram.org/botTOKEN/sendMessage');
    expect(f.body()).toMatchObject({
      chat_id: '12345',
      text: 'Привіт',
      reply_markup: { inline_keyboard: [[{ text: '✅', callback_data: 'confirm:7' }]] },
    });
  });

  it('без bookingId кнопок немає', async () => {
    const f = fakeFetch({ ok: true, result: { message_id: 1, chat: { id: 1, type: 'private' } } });
    await new TelegramChannel(new TelegramApi('T', f.fn)).send('1', { text: 'x', buttons: [{ text: '✅', action: 'confirm' }] });
    expect(f.body().reply_markup).toBeUndefined();
  });

  it('помилка API → зрозуміле повідомлення', async () => {
    const f = fakeFetch({ ok: false, description: 'Forbidden: bot was blocked by the user' }, 403);
    await expect(new TelegramChannel(new TelegramApi('T', f.fn)).send('1', { text: 'x' })).rejects.toThrow('Telegram: Forbidden: bot was blocked by the user');
  });
});

describe('TurboSMS', () => {
  it('формат запиту з документації', async () => {
    const f = fakeFetch({
      response_code: 800,
      response_status: 'SUCCESS_MESSAGE_ACCEPTED',
      response_result: [{ phone: '380671112233', response_code: 0, message_id: 'f83f8868-5e46-c6cf-e4fb-615e5a293754', response_status: 'OK' }],
    });
    const r = await new TurboSmsChannel('TOKEN', 'PartScope', f.fn).send('380671112233', { text: 'Тест' });
    expect(r.externalId).toBe('f83f8868-5e46-c6cf-e4fb-615e5a293754');
    expect(f.calls[0]!.url).toBe('https://api.turbosms.ua/message/send.json');
    expect((f.calls[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer TOKEN');
    expect(f.body()).toEqual({ recipients: ['380671112233'], sms: { sender: 'PartScope', text: 'Тест' } });
  });

  it('номер відхилено → помилка зі статусом', async () => {
    const f = fakeFetch({
      response_code: 802,
      response_status: 'SUCCESS_MESSAGE_PARTIAL_ACCEPTED',
      response_result: [{ phone: '380000', response_code: 406, message_id: null, response_status: 'NOT_ALLOWED_RECIPIENT_COUNTRY' }],
    });
    await expect(new TurboSmsChannel('T', 'S', f.fn).send('380000', { text: 'x' })).rejects.toThrow('NOT_ALLOWED_RECIPIENT_COUNTRY (406)');
  });

  it('невірний токен', async () => {
    const f = fakeFetch({ response_code: 103, response_status: 'REQUIRED_TOKEN', response_result: null });
    await expect(new TurboSmsChannel('', 'S', f.fn).send('380671112233', { text: 'x' })).rejects.toThrow('REQUIRED_TOKEN (103)');
  });
});

describe('вибір каналів', () => {
  const keys = { telegramBotToken: 'tg', turbosmsToken: 'sms', turbosmsSender: 'PartScope', notifyMock: false };
  it('без ключів — моки', () => {
    const c = createChannels({ telegramBotToken: '', turbosmsToken: '', turbosmsSender: '', notifyMock: false });
    expect([c.telegram.provider, c.sms.provider]).toEqual(['mock', 'mock']);
    expect(c.telegramApi).toBeNull();
  });
  it('з ключами — справжні', () => {
    const c = createChannels(keys);
    expect([c.telegram.provider, c.sms.provider]).toEqual(['telegram', 'turbosms']);
  });
  it('SMS без імені відправника лишається моком', () => {
    expect(createChannels({ ...keys, turbosmsSender: '' }).sms.provider).toBe('mock');
  });
  it('NOTIFY_MOCK=true перебиває ключі', () => {
    const c = createChannels({ ...keys, notifyMock: true });
    expect([c.telegram.provider, c.sms.provider]).toEqual(['mock', 'mock']);
  });
  it('мок нічого не надсилає, лише пише рядок', async () => {
    const lines: string[] = [];
    const r = await new MockChannel('sms', (l) => lines.push(l)).send('380671112233', { text: 'a\nb' });
    expect(r.externalId).toMatch(/^mock-/);
    expect(lines[0]).toBe('[мок sms → 380671112233] a ⏎ b');
  });
});

describe('сповіщення «товар закінчується»', () => {
  const pads = { brand: 'TRW', number: 'GDB1550', name: 'Колодки гальмівні', available: 1, minQty: 3 };

  it('Telegram-чату постачальника', () => {
    const [m, ...rest] = planLowStock(station, [pads], 'https://partscope.ua');
    expect(rest).toHaveLength(0);
    expect(m).toMatchObject({ event: 'stock_low', channel: 'telegram', audience: 'station', recipient: '12345' });
  });

  it('пише позицію, залишок і мінімум', () => {
    const [m] = planLowStock(station, [pads], 'https://partscope.ua');
    expect(m!.text).toContain('TRW GDB1550 — Колодки гальмівні: лишилось 1 шт (мінімум 3)');
  });

  it('нуль — «немає в наявності»', () => {
    const [m] = planLowStock(station, [{ ...pads, available: 0 }], '');
    expect(m!.text).toContain('немає в наявності (мінімум 3)');
  });

  it('посилання на склад з фільтром «Дозамовити» (закінчується або немає)', () => {
    const [m] = planLowStock(station, [pads], 'https://partscope.ua');
    expect(m!.text).toContain('https://partscope.ua/cabinet/stock?state=attention');
  });

  it('багато позицій — одним повідомленням із «і ще N»', () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ ...pads, number: `N${i}` }));
    const plan = planLowStock(station, many, '');
    expect(plan).toHaveLength(1);
    expect(plan[0]!.text).toContain('і ще 3');
  });

  it('вимкнено в налаштуваннях — не надсилаємо', () => {
    const off = { ...station, notify: { ...DEFAULT_NOTIFY, lowStockTelegram: false } };
    expect(planLowStock(off, [pads], '')).toEqual([]);
  });

  it('старі налаштування без цього поля — надсилаємо', () => {
    const legacy = { ...station, notify: { newBookingTelegram: false, newBookingSms: false, smsPhone: null, clientSms: false } };
    expect(planLowStock(legacy, [pads], '')).toHaveLength(1);
  });

  it('Telegram не підключено — нікуди', () => {
    expect(planLowStock({ ...station, telegramChatId: null }, [pads], '')).toEqual([]);
  });

  it('нічого не закінчилось — нічого не надсилаємо', () => {
    expect(planLowStock(station, [], '')).toEqual([]);
  });
});

describe('тексти Telegram для постачальника', () => {
  it('тестове повідомлення говорить про залишки, а не про записи', () => {
    const [m] = planTest({ ...station, kind: 'shop' });
    expect(m!.text).toContain('товар закінчується');
  });

  it('для СТО — про нові онлайн-записи', () => {
    const [m] = planTest({ ...station, kind: 'sto' });
    expect(m!.text).toContain('нові онлайн-записи');
  });
});

describe('Notifier: прив’язка Telegram', () => {
  it('постачальнику пояснює, що приходитиме про залишки', async () => {
    const sent: string[] = [];
    const s = { id: 20, kind: 'shop', name: 'Деталь', telegramChatId: '555', notify: DEFAULT_NOTIFY };
    const db = {
      select: () => ({ from: () => ({ where: async () => [s] }) }),
      insert: () => ({ values: async () => {} }),
    } as unknown as Db;
    const channels = { telegram: new MockChannel('telegram', (l) => sent.push(l)), sms: new MockChannel('sms', () => {}), telegramApi: null };
    await new Notifier(db, channels, '').telegramLinked(20);
    expect(sent[0]).toContain('товар закінчується');
  });
});
