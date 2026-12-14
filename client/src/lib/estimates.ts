import type { EstimateStage } from '../types';
import { partTitle } from './format';

type StageTone = 'neutral' | 'accent' | 'ok' | 'warn';

/** Етап кошторису: знак + слово (не лише колір) */
export const STAGE_VIEW: Record<EstimateStage, { sign: string; label: string; tone: StageTone }> = {
  draft: { sign: '○', label: 'Чернетка', tone: 'neutral' },
  agreed: { sign: '●', label: 'Погоджено', tone: 'ok' },
  ordering: { sign: '●', label: 'Замовлення деталей', tone: 'warn' },
  in_progress: { sign: '●', label: 'У роботі', tone: 'accent' },
  done: { sign: '✓', label: 'Виконано', tone: 'neutral' },
  cancelled: { sign: '×', label: 'Скасовано', tone: 'neutral' },
};

export const STAGE_ORDER: EstimateStage[] = ['draft', 'agreed', 'ordering', 'in_progress', 'done', 'cancelled'];

export type StageAction = { kind: 'stage'; to: EstimateStage; label: string } | { kind: 'order'; label: string };

/** Головна дія на кожному етапі — одна основна кнопка */
const NEXT_ACTION: Record<EstimateStage, StageAction | null> = {
  draft: { kind: 'stage', to: 'agreed', label: 'Погоджено клієнтом' },
  agreed: { kind: 'order', label: 'Замовити в постачальників' },
  ordering: { kind: 'stage', to: 'in_progress', label: 'Почати роботу' },
  in_progress: { kind: 'stage', to: 'done', label: 'Виконано' },
  done: null,
  cancelled: null,
};

export const nextStageAction = (stage: EstimateStage): StageAction | null => NEXT_ACTION[stage];

const MOVE_LABEL: Record<EstimateStage, string> = {
  draft: 'Повернути в чернетку',
  agreed: 'Повернути в «Погоджено»',
  ordering: 'Замовити в постачальників',
  in_progress: 'Повернути в роботу',
  done: 'Виконано',
  cancelled: 'Скасувати кошторис',
};

/** Ті самі переходи, що й на сервері (estimates/rules.ts) */
const ALLOWED_MOVES: Record<EstimateStage, EstimateStage[]> = {
  draft: ['agreed', 'ordering', 'cancelled'],
  agreed: ['draft', 'ordering', 'in_progress', 'cancelled'],
  ordering: ['agreed', 'in_progress', 'cancelled'],
  in_progress: ['done', 'cancelled'],
  done: ['in_progress'],
  cancelled: ['draft'],
};

const actionTarget = (action: StageAction | null): EstimateStage | null => {
  if (!action) return null;
  return action.kind === 'order' ? 'ordering' : action.to;
};

/** Другорядні переходи: усе дозволене, крім головної дії і «Замовити» (у нього окрема кнопка) */
export function stageMoves(stage: EstimateStage): Array<{ to: EstimateStage; label: string }> {
  const primary = actionTarget(nextStageAction(stage));
  return ALLOWED_MOVES[stage].filter((to) => to !== primary && to !== 'ordering').map((to) => ({ to, label: MOVE_LABEL[to] }));
}

const MAX_DECIMALS = 2;

/** «1,5» → 1.5; порожньо, не число, від'ємне чи більше двох знаків після коми — null */
export function parseAmountInput(text: string): number | null {
  const trimmed = text.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const decimals = trimmed.split('.')[1]?.length ?? 0;
  return decimals <= MAX_DECIMALS ? Number(trimmed) : null;
}

const money = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wholeMoney = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 });

/** Суми кошторису: копійки показуємо, лише якщо вони є */
export const formatMoney = (n: number): string => `${Number.isInteger(n) ? wholeMoney.format(n) : money.format(n)} ₴`;

export const partLineName = (a: { partTypeName: string; name: string; brand: string; number: string }): string =>
  `${partTitle(a)} ${a.brand} ${a.number}`;

export const publicEstimatePath = (token: string): string => `/e/${token}`;
