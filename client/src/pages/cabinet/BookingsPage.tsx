import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { CalendarIcon, CarIcon, CheckIcon, ChevronIcon, ClockIcon, PhoneIcon, PlusIcon } from '../../components/icons';
import { addDaysIso, DayStrip, dayLabel, formatDateLong, SlotGrid, todayIso } from '../../components/SlotPicker';
import { Badge, Button, EmptyState, ErrorNote, Field, IconButton, Input, Modal, Select, Spinner, Textarea } from '../../components/ui';
import { useToast } from '../../lib/toast';
import { useVehicle } from '../../lib/vehicle';
import type { Booking, BookingStatus, CarListItem, Slot, Station } from '../../types';

const STATUS: Record<BookingStatus, { label: string; tone: 'accent' | 'ok' | 'neutral' | 'danger' | 'info' }> = {
  new: { label: 'Новий', tone: 'accent' },
  confirmed: { label: 'Підтверджено', tone: 'ok' },
  done: { label: 'Виконано', tone: 'neutral' },
  cancelled: { label: 'Скасовано', tone: 'neutral' },
};

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('uk-UA', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Kyiv',
  });
const dateOf = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' });

function NewBookingModal({
  open,
  onClose,
  onCreated,
  defaultDate,
  cars,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  defaultDate: string;
  cars: CarListItem[];
}) {
  const [date, setDate] = useState(defaultDate);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [carId, setCarId] = useState<number | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [carText, setCarText] = useState('');
  const [comment, setComment] = useState('');
  const [overbook, setOverbook] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setDate(defaultDate);
  }, [open, defaultDate]);
  useEffect(() => {
    if (!open) return;
    setSlots(null);
    setTime(null);
    api.station
      .slots(date)
      .then((r) => setSlots(r.slots))
      .catch(() => setSlots([]));
  }, [date, open]);

  const pickCar = (id: number | null) => {
    setCarId(id);
    const c = cars.find((x) => x.id === id);
    if (c) {
      setClientName(c.ownerName ?? '');
      setClientPhone(c.ownerPhone ?? '');
      setCarText(c.title);
    }
  };

  const slot = slots?.find((s) => s.time === time);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!time) return setError('Оберіть час');
    setError(null);
    setBusy(true);
    try {
      await api.station.createBooking({
        date,
        time,
        carId,
        clientName,
        clientPhone,
        carText,
        comment,
        allowOverbook: overbook,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Новий запис" wide>
      <form onSubmit={submit} className="space-y-5">
        <div className="space-y-2">
          <div className="text-sm font-medium">Дата і час</div>
          <DayStrip from={todayIso()} days={21} value={date} onChange={setDate} />
          <SlotGrid slots={slots} value={time} onChange={setTime} showFree />
          {slot?.free === 0 && (
            <label className="flex items-center gap-2 text-sm text-warn">
              <input type="checkbox" checked={overbook} onChange={(e) => setOverbook(e.target.checked)} />
              Усі пости на цей час зайняті — записати понад ліміт
            </label>
          )}
        </div>
        <Field label="Авто з бази" hint="Або заповніть дані клієнта вручну нижче">
          <Select value={carId ?? ''} onChange={(e) => pickCar(Number(e.target.value) || null)}>
            <option value="">— нове / не з бази —</option>
            {cars.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} {c.plate ? `· ${c.plate}` : ''} {c.ownerName ? `· ${c.ownerName}` : ''}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Клієнт">
            <Input value={clientName} onChange={(e) => setClientName(e.target.value)} required />
          </Field>
          <Field label="Телефон">
            <Input value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} required inputMode="tel" />
          </Field>
          <Field label="Авто">
            <Input value={carText} onChange={(e) => setCarText(e.target.value)} placeholder="Golf 7, BC 1234 AB" />
          </Field>
        </div>
        <Field label="Що робимо">
          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Заміна колодок, діагностика ходової…" />
        </Field>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Скасувати
          </Button>
          <Button variant="primary" loading={busy} disabled={!time}>
            Записати {time ? `на ${time}` : ''}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function BookingCard({ b, onChanged }: { b: Booking; onChanged: () => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const { setModificationId } = useVehicle();
  const [busy, setBusy] = useState(false);
  const set = async (status: BookingStatus) => {
    setBusy(true);
    try {
      await api.station.updateBooking(b.id, { status });
      toast(`Запис: ${STATUS[status].label.toLowerCase()}`);
      onChanged();
    } catch (e) {
      toast((e as ApiError).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const s = STATUS[b.status];
  return (
    <div
      className={`group grid gap-x-4 gap-y-3 rounded-xl bg-white p-4 ring-1 ring-line transition-all duration-150 hover:ring-stone-300 sm:grid-cols-[64px_minmax(0,1fr)_auto] sm:p-5 ${
        b.status === 'cancelled' ? 'opacity-55' : ''
      }`}
    >
      <div className="flex items-baseline gap-2 sm:flex-col sm:gap-0">
        <div className="text-xl font-semibold tabular-nums">{timeOf(b.startAt)}</div>
        <div className="text-xs text-muted">до {timeOf(b.endAt)}</div>
      </div>
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{b.clientName}</span>
          <Badge tone={s.tone}>{s.label}</Badge>
          {b.source === 'online' && <span className="text-xs text-muted">записався онлайн</span>}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          <a href={`tel:${b.clientPhone}`} className="inline-flex items-center gap-1 hover:text-accent" title="Подзвонити">
            <PhoneIcon className="size-3.5" />
            {b.clientPhone}
          </a>
          {(b.carTitle || b.carText) && (
            <span className="inline-flex items-center gap-1">
              <CarIcon className="size-3.5" />
              {b.carTitle ?? b.carText} {b.carPlate && <span className="num">· {b.carPlate}</span>}
            </span>
          )}
        </div>
        {b.comment && <p className="text-sm">{b.comment}</p>}
        {b.status !== 'cancelled' && (
          <div className="pt-0.5 text-sm">
            {b.carId ? (
              <button
                type="button"
                className="text-accent hover:underline"
                onClick={async () => {
                  const car = await api.station.car(b.carId!);
                  if (car.modificationId) setModificationId(car.modificationId);
                  navigate('/');
                }}
              >
                Підібрати деталі для цього авто
              </button>
            ) : (
              <button
                type="button"
                className="text-accent hover:underline"
                onClick={async () => {
                  await api.station.bookingToCar(b.id);
                  toast('Авто додано в базу');
                  onChanged();
                }}
              >
                Зберегти авто в базу
              </button>
            )}
          </div>
        )}
      </div>
      {(b.status === 'new' || b.status === 'confirmed') && (
        <div className="flex items-center gap-1 border-t border-line pt-3 sm:self-center sm:border-0 sm:pt-0">
          {b.status === 'new' ? (
            <Button size="sm" variant="primary" icon={<CheckIcon />} onClick={() => set('confirmed')} loading={busy}>
              Підтвердити
            </Button>
          ) : (
            <Button size="sm" variant="outline" icon={<CheckIcon />} onClick={() => set('done')} loading={busy} title="Роботу виконано">
              Виконано
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="text-muted hover:!bg-red-50 hover:!text-red-700"
            onClick={() => confirm('Скасувати запис?') && set('cancelled')}
            disabled={busy}
          >
            Скасувати
          </Button>
        </div>
      )}
    </div>
  );
}

/** «18 лис – 1 гру» */
function rangeLabel(from: string, plusDays: number): string {
  const a = dayLabel(from);
  const b = dayLabel(addDaysIso(from, plusDays));
  return a.month === b.month ? `${a.day}–${b.day} ${a.month}` : `${a.day} ${a.month} – ${b.day} ${b.month}`;
}

export default function BookingsPage() {
  const [station, setStation] = useState<Station | null>(null);
  // ?date=2026-11-19 — посилання з Telegram-сповіщення відкриває потрібний день
  const [params] = useSearchParams();
  const linked = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : null;
  const [from, setFrom] = useState(linked ?? todayIso());
  const [day, setDay] = useState(linked ?? todayIso());
  const [items, setItems] = useState<Booking[] | null>(null);
  const [cars, setCars] = useState<CarListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    api.station
      .bookings(from, 14)
      .then(setItems)
      .catch((e: ApiError) => setError(e.message));
  }, [from]);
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

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const b of items ?? []) if (b.status !== 'cancelled') m[dateOf(b.startAt)] = (m[dateOf(b.startAt)] ?? 0) + 1;
    return m;
  }, [items]);
  const dayItems = (items ?? []).filter((b) => dateOf(b.startAt) === day);
  const newOnline = (items ?? []).filter((b) => b.status === 'new');
  const isClosed = (d: string) => {
    if (!station) return false;
    const wd = new Date(`${d}T12:00:00Z`).getUTCDay() || 7;
    return !station.workHours[String(wd)];
  };

  return (
    <div className="space-y-5">
      {newOnline.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-4 py-3 text-sm ring-1 ring-line">
          <span className="flex items-center gap-2">
            <span className="size-2 shrink-0 rounded-full bg-accent" aria-hidden />
            <b>{newOnline.length}</b> {newOnline.length === 1 ? 'новий запис чекає' : 'нових записів чекають'} підтвердження
          </span>
          <Button size="sm" variant="outline" onClick={() => setDay(dateOf(newOnline[0]!.startAt))}>
            Переглянути
          </Button>
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-0.5 sm:gap-1">
          <IconButton label="Попередній тиждень" onClick={() => setFrom(addDaysIso(from, -7))}>
            <ChevronIcon className="size-4 rotate-180" />
          </IconButton>
          <IconButton label="Наступний тиждень" onClick={() => setFrom(addDaysIso(from, 7))}>
            <ChevronIcon />
          </IconButton>
          <span className="ml-1 whitespace-nowrap text-sm font-medium tabular-nums">{rangeLabel(from, 13)}</span>
          {(from !== todayIso() || day !== todayIso()) && (
            <Button size="sm" variant="ghost" className="ml-1" onClick={() => (setFrom(todayIso()), setDay(todayIso()))}>
              Сьогодні
            </Button>
          )}
        </div>
        <Button variant="primary" icon={<PlusIcon />} onClick={() => setCreating(true)} className="shrink-0" title="Записати клієнта">
          <span className="hidden sm:inline">Новий запис</span>
          <span className="sm:hidden">Запис</span>
        </Button>
      </div>

      <DayStrip from={from} days={14} value={day} onChange={setDay} counts={counts} closed={isClosed} />

      {error && <ErrorNote>{error}</ErrorNote>}

      <div>
        <h2 className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
          <span className="flex items-center gap-2 whitespace-nowrap first-letter:uppercase">
            <CalendarIcon className="size-4 text-muted" />
            <span className="first-letter:uppercase">{formatDateLong(day)}</span>
          </span>
          {station && isClosed(day) && <Badge>вихідний</Badge>}
          {station && !isClosed(day) && (
            <span className="flex items-center gap-1 whitespace-nowrap text-sm font-normal text-muted">
              <ClockIcon className="size-3.5" />
              {station.workHours[String(new Date(`${day}T12:00:00Z`).getUTCDay() || 7)]?.open}–
              {station.workHours[String(new Date(`${day}T12:00:00Z`).getUTCDay() || 7)]?.close} · постів: {station.bays}
            </span>
          )}
        </h2>
        {!items ? (
          <Spinner />
        ) : dayItems.length === 0 ? (
          <EmptyState
            icon={<CalendarIcon className="size-9" />}
            title="Записів немає"
            action={
              <Button variant="outline" icon={<PlusIcon />} onClick={() => setCreating(true)}>
                Записати клієнта
              </Button>
            }
          >
            Клієнти можуть записатися самі за посиланням «Посилання для клієнтів» угорі.
          </EmptyState>
        ) : (
          <div className="space-y-2.5">
            {dayItems.map((b) => (
              <BookingCard key={b.id} b={b} onChanged={load} />
            ))}
          </div>
        )}
      </div>

      <NewBookingModal open={creating} onClose={() => setCreating(false)} onCreated={load} defaultDate={day} cars={cars} />
    </div>
  );
}
