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
  /** Параметри варіанта: { repairSize: "0.25" } */
  attrs: Record<string, string>;
}

export interface VariantChip {
  key: string;
  label: string;
  value: string;
  text: string;
  /** Лише значення: «27», «+0.25 мм» (для таблиці параметрів) */
  valueText: string;
}

export interface ArticleCard extends ArticleRow {
  partTypeName: string;
  /** true — підтверджено для обраного авто; false — не підходить; null — авто не обрано */
  fits: boolean | null;
  analogCount: number;
  bestOffer: OfferSummary | null;
  analogs?: ArticleCard[];
  /** Параметри варіанта для показу: «+0.25 мм», «зовн. шліців 27» */
  variants: VariantChip[];
  /** Обмеження застосовності для обраного авто: «з 06.2015», «до 05.2015» */
  fitNote: string | null;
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
      /** Конструкцію змінювали протягом випуску — потрібна дата випуску авто */
      type: 'production';
      question: string;
      hint: string;
      /** Місяці змін (РРРРММ) */
      breakpoints: number[];
      /** Проміжки між змінами: «до 05.2015», «з 06.2015» */
      options: Array<{ from: number; to: number; label: string }>;
    }
  | {
      /** Уточнення варіанта деталі: ремонтний розмір, шліци, зуби ABS, діаметр диска… */
      type: 'variant';
      key: string;
      label: string;
      question: string;
      /** Як визначити (порахувати, виміряти, де подивитися) */
      hint: string;
      kind: 'enum' | 'number' | 'text';
      unit: string | null;
      options: Array<{ value: string; label: string; count: number | null }>;
      /** Чи можна ввести своє число (кількість зубів/шліців) */
      allowInput: boolean;
      range: [number, number] | null;
    }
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
  /** Відповіді на уточнення варіанта: { repairSize: "0.25" }; "?" — «не знаю» */
  attrs?: Record<string, string>;
  /** Можлива дата випуску авто, РРРРММ включно: { from: 201506, to: 201506 } */
  production?: { from?: number; to?: number };
  /** Користувач не знає дату випуску — не питати */
  productionUnknown?: boolean;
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
    /** Дата випуску авто, якщо відома (з авто, уточнення чи запиту) */
    production: { from: number; to: number; label: string } | null;
    /** Розпізнані/обрані параметри варіанта */
    variants: Array<{ key: string; label: string; value: string; valueLabel: string }>;
    vehicle: { makeName: string | null; models: Array<{ id: number; label: string }> } | null;
  };
  clarifications: Clarification[];
  groups: ResultGroup[];
  total: number;
  message: string | null;
}
