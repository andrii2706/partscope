import type { Axle, Side } from './parseQuery.js';

export interface PartTypeInfo {
  id: number;
  slug: string;
  name: string;
  categoryName: string;
  hasSide: boolean;
  hasAxle: boolean;
}

export interface OfferSummary {
  priceUah: number;
  quantity: number;
  deliveryDays: number;
  supplier: string;
  offersCount: number;
}

export interface ArticleRow {
  id: number;
  brand: string;
  number: string;
  numberNormalized: string;
  partTypeId: number;
  name: string;
  side: Side | null;
  axle: Axle | null;
  isOem: boolean;
  isDemo: boolean;
}

export interface ArticleCard extends ArticleRow {
  partTypeName: string;
  /** true — підтверджено для обраного авто; false — не підходить; null — авто не обрано */
  fits: boolean | null;
  analogCount: number;
  bestOffer: OfferSummary | null;
  analogs?: ArticleCard[];
}

export type Clarification =
  | {
      type: 'partType';
      question: string;
      options: Array<{ partTypeId: number; label: string; matchedAlias: string }>;
    }
  | { type: 'side'; question: string; options: Array<{ value: Side; label: string }> }
  | { type: 'axle'; question: string; options: Array<{ value: Axle; label: string }> }
  | {
      type: 'vehicle';
      question: string;
      options: Array<{ modelId: number; label: string }>;
    };

export interface ResultGroup {
  kind: 'byNumber' | 'byPartType';
  title: string;
  partTypeId: number | null;
  items: ArticleCard[];
}

export type ResolvedVia = 'number' | 'dictionary' | 'llm' | 'none';

export interface SearchInput {
  q: string;
  modificationId?: number;
  side?: Side;
  axle?: Axle;
  /** Користувач уже обрав тип деталі з уточнення */
  partTypeId?: number;
  limit?: number;
  /** Постачальники, чиї ціни показувати (визначає маршрут за сесією СТО) */
  supplierIds?: number[];
}

export interface SearchResponse {
  query: string;
  queryType: 'number' | 'text' | 'mixed';
  resolvedVia: ResolvedVia;
  interpretation: {
    numbers: string[];
    partTypes: Array<{ id: number; name: string; score: number; matchedAlias: string | null }>;
    side: Side | null;
    axle: Axle | null;
    brand: string | null;
    vehicle: { makeName: string | null; models: Array<{ id: number; label: string }> } | null;
  };
  clarifications: Clarification[];
  groups: ResultGroup[];
  total: number;
  message: string | null;
}
