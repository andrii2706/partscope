import { useState } from 'react';
import { api, ApiError } from '../../../api';
import { CarIcon, CheckIcon, PhoneIcon, UserIcon } from '../../../components/icons';
import { Badge, Button } from '../../../components/ui';
import { BOOKING_KIND_VIEW, bookingTime } from '../../../lib/bookings';
import { useToast } from '../../../lib/toast';
import type { Booking, BookingStatus } from '../../../types';
import { BookingParts } from './BookingParts';

export const BOOKING_STATUS: Record<BookingStatus, { sign: string; label: string; tone: 'accent' | 'ok' | 'neutral' }> = {
  new: { sign: '●', label: 'Новий', tone: 'accent' },
  confirmed: { sign: '●', label: 'Підтверджено', tone: 'ok' },
  done: { sign: '✓', label: 'Виконано', tone: 'neutral' },
  cancelled: { sign: '×', label: 'Скасовано', tone: 'neutral' },
};

const groupDigits = (n: number) => n.toLocaleString('uk-UA');

export function KindBadge({ booking }: { booking: Pick<Booking, 'kind'> }) {
  const view = BOOKING_KIND_VIEW[booking.kind];
  return <Badge tone={view.tone}>{view.badge}</Badge>;
}

function StatusActions({ booking, onChanged }: { booking: Booking; onChanged: (b: Booking) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const set = async (status: BookingStatus) => {
    setBusy(true);
    try {
      onChanged(await api.station.updateBooking(booking.id, { status }));
      toast(`Запис: ${BOOKING_STATUS[status].label.toLowerCase()}`);
    } catch (e) {
      toast((e as ApiError).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  if (booking.status !== 'new' && booking.status !== 'confirmed') return null;
  return (
    <div className="flex items-center gap-1 border-t border-line pt-3 sm:self-start sm:border-0 sm:pt-0">
      {booking.status === 'new' ? (
        <Button size="sm" variant="outline" icon={<CheckIcon />} className="max-sm:h-11" onClick={() => void set('confirmed')} loading={busy}>
          Підтвердити
        </Button>
      ) : (
        <Button
          size="sm"
          variant="outline"
          icon={<CheckIcon />}
          className="max-sm:h-11"
          onClick={() => void set('done')}
          loading={busy}
          title="Роботу виконано"
        >
          Виконано
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        className="text-muted hover:!bg-red-50 hover:!text-red-700 max-sm:h-11"
        onClick={() => confirm('Скасувати запис?') && void set('cancelled')}
        disabled={busy}
      >
        Скасувати
      </Button>
    </div>
  );
}

function CarLine({ booking, onSaved }: { booking: Booking; onSaved: () => void }) {
  const toast = useToast();
  const saveCar = async () => {
    try {
      await api.station.bookingToCar(booking.id);
      toast('Авто додано в базу');
      onSaved();
    } catch (e) {
      toast((e as ApiError).message, 'error');
    }
  };
  const title = booking.carTitle ?? booking.carText;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1">
      <CarIcon className="size-3.5" />
      {title ?? 'Авто не вказано'} {booking.carPlate && <span className="num">· {booking.carPlate}</span>}
      {booking.mileageKm ? <span>· {groupDigits(booking.mileageKm)} км</span> : null}
      {!booking.carId && booking.status !== 'cancelled' && (
        <button type="button" className="ml-1 text-accent hover:underline" onClick={() => void saveCar()}>
          Зберегти в базу
        </button>
      )}
    </span>
  );
}

/** Картка запису: час, клієнт, авто, що турбує, деталі й кошторис */
export function BookingCard({ booking, onChanged, onReload }: { booking: Booking; onChanged: (b: Booking) => void; onReload: () => void }) {
  const status = BOOKING_STATUS[booking.status];
  return (
    <div
      className={`grid gap-x-4 gap-y-3 rounded-xl bg-white p-4 ring-1 ring-line sm:grid-cols-[64px_minmax(0,1fr)_auto] sm:p-5 ${
        booking.status === 'cancelled' ? 'opacity-55' : ''
      }`}
    >
      <div className="flex items-baseline gap-2 sm:flex-col sm:gap-0">
        <div className="text-xl font-semibold tabular-nums">{bookingTime(booking.startAt)}</div>
        <div className="text-xs text-muted">до {bookingTime(booking.endAt)}</div>
      </div>
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 font-semibold">
            <UserIcon className="size-3.5 text-muted" />
            {booking.clientName}
          </span>
          <KindBadge booking={booking} />
          <Badge tone={status.tone}>
            {status.sign} {status.label}
          </Badge>
          {booking.source === 'online' && <span className="text-xs text-muted">записався онлайн</span>}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          <a href={`tel:${booking.clientPhone}`} className="inline-flex min-h-6 items-center gap-1 hover:text-accent" title="Подзвонити">
            <PhoneIcon className="size-3.5" />
            {booking.clientPhone}
          </a>
          <CarLine booking={booking} onSaved={onReload} />
        </div>
        {booking.problem && (
          <p className="text-sm">
            <span className="text-muted">Що турбує: </span>
            {booking.problem}
          </p>
        )}
        {booking.comment && <p className="text-sm text-muted">{booking.comment}</p>}
        {booking.status !== 'cancelled' && <BookingParts booking={booking} onChanged={onChanged} />}
      </div>
      <StatusActions booking={booking} onChanged={onChanged} />
    </div>
  );
}
