import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { CalendarIcon, ChevronIcon, ClockIcon, PlusIcon } from '../../components/icons';
import { addDaysIso, DayStrip, dayLabel, formatDateLong, todayIso } from '../../components/SlotPicker';
import { Badge, Button, EmptyState, ErrorNote, IconButton, Spinner, Tabs } from '../../components/ui';
import { bookingDate, weekOf } from '../../lib/bookings';
import type { Booking, CarListItem, Station } from '../../types';
import { BookingCard } from './bookings/BookingCard';
import { NewBookingModal } from './bookings/NewBookingModal';
import { WeekView } from './bookings/WeekView';

type View = 'day' | 'week';
const DAY_RANGE = 14;
const WEEK = 7;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** «18 лис – 1 гру» */
function rangeLabel(from: string, plusDays: number): string {
  const a = dayLabel(from);
  const b = dayLabel(addDaysIso(from, plusDays));
  return a.month === b.month ? `${a.day}–${b.day} ${a.month}` : `${a.day} ${a.month} – ${b.day} ${b.month}`;
}

const weekdayOf = (day: string) => String(new Date(`${day}T12:00:00Z`).getUTCDay() || WEEK);

function DayHeader({ day, station }: { day: string; station: Station | null }) {
  const hours = station?.workHours[weekdayOf(day)];
  return (
    <h2 className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
      <span className="flex items-center gap-2 whitespace-nowrap">
        <CalendarIcon className="size-4 text-muted" />
        <span className="first-letter:uppercase">{formatDateLong(day)}</span>
      </span>
      {station && !hours && <Badge>вихідний</Badge>}
      {station && hours && (
        <span className="flex items-center gap-1 whitespace-nowrap text-sm font-normal text-muted">
          <ClockIcon className="size-3.5" />
          {hours.open}–{hours.close} · постів: {station.bays}
        </span>
      )}
    </h2>
  );
}

export default function BookingsPage() {
  const [station, setStation] = useState<Station | null>(null);
  // ?date=2026-11-19 — посилання з Telegram-сповіщення відкриває потрібний день; ?view=week — тиждень
  const [params, setParams] = useSearchParams();
  const linked = ISO_DATE.test(params.get('date') ?? '') ? params.get('date')! : null;
  const view: View = params.get('view') === 'week' ? 'week' : 'day';
  const [from, setFrom] = useState(linked ?? todayIso());
  const [day, setDay] = useState(linked ?? todayIso());
  const [items, setItems] = useState<Booking[] | null>(null);
  const [cars, setCars] = useState<CarListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const week = useMemo(() => weekOf(day), [day]);
  const [rangeFrom, rangeDays] = view === 'week' ? [week[0]!, WEEK] : [from, DAY_RANGE];

  const load = useCallback(() => {
    api.station
      .bookings(rangeFrom, rangeDays)
      .then((list) => {
        setItems(list);
        setError(null);
      })
      .catch((e: ApiError) => setError(e.message));
  }, [rangeFrom, rangeDays]);
  useEffect(load, [load]);
  useEffect(() => {
    api.station
      .get()
      .then(setStation)
      .catch(() => {});
    api.station
      .cars()
      .then(setCars)
      .catch(() => {});
  }, []);

  const replace = (updated: Booking) => setItems((list) => list?.map((b) => (b.id === updated.id ? updated : b)) ?? list);
  const setView = (next: View) => setParams((p) => (next === 'week' ? p.set('view', 'week') : p.delete('view'), p), { replace: true });
  const openDay = (d: string) => {
    setDay(d);
    setFrom(d < from || d >= addDaysIso(from, DAY_RANGE) ? d : from);
    setView('day');
  };
  const shift = (days: number) => (view === 'week' ? setDay(addDaysIso(day, days)) : setFrom(addDaysIso(from, days)));
  const resetToToday = () => {
    setFrom(todayIso());
    setDay(todayIso());
  };

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const b of items ?? []) if (b.status !== 'cancelled') m[bookingDate(b.startAt)] = (m[bookingDate(b.startAt)] ?? 0) + 1;
    return m;
  }, [items]);
  const dayItems = (items ?? []).filter((b) => bookingDate(b.startAt) === day);
  const newOnline = (items ?? []).filter((b) => b.status === 'new');
  const isClosed = (d: string) => !!station && !station.workHours[weekdayOf(d)];
  const atToday = view === 'week' ? week.includes(todayIso()) : from === todayIso() && day === todayIso();

  return (
    <div className="space-y-5">
      {newOnline.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-4 py-3 text-sm ring-1 ring-line">
          <span className="flex items-center gap-2">
            <span className="size-2 shrink-0 rounded-full bg-accent" aria-hidden />
            <b>{newOnline.length}</b> {newOnline.length === 1 ? 'новий запис чекає' : 'нових записів чекають'} підтвердження
          </span>
          <Button size="sm" variant="outline" className="max-sm:h-11" onClick={() => openDay(bookingDate(newOnline[0]!.startAt))}>
            Переглянути
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-0.5 sm:gap-1">
          <IconButton label={view === 'week' ? 'Попередній тиждень' : 'Попередні дні'} className="max-sm:size-11" onClick={() => shift(-WEEK)}>
            <ChevronIcon className="size-4 rotate-180" />
          </IconButton>
          <IconButton label={view === 'week' ? 'Наступний тиждень' : 'Наступні дні'} className="max-sm:size-11" onClick={() => shift(WEEK)}>
            <ChevronIcon />
          </IconButton>
          <span className="ml-1 whitespace-nowrap text-sm font-medium tabular-nums">
            {view === 'week' ? rangeLabel(week[0]!, WEEK - 1) : rangeLabel(from, DAY_RANGE - 1)}
          </span>
          {!atToday && (
            <Button size="sm" variant="ghost" className="ml-1 max-sm:h-11" onClick={resetToToday}>
              Сьогодні
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Tabs<View>
            value={view}
            onChange={setView}
            items={[
              ['day', 'День'],
              ['week', 'Тиждень'],
            ]}
          />
          <Button variant="primary" icon={<PlusIcon />} onClick={() => setCreating(true)} className="shrink-0 max-sm:h-11" title="Записати клієнта">
            <span className="hidden sm:inline">Новий запис</span>
            <span className="sm:hidden">Запис</span>
          </Button>
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      {view === 'week' ? (
        items ? (
          <WeekView days={week} bookings={items} onOpenDay={openDay} />
        ) : (
          <Spinner />
        )
      ) : (
        <>
          <DayStrip from={from} days={DAY_RANGE} value={day} onChange={setDay} counts={counts} closed={isClosed} />
          <div>
            <DayHeader day={day} station={station} />
            {!items ? (
              <Spinner />
            ) : dayItems.length === 0 ? (
              <EmptyState
                icon={<CalendarIcon className="size-9" />}
                title="Записів немає"
                action={
                  <Button variant="outline" icon={<PlusIcon />} className="max-sm:h-11" onClick={() => setCreating(true)}>
                    Записати клієнта
                  </Button>
                }
              >
                Клієнти можуть записатися самі за посиланням «Посилання для клієнтів» угорі.
              </EmptyState>
            ) : (
              <div className="space-y-2.5">
                {dayItems.map((b) => (
                  <BookingCard key={b.id} booking={b} onChanged={replace} onReload={load} />
                ))}
              </div>
            )}
          </div>
        </>
      )}

      <NewBookingModal open={creating} onClose={() => setCreating(false)} onCreated={load} defaultDate={day} cars={cars} />
    </div>
  );
}
