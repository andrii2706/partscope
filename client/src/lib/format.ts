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
