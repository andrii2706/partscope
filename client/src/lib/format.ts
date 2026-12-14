import type { Axle, Side } from '../types';

const uah = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 });

export const formatPrice = (n: number) => `${uah.format(n)} ₴`;

export const SIDE_LABEL: Record<Side, string> = { left: 'Ліва', right: 'Права' };
export const AXLE_LABEL: Record<Axle, string> = { front: 'Передня', rear: 'Задня' };

export function deliveryLabel(days: number): string {
  if (days === 0) return 'Сьогодні';
  if (days === 1) return 'Завтра';
  return `${days} дн.`;
}

export function positionLabel(side: Side | null, axle: Axle | null): string | null {
  const parts = [axle ? AXLE_LABEL[axle] : null, side ? SIDE_LABEL[side].toLowerCase() : null].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

export function years(from: number, to: number | null): string {
  return `${from}–${to ?? 'н.ч.'}`;
}

/** Назва деталі для показу: тип зі словника, а для нерозпізнаних із прайсу — назва з прайсу */
export function partTitle(a: { partTypeName: string; name: string }): string {
  return a.partTypeName === 'Інші запчастини' && a.name ? a.name : a.partTypeName;
}

/** 201506 → «06.2015» */
export function ymLabel(v: number): string {
  return `${String(v % 100).padStart(2, '0')}.${Math.floor(v / 100)}`;
}

/** Обмеження застосовності: «з 06.2015», «до 05.2015», «06.2015 – 10.2017» */
export function prodRangeLabel(from?: number | null, to?: number | null): string | null {
  if (from && to) return `${ymLabel(from)} – ${ymLabel(to)}`;
  if (from) return `з ${ymLabel(from)}`;
  if (to) return `до ${ymLabel(to)}`;
  return null;
}

/** Дата випуску авто «2015-06» або «2015» → діапазон РРРРММ */
export function productionRange(p: string | null | undefined): { from: number; to: number } | null {
  if (!p) return null;
  const m = /^(\d{4})(?:-(\d{2}))?$/.exec(p);
  if (!m) return null;
  const y = Number(m[1]);
  if (m[2]) {
    const v = y * 100 + Number(m[2]);
    return { from: v, to: v };
  }
  return { from: y * 100 + 1, to: y * 100 + 12 };
}

/** «2015-06» → «06.2015», «2015» → «2015 р.» */
export function productionText(p: string): string {
  const m = /^(\d{4})(?:-(\d{2}))?$/.exec(p);
  if (!m) return p;
  return m[2] ? `${m[2]}.${m[1]}` : `${m[1]} р.`;
}

/** «+3», «−2», «0» */
export function signedQty(n: number): string {
  if (n > 0) return `+${n}`;
  if (n < 0) return `−${Math.abs(n)}`;
  return '0';
}
