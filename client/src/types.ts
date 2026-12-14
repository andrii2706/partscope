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
  /** Параметри варіанта: «+0.25 мм», «зовн. шліців 27», «ABS 48» */
  variants: VariantChip[];
  /** Обмеження для обраного авто: «з 06.2015», «до 05.2015» */
  fitNote: string | null;
}

export interface VariantChip {
  key: string;
  label: string;
  value: string;
  text: string;
  valueText: string;
}

/** Питання асистента про варіант деталі (ремонтний розмір, шліци, ABS, діаметр…) */
export interface VariantQuestion {
  type: 'variant';
  key: string;
  label: string;
  question: string;
  hint: string;
  kind: 'enum' | 'number' | 'text';
  unit: string | null;
  options: Array<{ value: string; label: string; count: number | null }>;
  allowInput: boolean;
  range: [number, number] | null;
}

export type Clarification =
  | { type: 'partType'; question: string; options: Array<{ partTypeId: number; label: string; matchedAlias: string }> }
  | { type: 'side'; question: string; options: Array<{ value: Side; label: string }> }
  | { type: 'axle'; question: string; options: Array<{ value: Axle; label: string }> }
  | { type: 'vehicle'; question: string; options: Array<{ modelId: number; label: string }> }
  | VariantQuestion
  | {
      /** Деталь змінювали посеред випуску — потрібна дата випуску авто */
      type: 'production';
      question: string;
      hint: string;
      breakpoints: number[];
      options: Array<{ from: number; to: number; label: string }>;
    };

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
    variants: Array<{ key: string; label: string; value: string; valueLabel: string }>;
    production: { from: number; to: number; label: string } | null;
    vehicle: { makeName: string | null; models: Array<{ id: number; label: string }> } | null;
  };
  clarifications: Clarification[];
  groups: ResultGroup[];
  total: number;
  message: string | null;
  /** Стан ліміту після цього пошуку (немає, якщо ліміти вимкнено) */
  quota?: QuotaStatus | null;
}

export interface SearchParams {
  q: string;
  modificationId?: number;
  side?: Side;
  axle?: Axle;
  partTypeId?: number;
  /** Відповіді на уточнення варіанта; "?" — «не знаю» */
  attrs?: Record<string, string>;
  /** Можлива дата випуску авто, РРРРММ */
  production?: { from: number; to: number };
  productionUnknown?: boolean;
  /** Скільки деталей кожного типу повернути (до 100) — більше, щоб фільтри мали з чого вибирати */
  limit?: number;
}

export interface Make {
  id: number;
  name: string;
  /** Країна марки (для групування у виборі авто); null — марка з каталогу без країни */
  country: string | null;
  /** Як марку пишуть у запитах («тойота», «фольц») — для пошуку у списку */
  aliases?: string[];
  /** Скільки поколінь моделей у довіднику */
  modelCount?: number;
}
export interface Model {
  id: number;
  makeId?: number;
  name: string;
  generation: string | null;
  yearFrom: number;
  yearTo: number | null;
  aliases?: string[];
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
    /** Зміни конструкції: підходить авто, випущеним з/до (РРРРММ) */
    prodFrom?: number | null;
    prodTo?: number | null;
    note?: string | null;
  }>;
  offers: Offer[];
  /** Скільки цієї деталі на вашому складі (кабінет постачальника); null — немає або це не постачальник */
  myStock?: MyStock | null;
  /** «Знайти на Exist.ua / DOK.ua» — пошук цієї деталі на сайті магазину */
  storeLinks: Array<{ supplierId: number; name: string; url: string }>;
  tecdoc: ArticleTecDoc;
  /** Параметри варіанта */
  variants: VariantChip[];
}

