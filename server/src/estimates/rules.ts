/** Правила кошторису: етапи, коли його можна змінювати, і розбивка деталей за постачальниками */
import type { EstimateStage } from '../db/schema.js';
import { estimateTotals } from './totals.js';

/** Порушення правила кошторису — 409 */
export class EstimateRuleError extends Error {}

export const STAGE_LABEL: Record<EstimateStage, string> = {
  draft: 'Чернетка',
  agreed: 'Погоджено',
  ordering: 'Замовлення деталей',
  in_progress: 'У роботі',
  done: 'Виконано',
  cancelled: 'Скасовано',
};

/** Виконаний кошторис можна повернути в роботу (доробки), скасований — у чернетку */
const NEXT_STAGES: Record<EstimateStage, readonly EstimateStage[]> = {
  draft: ['agreed', 'ordering', 'cancelled'],
  agreed: ['draft', 'ordering', 'in_progress', 'cancelled'],
  ordering: ['agreed', 'in_progress', 'cancelled'],
  in_progress: ['done', 'cancelled'],
  done: ['in_progress'],
  cancelled: ['draft'],
};

export const canChangeStage = (from: EstimateStage, to: EstimateStage): boolean => NEXT_STAGES[from].includes(to);

export function assertStageChange(from: EstimateStage, to: EstimateStage): void {
  if (!canChangeStage(from, to)) throw new EstimateRuleError(`Не можна змінити етап «${STAGE_LABEL[from]}» → «${STAGE_LABEL[to]}»`);
}

const CLOSED_STAGES: ReadonlySet<EstimateStage> = new Set(['done', 'cancelled']);

export const isEditable = (stage: EstimateStage): boolean => !CLOSED_STAGES.has(stage);

export function assertEditable(stage: EstimateStage): void {
  if (!isEditable(stage)) throw new EstimateRuleError(`Кошторис закрито (${STAGE_LABEL[stage]}). Поверніть його в роботу, щоб змінити.`);
}

// ===================== Замовлення в постачальників =====================

export interface OrderSupplier {
  id: number;
  name: string;
  phone: string | null;
  /** Склад постачальника PartScope — замовлення можна буде оформити прямо в застосунку */
  inApp: boolean;
}

export interface OrderLine {
  lineId: number;
  articleId: number | null;
  brand: string | null;
  number: string | null;
  name: string;
  qty: number;
  unitPriceUah: number;
  supplier: OrderSupplier | null;
}

export interface SupplierOrder {
  /** null — постачальника для цих деталей не обрано */
  supplier: OrderSupplier | null;
  lines: Array<Omit<OrderLine, 'supplier'>>;
  /** За закупівельними цінами */
  totalUah: number;
}

function compareOrders(a: SupplierOrder, b: SupplierOrder): number {
  if (!a.supplier) return 1;
  if (!b.supplier) return -1;
  return a.supplier.name.localeCompare(b.supplier.name, 'uk');
}

const costTotal = (lines: SupplierOrder['lines']): number =>
  estimateTotals(
    lines.map((l) => ({ kind: 'part', qty: l.qty, unitPriceUah: l.unitPriceUah })),
    0,
  ).partsCostUah;

export function groupBySupplier(lines: readonly OrderLine[]): SupplierOrder[] {
  const groups = new Map<number | null, Omit<SupplierOrder, 'totalUah'>>();
  for (const { supplier, ...line } of lines) {
    const key = supplier?.id ?? null;
    const group = groups.get(key) ?? { supplier, lines: [] };
    group.lines.push(line);
    groups.set(key, group);
  }
  return [...groups.values()].map((g) => ({ ...g, totalUah: costTotal(g.lines) })).sort(compareOrders);
}
