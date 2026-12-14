/**
 * Які деталі, ймовірно, знадобляться для запису на СТО. Лише правила, без бази:
 * планове ТО — комплект ТО авто; поломка — деталі, впевнено розпізнані в описі клієнта.
 */
import { bestOffers, type KitOffer, type MaintenanceKit } from '../catalog/maintenanceKit.js';
import type { SuggestionSource, SuggestionState } from '../db/schema.js';
import type { NewLine } from '../estimates/view.js';
import type { Axle, PartPosition, Side } from '../search/parseQuery.js';
import type { ProblemClause, ProblemMatch } from '../search/searchService.js';
import { AMBIGUITY_GAP } from '../search/synonymIndex.js';

/** Нижче цього збіг назви з описом поломки не вважаємо підказкою — опис «неоднозначний» */
export const SUGGESTION_MIN_CONFIDENCE = 0.8;
/** Комплект ТО й деталі, які додав майстер, — без сумнівів */
const CERTAIN = 1;

export interface SuggestionDraft {
  source: SuggestionSource;
  partTypeId: number | null;
  articleId: number | null;
  label: string;
  side: Side | null;
  axle: Axle | null;
  qty: number;
  confidence: number;
}

export interface PartsAdvice {
  state: SuggestionState;
  drafts: SuggestionDraft[];
}

export const EMPTY_ADVICE: PartsAdvice = { state: 'empty', drafts: [] };

/** Найкращий кандидат, якщо він достатньо впевнений і не має близького суперника */
export function confidentMatch(matches: readonly ProblemMatch[]): ProblemMatch | null {
  const [top, second] = matches;
  if (!top || top.score < SUGGESTION_MIN_CONFIDENCE) return null;
  if (second && top.score - second.score < AMBIGUITY_GAP) return null;
  return top;
}

const folkDraft = (match: ProblemMatch): SuggestionDraft => ({
  source: 'folk',
  partTypeId: match.partTypeId,
  articleId: null,
  label: match.partTypeName,
  side: match.side,
  axle: match.axle,
  qty: 1,
  confidence: match.score,
});

const samePart = (a: SuggestionDraft, b: SuggestionDraft) => a.partTypeId === b.partTypeId && a.side === b.side && a.axle === b.axle;

export function repairAdvice(clauses: readonly ProblemClause[]): PartsAdvice {
  const drafts: SuggestionDraft[] = [];
  for (const clause of clauses) {
    const match = confidentMatch(clause.matches);
    if (!match) continue;
    const draft = folkDraft(match);
    if (!drafts.some((d) => samePart(d, draft))) drafts.push(draft);
  }
  return { state: drafts.length ? 'suggested' : 'ambiguous', drafts };
}

/** null — модифікації немає в каталозі, підбирати нема з чого */
export function kitAdvice(kit: MaintenanceKit | null): PartsAdvice {
  if (!kit) return EMPTY_ADVICE;
  const drafts = kit.items.map((item): SuggestionDraft => ({
    source: 'kit',
    partTypeId: item.article?.partTypeId ?? null,
    articleId: item.article?.id ?? null,
    label: item.label,
    side: null,
    axle: null,
    qty: item.qty,
    confidence: CERTAIN,
  }));
  return { state: drafts.length ? 'suggested' : 'empty', drafts };
}

// ===================== Підказки в кошторис =====================

/** Підказка до запису з назвою типу й деталі (для картки запису й кошторису) */
export interface SuggestionView {
  id: number;
  source: SuggestionSource;
  partTypeId: number | null;
  partTypeName: string | null;
  articleId: number | null;
  article: { brand: string; number: string; name: string } | null;
  label: string;
  side: Side | null;
  axle: Axle | null;
  qty: number;
  confidence: number;
}

const AXLE_WORD: Record<Axle, string> = { front: 'спереду', rear: 'ззаду' };
const SIDE_WORD: Record<Side, string> = { left: 'зліва', right: 'справа' };

/** «спереду справа» — прислівники, щоб не узгоджувати рід із назвою деталі */
export const positionLabel = ({ side, axle }: PartPosition): string => [axle && AXLE_WORD[axle], side && SIDE_WORD[side]].filter(Boolean).join(' ');

function lineName(suggestion: SuggestionView): string {
  const position = positionLabel(suggestion);
  const part = position ? `${suggestion.label}, ${position}` : suggestion.label;
  return suggestion.article ? `${part} ${suggestion.article.brand} ${suggestion.article.number}` : part;
}

/** Деталь — з найкращою пропозицією (якщо є); лише тип — рядок-нагадування з ціною 0, майстер підбере сам */
export function suggestionLines(suggestions: readonly SuggestionView[], offersByArticle: ReadonlyMap<number, readonly KitOffer[]>): NewLine[] {
  return suggestions.map((suggestion) => {
    const best = suggestion.articleId ? bestOffers(offersByArticle.get(suggestion.articleId) ?? [])[0] : undefined;
    return {
      kind: 'part',
      articleId: suggestion.articleId,
      supplierId: best?.supplierId ?? null,
      name: lineName(suggestion),
      qty: suggestion.qty,
      unitPriceUah: best?.priceUah ?? 0,
    };
  });
}
