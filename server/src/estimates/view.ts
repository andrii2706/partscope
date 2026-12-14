/** Рядки кошторису для кабінету СТО і для клієнта (публічне посилання), рядки з комплекту ТО */
import type { KitItem } from '../catalog/maintenanceKit.js';
import { clientUnitPrice, lineTotal, type EstimateLineKind, type PricedLine } from './totals.js';

/** Рядок кошторису з назвами деталі й постачальника */
export interface DetailLine extends PricedLine {
  id: number;
  articleId: number | null;
  supplierId: number | null;
  supplierName: string | null;
  brand: string | null;
  number: string | null;
  name: string;
  position: number;
}

export function pricedLines<T extends PricedLine>(lines: readonly T[], markupPct: number) {
  return lines.map((line) => ({ ...line, clientUnitPriceUah: clientUnitPrice(line, markupPct), totalUah: lineTotal(line, markupPct) }));
}

export interface PublicLine {
  kind: EstimateLineKind;
  name: string;
  brand: string | null;
  number: string | null;
  qty: number;
  /** Ціна для клієнта (з націнкою) */
  unitPriceUah: number;
  totalUah: number;
}

/** Закупівельні ціни й постачальники лишаються в кабінеті */
export const publicLines = (lines: readonly DetailLine[], markupPct: number): PublicLine[] =>
  lines.map((line) => ({
    kind: line.kind,
    name: line.name,
    brand: line.brand,
    number: line.number,
    qty: line.qty,
    unitPriceUah: clientUnitPrice(line, markupPct),
    totalUah: lineTotal(line, markupPct),
  }));

export interface NewLine {
  kind: EstimateLineKind;
  articleId: number | null;
  supplierId: number | null;
  name: string;
  qty: number;
  unitPriceUah: number;
}

/** Деталі комплекту ТО як рядки кошторису; ціни немає — 0, майстер впише сам */
export function kitLines(items: readonly KitItem[]): { lines: NewLine[]; missing: string[] } {
  const lines: NewLine[] = [];
  const missing: string[] = [];
  for (const item of items) {
    if (!item.article) {
      missing.push(item.label);
      continue;
    }
    const best = item.offers[0];
    lines.push({
      kind: 'part',
      articleId: item.article.id,
      supplierId: best?.supplierId ?? null,
      name: `${item.label} ${item.article.brand} ${item.article.number}`,
      qty: item.qty,
      unitPriceUah: best?.priceUah ?? 0,
    });
  }
  return { lines, missing };
}
