import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

/** Розділ каталогу: «Гальмівна система», «Підвіска», «Фільтри»… */
export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

/**
 * Канонічний тип деталі («Шарнір рівних кутових швидкостей зовнішній»).
 * Усі народні/технічні/іншомовні назви ведуть сюди через part_aliases.
 */
export const partTypes = pgTable('part_types', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  nameEn: text('name_en'),
  categoryId: integer('category_id')
    .notNull()
    .references(() => categories.id),
  /** Має сторону (ліва/права) */
  hasSide: boolean('has_side').notNull().default(false),
  /** Має вісь (передня/задня) */
  hasAxle: boolean('has_axle').notNull().default(false),
  description: text('description'),
});

/** Словник назв: народні, технічні, рос./суржик, англ., пол., типові помилки. Головне ноу-хау продукту. */
export const partAliases = pgTable(
  'part_aliases',
  {
    id: serial('id').primaryKey(),
    partTypeId: integer('part_type_id')
      .notNull()
      .references(() => partTypes.id, { onDelete: 'cascade' }),
    alias: text('alias').notNull(),
    /** Результат normalizeText(alias) — те, з чим порівнюється запит */
    normalized: text('normalized').notNull(),
    kind: text('kind', { enum: ['technical', 'folk', 'sto', 'ru', 'en', 'pl', 'de', 'typo'] })
      .notNull()
      .default('folk'),
    weight: numeric('weight', { precision: 3, scale: 2, mode: 'number' }).notNull().default(1),
    source: text('source', { enum: ['seed', 'admin', 'search-log'] })
      .notNull()
      .default('seed'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('part_aliases_type_norm_uq').on(t.partTypeId, t.normalized),
    index('part_aliases_norm_trgm').using('gin', t.normalized.op('gin_trgm_ops')),
  ],
);

export const vehicleMakes = pgTable('vehicle_makes', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  /** Країна марки — для групування у виборі авто («Японія», «Корея»…) */
  country: text('country'),
  /** Як марку пишуть у запитах: «бмв», «беха», «фольц»… */
  aliases: text('aliases').array().notNull().default(sql`'{}'::text[]`),
  /** World Manufacturer Identifier — перші 3 символи VIN */
  wmi: text('wmi').array().notNull().default(sql`'{}'::text[]`),
});

