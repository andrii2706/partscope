/**
 * Тексти сповіщень і план «кому що надіслати». Чисті функції — легко тестувати без бази й мережі.
 */
import type { BookingKind, NotifySettings, StationKind } from '../db/schema.js';
import { normalizeUaPhone } from '../lib/phone.js';
import { zonedDateInfo } from '../lib/time.js';

export { normalizeUaPhone };

export type NotifyEvent = 'booking_new' | 'booking_confirmed' | 'booking_cancelled' | 'test' | 'telegram_linked' | 'stock_low';
export type ChannelKind = 'telegram' | 'sms';
export type Audience = 'station' | 'client';

export interface Button {
  text: string;
  /** confirm | cancel — дія з записом, на який вказує повідомлення */
  action: 'confirm' | 'cancel';
}

export interface PlannedMessage {
  event: NotifyEvent;
  audience: Audience;
  channel: ChannelKind;
  /** chat id для Telegram, номер 380XXXXXXXXX для SMS; null — номер некоректний */
  recipient: string | null;
  /** Як було вказано (для журналу, якщо номер некоректний) */
  recipientRaw: string;
  text: string;
  buttons?: Button[];
}

export interface StationLike {
  name: string;
  address: string | null;
  phone: string | null;
  timezone: string;
  notify: NotifySettings;
  telegramChatId: string | null;
  /** Не задано — СТО */
  kind?: StationKind;
}

const TELEGRAM_PURPOSE: Record<StationKind, string> = {
  sto: 'нові онлайн-записи — їх можна підтвердити чи скасувати кнопками під повідомленням',
  shop: 'повідомлення, коли товар закінчується на складі',
};

/** Що саме бот надсилатиме в чат цього кабінету */
export function telegramPurpose(s: Pick<StationLike, 'kind'>): string {
  return TELEGRAM_PURPOSE[s.kind ?? 'sto'];
}

export interface BookingLike {
  id: number;
  clientName: string;
  clientPhone: string;
  carText: string | null;
  comment: string | null;
  startAt: Date;
  source: 'online' | 'manual';
  kind?: BookingKind;
  problem?: string | null;
  mileageKm?: number | null;
}

/** «182 000» — групи цифр звичайним пробілом (у Telegram і SMS) */
const groupDigits = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

function bookingKindLine(b: BookingLike): string | null {
  if (b.kind === 'repair') return b.problem ? `🔧 Поломка: ${b.problem}` : '🔧 Поломка';
  return b.kind === 'maintenance' ? '🛠 Планове ТО' : null;
}

const WEEKDAYS = ['', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд'];
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];

/** «чт, 19 листопада, 09:00» у поясі СТО */
export function formatWhen(at: Date, timeZone: string): string {
  const { date, weekday, time } = zonedDateInfo(at, timeZone);
  const [, m, d] = date.split('-').map(Number);
  return `${WEEKDAYS[weekday]}, ${d} ${MONTHS[m! - 1]}, ${time}`;
}

/** «19.11 о 09:00» — коротко, для SMS */
export function formatWhenShort(at: Date, timeZone: string): string {
  const { date, time } = zonedDateInfo(at, timeZone);
  const [, m, d] = date.split('-');
  return `${d}.${m} о ${time}`;
}

/** Посилання на день у кабінеті */
export function cabinetLink(publicUrl: string, at: Date, timeZone: string): string {
  return `${publicUrl}/cabinet?date=${zonedDateInfo(at, timeZone).date}`;
}

export function newBookingTelegramText(s: StationLike, b: BookingLike, publicUrl: string): string {
  return [
    '🔔 Новий онлайн-запис',
    '',
    `📅 ${formatWhen(b.startAt, s.timezone)}`,
    `👤 ${b.clientName} · ${b.clientPhone}`,
    b.carText ? `🚗 ${b.carText}` : null,
    b.mileageKm ? `Пробіг: ${groupDigits(b.mileageKm)} км` : null,
    bookingKindLine(b),
    b.comment ? `💬 ${b.comment}` : null,
    '',
    `Кабінет: ${cabinetLink(publicUrl, b.startAt, s.timezone)}`,
  ]
    .filter((l) => l !== null)
    .join('\n');
}

export function newBookingSmsText(s: StationLike, b: BookingLike): string {
  return `Новий запис ${formatWhenShort(b.startAt, s.timezone)}: ${b.clientName}, ${b.clientPhone}${b.carText ? `, ${b.carText}` : ''}`;
}

export function clientSmsText(s: StationLike, b: BookingLike, status: 'confirmed' | 'cancelled'): string {
  const when = formatWhenShort(b.startAt, s.timezone);
  if (status === 'confirmed') {
    return [`${s.name}: запис на ${when} підтверджено.`, s.address, s.phone ? `Тел. ${s.phone}` : null].filter(Boolean).join(' ');
  }
  return [`${s.name}: запис на ${when} скасовано.`, s.phone ? `Тел. ${s.phone}` : null].filter(Boolean).join(' ');
}

export const BOOKING_BUTTONS: Button[] = [
  { text: '✅ Підтвердити', action: 'confirm' },
  { text: '❌ Скасувати', action: 'cancel' },
];

