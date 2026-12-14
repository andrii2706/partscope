/** Правила запису на СТО: коли перерахувати підбір деталей, назва кошторису із запису */
import type { BookingKind } from '../db/schema.js';

interface SuggestionInputs {
  kind: BookingKind;
  problem: string | null;
  modificationId: number | null;
}

const ESTIMATE_TITLE_MAX = 80;
const ELLIPSIS = '…';

/** Підбір залежить лише від типу запису, опису й авто з каталогу */
export const suggestionInputsChanged = (before: SuggestionInputs, after: SuggestionInputs): boolean =>
  before.kind !== after.kind || before.problem !== after.problem || before.modificationId !== after.modificationId;

/** Поломку без опису не приймаємо: з чого підбирати деталі? */
export const missingProblem = (booking: Pick<SuggestionInputs, 'kind' | 'problem'>): boolean => booking.kind === 'repair' && !booking.problem?.trim();

const shorten = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - ELLIPSIS.length)}${ELLIPSIS}`);

export function estimateTitleFor(booking: Pick<SuggestionInputs, 'kind' | 'problem'>): string {
  if (booking.kind === 'maintenance' || !booking.problem) return 'Планове ТО';
  return shorten(`Ремонт: ${booking.problem.trim()}`, ESTIMATE_TITLE_MAX);
}
