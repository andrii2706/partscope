import type { Slot } from '../types';
import { Spinner } from './ui';

const WD = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const MONTHS = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];

export function addDaysIso(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function todayIso(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function dayLabel(date: string): {
  wd: string;
  day: string;
  month: string;
  isWeekend: boolean;
} {
  const d = new Date(`${date}T12:00:00Z`);
  const wd = d.getUTCDay();
  return {
    wd: WD[wd]!,
    day: String(d.getUTCDate()),
    month: MONTHS[d.getUTCMonth()]!,
    isWeekend: wd === 0 || wd === 6,
  };
}

export function formatDateLong(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return d.toLocaleDateString('uk-UA', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

/** Стрічка днів: обрати дату */
export function DayStrip({
  from,
  days,
  value,
  onChange,
  counts,
  closed,
}: {
  from: string;
  days: number;
  value: string;
  onChange: (d: string) => void;
  counts?: Record<string, number>;
  closed?: (date: string) => boolean;
}) {
  return (
    <div className="-mx-4 grid auto-cols-[minmax(3.5rem,1fr)] grid-flow-col gap-1.5 overflow-x-auto px-4 pb-1 pt-2 [scrollbar-width:none] sm:mx-0 sm:px-0">
      {Array.from({ length: days }, (_, i) => addDaysIso(from, i)).map((d) => {
        const l = dayLabel(d);
        const active = d === value;
        const isClosed = closed?.(d);
        return (
          <button
            key={d}
            type="button"
            onClick={() => onChange(d)}
            className={`relative flex flex-col items-center rounded-lg py-2 text-sm transition-colors duration-150 ${
              active
                ? 'bg-accent text-white'
                : isClosed
                  ? 'bg-transparent text-stone-400 ring-1 ring-inset ring-stone-200 hover:bg-stone-100'
                  : 'bg-white ring-1 ring-line hover:bg-stone-50 hover:ring-stone-300'
            }`}
            title={isClosed ? 'Вихідний' : undefined}
          >
            <span className={`text-xs ${active ? 'text-white/80' : isClosed ? '' : 'text-muted'}`}>{l.wd}</span>
            <span className="text-lg font-semibold leading-tight">{l.day}</span>
            <span className={`text-[11px] ${active ? 'text-white/80' : isClosed ? '' : 'text-muted'}`}>{l.month}</span>
            {!!counts?.[d] && (
              <span
                className={`absolute -right-1 -top-1 min-w-5 rounded-full px-1 text-center text-[10px] font-semibold leading-5 ring-2 ring-paper ${
                  active ? 'bg-white text-accent' : 'bg-accent text-white'
                }`}
              >
                {counts[d]}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Сітка вільного часу */
export function SlotGrid({
  slots,
  value,
  onChange,
  loading,
  showFree,
}: {
  slots: Slot[] | null;
  value: string | null;
  onChange: (t: string) => void;
  loading?: boolean;
  showFree?: boolean;
}) {
  if (loading || !slots) return <Spinner />;
  if (slots.length === 0) return <p className="rounded-xl bg-stone-100 px-4 py-3 text-sm text-muted">На цей день вільного часу немає.</p>;
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {slots.map((s) => {
        const full = s.free === 0;
        const active = value === s.time;
        return (
          <button
            key={s.time}
            type="button"
            onClick={() => onChange(s.time)}
            className={`rounded-lg px-2 py-2 text-sm font-medium tabular-nums transition-colors duration-150 ${
              active
                ? 'bg-accent text-white'
                : full
                  ? 'bg-stone-100 text-stone-400 line-through'
                  : 'bg-white ring-1 ring-line hover:bg-accent-soft hover:text-accent hover:ring-accent/30'
            }`}
            title={showFree && s.free !== undefined ? (full ? 'Усі пости зайняті' : `Вільно постів: ${s.free}`) : undefined}
          >
            {s.time}
            {showFree && s.free !== undefined && !full && <span className="ml-1 text-[10px] font-normal opacity-60">×{s.free}</span>}
          </button>
        );
      })}
    </div>
  );
}
