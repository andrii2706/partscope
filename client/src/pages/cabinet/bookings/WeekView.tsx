import { dayLabel, todayIso } from '../../../components/SlotPicker';
import { bookingDate, bookingTime, PARTS_STATUS_VIEW } from '../../../lib/bookings';
import type { Booking } from '../../../types';
import { BOOKING_STATUS, KindBadge } from './BookingCard';

function WeekRow({ booking, onOpen }: { booking: Booking; onOpen: () => void }) {
  const parts = booking.partsStatus ? PARTS_STATUS_VIEW[booking.partsStatus] : null;
  const status = BOOKING_STATUS[booking.status];
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={`min-h-11 w-full space-y-0.5 rounded-lg bg-white px-2.5 py-2 text-left text-sm ring-1 ring-line hover:bg-stone-50 ${
          booking.status === 'cancelled' ? 'opacity-55' : ''
        }`}
      >
        <span className="flex items-center justify-between gap-1">
          <span className="font-semibold tabular-nums">{bookingTime(booking.startAt)}</span>
          <KindBadge booking={booking} />
        </span>
        <span className="block truncate">{booking.clientName}</span>
        <span className="block truncate text-xs text-muted">
          {status.sign} {status.label}
          {parts && ` · ${parts.sign} ${parts.label}`}
        </span>
      </button>
    </li>
  );
}

/** Тиждень записів: на широкому екрані — 7 колонок, на телефоні — дні списком */
export function WeekView({ days, bookings, onOpenDay }: { days: string[]; bookings: Booking[]; onOpenDay: (day: string) => void }) {
  const today = todayIso();
  return (
    <div className="grid gap-3 lg:grid-cols-7 lg:gap-2">
      {days.map((day) => {
        const items = bookings.filter((b) => bookingDate(b.startAt) === day);
        const label = dayLabel(day);
        return (
          <section key={day} className="space-y-1.5">
            <button
              type="button"
              onClick={() => onOpenDay(day)}
              className={`flex min-h-11 w-full items-baseline gap-1.5 rounded-lg px-2 text-left text-sm hover:bg-stone-100 ${day === today ? 'text-accent' : ''}`}
            >
              <span className="font-semibold">{label.wd}</span>
              <span>
                {label.day} {label.month}
              </span>
              <span className="ml-auto text-xs text-muted">{items.length ? `${items.length} зап.` : 'вільно'}</span>
            </button>
            {items.length > 0 && (
              <ul className="space-y-1.5">
                {items.map((b) => (
                  <WeekRow key={b.id} booking={b} onOpen={() => onOpenDay(day)} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
