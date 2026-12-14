/**
 * Автопідбір деталей до запису на СТО. Безкоштовно: лише словник у пам'яті й каталог,
 * без звичайного пошуку, без Claude і без списання пошуків.
 */
import {
  bestOffers,
  candidatesWithOffers,
  loadMaintenanceKit,
  pickKitArticle,
  rankKitCandidates,
  type KitArticle,
  type KitCandidate,
  type MaintenanceKitSource,
} from '../catalog/maintenanceKit.js';
import type { BookingKind } from '../db/schema.js';
import type { PartPosition } from '../search/parseQuery.js';
import type { ProblemClause } from '../search/searchService.js';
import { EMPTY_ADVICE, kitAdvice, repairAdvice, type PartsAdvice, type SuggestionDraft } from './partSuggestions.js';

/** Каталог для підбору: комплект ТО плюс деталі певного типу, що підходять до авто */
export interface PartPickSource extends MaintenanceKitSource {
  fittingArticlesOfType(modificationId: number, partTypeId: number, position: PartPosition): Promise<KitArticle[]>;
}

export interface ProblemRecognizer {
  recognizeProblem(problem: string): Promise<ProblemClause[]>;
}

export interface AdviceRequest {
  kind: BookingKind;
  problem: string | null;
  modificationId: number | null;
  /** Чиї ціни враховувати (див. suppliers/scope.ts) */
  supplierIds: number[];
}

export interface PartOptionsRequest extends PartPosition {
  modificationId: number;
  partTypeId: number;
  supplierIds: number[];
}

export class BookingPartsAdvisor {
  constructor(
    private readonly catalog: PartPickSource,
    private readonly recognizer: ProblemRecognizer,
  ) {}

  async advise(request: AdviceRequest): Promise<PartsAdvice> {
    return request.kind === 'maintenance' ? this.maintenanceAdvice(request) : this.repairAdvice(request);
  }

  /** Деталі типу для авто, від найкращої пропозиції */
  async partOptions(request: PartOptionsRequest): Promise<KitCandidate[]> {
    const { modificationId, partTypeId, side, axle } = request;
    const articles = await this.catalog.fittingArticlesOfType(modificationId, partTypeId, { side, axle });
    const candidates = await candidatesWithOffers(this.catalog, articles, request.supplierIds);
    return rankKitCandidates(candidates).map((c) => ({ article: c.article, offers: bestOffers(c.offers) }));
  }

  private async maintenanceAdvice({ modificationId, supplierIds }: AdviceRequest): Promise<PartsAdvice> {
    if (!modificationId) return EMPTY_ADVICE;
    return kitAdvice(await loadMaintenanceKit(this.catalog, { modificationId, supplierIds }));
  }

  private async repairAdvice({ problem, modificationId, supplierIds }: AdviceRequest): Promise<PartsAdvice> {
    if (!problem?.trim()) return { state: 'ambiguous', drafts: [] };
    const advice = repairAdvice(await this.recognizer.recognizeProblem(problem));
    if (!modificationId) return advice;
    const drafts = await Promise.all(advice.drafts.map((draft) => this.withBestArticle(draft, modificationId, supplierIds)));
    return { ...advice, drafts };
  }

  private async withBestArticle(draft: SuggestionDraft, modificationId: number, supplierIds: number[]): Promise<SuggestionDraft> {
    if (!draft.partTypeId) return draft;
    const options = await this.partOptions({ modificationId, partTypeId: draft.partTypeId, side: draft.side, axle: draft.axle, supplierIds });
    return { ...draft, articleId: pickKitArticle(options)?.article.id ?? null };
  }
}
