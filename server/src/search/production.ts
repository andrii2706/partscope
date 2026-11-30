/**
 * Дата випуску авто й зміни конструкції протягом випуску.
 *
 * Місяць зберігається як РРРРММ (201506). Діапазон — { from, to } включно;
 * «лише рік» — { from: 201601, to: 201612 }.
 * Деталь із прив'язкою «з 06.2015» підходить авто, випущеним 06.2015 і пізніше.
 */

export interface ProdRange {
  from: number;
  to: number;
}

export const ANY_RANGE: ProdRange = { from: 190001, to: 299912 };

export const ym = (year: number, month: number) => year * 100 + month;
export const yearOf = (v: number) => Math.floor(v / 100);
export const monthOf = (v: number) => v % 100;

export function isValidYm(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && yearOf(v) >= 1950 && yearOf(v) <= 2100 && monthOf(v) >= 1 && monthOf(v) <= 12;
}

export function nextMonth(v: number): number {
  return monthOf(v) === 12 ? ym(yearOf(v) + 1, 1) : v + 1;
}

export function prevMonth(v: number): number {
  return monthOf(v) === 1 ? ym(yearOf(v) - 1, 12) : v - 1;
}

/** 201506 → «06.2015» */
export function fmt(v: number): string {
  return `${String(monthOf(v)).padStart(2, '0')}.${yearOf(v)}`;
}

/** Підпис обмеження деталі: «з 06.2015», «до 05.2015», «06.2015 – 10.2017» */
export function rangeLabel(from: number | null | undefined, to: number | null | undefined): string | null {
  if (from && to) return `${fmt(from)} – ${fmt(to)}`;
  if (from) return `з ${fmt(from)}`;
  if (to) return `до ${fmt(to)}`;
  return null;
}

/** Підпис дати випуску авто: «06.2015», «2016 р.», «до 05.2015» */
export function productionLabel(r: ProdRange): string {
  if (r.from === r.to) return `випуск ${fmt(r.from)}`;
  if (monthOf(r.from) === 1 && monthOf(r.to) === 12 && yearOf(r.from) === yearOf(r.to)) return `випуск ${yearOf(r.from)} р.`;
  if (r.from <= ANY_RANGE.from) return `випуск до ${fmt(r.to)}`;
  if (r.to >= ANY_RANGE.to) return `випуск з ${fmt(r.from)}`;
  return `випуск ${fmt(r.from)} – ${fmt(r.to)}`;
}

export function intersect(a: ProdRange | null, b: ProdRange | null): ProdRange | null {
  if (!a) return b;
  if (!b) return a;
  const r = { from: Math.max(a.from, b.from), to: Math.min(a.to, b.to) };
  return r.from <= r.to ? r : a; // суперечність — довіряємо першому (даті з авто)
}

/** Чи перетинається обмеження деталі з можливою датою випуску авто */
export function overlaps(fit: { prodFrom: number | null; prodTo: number | null }, r: ProdRange): boolean {
  return (fit.prodFrom === null || fit.prodFrom <= r.to) && (fit.prodTo === null || fit.prodTo >= r.from);
}

/**
 * Точки змін конструкції всередині можливої дати випуску: місяці, з яких
 * підходить інша деталь. Якщо їх немає — питати про дату не треба.
 */
export function breakpointsWithin(fits: Array<{ prodFrom: number | null; prodTo: number | null }>, r: ProdRange): number[] {
  const out = new Set<number>();
  for (const f of fits) {
    if (f.prodFrom !== null && f.prodFrom > r.from && f.prodFrom <= r.to) out.add(f.prodFrom);
    if (f.prodTo !== null && f.prodTo >= r.from && f.prodTo < r.to) out.add(nextMonth(f.prodTo));
  }
  return [...out].sort((a, b) => a - b);
}

/** Проміжки між точками змін — варіанти відповіді: «до 05.2015», «з 06.2015» */
export function segments(points: number[], r: ProdRange): Array<{ from: number; to: number; label: string }> {
  const bounds = [r.from, ...points];
  return bounds.map((from, i) => {
    const to = i + 1 < bounds.length ? prevMonth(bounds[i + 1]!) : r.to;
    const label = i === 0 ? `до ${fmt(to)}` : i === bounds.length - 1 ? `з ${fmt(from)}` : `${fmt(from)} – ${fmt(to)}`;
    return { from, to, label };
  });
}

/**
 * Дата випуску в тексті запиту: «06.2015», «03/2017», «2016 р.в.», «2016 року випуску», «випуск 2016».
 * Повертає діапазон і текст без цього фрагмента.
 */
export function extractProduction(text: string): { range: ProdRange | null; rest: string } {
  const patterns: Array<[RegExp, (m: RegExpExecArray) => ProdRange | null]> = [
    [
      /(?<![\p{L}\p{N}.])(0?[1-9]|1[0-2])[./](19[5-9]\d|20\d{2})(?![\p{N}])(?:\s*(?:р\.?\s?в\.?|г\.?\s?в\.?|року(?:\s+випуску)?))?/giu,
      (m) => {
        const v = ym(Number(m[2]), Number(m[1]));
        return { from: v, to: v };
      },
    ],
    [
      /(?<![\p{L}\p{N}])(?:випуск\p{L}*|выпуск\p{L}*)\s+(19[5-9]\d|20\d{2})(?:\s*(?:року|года|р\.|г\.|р(?![\p{L}])|г(?![\p{L}])))?(?![\p{N}])/giu,
      (m) => ({ from: ym(Number(m[1]), 1), to: ym(Number(m[1]), 12) }),
    ],
    [
      /(?<![\p{L}\p{N}])(19[5-9]\d|20\d{2})\s*(?:р\.?\s?в\.?|г\.?\s?в\.?|року\s+випуску|года\s+выпуска)(?![\p{L}])/giu,
      (m) => ({ from: ym(Number(m[1]), 1), to: ym(Number(m[1]), 12) }),
    ],
  ];
  for (const [re, toRange] of patterns) {
    const m = re.exec(text);
    if (m) {
      const range = toRange(m);
      if (range && isValidYm(range.from)) {
        return { range, rest: (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim() };
      }
    }
  }
  return { range: null, rest: text };
}

/** Параметр з клієнта: { from: 201506, to: 201506 } — перевіряємо й нормалізуємо */
export function sanitizeRange(raw: { from?: number; to?: number } | undefined): ProdRange | null {
  if (!raw) return null;
  const from = isValidYm(raw.from) ? raw.from : ANY_RANGE.from;
  const to = isValidYm(raw.to) ? raw.to : ANY_RANGE.to;
  if (from === ANY_RANGE.from && to === ANY_RANGE.to) return null;
  return from <= to ? { from, to } : null;
}

export const PRODUCTION_HINT =
  'Дата випуску (місяць і рік) — на заводській табличці в прорізі дверей водія або під капотом, у сервісній книжці чи в розшифровці VIN. ' +
  'Дата першої реєстрації в техпаспорті може бути пізнішою. Модельний рік у VIN — не те саме: у багатьох марок він починається з літа попереднього року.';