export const vehicleModels = pgTable(
  'vehicle_models',
  {
    id: serial('id').primaryKey(),
    makeId: integer('make_id')
      .notNull()
      .references(() => vehicleMakes.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    generation: text('generation'),
    yearFrom: integer('year_from').notNull(),
    yearTo: integer('year_to'),
    aliases: text('aliases').array().notNull().default(sql`'{}'::text[]`),
    /** Код моделі в VIN (для VAG — позиції 7–8, напр. 8W для A4 B9) */
    vinCodes: text('vin_codes').array().notNull().default(sql`'{}'::text[]`),
  },
  (t) => [index('vehicle_models_make_idx').on(t.makeId)],
);

export const vehicleModifications = pgTable(
  'vehicle_modifications',
  {
    id: serial('id').primaryKey(),
    modelId: integer('model_id')
      .notNull()
      .references(() => vehicleModels.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    engineFamily: text('engine_family'),
    fuel: text('fuel', { enum: ['petrol', 'diesel', 'hybrid', 'electric'] }).notNull(),
    powerHp: integer('power_hp'),
    displacementCc: integer('displacement_cc'),
    yearFrom: integer('year_from').notNull(),
    yearTo: integer('year_to'),
  },
  (t) => [index('vehicle_mods_model_idx').on(t.modelId)],
);

/** Конкретний артикул: бренд + номер. OEM (оригінал) або aftermarket (аналог). */
export const articles = pgTable(
  'articles',
  {
    id: serial('id').primaryKey(),
    brand: text('brand').notNull(),
    number: text('number').notNull(),
    /** normalizeNumber(number): без пробілів/дефісів, кирилиця-двійники → латиниця */
    numberNormalized: text('number_normalized').notNull(),
    partTypeId: integer('part_type_id')
      .notNull()
      .references(() => partTypes.id),
    name: text('name').notNull(),
    side: text('side', { enum: ['left', 'right'] }),
    axle: text('axle', { enum: ['front', 'rear'] }),
    isOem: boolean('is_oem').notNull().default(false),
    /** Демонстраційні дані з seed — номери вигадані, замінюються даними провайдера */
    isDemo: boolean('is_demo').notNull().default(false),
    specs: jsonb('specs').$type<Record<string, string | number>>().notNull().default({}),
    /**
     * Параметри варіанта, за якими уточнює асистент пошуку (див. src/variants):
     * { repairSize: "0.25" }, { splinesOuter: "27", absTeeth: "48" }, { discDiameter: "288" }
     */
    attrs: jsonb('attrs').$type<Record<string, string>>().notNull().default({}),
  },
  (t) => [
    uniqueIndex('articles_brand_number_uq').on(t.brand, t.numberNormalized),
    index('articles_attrs_idx').using('gin', t.attrs),
    index('articles_number_idx').on(t.numberNormalized),
    index('articles_number_trgm').using('gin', t.numberNormalized.op('gin_trgm_ops')),
    index('articles_part_type_idx').on(t.partTypeId),
  ],
);

/** Крос-номери (взаємозамінність). Зберігаються в обидва боки. */
export const articleCrosses = pgTable(
  'article_crosses',
  {
    articleId: integer('article_id')
      .notNull()
      .references(() => articles.id, { onDelete: 'cascade' }),
    analogId: integer('analog_id')
      .notNull()
      .references(() => articles.id, { onDelete: 'cascade' }),
    source: text('source').notNull().default('seed'),
  },
  (t) => [primaryKey({ columns: [t.articleId, t.analogId] })],
);

/** Застосовність: який артикул підходить до якої модифікації авто. */
export const fitments = pgTable(
  'fitments',
  {
    articleId: integer('article_id')
      .notNull()
      .references(() => articles.id, { onDelete: 'cascade' }),
    modificationId: integer('modification_id')
      .notNull()
      .references(() => vehicleModifications.id, { onDelete: 'cascade' }),
    /** seed — демо; tecdoc — зіставлено з прив'язками TecDoc */
    source: text('source').notNull().default('seed'),
    /**
     * Зміни конструкції протягом випуску: деталь підходить до авто, випущених
     * з/до місяця (РРРРММ, напр. 201506). null — без обмеження.
     */
    prodFrom: integer('prod_from'),
    prodTo: integer('prod_to'),
    /** Уточнення від постачальника/каталогу: «з шасі № …», «до VIN …» */
    note: text('note'),
  },
  (t) => [
    primaryKey({ columns: [t.articleId, t.modificationId] }),
    index('fitments_mod_idx').on(t.modificationId),
  ],
);

// ===================== СТО, користувачі, сесії =====================

/** Робочі години: ключ — день тижня 1..7 (пн..нд), null — вихідний */
export type WorkHours = Record<string, { open: string; close: string } | null>;

/** Які сповіщення надсилати СТО і клієнтам */
export interface NotifySettings {
  /** Новий онлайн-запис → Telegram-чат СТО */
  newBookingTelegram: boolean;
  /** Новий онлайн-запис → SMS на телефон СТО */
  newBookingSms: boolean;
  /** Куди слати SMS для СТО */
  smsPhone: string | null;
  /** SMS клієнту, коли запис підтверджено або скасовано */
  clientSms: boolean;
  /** Товар на складі постачальника закінчується → Telegram-чат. Не задано — увімкнено */
  lowStockTelegram?: boolean;
}

export const DEFAULT_NOTIFY: NotifySettings = { newBookingTelegram: true, newBookingSms: false, smsPhone: null, clientSms: false };

/**
 * Тип бізнес-кабінету: sto — СТО (записи, авто клієнтів, кошториси);
 * shop — постачальник запчастин (склад, клієнти, замовлення). Значення 'shop' лишилось у базі з часів «магазину».
 */
export const STATION_KINDS = ['sto', 'shop'] as const;
export type StationKind = (typeof STATION_KINDS)[number];

export const stations = pgTable('stations', {
  id: serial('id').primaryKey(),
  kind: text('kind', { enum: STATION_KINDS }).notNull().default('sto'),
  name: text('name').notNull(),
  /** Адреса публічної сторінки запису: /s/<slug> */
  slug: text('slug').notNull().unique(),
  city: text('city'),
  address: text('address'),
  phone: text('phone'),
  timezone: text('timezone').notNull().default('Europe/Kyiv'),
  workHours: jsonb('work_hours').$type<WorkHours>().notNull(),
  /** Тривалість одного запису, хв */
  slotMinutes: integer('slot_minutes').notNull().default(60),
  /** Скільки авто можна приймати одночасно (пости/підйомники) */
  bays: integer('bays').notNull().default(1),
  /** На скільки днів уперед відкритий онлайн-запис */
  bookingDaysAhead: integer('booking_days_ahead').notNull().default(14),
  onlineBooking: boolean('online_booking').notNull().default(true),
  notify: jsonb('notify').$type<NotifySettings>().notNull().default(DEFAULT_NOTIFY),
  /** Telegram-чат, куди бот шле сповіщення (особистий чи група) */
  telegramChatId: text('telegram_chat_id'),
  telegramChatTitle: text('telegram_chat_title'),
  /** Одноразовий код для прив'язки чату: t.me/<bot>?start=<code> */
  telegramLinkCode: text('telegram_link_code').unique(),
  /** Пробний період і оплачена підписка на пошук (бізнес-кабінет) */
  trialUntil: timestamp('trial_until', { withTimezone: true }),
  subscriptionUntil: timestamp('subscription_until', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  /** null — приватна особа (особистий кабінет), інакше співробітник СТО/постачальника */
  stationId: integer('station_id').references(() => stations.id, { onDelete: 'cascade' }),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role', { enum: ['owner', 'staff'] }).notNull().default('staff'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  'sessions',
  {
    /** sha256 від токена з cookie — сам токен у базі не зберігається */
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

// ===================== Постачальники й ціни =====================

/** API постачальника: запит пропозицій за номером деталі */
export interface SupplierApiConfig {
  /** Готовий адаптер: generic-json — налаштовуваний JSON; інші додаються в src/suppliers/api/adapters */
  adapter: string;
  method: 'GET' | 'POST';
  /** https://api.example.com/search?article={number}&brand={brand} */
  url: string;
  /** Тіло POST-запиту з {number}/{brand}, напр. {"code":"{number}"} */
  body?: string;
  /** Шлях до масиву позицій у відповіді: data.items (порожньо — корінь) */
  itemsPath?: string;
  /** Шляхи до полів у позиції */
  fields: { brand?: string; number?: string; name?: string; price?: string; quantity?: string; delivery?: string };
  /** Множник ціни (напр. курс валюти або націнка): 1 — як є */
  priceFactor?: number;
  /** Скільки хвилин тримати відповідь у кеші */
  cacheMinutes?: number;
}

/** Як мапити колонки прайсу постачальника на наші поля */
export interface FeedMapping {
  brand?: string;
  number?: string;
  /** Назва товару: з неї визначаємо тип нової деталі (каталог із прайсу) */
  name?: string;
  price?: string;
  quantity?: string;
  delivery?: string;
  /** Для CSV: розділювач; за замовчуванням визначається автоматично */
  delimiter?: string;
  /** Для JSON: шлях до масиву позицій, напр. «data.items» */
  itemsPath?: string;
}

export const SUPPLIER_CONNECTORS = ['demo', 'feed', 'link', 'api', 'stock'] as const;
/** Власний склад постачальника в PartScope: ціни й залишки з розділу «Склад» */
export const WAREHOUSE_CONNECTOR = 'stock' satisfies (typeof SUPPLIER_CONNECTORS)[number];

export const suppliers = pgTable(
  'suppliers',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    /** catalog — зі списку платформи; custom — власний постачальник конкретного СТО */
    kind: text('kind', { enum: ['catalog', 'custom'] }).notNull(),
    stationId: integer('station_id').references(() => stations.id, { onDelete: 'cascade' }),
    city: text('city'),
    phone: text('phone'),
    website: text('website'),
    description: text('description'),
    /**
     * demo — дані з seed; feed — прайс/API постачальника за URL;
     * link — лише посилання «Знайти в магазині» (цін у PartScope немає, напр. Exist.ua, DOK.ua без договору);
     * stock — склад постачальника PartScope (див. WAREHOUSE_CONNECTOR)
     */
    connector: text('connector', { enum: SUPPLIER_CONNECTORS }).notNull().default('feed'),
    /** Налаштування API постачальника (запит ціни за номером), див. src/suppliers/api */
    apiConfig: jsonb('api_config').$type<SupplierApiConfig>(),
    feedUrl: text('feed_url'),
    feedFormat: text('feed_format', { enum: ['csv', 'xlsx', 'xml', 'json'] }).notNull().default('csv'),
    /** Пошук деталі на сайті магазину: https://…{number}… ({number} — номер деталі, {brand} — бренд) */
    searchUrl: text('search_url'),
    feedMapping: jsonb('feed_mapping').$type<FeedMapping>().notNull().default({}),
    /** Зашифровані дані доступу до бази постачальника (AES-256-GCM) */
    credentialsEnc: text('credentials_enc'),
    defaultDeliveryDays: integer('default_delivery_days').notNull().default(1),
    syncEveryHours: integer('sync_every_hours').notNull().default(6),
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    lastSyncStatus: text('last_sync_status', { enum: ['ok', 'error'] }),
    lastSyncMessage: text('last_sync_message'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('suppliers_station_idx').on(t.stationId),
    // Склад у кожного постачальника один
    uniqueIndex('suppliers_station_warehouse_uq').on(t.stationId).where(sql`${t.connector} = 'stock'`),
  ],
);

/** Які постачальники з каталогу платформи увімкнені в конкретного СТО */
export const stationSuppliers = pgTable(
  'station_suppliers',
  {
    stationId: integer('station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    supplierId: integer('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    enabled: boolean('enabled').notNull().default(true),
  },
  (t) => [primaryKey({ columns: [t.stationId, t.supplierId] })],
);

/** Пропозиції постачальників: ціна й наявність. */
export const offers = pgTable(
  'offers',
  {
    id: serial('id').primaryKey(),
    articleId: integer('article_id')
      .notNull()
      .references(() => articles.id, { onDelete: 'cascade' }),
    supplierId: integer('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    priceUah: numeric('price_uah', { precision: 10, scale: 2, mode: 'number' }).notNull(),
    quantity: integer('quantity').notNull().default(0),
    deliveryDays: integer('delivery_days').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('offers_article_idx').on(t.articleId),
    uniqueIndex('offers_article_supplier_uq').on(t.articleId, t.supplierId),
  ],
);

// ===================== Клієнти кабінету =====================

/**
 * Хто клієнт: у постачальника — СТО, приватна особа чи магазин (перепродаж);
 * у СТО — завжди власник авто (private). Бази клієнтів СТО й постачальника окремі.
 */
export const CLIENT_KINDS = ['sto', 'private', 'shop'] as const;
export type ClientKind = (typeof CLIENT_KINDS)[number];

export const clients = pgTable(
  'clients',
  {
    id: serial('id').primaryKey(),
    stationId: integer('station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: CLIENT_KINDS }).notNull().default('private'),
    name: text('name').notNull(),
    /** Нормалізований телефон: +380XXXXXXXXX (див. lib/phone.ts) */
    phone: text('phone'),
    email: text('email'),
    city: text('city'),
    notes: text('notes'),
    tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
    /** Персональна знижка, % */
    discountPct: numeric('discount_pct', { precision: 5, scale: 2, mode: 'number' }).notNull().default(0),
    /** Кабінет PartScope цього клієнта — лише якщо користувач сам прив'язав */
    linkedStationId: integer('linked_station_id').references(() => stations.id, { onDelete: 'set null' }),
    /** Клієнт погодився отримувати SMS */
    smsConsent: boolean('sms_consent').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('clients_station_name_idx').on(t.stationId, t.name),
    // Один телефон — один клієнт у межах кабінету
    uniqueIndex('clients_station_phone_uq').on(t.stationId, t.phone).where(sql`${t.phone} is not null`),
  ],
);

// ===================== Кабінет СТО: авто й записи =====================

export const cars = pgTable(
  'cars',
  {
    id: serial('id').primaryKey(),
    stationId: integer('station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    plate: text('plate'),
    vin: text('vin'),
    modificationId: integer('modification_id').references(() => vehicleModifications.id, { onDelete: 'set null' }),
    /** Як записано вручну, якщо модифікації немає в каталозі */
    title: text('title').notNull(),
    year: integer('year'),
    mileageKm: integer('mileage_km'),
    /** Копія імені й телефону клієнта (або як записали вручну до появи бази клієнтів) */
    ownerName: text('owner_name'),
    ownerPhone: text('owner_phone'),
    clientId: integer('client_id').references(() => clients.id, { onDelete: 'set null' }),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('cars_station_idx').on(t.stationId), index('cars_client_idx').on(t.clientId)],
);

/** «Мої авто» в особистому кабінеті: просто список, без CRM */
export const userCars = pgTable(
  'user_cars',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    modificationId: integer('modification_id').references(() => vehicleModifications.id, { onDelete: 'set null' }),
    /** Як користувач назвав авто; порожньо — назва модифікації з каталогу */
    title: text('title'),
    vin: text('vin'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('user_cars_user_idx').on(t.userId)],
);

/** maintenance — планове ТО; repair — поломка (клієнт описує, що турбує) */
export const BOOKING_KINDS = ['maintenance', 'repair'] as const;
export type BookingKind = (typeof BOOKING_KINDS)[number];
/** Деталі до запису: треба замовити → замовлено → уже на СТО */
export const PARTS_STATUSES = ['to_order', 'ordered', 'at_station'] as const;
export type PartsStatus = (typeof PARTS_STATUSES)[number];
/** Підбір деталей до запису: є підказки / опис неоднозначний / нема з чого підбирати (авто не з каталогу) */
export const SUGGESTION_STATES = ['suggested', 'ambiguous', 'empty'] as const;
export type SuggestionState = (typeof SUGGESTION_STATES)[number];
/** kit — комплект ТО; folk — розпізнано з опису поломки; manual — додав майстер */
export const SUGGESTION_SOURCES = ['kit', 'folk', 'manual'] as const;
export type SuggestionSource = (typeof SUGGESTION_SOURCES)[number];

export const bookings = pgTable(
  'bookings',
  {
    id: serial('id').primaryKey(),
    stationId: integer('station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    carId: integer('car_id').references(() => cars.id, { onDelete: 'set null' }),
    clientName: text('client_name').notNull(),
    clientPhone: text('client_phone').notNull(),
    carText: text('car_text'),
    comment: text('comment'),
    startAt: timestamp('start_at', { withTimezone: true }).notNull(),
    endAt: timestamp('end_at', { withTimezone: true }).notNull(),
    status: text('status', { enum: ['new', 'confirmed', 'done', 'cancelled'] }).notNull().default('new'),
    source: text('source', { enum: ['online', 'manual'] }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    kind: text('kind', { enum: BOOKING_KINDS }).notNull().default('maintenance'),
    /** Що турбує клієнта (обов'язково для поломки) */
    problem: text('problem'),
    mileageKm: integer('mileage_km'),
    /** Авто з каталогу (з вибору марки/моделі чи VIN) — для підбору деталей */
    modificationId: integer('modification_id').references(() => vehicleModifications.id, { onDelete: 'set null' }),
    vin: text('vin'),
    partsStatus: text('parts_status', { enum: PARTS_STATUSES }),
    suggestionState: text('suggestion_state', { enum: SUGGESTION_STATES }),
    clientId: integer('client_id').references(() => clients.id, { onDelete: 'set null' }),
  },
  (t) => [index('bookings_station_start_idx').on(t.stationId, t.startAt), index('bookings_client_idx').on(t.clientId)],
);

/** Деталі, які, ймовірно, знадобляться для запису: рахуються на сервері при створенні/зміні запису */
export const bookingPartSuggestions = pgTable(
  'booking_part_suggestions',
  {
    id: serial('id').primaryKey(),
    bookingId: integer('booking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    source: text('source', { enum: SUGGESTION_SOURCES }).notNull(),
    /** null — позиція комплекту ТО без типу в каталозі (олива) */
    partTypeId: integer('part_type_id').references(() => partTypes.id, { onDelete: 'set null' }),
    /** Конкретна деталь, якщо підібрано */
    articleId: integer('article_id').references(() => articles.id, { onDelete: 'set null' }),
    label: text('label').notNull(),
    side: text('side', { enum: ['left', 'right'] }),
    axle: text('axle', { enum: ['front', 'rear'] }),
    qty: numeric('qty', { precision: 10, scale: 2, mode: 'number' }).notNull().default(1),
    /** Наскільки впевнено розпізнано (0–1); комплект ТО і ручні — 1 */
    confidence: numeric('confidence', { precision: 4, scale: 3, mode: 'number' }).notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('booking_part_suggestions_booking_idx').on(t.bookingId)],
);

// ===================== Кошториси СТО =====================

/** draft — чернетка; agreed — погоджено з клієнтом; ordering — замовляємо деталі; in_progress — у роботі */
export const ESTIMATE_STAGES = ['draft', 'agreed', 'ordering', 'in_progress', 'done', 'cancelled'] as const;
export type EstimateStage = (typeof ESTIMATE_STAGES)[number];
export const ESTIMATE_LINE_KINDS = ['part', 'labour'] as const;

export const estimates = pgTable(
  'estimates',
  {
    id: serial('id').primaryKey(),
    stationId: integer('station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    carId: integer('car_id').references(() => cars.id, { onDelete: 'set null' }),
    clientId: integer('client_id').references(() => clients.id, { onDelete: 'set null' }),
    bookingId: integer('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    stage: text('stage', { enum: ESTIMATE_STAGES }).notNull().default('draft'),
    /** Націнка на деталі для клієнта, % */
    markupPct: numeric('markup_pct', { precision: 5, scale: 2, mode: 'number' }).notNull().default(0),
    /** Адреса кошторису для клієнта: /e/<token>, лише перегляд */
    publicToken: text('public_token').notNull().unique(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('estimates_station_updated_idx').on(t.stationId, t.updatedAt),
    index('estimates_client_idx').on(t.clientId),
    index('estimates_car_idx').on(t.carId),
  ],
);

export const estimateLines = pgTable(
  'estimate_lines',
  {
    id: serial('id').primaryKey(),
    estimateId: integer('estimate_id')
      .notNull()
      .references(() => estimates.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ESTIMATE_LINE_KINDS }).notNull(),
    articleId: integer('article_id').references(() => articles.id, { onDelete: 'set null' }),
    /** У кого купуємо деталь (для «Замовити в постачальників») */
    supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    /** Кількість деталей або нормогодин роботи */
    qty: numeric('qty', { precision: 10, scale: 2, mode: 'number' }).notNull().default(1),
    /** Деталь — закупівельна ціна (націнка додається до неї); робота — ціна для клієнта */
    unitPriceUah: numeric('unit_price_uah', { precision: 10, scale: 2, mode: 'number' }).notNull(),
    position: integer('position').notNull().default(0),
  },
  (t) => [index('estimate_lines_estimate_idx').on(t.estimateId, t.position)],
);

// ===================== Склад постачальника =====================

export const STOCK_MOVEMENT_KINDS = ['receipt', 'sale', 'return', 'writeoff', 'count'] as const;
export const BARCODE_SYMBOLOGIES = ['ean13', 'ean8', 'upca', 'code128', 'qr', 'other'] as const;

/** Позиція складу постачальника: деталь каталогу, залишок і ціна продажу */
export const stockItems = pgTable(
  'stock_items',
  {
    id: serial('id').primaryKey(),
    stationId: integer('station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    articleId: integer('article_id')
      .notNull()
      .references(() => articles.id, { onDelete: 'cascade' }),
    qtyOnHand: integer('qty_on_hand').notNull().default(0),
    /** Зарезервовано під підтверджені замовлення */
    qtyReserved: integer('qty_reserved').notNull().default(0),
    costUah: numeric('cost_uah', { precision: 10, scale: 2, mode: 'number' }),
    priceUah: numeric('price_uah', { precision: 10, scale: 2, mode: 'number' }).notNull(),
    /** Доступно (залишок − резерв) менше цього — «Закінчується» */
    minQty: integer('min_qty').notNull().default(0),
    /** Де лежить: стелаж, комірка */
    location: text('location'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('stock_items_station_article_uq').on(t.stationId, t.articleId), index('stock_items_article_idx').on(t.articleId)],
);

/** Штрихкоди позиції; код унікальний у межах складу постачальника */
export const stockBarcodes = pgTable(
  'stock_barcodes',
  {
    id: serial('id').primaryKey(),
    stationId: integer('station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    stockItemId: integer('stock_item_id')
      .notNull()
      .references(() => stockItems.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    symbology: text('symbology', { enum: BARCODE_SYMBOLOGIES }).notNull().default('other'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('stock_barcodes_station_code_uq').on(t.stationId, t.code), index('stock_barcodes_item_idx').on(t.stockItemId)],
);

/** Журнал руху товару. Залишок позиції змінюється в тій самій транзакції, що й запис сюди */
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: serial('id').primaryKey(),
    stockItemId: integer('stock_item_id')
      .notNull()
      .references(() => stockItems.id, { onDelete: 'cascade' }),
    /** receipt — надходження, sale — продаж, return — повернення, writeoff — списання, count — інвентаризація */
    kind: text('kind', { enum: STOCK_MOVEMENT_KINDS }).notNull(),
    /** Зміна залишку зі знаком; для інвентаризації — різниця між фактом і обліком */
    qty: integer('qty').notNull(),
    /** Залишок після руху */
    qtyAfter: integer('qty_after').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    /** Замовлення, за яким видано товар (розділ «Замовлення») */
    orderId: integer('order_id').references(() => supplierOrders.id, { onDelete: 'set null' }),
    comment: text('comment'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('stock_movements_item_created_idx').on(t.stockItemId, t.createdAt)],
);

// ===================== Замовлення постачальнику =====================

/** new — нове; confirmed — підтверджено (товар зарезервовано); picked — зібрано; handed_over — видано; cancelled — скасовано */
export const SUPPLIER_ORDER_STATUSES = ['new', 'confirmed', 'picked', 'handed_over', 'cancelled'] as const;
export type SupplierOrderStatus = (typeof SUPPLIER_ORDER_STATUSES)[number];

/** Замовлення покупця постачальнику: від СТО з кошторису в PartScope або вручну (прийшов, подзвонив) */
export const supplierOrders = pgTable(
  'supplier_orders',
  {
    id: serial('id').primaryKey(),
    supplierStationId: integer('supplier_station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    /** Покупець у базі клієнтів постачальника */
    clientId: integer('client_id').references(() => clients.id, { onDelete: 'set null' }),
    /** Кабінет СТО, що замовив з кошторису */
    buyerStationId: integer('buyer_station_id').references(() => stations.id, { onDelete: 'set null' }),
    estimateId: integer('estimate_id').references(() => estimates.id, { onDelete: 'set null' }),
    bookingId: integer('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
    status: text('status', { enum: SUPPLIER_ORDER_STATUSES }).notNull().default('new'),
    comment: text('comment'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('supplier_orders_station_created_idx').on(t.supplierStationId, t.createdAt),
    index('supplier_orders_client_idx').on(t.clientId),
    index('supplier_orders_estimate_idx').on(t.estimateId),
    index('supplier_orders_booking_idx').on(t.bookingId),
  ],
);

export const supplierOrderLines = pgTable(
  'supplier_order_lines',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .notNull()
      .references(() => supplierOrders.id, { onDelete: 'cascade' }),
    /** Позиція складу постачальника; null — товару немає на складі (видалили чи не було) */
    stockItemId: integer('stock_item_id').references(() => stockItems.id, { onDelete: 'set null' }),
    /** Деталь каталогу; бренд, номер і назва збережені в рядку, щоб історія не зникала разом із деталлю */
    articleId: integer('article_id').references(() => articles.id, { onDelete: 'set null' }),
    brand: text('brand'),
    number: text('number'),
    name: text('name').notNull(),
    qty: integer('qty').notNull(),
    /** Ціна для цього покупця (зі знижкою клієнта) */
    priceUah: numeric('price_uah', { precision: 10, scale: 2, mode: 'number' }).notNull(),
  },
  (t) => [index('supplier_order_lines_order_idx').on(t.orderId), index('supplier_order_lines_stock_item_idx').on(t.stockItemId)],
);

// ===================== Схеми виробника =====================

/** Схема (ілюстрація з каталогу виробника) для моделі авто */
export const diagrams = pgTable(
  'diagrams',
  {
    id: serial('id').primaryKey(),
    modelId: integer('model_id').references(() => vehicleModels.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    /** Шлях до зображення: /uploads/diagrams/<file> */
    imageUrl: text('image_url').notNull(),
    /** Звідки схема (EPC, TecDoc…) — для обліку ліцензій */
    source: text('source'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('diagrams_model_idx').on(t.modelId)],
);

/** Позначка на схемі: номер-виноска і що за деталь там стоїть */
export const diagramHotspots = pgTable(
  'diagram_hotspots',
  {
    id: serial('id').primaryKey(),
    diagramId: integer('diagram_id')
      .notNull()
      .references(() => diagrams.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    /** Координати у відсотках від ширини/висоти зображення */
    x: real('x').notNull(),
    y: real('y').notNull(),
    /** Де стоїть номер, якщо винесений убік (виноска з лінією до деталі). null — номер прямо на деталі */
    labelX: real('label_x'),
    labelY: real('label_y'),
    partTypeId: integer('part_type_id').references(() => partTypes.id, { onDelete: 'set null' }),
    /** Номер деталі зі схеми (якщо є) — точніший збіг, ніж тип */
    oemNumber: text('oem_number'),
    side: text('side', { enum: ['left', 'right'] }),
    axle: text('axle', { enum: ['front', 'rear'] }),
  },
  (t) => [index('hotspots_diagram_idx').on(t.diagramId), index('hotspots_part_type_idx').on(t.partTypeId)],
);

/** Журнал пошуку — джерело нових синонімів (промахи та запити, які розібрав Claude). */
export const searchLogs = pgTable(
  'search_logs',
  {
    id: serial('id').primaryKey(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    query: text('query').notNull(),
    queryType: text('query_type', { enum: ['number', 'text', 'mixed', 'photo'] }).notNull(),
    resolvedVia: text('resolved_via', { enum: ['number', 'dictionary', 'llm', 'none'] }).notNull(),
    resolvedPartTypeId: integer('resolved_part_type_id').references(() => partTypes.id, {
      onDelete: 'set null',
    }),
    modificationId: integer('modification_id').references(() => vehicleModifications.id, {
      onDelete: 'set null',
    }),
    resultCount: integer('result_count').notNull().default(0),
    latencyMs: integer('latency_ms').notNull().default(0),
    /** Адміністратор опрацював запис (додав синонім або відхилив) */
    reviewed: boolean('reviewed').notNull().default(false),
  },
  (t) => [index('search_logs_created_idx').on(t.createdAt)],
);

// ===================== Сповіщення =====================

/** Журнал усіх сповіщень: і справжніх, і тестових (мок-режим) */
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    stationId: integer('station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    bookingId: integer('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
    event: text('event', { enum: ['booking_new', 'booking_confirmed', 'booking_cancelled', 'test', 'telegram_linked', 'stock_low'] }).notNull(),
    /** Кому: сервісу СТО чи клієнту */
    audience: text('audience', { enum: ['station', 'client'] }).notNull(),
    channel: text('channel', { enum: ['telegram', 'sms'] }).notNull(),
    /** Ідентифікатор чату або номер телефону */
    recipient: text('recipient').notNull(),
    text: text('text').notNull(),
    /** Кнопки під Telegram-повідомленням */
    buttons: jsonb('buttons').$type<{ text: string; action: string }[]>(),
    provider: text('provider', { enum: ['telegram', 'turbosms', 'mock'] }).notNull(),
    status: text('status', { enum: ['sent', 'failed'] }).notNull(),
    error: text('error'),
    externalId: text('external_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('notifications_station_created_idx').on(t.stationId, t.createdAt)],
);

// ===================== TecDoc =====================

/** Коли й з яким результатом деталь доповнювали з TecDoc (кеш, щоб не питати щоразу) */
export const tecdocEnrichment = pgTable('tecdoc_enrichment', {
  articleId: integer('article_id')
    .primaryKey()
    .references(() => articles.id, { onDelete: 'cascade' }),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  status: text('status', { enum: ['ok', 'not_found', 'error'] }).notNull(),
  message: text('message'),
  oemCount: integer('oem_count').notNull().default(0),
  linkageCount: integer('linkage_count').notNull().default(0),
});

/** Авто, до яких деталь підходить за TecDoc (як є, навіть якщо такої модифікації немає в нашому довіднику) */
export const tecdocLinkages = pgTable(
  'tecdoc_linkages',
  {
    id: serial('id').primaryKey(),
    articleId: integer('article_id')
      .notNull()
      .references(() => articles.id, { onDelete: 'cascade' }),
    /** kType / linkageTargetId у TecDoc */
    targetId: integer('target_id').notNull(),
    make: text('make').notNull(),
    model: text('model').notNull(),
    description: text('description'),
    yearFrom: integer('year_from'),
    yearTo: integer('year_to'),
    kw: integer('kw'),
    /** Обмеження прив'язки за датою випуску (РРРРММ) з критеріїв TecDoc */
    prodFrom: integer('prod_from'),
    prodTo: integer('prod_to'),
    note: text('note'),
  },
  (t) => [uniqueIndex('tecdoc_linkages_uq').on(t.articleId, t.targetId), index('tecdoc_linkages_article_idx').on(t.articleId)],
);

// ===================== Оплата й ліміти пошуку =====================

/**
 * Гаманець пошуків: owner = 'user:<id>' (приватна особа) або 'guest:<uuid>' (без входу).
 * Спершу витрачаються безкоштовні пошуки, потім куплені.
 */
export const searchWallets = pgTable('search_wallets', {
  owner: text('owner').primaryKey(),
  freeUsed: integer('free_used').notNull().default(0),
  credits: integer('credits').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Списані пошуки (і історія пошуків у кабінеті). Уточнення того самого запиту не списуються. */
export const searchCharges = pgTable(
  'search_charges',
  {
    id: serial('id').primaryKey(),
    /** 'user:<id>' | 'guest:<uuid>' | 'station:<id>' */
    owner: text('owner').notNull(),
    query: text('query').notNull(),
    queryKey: text('query_key').notNull(),
    /** free | credit | subscription */
    kind: text('kind', { enum: ['free', 'credit', 'subscription'] }).notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('search_charges_owner_idx').on(t.owner, t.createdAt)],
);

export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    ownerType: text('owner_type', { enum: ['user', 'station'] }).notNull(),
    ownerId: integer('owner_id').notNull(),
    /** pack15 | pack20 | subscription — див. тарифи */
    product: text('product').notNull(),
    title: text('title').notNull(),
    amountUah: integer('amount_uah').notNull(),
    /** Що дає оплата: { searches: 15 } або { days: 30 } */
    grant: jsonb('grant').$type<{ searches?: number; days?: number }>().notNull(),
    status: text('status', { enum: ['pending', 'paid', 'cancelled', 'failed'] }).notNull().default('pending'),
    /** test — тестова оплата без грошей; liqpay/monobank — коли підключимо */
    provider: text('provider').notNull(),
    providerRef: text('provider_ref'),
    createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
  },
  (t) => [index('payments_owner_idx').on(t.ownerType, t.ownerId)],
);

/** Налаштування платформи (тарифи тощо), редагуються в адмінці */
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
