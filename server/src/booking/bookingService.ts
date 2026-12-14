/** Записи СТО у базі: підказки деталей, авто й клієнт із запису, кошторис із запису */
import { and, asc, eq, inArray } from 'drizzle-orm';
import { offersByArticle, type MaintenanceKitSource } from '../catalog/maintenanceKit.js';
import { findClientIdByPhone, findOrCreateClientByPhone } from '../clients/clientService.js';
import type { Db } from '../db/client.js';
import {
  articles,
  bookingPartSuggestions,
  bookings,
  cars,
  estimates,
  partTypes,
  vehicleModifications,
  type SuggestionSource,
  type SuggestionState,
} from '../db/schema.js';
import { createEstimate } from '../estimates/estimateService.js';
import { addLines } from '../estimates/estimateLines.js';
import { normalizePhone } from '../lib/phone.js';
import { visibleSupplierIds } from '../suppliers/scope.js';
import type { BookingPartsAdvisor } from './bookingAdvisor.js';
import { estimateTitleFor } from './bookingRules.js';
import { suggestionLines, type PartsAdvice, type SuggestionView } from './partSuggestions.js';

export type BookingRow = typeof bookings.$inferSelect;
export type SuggestionRow = typeof bookingPartSuggestions.$inferSelect;
type CarRow = typeof cars.$inferSelect;

/** Підказки, які рахує сервер; ручні (manual) перерахунок не чіпає */
const AUTO_SOURCES: SuggestionSource[] = ['kit', 'folk'];

const ownBooking = (stationId: number, id: number) => and(eq(bookings.id, id), eq(bookings.stationId, stationId));

export async function findOwnedBooking(db: Db, stationId: number, id: number): Promise<BookingRow | null> {
  const [booking] = await db.select().from(bookings).where(ownBooking(stationId, id));
  return booking ?? null;
}

export async function modificationExists(db: Db, modificationId: number): Promise<boolean> {
  const [row] = await db.select({ id: vehicleModifications.id }).from(vehicleModifications).where(eq(vehicleModifications.id, modificationId));
  return !!row;
}

// ===================== Клієнт і авто =====================

/** Клієнт запису: з авто, інакше — за телефоном у базі клієнтів цього кабінету (нового не створюємо) */
export async function bookingClientId(db: Db, stationId: number, input: { carClientId: number | null; phone: string }): Promise<number | null> {
  if (input.carClientId) return input.carClientId;
  const phone = normalizePhone(input.phone);
  return phone ? findClientIdByPhone(db, stationId, phone) : null;
}

/** Картка авто із запису (онлайн-запис → база авто); клієнта за телефоном знаходимо або створюємо */
export async function createCarFromBooking(db: Db, booking: BookingRow): Promise<CarRow> {
  const phone = normalizePhone(booking.clientPhone);
  return db.transaction(async (tx) => {
    const clientId = booking.clientId ?? (phone ? await findOrCreateClientByPhone(tx, booking.stationId, { name: booking.clientName, phone }) : null);
    const [car] = await tx
      .insert(cars)
      .values({
        stationId: booking.stationId,
        title: booking.carText || 'Авто клієнта',
        ownerName: booking.clientName,
        ownerPhone: phone ?? booking.clientPhone,
        clientId,
        modificationId: booking.modificationId,
        vin: booking.vin,
        mileageKm: booking.mileageKm,
      })
      .returning();
    await tx.update(bookings).set({ carId: car!.id, clientId }).where(eq(bookings.id, booking.id));
    return car!;
  });
}

// ===================== Підказки деталей =====================

export async function saveAdvice(db: Db, bookingId: number, advice: PartsAdvice): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .delete(bookingPartSuggestions)
      .where(and(eq(bookingPartSuggestions.bookingId, bookingId), inArray(bookingPartSuggestions.source, AUTO_SOURCES)));
    if (advice.drafts.length) await tx.insert(bookingPartSuggestions).values(advice.drafts.map((draft) => ({ ...draft, bookingId })));
    await tx.update(bookings).set({ suggestionState: advice.state }).where(eq(bookings.id, bookingId));
  });
}