export interface TecDocVehicle {
  targetId: number;
  make: string;
  model: string;
  description: string | null;
  yearFrom: number | null;
  yearTo: number | null;
  kw: number | null;
  prodFrom?: number | null;
  prodTo?: number | null;
  note?: string | null;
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

/** catalog — платформа; own — ваш постачальник; ownStock — ваш склад; marketplace — склад постачальника PartScope */
export type OfferOrigin = 'catalog' | 'own' | 'ownStock' | 'marketplace';

export interface Offer {
  supplierId: number;
  supplier: string;
  supplierKind?: 'catalog' | 'custom';
  origin?: OfferOrigin;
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
  quota?: QuotaStatus | null;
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

// ---- акаунт ----
/** Тип бізнес-кабінету: sto — СТО; shop — постачальник запчастин (у базі лишилась назва «shop») */
export type StationKind = 'sto' | 'shop';

export interface AuthUser {
  userId: number;
  /** personal — особистий кабінет; business — СТО чи постачальник */
  kind: 'personal' | 'business';
  stationId: number | null;
  stationKind: StationKind | null;
  role: 'owner' | 'staff';
  name: string;
  email: string;
  stationName: string | null;
  stationSlug: string | null;
}

export type AccountType = 'personal' | StationKind;

/** Скільки пошуків лишилось / до коли підписка */
export interface QuotaStatus {
  mode: 'subscription' | 'wallet';
  freeTotal?: number;
  freeLeft?: number;
  credits?: number;
  activeUntil?: string | null;
  trial?: boolean;
  needs: null | 'register' | 'buy' | 'subscribe';
  canBuy: boolean;
}

export interface Product {
  id: string;
  title: string;
  priceUah: number;
  grant: { searches?: number; days?: number };
}

export interface BillingStatus {
  actor: 'guest' | 'user' | 'business';
  quota: QuotaStatus;
  products: Product[];
}

export interface Payment {
  id: number;
  product: string;
  title: string;
  amountUah: number;
  status: 'pending' | 'paid' | 'cancelled' | 'failed';
  provider: string;
  createdAt: string;
  paidAt: string | null;
}

export interface Pricing {
  freeSearches: number;
  packs: Array<{ id: string; searches: number; priceUah: number }>;
  subscription: { priceUah: number; days: number };
  trialDays: number;
  repeatWindowMinutes: number;
  guestDailyIpLimit: number;
}

export interface AdminPayment {
  id: number;
  createdAt: string;
  paidAt: string | null;
  title: string;
  amountUah: number;
  status: Payment['status'];
  provider: string;
  ownerType: 'user' | 'station';
  owner: string | null;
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
  clientId: number | null;
  modificationId: number | null;
  catalogLabel: string | null;
  nextBooking: string | null;
}

export type BookingStatus = 'new' | 'confirmed' | 'done' | 'cancelled';

/** maintenance — планове ТО; repair — поломка */
export type BookingKind = 'maintenance' | 'repair';
/** Деталі до запису: треба замовити → замовлено → на СТО */
export type PartsStatus = 'to_order' | 'ordered' | 'at_station';
/** Підбір деталей: є підказки / опис неоднозначний / нема з чого підбирати */
export type SuggestionState = 'suggested' | 'ambiguous' | 'empty';

/** Деталь, яка, ймовірно, знадобиться для запису (рахує сервер) */
export interface BookingSuggestion {
  id: number;
  /** kit — комплект ТО; folk — з опису поломки; manual — додав майстер */
  source: 'kit' | 'folk' | 'manual';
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

/** Деталь для «Швидкого підбору»: найкращі пропозиції в наявності */
export interface PartOption {
  article: { id: number; brand: string; number: string; name: string; partTypeName: string; isOem: boolean };
  offers: Array<{ supplierId: number; supplier: string; priceUah: number; quantity: number; deliveryDays: number }>;
}

/** Поля запису, спільні для онлайн-запису й запису в кабінеті */
export interface BookingDetailsInput {
  kind: BookingKind;
  problem?: string | null;
  mileageKm?: number | null;
  modificationId?: number | null;
  vin?: string | null;
}

export interface Booking {
  id: number;
  carId: number | null;
  clientId: number | null;
  clientName: string;
  clientPhone: string;
  carText: string | null;
  comment: string | null;
  startAt: string;
  endAt: string;
  status: BookingStatus;
  source: 'online' | 'manual';
  kind: BookingKind;
  problem: string | null;
  mileageKm: number | null;
  modificationId: number | null;
  vin: string | null;
  partsStatus: PartsStatus | null;
  suggestionState: SuggestionState | null;
  carTitle?: string | null;
  carPlate?: string | null;
  suggestions?: BookingSuggestion[];
  /** Кошторис, створений із запису */
  estimateId?: number | null;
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
  clientId?: number | null;
  notes?: string | null;
}

// ---- клієнти кабінету ----
/** Тип покупця постачальника; у СТО клієнт завжди private (власник авто) */
export type ClientKind = 'sto' | 'private' | 'shop';

export interface ClientListItem {
  id: number;
  kind: ClientKind;
  name: string;
  /** +380XXXXXXXXX */
  phone: string | null;
  email: string | null;
  city: string | null;
  tags: string[];
  discountPct: number;
  smsConsent: boolean;
  linkedStationId: number | null;
  carCount: number;
}

export interface Client extends Omit<ClientListItem, 'carCount'> {
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientInput {
  kind?: ClientKind;
  name: string;
  phone: string | null;
  email: string | null;
  city: string | null;
  notes: string | null;
  tags: string[];
  discountPct: number;
  smsConsent: boolean;
}

/** Кабінет PartScope коротко: для прив'язки клієнта постачальника */
export interface StationSummary {
  id: number;
  name: string;
  city: string | null;
  kind: StationKind;
}

export interface ClientCar {
  id: number;
  title: string;
  plate: string | null;
  vin: string | null;
  year: number | null;
  modificationId: number | null;
  catalogLabel: string | null;
}

export interface ClientBooking {
  id: number;
  startAt: string;
  status: BookingStatus;
  source: 'online' | 'manual';
  comment: string | null;
  carId: number | null;
  carText: string | null;
}

/** Замовлення клієнта постачальника: останні замовлення, кількість і сума за період (без скасованих) */
export interface ClientOrders {
  items: OrderSummary[];
  count: number;
  totalUah: number;
  /** null — за весь час */
  periodDays: number | null;
  lastOrder: OrderSummary | null;
}

// ===================== Замовлення постачальнику =====================

export type SupplierOrderStatus = 'new' | 'confirmed' | 'picked' | 'handed_over' | 'cancelled';

export interface OrderSummary {
  id: number;
  status: SupplierOrderStatus;
  comment: string | null;
  clientId: number | null;
  clientName: string | null;
  /** СТО, що замовило з кошторису */
  buyerStationId: number | null;
  buyerName: string | null;
  estimateId: number | null;
  bookingId: number | null;
  createdAt: string;
  updatedAt: string;
  lineCount: number;
  totalUah: number;
}

export interface OrderRecord {
  id: number;
  supplierStationId: number;
  clientId: number | null;
  buyerStationId: number | null;
  estimateId: number | null;
  bookingId: number | null;
  status: SupplierOrderStatus;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderLine {
  id: number;
  /** null — товару вже немає на складі */
  stockItemId: number | null;
  articleId: number | null;
  brand: string | null;
  number: string | null;
  name: string;
  qty: number;
  priceUah: number;
  /** Доступно зараз на складі (залишок мінус резерв); null — позиції немає */
  available: number | null;
  location: string | null;
  totalUah: number;
  code: string | null;
}

export interface OrderDetail {
  order: OrderRecord;
  client: { id: number; name: string; phone: string | null; city: string | null; kind: ClientKind; discountPct: number } | null;
  buyerStation: { id: number; name: string; phone: string | null; city: string | null; address: string | null } | null;
  lines: OrderLine[];
  totalUah: number;
  nextStatuses: SupplierOrderStatus[];
  editable: boolean;
}

export interface OrderInput {
  clientId?: number | null;
  comment?: string | null;
}

export type OrderScanResult = { found: false; code: string } | { found: true; item: StockItem; detail: OrderDetail };

export interface DeliveryNoteParty {
  name: string;
  phone: string | null;
  city: string | null;
}

/** Видаткова накладна (не фіскальний чек) */
export interface DeliveryNote {
  number: number;
  issuedAt: string;
  supplier: DeliveryNoteParty & { address: string | null };
  buyer: DeliveryNoteParty;
  lines: Array<{
    n: number;
    brand: string | null;
    number: string | null;
    name: string;
    unit: string;
    qty: number;
    priceUah: number;
    totalUah: number;
  }>;
  totalQty: number;
  totalUah: number;
  comment: string | null;
}

/** «Замовити в постачальників»: деталі за постачальниками і створені замовлення постачальникам PartScope */
export interface EstimateOrders {
  suppliers: SupplierOrder[];
  placed: PlacedOrder[];
}

/** Замовлення постачальнику PartScope з кошторису СТО */
export interface PlacedOrder {
  id: number;
  status: SupplierOrderStatus;
  supplierStationId: number;
  supplierName: string;
  /** Склад постачальника — збігається з supplier.id групи «Замовити в постачальників» */
  supplierId: number | null;
  createdAt: string;
  updatedAt: string;
  lineCount: number;
  totalUah: number;
}

/** Картка клієнта: розділи залежать від типу кабінету */
export interface ClientCard {
  client: Client;
  linkedStation: StationSummary | null;
  /** СТО */
  cars?: ClientCar[];
  bookings?: ClientBooking[];
  estimates?: EstimateSummary[];
  /** Постачальник */
  linkSuggestions?: StationSummary[];
  orders?: ClientOrders;
}

export interface ClientImportOutcome {
  total: number;
  created: number;
  /** Нових клієнтів без телефону: повторний імпорт того самого файлу створить їх знову */
  withoutPhone: number;
  updated: number;
  rejected: Array<{ row: number; reason: string }>;
  rejectedCount: number;
}

/** «Мої авто» особистого кабінету */
export interface UserCar {
  id: number;
  modificationId: number | null;
  title: string | null;
  vin: string | null;
  catalogLabel: string | null;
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
  connector: 'demo' | 'feed' | 'link' | 'api' | 'stock';
  apiConfig: SupplierApiConfig | null;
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
  connector: 'feed' | 'link' | 'api';
  apiConfig?: SupplierApiConfig | null;
  feedUrl: string | null;
  searchUrl: string | null;
  feedFormat: FeedFormat;
  feedMapping: FeedMapping;
  auth?: FeedAuth;
  defaultDeliveryDays: number;
  syncEveryHours: number;
}

/** API постачальника: запит пропозицій за номером */
export interface SupplierApiConfig {
  adapter: string;
  method: 'GET' | 'POST';
  url: string;
  body?: string;
  itemsPath?: string;
  fields: { brand?: string; number?: string; name?: string; price?: string; quantity?: string; delivery?: string };
  priceFactor?: number;
  cacheMinutes?: number;
}

export interface ApiPreview {
  itemsFound: number;
  lines: Array<{ brand: string | null; number: string; name?: string | null; price: number; quantity: number; deliveryDays: number }>;
  rawSample: string;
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
  /** Постачальник: товар закінчується → Telegram. Не задано — увімкнено */
  lowStockTelegram?: boolean;
}

export interface NotifyState {
  settings: NotifySettings;
  telegram: { mode: 'live' | 'mock'; linked: boolean; chatTitle: string | null; pending: boolean; botUsername: string | null };
  sms: { mode: 'live' | 'mock' };
}

export type NotifyEvent = 'booking_new' | 'booking_confirmed' | 'booking_cancelled' | 'test' | 'telegram_linked' | 'stock_low';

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

// ===================== Склад постачальника =====================

/** ok — в наявності; low — закінчується; out — немає в наявності */
export type StockState = 'ok' | 'low' | 'out';
/** Фільтр списку складу; attention — закінчується або немає */
export type StockFilter = StockState | 'attention';
export type StockMovementKind = 'receipt' | 'sale' | 'return' | 'writeoff' | 'count';
/** Режим сканування: прихід, видача (продаж), інвентаризація, пошук */
export type StockScanMode = 'receipt' | 'issue' | 'count' | 'find';

export interface StockItem {
  id: number;
  articleId: number;
  brand: string;
  number: string;
  name: string;
  partTypeName: string;
  qtyOnHand: number;
  qtyReserved: number;
  /** Залишок мінус резерв */
  available: number;
  minQty: number;
  state: StockState;
  costUah: number | null;
  priceUah: number;
  location: string | null;
  barcodes: string[];
  /** Внутрішній код для власної етикетки (QR чи Code 128) */
  code: string;
  updatedAt: string;
}

export interface StockItemFields {
  priceUah: number;
  costUah: number | null;
  minQty: number;
  location: string | null;
}

export interface StockBarcode {
  id: number;
  code: string;
  symbology: string;
}

export interface StockMovement {
  id: number;
  kind: StockMovementKind;
  /** Зі знаком: + надходження, − видача */
  qty: number;
  qtyAfter: number;
  comment: string | null;
  orderId: number | null;
  userName: string | null;
  createdAt: string;
}

/** Деталь каталогу для зіставлення з рядком імпорту чи нової позиції */
export interface StockArticleMatch {
  id: number;
  brand: string;
  number: string;
  name: string;
  partTypeName: string;
  /** Уже є на складі */
  stockItemId: number | null;
}

export interface StockImportLine {
  brand: string | null;
  number: string;
  name: string | null;
  priceUah: number;
  quantity: number | null;
  costUah: number | null;
  minQty: number | null;
  location: string | null;
}

export interface StockImportOutcome {
  created: number;
  updated: number;
}

export interface StockFileImportOutcome extends StockImportOutcome {
  total: number;
  skipped: number;
  unmatched: StockImportLine[];
}

/** Відповідь на скан: невідомий код — не помилка, а found: false */
export type StockScanResult = { found: false; code: string } | { found: true; item: StockItem; movement: StockMovement | null };

/** «У вас на складі» в картці деталі (лише для постачальника) */
export interface MyStock {
  itemId: number;
  qtyOnHand: number;
  available: number;
  location: string | null;
}

// ---- кошториси СТО ----
/** draft — чернетка; agreed — погоджено з клієнтом; ordering — замовляємо деталі; in_progress — у роботі */
export type EstimateStage = 'draft' | 'agreed' | 'ordering' | 'in_progress' | 'done' | 'cancelled';
export type EstimateLineKind = 'part' | 'labour';

export interface EstimateTotals {
  /** Деталі за закупівельними цінами */
  partsCostUah: number;
  markupUah: number;
  /** Деталі для клієнта (з націнкою) */
  partsUah: number;
  labourUah: number;
  totalUah: number;
}

export interface EstimateSummary {
  id: number;
  title: string;
  stage: EstimateStage;
  markupPct: number;
  carId: number | null;
  carTitle: string | null;
  carPlate: string | null;
  clientId: number | null;
  clientName: string | null;
  createdAt: string;
  updatedAt: string;
  totalUah: number;
}

export interface Estimate {
  id: number;
  carId: number | null;
  clientId: number | null;
  bookingId: number | null;
  title: string;
  stage: EstimateStage;
  markupPct: number;
  publicToken: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EstimateLine {
  id: number;
  kind: EstimateLineKind;
  articleId: number | null;
  supplierId: number | null;
  supplierName: string | null;
  brand: string | null;
  number: string | null;
  name: string;
  qty: number;
  /** Деталь — закупівля; робота — ціна для клієнта */
  unitPriceUah: number;
  clientUnitPriceUah: number;
  totalUah: number;
  position: number;
}

export interface EstimateDetail {
  estimate: Estimate;
  car: { id: number; title: string; plate: string | null; vin: string | null; modificationId: number | null; mileageKm: number | null } | null;
  client: { id: number; name: string; phone: string | null } | null;
  lines: EstimateLine[];
  totals: EstimateTotals;
  editable: boolean;
  /** Відповідь «Комплект ТО»: скільки рядків додано і яких деталей не знайшли */
  added?: number;
  missing?: string[];
}

export interface EstimateInput {
  title?: string | null;
  notes?: string | null;
  markupPct?: number;
  carId?: number | null;
  clientId?: number | null;
  bookingId?: number | null;
}

export interface EstimateLineInput {
  kind: EstimateLineKind;
  articleId?: number | null;
  supplierId?: number | null;
  name: string;
  qty: number;
  unitPriceUah: number;
}

export interface SupplierOrder {
  /** null — постачальника не обрано */
  supplier: { id: number; name: string; phone: string | null; inApp: boolean } | null;
  lines: Array<{
    lineId: number;
    articleId: number | null;
    brand: string | null;
    number: string | null;
    name: string;
    qty: number;
    unitPriceUah: number;
  }>;
  totalUah: number;
}

export interface PublicEstimate {
  station: { name: string; city: string | null; address: string | null; phone: string | null };
  title: string;
  stage: EstimateStage;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  car: { title: string; plate: string | null } | null;
  client: { name: string } | null;
  lines: Array<{
    kind: EstimateLineKind;
    name: string;
    brand: string | null;
    number: string | null;
    qty: number;
    unitPriceUah: number;
    totalUah: number;
  }>;
  totals: { partsUah: number; labourUah: number; totalUah: number };
}

export interface MaintenanceKitItem {
  key: string;
  label: string;
  qty: number;
  note: string | null;
  article: { id: number; brand: string; number: string; name: string; partTypeName: string; isOem: boolean } | null;
  offers: Array<{ supplierId: number; supplier: string; priceUah: number; quantity: number; deliveryDays: number }>;
  alternatives: number;
}

export interface MaintenanceKit {
  modificationId: number;
  fuel: 'petrol' | 'diesel' | 'hybrid' | 'electric';
  items: MaintenanceKitItem[];
}
