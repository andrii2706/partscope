import { background } from '../runtime.js';
import { and, eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { bookings, notifications, stations } from '../db/schema.js';
import type { Channels } from './channels.js';
import { planLowStock, planNewBooking, planStatusChange, planTest, telegramPurpose, type LowStockItem, type PlannedMessage } from './format.js';

type Station = typeof stations.$inferSelect;
type Booking = typeof bookings.$inferSelect;

/**
 * Надсилає сповіщення і пише кожну спробу в журнал (таблиця notifications).
 * Ніколи не кидає помилку назовні: невдале SMS не повинно ламати запис клієнта.
 */
export class Notifier {
  /** Ім'я бота для посилання t.me/<bot>; береться з getMe при старті */
  botUsername: string | null = null;

  constructor(
    private db: Db,
    readonly channels: Channels,
    private publicUrl: string,
  ) {}

  get modes() {
    return { telegram: this.channels.telegram.provider, sms: this.channels.sms.provider };
  }

  async init(): Promise<void> {
    if (!this.channels.telegramApi) return;
    try {
      this.botUsername = (await this.channels.telegramApi.getMe()).username;
    } catch (err) {
      console.error('Telegram-бот не відповідає (перевірте TELEGRAM_BOT_TOKEN):', (err as Error).message);
    }
  }

  private async load(bookingId: number): Promise<{ s: Station; b: Booking } | null> {
    const [row] = await this.db
      .select({ s: stations, b: bookings })
      .from(bookings)
      .innerJoin(stations, eq(stations.id, bookings.stationId))
      .where(eq(bookings.id, bookingId));
    return row ?? null;
  }

  /** Новий онлайн-запис → СТО */
  async bookingCreated(bookingId: number): Promise<number> {
    return this.safe(async () => {
      const row = await this.load(bookingId);
      if (!row) return 0;
      return this.deliverAll(row.s.id, bookingId, planNewBooking(row.s, row.b, this.publicUrl));
    });
  }

  /** Запис підтверджено/скасовано → клієнту */
  async bookingStatusChanged(bookingId: number, status: string): Promise<number> {
    return this.safe(async () => {
      const row = await this.load(bookingId);
      if (!row) return 0;
      return this.deliverAll(row.s.id, bookingId, planStatusChange(row.s, row.b, status));
    });
  }

  private async loadStation(stationId: number): Promise<Station | null> {
    const [s] = await this.db.select().from(stations).where(eq(stations.id, stationId));
    return s ?? null;
  }

  async test(stationId: number): Promise<PlannedMessage[]> {
    const s = await this.loadStation(stationId);
    if (!s) return [];
    const plan = planTest(s);
    await this.deliverAll(s.id, null, plan);
    return plan;
  }

  async telegramLinked(stationId: number): Promise<void> {
    await this.safe(async () => {
      const s = await this.loadStation(stationId);
      if (!s?.telegramChatId) return 0;
      return this.deliverAll(s.id, null, [
        {
          event: 'telegram_linked',
          audience: 'station',
          channel: 'telegram',
          recipient: s.telegramChatId,
          recipientRaw: s.telegramChatId,
          text: `✅ PartScope підключено для «${s.name}».\nСюди приходитимуть ${telegramPurpose(s)}.\nВідключити: /stop`,
        },
      ]);
    });
  }

  /** Позиції складу щойно опустилися нижче мінімуму → постачальнику */
  async stockLow(stationId: number, items: LowStockItem[]): Promise<number> {
    return this.safe(async () => {
      const s = await this.loadStation(stationId);
      if (!s) return 0;
      return this.deliverAll(s.id, null, planLowStock(s, items, this.publicUrl));
    });
  }

  private async safe(fn: () => Promise<number>): Promise<number> {
    try {
      return await fn();
    } catch (err) {
      console.error('Сповіщення не надіслано:', err);
      return 0;
    }
  }

  private async deliverAll(stationId: number, bookingId: number | null, plan: PlannedMessage[]): Promise<number> {
    let ok = 0;
    for (const m of plan) if (await this.deliver(stationId, bookingId, m)) ok++;
    return ok;
  }

  private async deliver(stationId: number, bookingId: number | null, m: PlannedMessage): Promise<boolean> {
    const channel = this.channels[m.channel];
    const base = {
      stationId,
      bookingId,
      event: m.event,
      audience: m.audience,
      channel: m.channel,
      recipient: m.recipient ?? m.recipientRaw,
      text: m.text,
      buttons: m.buttons && bookingId ? m.buttons : null,
      provider: channel.provider,
    } as const;
    if (!m.recipient) {
      await this.db
        .insert(notifications)
        .values({ ...base, status: 'failed', error: 'Некоректний номер телефону (потрібен український, напр. +380 67 123 45 67)' });
      return false;
    }
    try {
      const r = await channel.send(m.recipient, { text: m.text, buttons: m.buttons, bookingId });
      await this.db.insert(notifications).values({ ...base, status: 'sent', externalId: r.externalId ?? null });
      return true;
    } catch (err) {
      await this.db.insert(notifications).values({ ...base, status: 'failed', error: (err as Error).message.slice(0, 500) });
      return false;
    }
  }
}

export type BookingStatus = Booking['status'];
/** Що кабінет може змінити в записі */
export type BookingPatch = Partial<
  Pick<Booking, 'status' | 'carId' | 'clientId' | 'comment' | 'kind' | 'problem' | 'mileageKm' | 'modificationId' | 'vin' | 'partsStatus'>
>;

/**
 * Зміна статусу запису з кабінету чи з кнопки в Telegram. Повертає оновлений запис або null.
 * Сповіщення клієнту йде у фоні.
 */
export async function setBookingStatus(
  db: Db,
  notifier: Notifier | null,
  stationId: number,
  bookingId: number,
  patch: BookingPatch,
): Promise<Booking | null> {
  const [before] = await db
    .select({ status: bookings.status })
    .from(bookings)
    .where(and(eq(bookings.id, bookingId), eq(bookings.stationId, stationId)));
  if (!before) return null;
  const [b] = await db
    .update(bookings)
    .set(patch)
    .where(and(eq(bookings.id, bookingId), eq(bookings.stationId, stationId)))
    .returning();
  if (b && notifier && patch.status && patch.status !== before.status) background(notifier.bookingStatusChanged(b.id, patch.status), 'сповіщення');
  return b ?? null;
}