/** Автопідбір: комплект ТО чи деталі з опису поломки; ціни — постачальників цього кабінету */
export async function refreshSuggestions(db: Db, advisor: BookingPartsAdvisor, booking: BookingRow): Promise<SuggestionState> {
  const supplierIds = await visibleSupplierIds(db, booking.stationId);
  const advice = await advisor.advise({ kind: booking.kind, problem: booking.problem, modificationId: booking.modificationId, supplierIds });
  await saveAdvice(db, booking.id, advice);
  return advice.state;
}

/** Запис важливіший за підказки: якщо підбір не вдався, запис лишається, майстер натисне «Підібрати ще раз» */
export async function refreshSuggestionsSafely(db: Db, advisor: BookingPartsAdvisor | null, booking: BookingRow): Promise<BookingRow> {
  if (!advisor) return booking;
  try {
    return { ...booking, suggestionState: await refreshSuggestions(db, advisor, booking) };
  } catch (err) {
    console.error('[booking] автопідбір деталей не вдався:', err);
    return booking;
  }
}

const suggestionColumns = {
  id: bookingPartSuggestions.id,
  bookingId: bookingPartSuggestions.bookingId,
  source: bookingPartSuggestions.source,
  partTypeId: bookingPartSuggestions.partTypeId,
  partTypeName: partTypes.name,
  articleId: bookingPartSuggestions.articleId,
  brand: articles.brand,
  number: articles.number,
  articleName: articles.name,
  label: bookingPartSuggestions.label,
  side: bookingPartSuggestions.side,
  axle: bookingPartSuggestions.axle,
  qty: bookingPartSuggestions.qty,
  confidence: bookingPartSuggestions.confidence,
};

const selectSuggestions = (db: Db, bookingIds: readonly number[]) =>
  db
    .select(suggestionColumns)
    .from(bookingPartSuggestions)
    .leftJoin(articles, eq(articles.id, bookingPartSuggestions.articleId))
    .leftJoin(partTypes, eq(partTypes.id, bookingPartSuggestions.partTypeId))
    .where(inArray(bookingPartSuggestions.bookingId, [...bookingIds]))
    .orderBy(asc(bookingPartSuggestions.id));

type SuggestionRecord = Awaited<ReturnType<typeof selectSuggestions>>[number];

function toView({ bookingId: _bookingId, brand, number, articleName, ...rest }: SuggestionRecord): SuggestionView {
  const article = rest.articleId && brand && number ? { brand, number, name: articleName ?? '' } : null;
  return { ...rest, qty: Number(rest.qty), confidence: Number(rest.confidence), article };
}

export async function suggestionsByBooking(db: Db, bookingIds: readonly number[]): Promise<Map<number, SuggestionView[]>> {
  const byBooking = new Map<number, SuggestionView[]>();
  if (!bookingIds.length) return byBooking;
  for (const row of await selectSuggestions(db, bookingIds)) byBooking.set(row.bookingId, [...(byBooking.get(row.bookingId) ?? []), toView(row)]);
  return byBooking;
}

export async function findSuggestion(db: Db, bookingId: number, suggestionId: number): Promise<SuggestionRow | null> {
  const [row] = await db
    .select()
    .from(bookingPartSuggestions)
    .where(and(eq(bookingPartSuggestions.id, suggestionId), eq(bookingPartSuggestions.bookingId, bookingId)));
  return row ?? null;
}

async function catalogArticle(db: Db, articleId: number) {
  const [row] = await db
    .select({
      id: articles.id,
      partTypeId: articles.partTypeId,
      name: articles.name,
      partTypeName: partTypes.name,
      side: articles.side,
      axle: articles.axle,
    })
    .from(articles)
    .innerJoin(partTypes, eq(partTypes.id, articles.partTypeId))
    .where(eq(articles.id, articleId));
  return row ?? null;
}

