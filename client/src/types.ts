// Дзеркало типів відповіді API (server/src/search/types.ts)

export type Side = 'left' | 'right';
export type Axle = 'front' | 'rear';

export interface OfferSummary {
  priceUah: number;
  quantity: number;
  deliveryDays: number;
  supplier: string;
  offersCount: number;
}

export interface ArticleCard {
  id: number;
  brand: string;
  number: string;
  partTypeId: number;
  partTypeName: string;
  name: string;
  side: Side | null;
  axle: Axle | null;
  isOem: boolean;
  isDemo: boolean;
  fits: boolean | null;
  analogCount: number;
  bestOffer: OfferSummary | null;
  analogs?: ArticleCard[];
}

export type Clarification =
  | { type: 'partType'; question: string; options: Array<{ partTypeId: number; label: string; matchedAlias: string }> }
  | { type: 'side'; question: string; options: Array<{ value: Side; label: string }> }
  | { type: 'axle'; question: string; options: Array<{ value: Axle; label: string }> }
  | { type: 'vehicle'; question: string; options: Array<{ modelId: number; label: string }> };

export interface ResultGroup {
  kind: 'byNumber' | 'byPartType';
  title: string;
  partTypeId: number | null;
  items: ArticleCard[];
}

export interface SearchResponse {
  query: string;
  queryType: 'number' | 'text' | 'mixed';
  resolvedVia: 'number' | 'dictionary' | 'llm' | 'none';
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

export interface SearchParams {
  q: string;
  modificationId?: number;
  side?: Side;
  axle?: Axle;
  partTypeId?: number;
}

export interface Make {
  id: number;
  name: string;
}
export interface Model {
  id: number;
  name: string;
  generation: string | null;
  yearFrom: number;
  yearTo: number | null;
}
export interface Modification {
  id: number;
  name: string;
  engineFamily: string | null;
  fuel: 'petrol' | 'diesel' | 'hybrid' | 'electric';
  powerHp: number | null;
  yearFrom: number;
  yearTo: number | null;
}
export interface ModificationInfo {
  id: number;
  label: string;
  modelId: number;
  yearFrom: number;
  yearTo: number | null;
}

export interface VinMatch {
  vin: string;
  valid: boolean;
  error: string | null;
  years: number[];
  make: { id: number; name: string } | null;
  remote: { make: string | null; model: string | null; year: number | null } | null;
  candidates: Array<{ modificationId: number; modelId: number; label: string }>;
}

export interface ArticleDetail {
  id: number;
  brand: string;
  number: string;
  name: string;
  side: Side | null;
  axle: Axle | null;
  isOem: boolean;
  isDemo: boolean;
  partTypeId: number;
  partTypeName: string;
  specs: Record<string, string | number>;
  analogs: Array<{ id: number; brand: string; number: string; isOem: boolean }>;
  fitments: Array<{
    modificationId: number;
    make: string;
    model: string;
    generation: string | null;
    modification: string;
    yearFrom: number;
    yearTo: number | null;
    /** seed — демо; tecdoc — зіставлено з TecDoc автоматично */
    source?: string;
  }>;
  offers: Offer[];
  /** «Знайти на Exist.ua / DOK.ua» — пошук цієї деталі на сайті магазину */
  storeLinks: Array<{ supplierId: number; name: string; url: string }>;
  tecdoc: ArticleTecDoc;
}

export interface TecDocVehicle {
  targetId: number;
  make: string;
  model: string;
  description: string | null;
  yearFrom: number | null;
  yearTo: number | null;
  kw: number | null;
}

export type ArticleTecDoc =
  | { enabled: false }
  | {
      enabled: true;
      status: 'ok' | 'not_found' | 'error' | null;
      message: string | null;
      fetchedAt: string | null;
      /** Даних ще немає або вони застаріли — клієнт просить оновити */
      stale: boolean;
      linkages: TecDocVehicle[];
    };

export interface TecDocEnrichResult {
  status: 'ok' | 'not_found' | 'error' | 'skipped';
  message: string | null;
  changed: boolean;
}

export interface Offer {
  supplierId: number;
  supplier: string;
  supplierKind?: 'catalog' | 'custom';
  priceUah: number;
  quantity: number;
  deliveryDays: number;
}

export interface PhotoResponse {
  reading: {
    numbers: string[];
    brand: string | null;
    description: string;
    partTypes: Array<{ id: number; name: string | null }>;
  };
  byNumber: ArticleCard[];
  byType: SearchResponse | null;
}

export interface Health {
  ok: boolean;
  llm: boolean;
  photo: boolean;
}

// ---- адмінка ----
export interface AdminStats {
  last7days: { total: number; byNumber: number; byDictionary: number; byLlm: number; misses: number; avgLatencyMs: number };
  aliasCount: number;
  llmEnabled: boolean;
}
export interface Miss {
  query: string;
  resolvedVia: 'none' | 'llm';
  partTypeId: number | null;
  partTypeName: string | null;
  count: number;
  lastAt: string;
}
export type AliasKind = 'technical' | 'folk' | 'sto' | 'ru' | 'en' | 'pl' | 'de' | 'typo';
export interface Alias {
  id: number;
  partTypeId: number;
  partTypeName: string;
  alias: string;
  normalized: string;
  kind: AliasKind;
  source: 'seed' | 'admin' | 'search-log';
}
export interface PartTypeListItem {
  id: number;
  name: string;
  categoryId: number;
  categoryName: string;
  aliasCount: number;
}

// ---- акаунт СТО ----
export interface AuthUser {
  userId: number;
  stationId: number;
  role: 'owner' | 'staff';
  name: string;
  email: string;
  stationName: string;
  stationSlug: string;
}

export type WorkHours = Record<string, { open: string; close: string } | null>;

export interface Station {
  id: number;
  name: string;
  slug: string;
  city: string | null;
  address: string | null;
  phone: string | null;
  timezone: string;
  workHours: WorkHours;
  slotMinutes: number;
  bays: number;
  bookingDaysAhead: number;
  onlineBooking: boolean;
}

export interface StaffMember {
  id: number;
  name: string;
  email: string;
  role: 'owner' | 'staff';
}

export interface CarListItem {
  id: number;
  title: string;
  plate: string | null;
  vin: string | null;
  year: number | null;
  mileageKm: number | null;
  ownerName: string | null;
  ownerPhone: string | null;
  modificationId: number | null;
  catalogLabel: string | null;
  nextBooking: string | null;
}

export type BookingStatus = 'new' | 'confirmed' | 'done' | 'cancelled';

export interface Booking {
  id: number;
  carId: number | null;
  clientName: string;
  clientPhone: string;
  carText: string | null;
  comment: string | null;
  startAt: string;
  endAt: string;
  status: BookingStatus;
  source: 'online' | 'manual';
  carTitle?: string | null;
  carPlate?: string | null;
}

export interface CarDetail extends Omit<CarListItem, 'nextBooking'> {
  notes: string | null;
  bookings: Booking[];
}

export interface CarInput {
  title: string;
  plate?: string | null;
  vin?: string | null;
  modificationId?: number | null;
  year?: number | null;
  mileageKm?: number | null;
  ownerName?: string | null;
  ownerPhone?: string | null;
  notes?: string | null;
}

export interface Slot {
  time: string;
  startAt: string;
  endAt?: string;
  free?: number;
}

export interface FeedMapping {
  brand?: string;
  number?: string;
  /** Назва товару: з неї визначається тип нової деталі */
  name?: string;
  price?: string;
  quantity?: string;
  delivery?: string;
  delimiter?: string;
  itemsPath?: string;
}

export type FeedAuth =
  | { type: 'none' }
  | { type: 'bearer'; token: string }
  | { type: 'header'; headerName: string; token: string }
  | { type: 'basic'; username: string; password: string };

export type FeedFormat = 'csv' | 'xlsx' | 'xml' | 'json';

/** Готові шаблони магазинів: Exist.ua, DOK.ua */
export interface StorePreset {
  key: string;
  name: string;
  website: string;
  searchUrl: string;
  description: string;
  howToGetPrice: string;
  defaultDeliveryDays: number;
}

export interface Supplier {
  id: number;
  name: string;
  kind: 'catalog' | 'custom';
  city: string | null;
  phone: string | null;
  website: string | null;
  description: string | null;
  /** feed — прайс із цінами; link — лише посилання «Знайти на сайті»; demo — тестові дані */
  connector: 'demo' | 'feed' | 'link';
  feedUrl: string | null;
  feedFormat: FeedFormat;
  /** Шаблон пошуку на сайті магазину з {number} */
  searchUrl: string | null;
  feedMapping: FeedMapping;
  defaultDeliveryDays: number;
  syncEveryHours: number;
  lastSyncAt: string | null;
  lastSyncStatus: 'ok' | 'error' | null;
  lastSyncMessage: string | null;
  isDemo: boolean;
  hasCredentials: boolean;
  enabled: boolean;
  offerCount: number;
}

export interface SupplierInput {
  name: string;
  city?: string | null;
  phone?: string | null;
  website?: string | null;
  connector: 'feed' | 'link';
  feedUrl: string | null;
  searchUrl: string | null;
  feedFormat: FeedFormat;
  feedMapping: FeedMapping;
  auth?: FeedAuth;
  defaultDeliveryDays: number;
  syncEveryHours: number;
}

export interface FeedPreview {
  columns: string[];
  sample: Record<string, unknown>[];
  total: number;
  guessedMapping: FeedMapping;
  validLines: number;
}

export interface SyncResult {
  total: number;
  matched: number;
  /** Нових деталей, доданих у каталог із назв у прайсі */
  created?: number;
  unmatched: number;
  unmatchedSample: string[];
}

export interface CartQuoteItem {
  id: number;
  brand: string;
  number: string;
  name: string;
  isOem: boolean;
  isDemo: boolean;
  partTypeName: string;
  offers: Offer[];
}

export interface PublicStation {
  name: string;
  slug: string;
  city: string | null;
  address: string | null;
  phone: string | null;
  workHours: WorkHours;
  slotMinutes: number;
  bookingDaysAhead: number;
  onlineBooking: boolean;
  clientSms: boolean;
}

// ---- сповіщення ----
export interface NotifySettings {
  newBookingTelegram: boolean;
  newBookingSms: boolean;
  smsPhone: string | null;
  clientSms: boolean;
}

export interface NotifyState {
  settings: NotifySettings;
  telegram: { mode: 'live' | 'mock'; linked: boolean; chatTitle: string | null; pending: boolean; botUsername: string | null };
  sms: { mode: 'live' | 'mock' };
}

export type NotifyEvent = 'booking_new' | 'booking_confirmed' | 'booking_cancelled' | 'test' | 'telegram_linked';

export interface NotificationItem {
  id: number;
  bookingId: number | null;
  event: NotifyEvent;
  audience: 'station' | 'client';
  channel: 'telegram' | 'sms';
  recipient: string;
  text: string;
  buttons: { text: string; action: 'confirm' | 'cancel' }[] | null;
  provider: 'telegram' | 'turbosms' | 'mock';
  status: 'sent' | 'failed';
  error: string | null;
  createdAt: string;
  /** Поточний статус запису, якщо повідомлення про запис */
  bookingStatus: BookingStatus | null;
}

// ---- схеми ----
export interface Hotspot {
  id?: number;
  label: string;
  x: number;
  y: number;
  /** Номер-виноска: де стоїть номер (null — прямо на деталі) */
  labelX?: number | null;
  labelY?: number | null;
  partTypeId: number | null;
  partTypeName?: string | null;
  oemNumber?: string | null;
  side?: Side | null;
  axle?: Axle | null;
  highlight?: boolean;
}

export interface DiagramView {
  id: number;
  title: string;
  imageUrl: string;
  source: string | null;
  isDemo: boolean;
  /** Загальна схема, не для конкретної моделі */
  generic: boolean;
  modelLabel: string | null;
  mirrored: boolean;
  hotspots: Hotspot[];
}

export interface DiagramListItem {
  id: number;
  title: string;
  imageUrl: string;
  source: string | null;
  isDemo: boolean;
  modelId: number | null;
  modelLabel: string | null;
  hotspotCount: number;
}

export interface DiagramDetail extends Omit<DiagramListItem, 'hotspotCount'> {
  hotspots: Hotspot[];
}

// ---- адмінка: дані ----
export interface DemoStats {
  articles: number;
  suppliers: number;
  offers: number;
  demoStation: boolean;
  realArticles: number;
}

export interface TecDocStatus {
  configured: boolean;
  ok: boolean | null;
  message: string;
  enrichedArticles: number;
  linkages: number;
}
