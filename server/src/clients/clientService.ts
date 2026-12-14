/** База клієнтів кабінету (СТО чи постачальника): кожен кабінет бачить лише своїх клієнтів */
import { and, asc, desc, eq, ilike, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { pgErrorCode, UNIQUE_VIOLATION } from '../db/pgError.js';
import { bookings, cars, clients, stations, type ClientKind, type StationKind } from '../db/schema.js';
import { estimatesOfClient } from '../estimates/estimateService.js';
import { ordersOfClient } from '../orders/orderQueries.js';
import { normalizePhone, phoneSql } from '../lib/phone.js';
import { clientKindFor, normalizeTags } from './clientRules.js';
import type { ClientLine, RejectedRow } from './importFile.js';
import { importedClient, mergeImportedClient, planClientImport, type StoredClientFields } from './importPlan.js';

export type ClientRow = typeof clients.$inferSelect;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export interface ClientOwner {
  stationId: number;
  stationKind: StationKind;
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

/** Телефон уже записаний за іншим клієнтом цього кабінету */
export class ClientConflictError extends Error {
  constructor(public readonly existingClientId: number | null) {
    super('Клієнт з таким телефоном уже є в базі');
  }
}

const LIST_LIMIT = 500;
const HISTORY_LIMIT = 100;
const LINK_SUGGESTIONS_LIMIT = 3;
const MIN_PHONE_SEARCH_DIGITS = 3;
const WRITE_CHUNK = 1000;

const ownClient = (stationId: number, id: number) => and(eq(clients.id, id), eq(clients.stationId, stationId));

export async function findOwnedClient(db: Db, stationId: number, id: number): Promise<ClientRow | null> {
  const [client] = await db.select().from(clients).where(ownClient(stationId, id));
  return client ?? null;
}

/** «50%» шукаємо буквально: \, % і _ у запиті екрануємо (у PostgreSQL LIKE екранує \ за замовчуванням) */
const containsPattern = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

function searchCondition(q: string): SQL {
  const like = containsPattern(q);
  const digits = q.replace(/\D/g, '');
  const conditions = [ilike(clients.name, like), ilike(clients.email, like), sql`array_to_string(${clients.tags}, ' ') ilike ${like}`];
  if (digits.length >= MIN_PHONE_SEARCH_DIGITS) conditions.push(sql`${clients.phone} like ${`%${digits}%`}`);
  return or(...conditions)!;
}

export async function listClients(db: Db, stationId: number, filter: { q?: string; tag?: string }) {
  const conditions = [eq(clients.stationId, stationId)];
  if (filter.q) conditions.push(searchCondition(filter.q));
  if (filter.tag) conditions.push(sql`${filter.tag} = any(${clients.tags})`);
  return db
    .select({
      id: clients.id,
      kind: clients.kind,
      name: clients.name,
      phone: clients.phone,
      email: clients.email,
      city: clients.city,
      tags: clients.tags,
      discountPct: clients.discountPct,
      smsConsent: clients.smsConsent,
      linkedStationId: clients.linkedStationId,
      carCount: sql<number>`(select count(*)::int from cars c where c.client_id = "clients"."id")`,
    })
    .from(clients)
    .where(and(...conditions))
    .orderBy(asc(clients.name))
    .limit(LIST_LIMIT);
}

export async function clientTags(db: Db, stationId: number): Promise<string[]> {
  const rows = await db
    .selectDistinct({ tag: sql<string>`unnest(${clients.tags})` })
    .from(clients)
    .where(eq(clients.stationId, stationId));
  return rows.map((r) => r.tag).sort((a, b) => a.localeCompare(b, 'uk'));
}

async function phoneOwnerId(db: Db | Tx, stationId: number, phone: string, exceptId?: number): Promise<number | null> {
  const conditions = [eq(clients.stationId, stationId), eq(clients.phone, phone)];
  if (exceptId) conditions.push(ne(clients.id, exceptId));
  const [owner] = await db
    .select({ id: clients.id })
    .from(clients)
    .where(and(...conditions));
  return owner?.id ?? null;
}

export const findClientIdByPhone = (db: Db, stationId: number, phone: string): Promise<number | null> => phoneOwnerId(db, stationId, phone);

async function assertPhoneFree(db: Db, stationId: number, phone: string | null, exceptId?: number): Promise<void> {
  if (!phone) return;
  const ownerId = await phoneOwnerId(db, stationId, phone, exceptId);
  if (ownerId) throw new ClientConflictError(ownerId);
}

/** Гонка двох збережень з тим самим телефоном: унікальний індекс бази — остання межа */
async function onDuplicatePhone<T>(write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (err) {
    if (pgErrorCode(err) === UNIQUE_VIOLATION) throw new ClientConflictError(null);
    throw err;
  }
}

function clientValues(owner: ClientOwner, input: ClientInput) {
  return { ...input, kind: clientKindFor(owner.stationKind, input.kind), tags: normalizeTags(input.tags) };
}

const carOwnerPhone = sql.raw(phoneSql('"cars"."owner_phone"'));

/**
 * Авто СТО без клієнта, чий телефон власника (після нормалізації) збігається з телефоном клієнта цього кабінету, —
 * прив'язуємо до нього. Те саме правило, що й у міграції 0012; owner_name/owner_phone авто не змінюються.
 */
async function linkCarsByPhone(db: Db | Tx, owner: ClientOwner, phones: string[]): Promise<void> {
  if (owner.stationKind !== 'sto') return;
  for (let i = 0; i < phones.length; i += WRITE_CHUNK) {
    await db
      .update(cars)
      .set({ clientId: sql`(select cl.id from clients cl where cl.station_id = "cars"."station_id" and cl.phone = ${carOwnerPhone})` })
      .where(and(eq(cars.stationId, owner.stationId), isNull(cars.clientId), inArray(carOwnerPhone, phones.slice(i, i + WRITE_CHUNK))));
  }
}

const phonesOf = (rows: ReadonlyArray<{ phone: string | null }>): string[] => [...new Set(rows.flatMap((r) => (r.phone ? [r.phone] : [])))];

export async function createClient(db: Db, owner: ClientOwner, input: ClientInput): Promise<ClientRow> {
  await assertPhoneFree(db, owner.stationId, input.phone);
  const [client] = await onDuplicatePhone(
    db
      .insert(clients)
      .values({ ...clientValues(owner, input), stationId: owner.stationId })
      .returning(),
  );
  await linkCarsByPhone(db, owner, phonesOf([client!]));
  return client!;
}

/**
 * Авто зберігають копію імені й телефону власника — для списку авто й пошуку за власником.
 * Копію оновлюємо лише там, де вона справді копія: інше ім'я в авто (родина, автопарк з одним телефоном) лишається.
 */
interface CarOwnerRename {
  id: number;
  name: string;
  previousName: string;
}

const renamedOwner = (stored: { id: number; name: string }, name: string): CarOwnerRename[] =>
  stored.name === name ? [] : [{ id: stored.id, name, previousName: stored.name }];

async function renameCarOwners(db: Db | Tx, stationId: number, renames: CarOwnerRename[]): Promise<void> {
  if (!renames.length) return;
  await db.execute(sql`
    update cars set owner_name = v.name
    from jsonb_to_recordset(${JSON.stringify(renames)}::jsonb) as v(id int, name text, "previousName" text)
    where cars.client_id = v.id and cars.station_id = ${stationId}
      and (cars.owner_name is null or cars.owner_name = v."previousName")`);
}

/** Очищений телефон клієнта не стирає телефон в авто */
async function rephoneCarOwners(db: Db | Tx, stationId: number, client: { id: number; phone: string | null }): Promise<void> {
  if (!client.phone) return;
  await db
    .update(cars)
    .set({ ownerPhone: client.phone })
    .where(and(eq(cars.stationId, stationId), eq(cars.clientId, client.id)));
}

async function syncCarOwners(db: Db | Tx, owner: ClientOwner, stored: ClientRow, saved: ClientRow): Promise<void> {
  if (owner.stationKind !== 'sto') return;
  await renameCarOwners(db, owner.stationId, renamedOwner(stored, saved.name));
  if (saved.phone !== stored.phone) await rephoneCarOwners(db, owner.stationId, saved);
}

export async function updateClient(db: Db, owner: ClientOwner, stored: ClientRow, input: ClientInput): Promise<ClientRow> {
  await assertPhoneFree(db, owner.stationId, input.phone, stored.id);
  const [client] = await onDuplicatePhone(
    db
      .update(clients)
      .set({ ...clientValues(owner, input), updatedAt: new Date() })
      .where(ownClient(owner.stationId, stored.id))
      .returning(),
  );
  await syncCarOwners(db, owner, stored, client!);
  await linkCarsByPhone(db, owner, phonesOf([client!]));
  return client!;
}

export async function deleteClient(db: Db, stationId: number, id: number): Promise<void> {
  await db.delete(clients).where(ownClient(stationId, id));
}

// ===================== Прив'язка до кабінету PartScope =====================

const stationSummary = { id: stations.id, name: stations.name, city: stations.city, kind: stations.kind };
export type StationSummary = { id: number; name: string; city: string | null; kind: StationKind };

/** Кабінети PartScope з тим самим телефоном, що в клієнта (крім власного кабінету) */
export async function linkSuggestions(db: Db, stationId: number, phone: string | null): Promise<StationSummary[]> {
  if (!phone) return [];
  return db
    .select(stationSummary)
    .from(stations)
    .where(and(ne(stations.id, stationId), sql`${sql.raw(phoneSql('"stations"."phone"'))} = ${phone}`))
    .orderBy(asc(stations.name))
    .limit(LINK_SUGGESTIONS_LIMIT);
}

async function stationById(db: Db, id: number | null): Promise<StationSummary | null> {
  if (!id) return null;
  const [station] = await db.select(stationSummary).from(stations).where(eq(stations.id, id));
  return station ?? null;
}

/** Прив'язати можна лише кабінет, який ми самі запропонували за телефоном; null — відв'язати */
export async function linkClientStation(db: Db, client: ClientRow, linkedStationId: number | null): Promise<boolean> {
  if (linkedStationId !== null) {
    const suggested = await linkSuggestions(db, client.stationId, client.phone);
    if (!suggested.some((s) => s.id === linkedStationId)) return false;
  }
  await db.update(clients).set({ linkedStationId, updatedAt: new Date() }).where(ownClient(client.stationId, client.id));
  return true;
}

// ===================== Картка клієнта =====================

const carLabel = sql<string | null>`(select concat_ws(' ', mk.name, md.name, md.generation, vm.name)
    from vehicle_modifications vm
    join vehicle_models md on md.id = vm.model_id
    join vehicle_makes mk on mk.id = md.make_id
    where vm.id = "cars"."modification_id")`;

async function clientCars(db: Db, client: ClientRow) {
  return db
    .select({
      id: cars.id,
      title: cars.title,
      plate: cars.plate,
      vin: cars.vin,
      year: cars.year,
      modificationId: cars.modificationId,
      catalogLabel: carLabel,
    })
    .from(cars)
    .where(and(eq(cars.stationId, client.stationId), eq(cars.clientId, client.id)))
    .orderBy(desc(cars.createdAt));
}

/** Візити: записи на авто клієнта і записи з його телефоном (онлайн-записи ще без авто) */
async function clientBookings(db: Db, client: ClientRow) {
  const byCar = sql`${bookings.carId} in (select c.id from cars c where c.client_id = ${client.id})`;
  const byPhone = client.phone ? sql`${sql.raw(phoneSql('"bookings"."client_phone"'))} = ${client.phone}` : sql`false`;
  return db
    .select({
      id: bookings.id,
      startAt: bookings.startAt,
      status: bookings.status,
      source: bookings.source,
      comment: bookings.comment,
      carId: bookings.carId,
      carText: bookings.carText,
    })
    .from(bookings)
    .where(and(eq(bookings.stationId, client.stationId), or(byCar, byPhone)))
    .orderBy(desc(bookings.startAt))
    .limit(HISTORY_LIMIT);
}

async function stoSections(db: Db, client: ClientRow) {
  return {
    cars: await clientCars(db, client),
    bookings: await clientBookings(db, client),
    estimates: await estimatesOfClient(db, client.stationId, client.id),
  };
}

/** Типовий період суми замовлень у картці клієнта постачальника */
export const DEFAULT_ORDER_PERIOD_DAYS = 30;

export interface ClientCardView {
  stationKind: StationKind;
  /** Постачальник: за скільки днів рахувати суму замовлень; null — за весь час */
  orderPeriodDays?: number | null;
}

async function supplierSections(db: Db, client: ClientRow, periodDays: number | null) {
  const suggestions = client.linkedStationId ? [] : await linkSuggestions(db, client.stationId, client.phone);
  return { linkSuggestions: suggestions, orders: await ordersOfClient(db, client.stationId, { clientId: client.id, periodDays }) };
}

/** Картка: контакти + розділи, які має цей тип кабінету */
export async function clientCard(db: Db, client: ClientRow, view: ClientCardView) {
  const sections =
    view.stationKind === 'sto'
      ? await stoSections(db, client)
      : await supplierSections(db, client, view.orderPeriodDays === undefined ? DEFAULT_ORDER_PERIOD_DAYS : view.orderPeriodDays);
  return { client, linkedStation: await stationById(db, client.linkedStationId), ...sections };
}

// ===================== Авто СТО ↔ клієнт =====================

/** Клієнт за телефоном; немає — створюємо (картка авто з онлайн-запису) */
export async function findOrCreateClientByPhone(tx: Tx, stationId: number, contact: { name: string; phone: string }): Promise<number> {
  const existing = await phoneOwnerId(tx, stationId, contact.phone);
  if (existing) return existing;
  const [created] = await tx
    .insert(clients)
    .values({ stationId, kind: 'private', name: contact.name, phone: contact.phone })
    .onConflictDoNothing()
    .returning({ id: clients.id });
  return created?.id ?? (await phoneOwnerId(tx, stationId, contact.phone))!;
}

// ===================== СТО-покупець у базі постачальника =====================

export interface BuyerStation {
  id: number;
  name: string;
  phone: string | null;
  city: string | null;
}

export interface StationClient {
  id: number;
  discountPct: number;
}

const stationClientColumns = { id: clients.id, discountPct: clients.discountPct };

async function clientLinkedTo(tx: Tx, supplierStationId: number, buyerStationId: number): Promise<StationClient | null> {
  const [client] = await tx
    .select(stationClientColumns)
    .from(clients)
    .where(and(eq(clients.stationId, supplierStationId), eq(clients.linkedStationId, buyerStationId)))
    .limit(1);
  return client ?? null;
}

/** Клієнт з телефоном СТО; ще ні з чим не прив'язаний — прив'язуємо до кабінету СТО */
async function attachByPhone(tx: Tx, supplierStationId: number, buyer: BuyerStation, phone: string): Promise<StationClient | null> {
  const [client] = await tx
    .select({ ...stationClientColumns, linkedStationId: clients.linkedStationId })
    .from(clients)
    .where(and(eq(clients.stationId, supplierStationId), eq(clients.phone, phone)));
  if (!client) return null;
  if (client.linkedStationId === null)
    await tx.update(clients).set({ linkedStationId: buyer.id, updatedAt: new Date() }).where(ownClient(supplierStationId, client.id));
  return { id: client.id, discountPct: client.discountPct };
}

/**
 * СТО замовило з кошторису: його картка в базі клієнтів постачальника.
 * Спершу прив'язаний до кабінету СТО клієнт, далі клієнт з тим самим телефоном, інакше — новий клієнт «СТО».
 */
export async function ensureStationClient(tx: Tx, supplierStationId: number, buyer: BuyerStation): Promise<StationClient> {
  const linked = await clientLinkedTo(tx, supplierStationId, buyer.id);
  if (linked) return linked;
  const phone = normalizePhone(buyer.phone);
  const byPhone = phone ? await attachByPhone(tx, supplierStationId, buyer, phone) : null;
  if (byPhone) return byPhone;
  const [created] = await tx
    .insert(clients)
    .values({ stationId: supplierStationId, kind: 'sto', name: buyer.name, phone, city: buyer.city, linkedStationId: buyer.id })
    .onConflictDoNothing()
    .returning(stationClientColumns);
  return created ?? (await attachByPhone(tx, supplierStationId, buyer, phone!))!;
}

// ===================== Імпорт =====================

export interface ClientImportOutcome {
  total: number;
  created: number;
  /** Нові клієнти без телефону: їх не впізнати при повторному імпорті — він створить їх ще раз */
  withoutPhone: number;
  updated: number;
  rejected: RejectedRow[];
}

const storedFields = (row: ClientRow): StoredClientFields => ({
  name: row.name,
  email: row.email,
  city: row.city,
  notes: row.notes,
  tags: row.tags,
  discountPct: row.discountPct,
  kind: row.kind,
});

async function clientsByPhone(tx: Tx, stationId: number, phones: string[]): Promise<Map<string, ClientRow>> {
  const byPhone = new Map<string, ClientRow>();
  for (let i = 0; i < phones.length; i += WRITE_CHUNK) {
    const rows = await tx
      .select()
      .from(clients)
      .where(and(eq(clients.stationId, stationId), inArray(clients.phone, phones.slice(i, i + WRITE_CHUNK))));
    for (const row of rows) byPhone.set(row.phone!, row);
  }
  return byPhone;
}

async function insertImported(tx: Tx, owner: ClientOwner, lines: ClientLine[]): Promise<void> {
  const values = lines.map((line) => ({ ...importedClient(line, owner.stationKind), phone: line.phone, stationId: owner.stationId }));
  for (let i = 0; i < values.length; i += WRITE_CHUNK) await tx.insert(clients).values(values.slice(i, i + WRITE_CHUNK));
}

/** Одним запитом для всіх клієнтів: великі таблиці не впираються в тисячі окремих UPDATE */
type ImportedUpdate = { id: number } & StoredClientFields;

async function updateImported(tx: Tx, stationId: number, updates: ImportedUpdate[]): Promise<void> {
  if (!updates.length) return;
  await tx.execute(sql`
    update clients as c
    set name = v.name, email = v.email, city = v.city, notes = v.notes, discount_pct = v."discountPct", kind = v.kind,
      tags = array(select jsonb_array_elements_text(v.tags)), updated_at = now()
    from jsonb_to_recordset(${JSON.stringify(updates)}::jsonb)
      as v(id int, name text, email text, city text, notes text, tags jsonb, "discountPct" numeric, kind text)
    where c.id = v.id and c.station_id = ${stationId}`);
}

/** Телефон при імпорті не змінюється (за ним клієнта й знайшли) — у авто може змінитися лише ім'я */
async function renameImportedCarOwners(tx: Tx, owner: ClientOwner, existing: Map<string, ClientRow>, updates: ImportedUpdate[]): Promise<void> {
  if (owner.stationKind !== 'sto') return;
  const storedById = new Map([...existing.values()].map((row) => [row.id, row]));
  const renames = updates.flatMap((u) => renamedOwner(storedById.get(u.id)!, u.name));
  await renameCarOwners(tx, owner.stationId, renames);
}

/** Рядки файлу клієнтів: телефон уже є — оновлюємо клієнта, інакше створюємо. Усе однією транзакцією */
export async function importClients(
  db: Db,
  owner: ClientOwner,
  parsed: { lines: ClientLine[]; rejected: RejectedRow[] },
): Promise<ClientImportOutcome> {
  const importTransaction = db.transaction(async (tx) => {
    const existing = await clientsByPhone(tx, owner.stationId, phonesOf(parsed.lines));
    const plan = planClientImport(parsed.lines, new Map([...existing].map(([phone, row]) => [phone, row.id])));
    await insertImported(tx, owner, plan.creates);
    await linkCarsByPhone(tx, owner, phonesOf(plan.creates));
    const updates = plan.updates.map(({ line }) => {
      const stored = existing.get(line.phone!)!;
      return { id: stored.id, ...mergeImportedClient(storedFields(stored), line, owner.stationKind) };
    });
    await updateImported(tx, owner.stationId, updates);
    await renameImportedCarOwners(tx, owner, existing, updates);
    return {
      total: parsed.lines.length + parsed.rejected.length,
      created: plan.creates.length,
      withoutPhone: plan.creates.filter((line) => !line.phone).length,
      updated: updates.length,
      rejected: parsed.rejected,
    };
  });
  return onDuplicatePhone(importTransaction);
}