/** «Підібрати деталі»: майстер знайшов деталь пошуком і додав до запису. false — деталі немає в каталозі */
export async function addManualSuggestion(db: Db, bookingId: number, input: { articleId: number; qty: number }): Promise<boolean> {
  const article = await catalogArticle(db, input.articleId);
  if (!article) return false;
  await db.insert(bookingPartSuggestions).values({
    bookingId,
    source: 'manual',
    partTypeId: article.partTypeId,
    articleId: article.id,
    label: article.partTypeName,
    side: article.side,
    axle: article.axle,
    qty: input.qty,
  });
  return true;
}

/** «Швидкий підбір»: обрана деталь для підказки. false — деталі немає в каталозі */
export async function chooseSuggestionArticle(db: Db, suggestion: SuggestionRow, articleId: number): Promise<boolean> {
  if (!(await catalogArticle(db, articleId))) return false;
  await db.update(bookingPartSuggestions).set({ articleId }).where(eq(bookingPartSuggestions.id, suggestion.id));
  return true;
}

export async function deleteSuggestion(db: Db, bookingId: number, suggestionId: number): Promise<boolean> {
  const deleted = await db
    .delete(bookingPartSuggestions)
    .where(and(eq(bookingPartSuggestions.id, suggestionId), eq(bookingPartSuggestions.bookingId, bookingId)))
    .returning({ id: bookingPartSuggestions.id });
  return deleted.length > 0;
}

// ===================== Кошторис із запису =====================

export async function estimateIdsByBooking(db: Db, stationId: number, bookingIds: readonly number[]): Promise<Map<number, number>> {
  if (!bookingIds.length) return new Map();
  const rows = await db
    .select({ id: estimates.id, bookingId: estimates.bookingId })
    .from(estimates)
    .where(and(eq(estimates.stationId, stationId), inArray(estimates.bookingId, [...bookingIds])))
    .orderBy(asc(estimates.id));
  const byBooking = new Map<number, number>();
  for (const row of rows) if (row.bookingId && !byBooking.has(row.bookingId)) byBooking.set(row.bookingId, row.id);
  return byBooking;
}

async function existingEstimateId(db: Db, booking: BookingRow): Promise<number | null> {
  const [row] = await db
    .select({ id: estimates.id })
    .from(estimates)
    .where(and(eq(estimates.stationId, booking.stationId), eq(estimates.bookingId, booking.id)))
    .orderBy(asc(estimates.id))
    .limit(1);
  return row?.id ?? null;
}

/**
 * «Створити кошторис»: авто (за потреби створюємо картку з запису), клієнт, запис і підказані деталі —
 * з найкращими цінами постачальників кабінету. Кошторис до запису вже є — повертаємо його.
 */
export async function estimateFromBooking(
  db: Db,
  booking: BookingRow,
  catalog: Pick<MaintenanceKitSource, 'offersFor'>,
): Promise<{ estimateId: number; created: boolean }> {
  const existing = await existingEstimateId(db, booking);
  if (existing) return { estimateId: existing, created: false };
  const car = booking.carId ? null : await createCarFromBooking(db, booking);
  const estimate = await createEstimate(db, booking.stationId, {
    carId: booking.carId ?? car!.id,
    clientId: booking.clientId ?? car?.clientId ?? undefined,
    bookingId: booking.id,
    title: estimateTitleFor(booking),
  });
  const suggestions = (await suggestionsByBooking(db, [booking.id])).get(booking.id) ?? [];
  const articleIds = suggestions.flatMap((s) => (s.articleId ? [s.articleId] : []));
  const offers = await offersByArticle(catalog, articleIds, await visibleSupplierIds(db, booking.stationId));
  await addLines(db, estimate, suggestionLines(suggestions, offers));
  return { estimateId: estimate.id, created: true };
}
