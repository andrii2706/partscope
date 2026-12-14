/** Записи на СТО: тип запису, статус деталей, підказки для опису поломки, параметри запису з «Моїх авто» */
import type { Axle, BookingKind, PartsStatus, Side } from '../types';

type Tone = 'neutral' | 'accent' | 'ok' | 'warn';

export const BOOKING_KIND_VIEW: Record<BookingKind, { label: string; badge: string; tone: Tone }> = {
  maintenance: { label: 'Планове ТО', badge: 'ТО', tone: 'neutral' },
  repair: { label: 'Поломка', badge: 'Поломка', tone: 'warn' },
};

/** Статус деталей: знак + слово (не лише колір) */
export const PARTS_STATUS_VIEW: Record<PartsStatus, { sign: string; label: string; tone: Tone }> = {
  to_order: { sign: '○', label: 'Треба замовити', tone: 'warn' },
  ordered: { sign: '◐', label: 'Замовлено', tone: 'accent' },
  at_station: { sign: '●', label: 'Деталі на СТО', tone: 'ok' },
};

export const PARTS_STATUS_ORDER: PartsStatus[] = ['to_order', 'ordered', 'at_station'];

/** Підказки для «Що турбує?»: як зазвичай описують поломку */
export const PROBLEM_HINTS = ['стукає спереду справа', 'скрипить при гальмуванні', 'стукає граната при повороті', 'гуде на швидкості', 'тече масло'];

export function appendHint(problem: string, hint: string): string {
  const text = problem.trim();
  if (!text) return hint;
  if (text.includes(hint)) return text;
  return `${text}, ${hint}`;
}

const AXLE_WORD: Record<Axle, string> = { front: 'спереду', rear: 'ззаду' };
const SIDE_WORD: Record<Side, string> = { left: 'зліва', right: 'справа' };

/** «спереду справа» — як у рядках кошторису */
export const suggestionPosition = (side: Side | null, axle: Axle | null): string =>
  [axle && AXLE_WORD[axle], side && SIDE_WORD[side]].filter(Boolean).join(' ');

const DAYS_IN_WEEK = 7;
const MS_PER_DAY = 86_400_000;

const isoPlusDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * MS_PER_DAY).toISOString().slice(0, 10);

/** Дні тижня (пн–нд), до якого належить дата */
export function weekOf(day: string): string[] {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay() || DAYS_IN_WEEK;
  const monday = isoPlusDays(day, 1 - weekday);
  return Array.from({ length: DAYS_IN_WEEK }, (_, i) => isoPlusDays(monday, i));
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;

/** Адреса сторінки запису (/s/<slug>) чи сама адреса-slug; null — це не сторінка СТО */
export function stationSlugFrom(input: string): string | null {
  const text = input.trim().toLowerCase();
  const fromPath = /(?:^|\/)s\/([^/?#\s]+)/.exec(text)?.[1];
  const slug = fromPath ?? text;
  return SLUG.test(slug) ? slug : null;
}

// ===================== Запис із «Моїх авто» =====================

export interface BookingPrefill {
  kind: BookingKind | null;
  carText: string;
  modificationId: number | null;
  vin: string | null;
  clientName: string;
}

const VIN = /^[A-HJ-NPR-Z0-9]{17}$/;
const isKind = (v: string | null): v is BookingKind => v === 'maintenance' || v === 'repair';

export function bookingPrefillQuery(prefill: BookingPrefill): string {
  const entries: Array<[string, string | number | null]> = [
    ['kind', prefill.kind],
    ['car', prefill.carText.trim()],
    ['mod', prefill.modificationId],
    ['vin', prefill.vin],
    ['name', prefill.clientName.trim()],
  ];
  return new URLSearchParams(entries.filter((e): e is [string, string | number] => !!e[1]).map(([k, v]) => [k, String(v)])).toString();
}

export function readBookingPrefill(params: URLSearchParams): BookingPrefill {
  const kind = params.get('kind');
  const mod = Number(params.get('mod'));
  const vin = params.get('vin')?.toUpperCase() ?? '';
  return {
    kind: isKind(kind) ? kind : null,
    carText: params.get('car')?.slice(0, 120) ?? '',
    modificationId: Number.isInteger(mod) && mod > 0 ? mod : null,
    vin: VIN.test(vin) ? vin : null,
    clientName: params.get('name')?.slice(0, 80) ?? '',
  };
}

/** «182 000 км» → 182000; без цифр — null */
export function parseMileage(text: string): number | null {
  const digits = text.replace(/\D/g, '');
  return digits ? Number(digits) : null;
}

const STATION_TIME_ZONE = 'Europe/Kyiv';

/** «09:00» за часом СТО */
export const bookingTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit', timeZone: STATION_TIME_ZONE });

/** «2026-12-16» — день запису за часом СТО */
export const bookingDate = (iso: string): string => new Date(iso).toLocaleDateString('sv-SE', { timeZone: STATION_TIME_ZONE });

const RECENT_STATIONS_MAX = 5;

/** Список останніх СТО (адреси сторінок) після нового запису */
export const withRecentStation = (recent: readonly string[], slug: string): string[] =>
  [slug, ...recent.filter((s) => s !== slug)].slice(0, RECENT_STATIONS_MAX);
