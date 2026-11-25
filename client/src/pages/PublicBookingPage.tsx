import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { CheckIcon, ClockIcon, PhoneIcon } from '../components/icons';
import { addDaysIso, DayStrip, formatDateLong, SlotGrid, todayIso } from '../components/SlotPicker';
import { Button, ErrorNote, Field, Input, Spinner, Textarea } from '../components/ui';
import type { PublicStation, Slot } from '../types';

const DAY_SHORT = ['', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

/** Публічна сторінка СТО для онлайн-запису клієнтів: /s/<slug> */
export default function PublicBookingPage() {
  const { slug = '' } = useParams();
  const [station, setStation] = useState<PublicStation | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [date, setDate] = useState(todayIso());
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [form, setForm] = useState({ clientName: '', clientPhone: '', carText: '', comment: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ date: string; time: string } | null>(null);

  useEffect(() => {
    api.public
      .station(slug)
      .then(async (s) => {
        document.title = `Запис на ${s.name}`;
        // Одразу відкриваємо найближчий день, де ще є вільний час (а не порожнє «сьогодні»)
        for (let i = 0; i < 7; i++) {
          const d = addDaysIso(todayIso(), i);
          const r = await api.public.slots(slug, d).catch(() => null);
          if (r?.slots.length) {
            setDate(d);
            break;
          }
        }
        setStation(s);
      })
      .catch(() => setNotFound(true));
  }, [slug]);

  useEffect(() => {
    if (!station) return;
    setSlots(null);
    setTime(null);
    api.public
      .slots(slug, date)
      .then((r) => setSlots(r.slots))
      .catch(() => setSlots([]));
  }, [slug, date, station]);

  if (notFound) return <ErrorNote>Такого СТО не знайдено. Перевірте посилання.</ErrorNote>;
  if (!station) return <Spinner />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!time) return;
    setError(null);
    setBusy(true);
    try {
      await api.public.book(slug, { date, time, ...form });
      setDone({ date, time });
    } catch (err) {
      setError((err as ApiError).message);
      // слот могли зайняти — оновлюємо сітку
      api.public
        .slots(slug, date)
        .then((r) => setSlots(r.slots))
        .catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  const closed = (d: string) => !station.workHours[String(new Date(`${d}T12:00:00Z`).getUTCDay() || 7)];

  return (
    <div className="space-y-6">
      <header className="rounded-xl bg-white p-6 ring-1 ring-line">
        <div className="text-sm text-muted">Онлайн-запис</div>
        <h1 className="mt-1 text-2xl font-semibold">{station.name}</h1>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          {(station.city || station.address) && <span>{[station.city, station.address].filter(Boolean).join(', ')}</span>}
          {station.phone && (
            <a href={`tel:${station.phone}`} className="inline-flex items-center gap-1 transition hover:text-accent">
              <PhoneIcon className="size-3.5" />
              {station.phone}
            </a>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
          {Object.entries(station.workHours).map(([d, h]) => (
            <span key={d} className={`rounded-md px-2 py-0.5 ${h ? 'bg-stone-100' : 'bg-stone-50 text-stone-400'}`}>
              {DAY_SHORT[Number(d)]} {h ? `${h.open}–${h.close}` : 'вихідний'}
            </span>
          ))}
        </div>
      </header>

      {done ? (
        <div className="rounded-xl bg-white p-8 text-center ring-1 ring-line">
          <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-ok-soft text-ok">
            <CheckIcon className="size-6" />
          </div>
          <h2 className="text-xl font-semibold">Ви записані!</h2>
          <p className="mt-1 text-muted first-letter:uppercase">
            {formatDateLong(done.date)} о {done.time}
          </p>
          <p className="mt-3 text-sm text-muted">
            {station.clientSms ? 'Коли СТО підтвердить запис, ви отримаєте SMS.' : 'СТО підтвердить запис дзвінком.'} Якщо плани зміняться —
            зателефонуйте{station.phone ? ` ${station.phone}` : ''}.
          </p>
          <Button
            variant="outline"
            className="mt-5"
            onClick={() => {
              setDone(null);
              setForm({ clientName: '', clientPhone: '', carText: '', comment: '' });
            }}
          >
            Записати ще одне авто
          </Button>
        </div>
      ) : !station.onlineBooking ? (
        <ErrorNote>Онлайн-запис на цьому СТО тимчасово вимкнено. Зателефонуйте, будь ласка.</ErrorNote>
      ) : (
        <form onSubmit={submit} className="space-y-6">
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 font-semibold">
              <span className="flex size-6 items-center justify-center rounded-full bg-accent text-xs text-white">1</span>
              Оберіть день і час
            </h2>
            <DayStrip from={todayIso()} days={Math.min(station.bookingDaysAhead + 1, 30)} value={date} onChange={setDate} closed={closed} />
            <SlotGrid slots={slots} value={time} onChange={setTime} />
            {time && (
              <p className="flex items-center gap-1.5 text-sm text-ok first-letter:uppercase">
                <ClockIcon className="size-4" />
                {formatDateLong(date)}, {time} · ~{station.slotMinutes} хв
              </p>
            )}
          </section>

          <section className={`space-y-3 transition-opacity ${time ? '' : 'pointer-events-none opacity-40'}`}>
            <h2 className="flex items-center gap-2 font-semibold">
              <span className="flex size-6 items-center justify-center rounded-full bg-accent text-xs text-white">2</span>
              Ваші дані
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Ім’я">
                <Input value={form.clientName} onChange={(e) => setForm({ ...form, clientName: e.target.value })} required autoComplete="name" />
              </Field>
              <Field label="Телефон">
                <Input
                  value={form.clientPhone}
                  onChange={(e) => setForm({ ...form, clientPhone: e.target.value })}
                  required
                  placeholder="+380 67 123 45 67"
                  inputMode="tel"
                  autoComplete="tel"
                />
              </Field>
            </div>
            <Field label="Авто">
              <Input
                value={form.carText}
                onChange={(e) => setForm({ ...form, carText: e.target.value })}
                required
                placeholder="Напр. Skoda Octavia A7, 2016"
              />
            </Field>
            <Field label="Що турбує (необов’язково)">
              <Textarea
                value={form.comment}
                onChange={(e) => setForm({ ...form, comment: e.target.value })}
                placeholder="Скрипить при гальмуванні, стук спереду…"
              />
            </Field>
            {error && <ErrorNote>{error}</ErrorNote>}
            <Button variant="primary" size="lg" className="w-full" loading={busy} disabled={!time}>
              Записатися {time ? `на ${time}` : ''}
            </Button>
          </section>
        </form>
      )}
      <p className="text-center text-xs text-muted">Запис через PartScope</p>
    </div>
  );
}
