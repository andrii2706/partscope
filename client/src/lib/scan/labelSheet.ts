/** Друк власних етикеток: скільки штук і на якому папері. Сам код на етикетці — внутрішній код позиції (не посилання). */

export type LabelCopies = 'one' | 'perUnit';
export type LabelLayoutId = 'a4' | 'thermal';
export type LabelSymbology = 'qr' | 'code128';

export interface LabelLayout {
  id: LabelLayoutId;
  title: string;
  /** Значення size для CSS @page */
  pageSize: string;
  pageMargin: string;
  columns: number;
  widthMm: number;
  heightMm: number;
}

/** A4: 3 × 8 = 24 наліпки 66 × 35 мм у межах полів принтера; термопринтер: одна етикетка 58 × 40 мм на сторінку */
export const LABEL_LAYOUTS: Record<LabelLayoutId, LabelLayout> = {
  a4: { id: 'a4', title: 'A4, 24 наліпки', pageSize: 'A4 portrait', pageMargin: '8mm 6mm', columns: 3, widthMm: 66, heightMm: 35 },
  thermal: { id: 'thermal', title: 'Термопринтер 58 × 40 мм', pageSize: '58mm 40mm', pageMargin: '0', columns: 1, widthMm: 58, heightMm: 40 },
};

/** Захист від випадкового друку тисяч етикеток */
export const MAX_LABELS = 500;

export function expandLabels<T extends { qtyOnHand: number }>(items: T[], copies: LabelCopies): T[] {
  const copiesOf = (item: T) => (copies === 'perUnit' ? Math.min(MAX_LABELS, Math.max(1, item.qtyOnHand)) : 1);
  const labels = items.flatMap((item) => Array<T>(copiesOf(item)).fill(item));
  return labels.slice(0, MAX_LABELS);
}

export function pageRule(layout: LabelLayout): string {
  return `@page { size: ${layout.pageSize}; margin: ${layout.pageMargin}; }`;
}
