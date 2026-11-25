import { and, eq, gt, lt, ne, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { bookings, stations, type WorkHours } from '../db/schema.js';
import { addDays, minutesToTime, timeToMinutes, weekdayOf, zonedDateInfo, zonedToUtc } from '../lib/time.js';

type Station = typeof stations.$inferSelect;

export interface Slot {
  time: string;
  startAt: string;
  endAt: string;
  /** Скільки ще авто можна записати на цей час */
  free: number;
}

export const DEFAULT_WORK_HOURS: WorkHours = {
  '1': { open: '09:00', close: '18:00' },
  '2': { open: '09:00', close: '18:00' },
  '3': { open: '09:00', close: '18:00' },
  '4': { open: '09:00', close: '18:00' },
  '5': { open: '09:00', close: '18:00' },
  '6': { open: '10:00', close: '15:00' },
  '7': null,
};

/** Сьогоднішня дата в поясі СТО */
export function stationToday(station: Pick<Station, 'timezone'>, now = new Date()): string {
  return zonedDateInfo(now, station.timezone).date;
}

/** Сітка слотів на день з урахуванням робочих годин і вже зроблених записів */
export async function slotsForDay(
  db: Db,
  station: Station,
  date: string,
  opts: { forClients: boolean; now?: Date },
): Promise<Slot[]> {
  const hours = station.workHours[String(weekdayOf(date))];
  if (!hours) return [];
  const now = opts.now ?? new Date();
  const today = stationToday(station, now);
  if (opts.forClients && (date < today || date > addDays(today, station.bookingDaysAhead))) return [];

  const dayStart = zonedToUtc(date, '00:00', station.timezone);
  const dayEnd = zonedToUtc(addDays(date, 1), '00:00', station.timezone);
  const existing = await db
    .select({ startAt: bookings.startAt, endAt: bookings.endAt })
    .from(bookings)
    .where(
      and(
        eq(bookings.stationId, station.id),
        ne(bookings.status, 'cancelled'),
        lt(bookings.startAt, dayEnd),
        gt(bookings.endAt, dayStart),
      ),
    );

  const slots: Slot[] = [];
  const open = timeToMinutes(hours.open);
  const close = timeToMinutes(hours.close);
  // Клієнт не може записатися на «через 5 хвилин» — мінімум за годину
  const minStart = opts.forClients ? now.getTime() + 60 * 60_000 : 0;

  for (let m = open; m + station.slotMinutes <= close; m += station.slotMinutes) {
    const start = zonedToUtc(date, minutesToTime(m), station.timezone);
    const end = new Date(start.getTime() + station.slotMinutes * 60_000);
    if (start.getTime() < minStart) continue;
    const busy = existing.filter((b) => b.startAt < end && b.endAt > start).length;
    slots.push({
      time: minutesToTime(m),
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      free: Math.max(0, station.bays - busy),
    });
  }
  return slots;
}

/**
 * Створення запису з перевіркою вільного місця. Рядок СТО блокується (FOR UPDATE),
 * тож два клієнти не займуть останнє місце одночасно.
 */
export async function createBookingSafely(
  db: Db,
  stationId: number,
  values: Omit<typeof bookings.$inferInsert, 'stationId'>,
  opts: { enforceCapacity: boolean },
): Promise<typeof bookings.$inferSelect> {
  return db.transaction(async (tx) => {
    const [station] = await tx.select().from(stations).where(eq(stations.id, stationId)).for('update');
    if (!station) throw new Error('СТО не знайдено');
    if (opts.enforceCapacity) {
      const [{ busy } = { busy: 0 }] = await tx
        .select({ busy: sql<number>`count(*)::int` })
        .from(bookings)
        .where(
          and(
            eq(bookings.stationId, stationId),
            ne(bookings.status, 'cancelled'),
            lt(bookings.startAt, values.endAt),
            gt(bookings.endAt, values.startAt),
          ),
        );
      if (busy >= station.bays) throw new SlotTakenError();
    }
    const [row] = await tx
      .insert(bookings)
      .values({ ...values, stationId })
      .returning();
    return row!;
  });
}

export class SlotTakenError extends Error {
  constructor() {
    super('Цей час уже зайняли. Оберіть інший.');
  }
}