/** Новий онлайн-запис: кому повідомити СТО */
export function planNewBooking(s: StationLike, b: BookingLike, publicUrl: string): PlannedMessage[] {
  const out: PlannedMessage[] = [];
  if (b.source !== 'online') return out;
  if (s.notify.newBookingTelegram && s.telegramChatId) {
    out.push({
      event: 'booking_new',
      audience: 'station',
      channel: 'telegram',
      recipient: s.telegramChatId,
      recipientRaw: s.telegramChatId,
      text: newBookingTelegramText(s, b, publicUrl),
      buttons: BOOKING_BUTTONS,
    });
  }
  if (s.notify.newBookingSms && s.notify.smsPhone) {
    out.push({
      event: 'booking_new',
      audience: 'station',
      channel: 'sms',
      recipient: normalizeUaPhone(s.notify.smsPhone),
      recipientRaw: s.notify.smsPhone,
      text: newBookingSmsText(s, b),
    });
  }
  return out;
}

/** Зміна статусу: клієнту — SMS (якщо СТО це увімкнуло) */
export function planStatusChange(s: StationLike, b: BookingLike, status: string): PlannedMessage[] {
  if (!s.notify.clientSms) return [];
  if (status !== 'confirmed' && status !== 'cancelled') return [];
  return [
    {
      event: status === 'confirmed' ? 'booking_confirmed' : 'booking_cancelled',
      audience: 'client',
      channel: 'sms',
      recipient: normalizeUaPhone(b.clientPhone),
      recipientRaw: b.clientPhone,
      text: clientSmsText(s, b, status),
    },
  ];
}

export interface LowStockItem {
  brand: string;
  number: string;
  name: string;
  /** Доступно: залишок мінус резерв */
  available: number;
  minQty: number;
}

/** Скільки позицій перелічувати в одному повідомленні про залишки */
const LOW_STOCK_LIST_LIMIT = 10;

function lowStockLine(item: LowStockItem): string {
  const left = item.available > 0 ? `лишилось ${item.available} шт` : 'немає в наявності';
  return `• ${item.brand} ${item.number} — ${item.name}: ${left} (мінімум ${item.minQty})`;
}

export function lowStockTelegramText(items: LowStockItem[], publicUrl: string): string {
  const hidden = items.length - LOW_STOCK_LIST_LIMIT;
  return [
    '⚠️ Закінчується на складі',
    '',
    ...items.slice(0, LOW_STOCK_LIST_LIMIT).map(lowStockLine),
    hidden > 0 ? `і ще ${hidden}` : null,
    '',
    `Склад: ${publicUrl}/cabinet/stock?state=attention`,
  ]
    .filter((l) => l !== null)
    .join('\n');
}

/** Позиції щойно опустилися нижче мінімуму → Telegram-чат постачальника (якщо не вимкнено) */
export function planLowStock(s: StationLike, items: LowStockItem[], publicUrl: string): PlannedMessage[] {
  const enabled = s.notify.lowStockTelegram ?? true;
  if (!items.length || !enabled || !s.telegramChatId) return [];
  return [
    {
      event: 'stock_low',
      audience: 'station',
      channel: 'telegram',
      recipient: s.telegramChatId,
      recipientRaw: s.telegramChatId,
      text: lowStockTelegramText(items, publicUrl),
    },
  ];
}

/** Тестове повідомлення на всі налаштовані канали СТО */
export function planTest(s: StationLike & { notify: NotifySettings }): PlannedMessage[] {
  const out: PlannedMessage[] = [];
  if (s.telegramChatId) {
    out.push({
      event: 'test',
      audience: 'station',
      channel: 'telegram',
      recipient: s.telegramChatId,
      recipientRaw: s.telegramChatId,
      text: `✅ Тестове сповіщення PartScope для «${s.name}». Сюди приходитимуть ${telegramPurpose(s)}.`,
    });
  }
  if (s.notify.smsPhone) {
    out.push({
      event: 'test',
      audience: 'station',
      channel: 'sms',
      recipient: normalizeUaPhone(s.notify.smsPhone),
      recipientRaw: s.notify.smsPhone,
      text: `PartScope: тестове SMS для «${s.name}».`,
    });
  }
  return out;
}

/** callback_data кнопки Telegram: «confirm:123» */
export function buttonData(action: Button['action'], bookingId: number): string {
  return `${action}:${bookingId}`;
}

export function parseButtonData(data: string | undefined): { action: Button['action']; bookingId: number } | null {
  const m = /^(confirm|cancel):(\d{1,10})$/.exec(data ?? '');
  return m ? { action: m[1] as Button['action'], bookingId: Number(m[2]) } : null;
}

/** «/start abc123», «/start@PartScopeBot abc123» → код; «/start» без коду → '' ; інше → null */
export function parseStartCommand(text: string | undefined): string | null {
  const m = /^\/start(?:@\w+)?(?:\s+([A-Za-z0-9_-]{1,64}))?\s*$/.exec(text?.trim() ?? '');
  if (!m) return null;
  return m[1] ?? '';
}
