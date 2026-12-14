/**
 * /api/station/bookings — записи СТО: планове ТО чи поломка, автопідбір деталей
 * (безкоштовно, пошуки не списуються), «Швидкий підбір», кошторис із запису.
 */
import { and, asc, eq, gte, lt } from 'drizzle-orm';
import { Router, type ErrorRequestHandler, type Request } from 'express';
import { z } from 'zod';
import { business, requireStationKind } from '../auth/session.js';
import type { BookingPartsAdvisor } from '../booking/bookingAdvisor.js';
import { missingProblem, suggestionInputsChanged } from '../booking/bookingRules.js';
import {
  addManualSuggestion,
  bookingClientId,
  chooseSuggestionArticle,
  createCarFromBooking,
  deleteSuggestion,
  estimateFromBooking,
  estimateIdsByBooking,
  findOwnedBooking,
  findSuggestion,
  modificationExists,
  refreshSuggestions,
  refreshSuggestionsSafely,
  suggestionsByBooking,
  type BookingRow,
  type SuggestionRow,
} from '../booking/bookingService.js';
import { createBookingSafely, SlotTakenError, stationToday } from '../booking/slots.js';
import { DrizzleMaintenanceKitSource } from '../catalog/maintenanceKitSource.js';
import type { Db } from '../db/client.js';
import { bookings, cars, PARTS_STATUSES, stations } from '../db/schema.js';
import { EstimateReferenceError } from '../estimates/estimateService.js';
import { EstimateRuleError } from '../estimates/rules.js';
import { addDays, zonedToUtc } from '../lib/time.js';
import { setBookingStatus, type BookingPatch, type Notifier } from '../notify/notifier.js';
import { background } from '../runtime.js';
import { visibleSupplierIds } from '../suppliers/scope.js';
import { bookingDetails, requireProblemForRepair } from './bookingSchemas.js';
import { HttpError, parse } from './util.js';

const MS_PER_MINUTE = 60_000;
const MAX_SUGGESTION_QTY = 100;

const idParam = z.object({ id: z.coerce.number().int().positive() });
const suggestionParams = idParam.extend({ suggestionId: z.coerce.number().int().positive() });
const time = z.string().regex(/^\d{2}:\d{2}$/, 'час у форматі ГГ:ХХ');
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'дата у форматі РРРР-ММ-ДД');
const phone = z.string().trim().min(5, 'вкажіть телефон').max(40);
const optionalId = z.number().int().positive().nullable().optional();

const listQuery = z.object({ from: date.optional(), days: z.coerce.number().int().min(1).max(62).default(7) });

const manualBookingSchema = z
  .object({
    date,
    time,
    durationMinutes: z.number().int().min(15).max(600).optional(),
    carId: optionalId,
    clientName: z.string().trim().min(2, 'вкажіть ім’я клієнта').max(80),
    clientPhone: phone,
    carText: z.string().trim().max(120).optional().nullable(),
    comment: z.string().trim().max(1000).optional().nullable(),
    /** Працівник може записати понад кількість постів (напр. коротка робота) */
    allowOverbook: z.boolean().default(false),
    ...bookingDetails,
    kind: bookingDetails.kind.default('maintenance'),
  })
  .superRefine(requireProblemForRepair);

const patchSchema = z.object({
  status: z.enum(['new', 'confirmed', 'done', 'cancelled']).optional(),
  carId: optionalId,
  comment: z.string().trim().max(1000).nullable().optional(),
  ...bookingDetails,
  kind: bookingDetails.kind.optional(),
  partsStatus: z.enum(PARTS_STATUSES).nullable().optional(),
});

const chooseArticleSchema = z.object({ articleId: z.number().int().positive() });
const manualSuggestionSchema = chooseArticleSchema.extend({ qty: z.number().int().min(1).max(MAX_SUGGESTION_QTY).default(1) });

const estimateErrors: ErrorRequestHandler = (err, _req, _res, next) => {
  if (err instanceof EstimateReferenceError) return next(new HttpError(404, err.message));
  if (err instanceof EstimateRuleError) return next(new HttpError(409, err.message));
  next(err);
};

interface BookingWithCar {
  booking: BookingRow;
  carTitle: string | null;
  carPlate: string | null;
}

export interface BookingDeps {
  notifier?: Notifier | null;
  /** null — автопідбір вимкнено (тести без словника) */
  advisor?: BookingPartsAdvisor | null;
}

export function bookingRoutes(db: Db, { notifier = null, advisor = null }: BookingDeps = {}): Router {
  const r = Router();
  r.use(requireStationKind('sto'));
  const catalog = new DrizzleMaintenanceKitSource(db);
  const stationId = (req: Request) => business(req).stationId;

  async function loadStation(req: Request) {
    const [station] = await db
      .select()
      .from(stations)
      .where(eq(stations.id, stationId(req)));
    return station!;
  }

  async function ownedBooking(req: Request): Promise<BookingRow> {
    const { id } = parse(idParam, req.params);
    const booking = await findOwnedBooking(db, stationId(req), id);
    if (!booking) throw new HttpError(404, 'Запис не знайдено');
    return booking;
  }

  async function ownedSuggestion(req: Request, booking: BookingRow): Promise<SuggestionRow> {
    const { suggestionId } = parse(suggestionParams, req.params);
    const suggestion = await findSuggestion(db, booking.id, suggestionId);
    if (!suggestion) throw new HttpError(404, 'Підказку не знайдено');
    return suggestion;
  }

  async function ownedCar(req: Request, carId: number) {
    const [car] = await db
      .select({ id: cars.id, clientId: cars.clientId, modificationId: cars.modificationId })
      .from(cars)
      .where(and(eq(cars.id, carId), eq(cars.stationId, stationId(req))));
    if (!car) throw new HttpError(404, 'Авто не знайдено');
    return car;
  }

  async function assertModification(modificationId: number | null | undefined): Promise<void> {
    if (modificationId && !(await modificationExists(db, modificationId))) throw new HttpError(400, 'Авто з каталогу не знайдено');
  }

  function requireAdvisor(): BookingPartsAdvisor {
    if (!advisor) throw new HttpError(503, 'Підбір деталей тимчасово недоступний');
    return advisor;
  }

  /** Запис для кабінету: авто, підказки деталей, кошторис */
  async function views(req: Request, rows: readonly BookingWithCar[]) {
    const ids = rows.map((row) => row.booking.id);
    const [suggestions, estimateIds] = await Promise.all([suggestionsByBooking(db, ids), estimateIdsByBooking(db, stationId(req), ids)]);
    return rows.map(({ booking, carTitle, carPlate }) => ({
      ...booking,
      carTitle,
      carPlate,
      suggestions: suggestions.get(booking.id) ?? [],
      estimateId: estimateIds.get(booking.id) ?? null,
    }));
  }

  async function viewOf(req: Request, booking: BookingRow) {
    const [car] = booking.carId
      ? await db
          .select({ title: cars.title, plate: cars.plate })
          .from(cars)
          .where(and(eq(cars.id, booking.carId), eq(cars.stationId, stationId(req))))
      : [];
    const [view] = await views(req, [{ booking, carTitle: car?.title ?? null, carPlate: car?.plate ?? null }]);
    return view!;
  }

  r.get('/', async (req, res) => {
    const station = await loadStation(req);
    const q = parse(listQuery, req.query);
    const from = q.from ?? stationToday(station);
    const rows = await db
      .select({ booking: bookings, carTitle: cars.title, carPlate: cars.plate })
      .from(bookings)
      .leftJoin(cars, eq(cars.id, bookings.carId))
      .where(
        and(
          eq(bookings.stationId, station.id),
          gte(bookings.startAt, zonedToUtc(from, '00:00', station.timezone)),
          lt(bookings.startAt, zonedToUtc(addDays(from, q.days), '00:00', station.timezone)),
        ),
      )
      .orderBy(asc(bookings.startAt));
    res.json(await views(req, rows));
  });

  r.post('/', async (req, res) => {
    const station = await loadStation(req);
    const body = parse(manualBookingSchema, req.body);
    const car = body.carId ? await ownedCar(req, body.carId) : null;
    await assertModification(body.modificationId);
    const startAt = zonedToUtc(body.date, body.time, station.timezone);
    const endAt = new Date(startAt.getTime() + (body.durationMinutes ?? station.slotMinutes) * MS_PER_MINUTE);
    try {
      const created = await createBookingSafely(
        db,
        station.id,
        {
          carId: car?.id ?? null,
          clientId: await bookingClientId(db, station.id, { carClientId: car?.clientId ?? null, phone: body.clientPhone }),
          clientName: body.clientName,
          clientPhone: body.clientPhone,
          carText: body.carText,
          comment: body.comment,
          kind: body.kind,
          problem: body.problem ?? null,
          mileageKm: body.mileageKm ?? null,
          modificationId: body.modificationId ?? car?.modificationId ?? null,
          vin: body.vin ?? null,
          startAt,
          endAt,
          status: 'confirmed',
          source: 'manual',
        },
        { enforceCapacity: !body.allowOverbook },
      );
      // Клієнту — SMS «вас записано» (якщо СТО увімкнуло SMS клієнтам)
      if (notifier) background(notifier.bookingStatusChanged(created.id, 'confirmed'), 'сповіщення');
      const booking = await refreshSuggestionsSafely(db, advisor, created);
      res.status(201).json(await viewOf(req, booking));
    } catch (err) {
      if (err instanceof SlotTakenError) throw new HttpError(409, 'На цей час усі пости зайняті. Оберіть інший час або позначте «понад ліміт».');
      throw err;
    }
  });

  r.patch('/:id', async (req, res) => {
    const body = parse(patchSchema, req.body);
    const before = await ownedBooking(req);
    const patch: BookingPatch = { ...body };
    const merged = { ...before, ...patch };
    if (missingProblem(merged)) throw new HttpError(400, 'problem: опишіть, що турбує');
    if (body.carId) {
      const car = await ownedCar(req, body.carId);
      patch.clientId = car.clientId ?? before.clientId;
      if (body.modificationId === undefined && car.modificationId) patch.modificationId = car.modificationId;
    }
    await assertModification(patch.modificationId);
    const updated = await setBookingStatus(db, notifier, stationId(req), before.id, patch);
    if (!updated) throw new HttpError(404, 'Запис не знайдено');
    const booking = suggestionInputsChanged(before, { ...before, ...patch }) ? await refreshSuggestionsSafely(db, advisor, updated) : updated;
    res.json(await viewOf(req, booking));
  });

  /** Створити картку авто із запису клієнта (онлайн-запис → база авто) */
  r.post('/:id/create-car', async (req, res) => {
    const booking = await ownedBooking(req);
    if (booking.carId) throw new HttpError(400, 'Запис уже прив’язаний до авто');
    res.status(201).json(await createCarFromBooking(db, booking));
  });

  /** «Підібрати ще раз»: перерахувати автопідбір; ручні підказки лишаються */
  r.post('/:id/suggest', async (req, res) => {
    const booking = await ownedBooking(req);
    const suggestionState = await refreshSuggestions(db, requireAdvisor(), booking);
    res.json(await viewOf(req, { ...booking, suggestionState }));
  });

  /** «Швидкий підбір»: деталі типу підказки, що підходять до авто, з цінами. Безкоштовно */
  r.get('/:id/suggestions/:suggestionId/options', async (req, res) => {
    const booking = await ownedBooking(req);
    const suggestion = await ownedSuggestion(req, booking);
    if (!booking.modificationId) throw new HttpError(400, 'Оберіть авто з каталогу (марка, модель, двигун), щоб підібрати деталі');
    if (!suggestion.partTypeId) throw new HttpError(400, 'Для цієї позиції підбір за типом недоступний — скористайтеся пошуком');
    const options = await requireAdvisor().partOptions({
      modificationId: booking.modificationId,
      partTypeId: suggestion.partTypeId,
      side: suggestion.side,
      axle: suggestion.axle,
      supplierIds: await visibleSupplierIds(db, booking.stationId),
    });
    res.json({ options });
  });

  r.put('/:id/suggestions/:suggestionId', async (req, res) => {
    const { articleId } = parse(chooseArticleSchema, req.body);
    const booking = await ownedBooking(req);
    const suggestion = await ownedSuggestion(req, booking);
    if (!(await chooseSuggestionArticle(db, suggestion, articleId))) throw new HttpError(404, 'Деталь не знайдено в каталозі');
    res.json(await viewOf(req, booking));
  });

  /** Деталь, яку майстер знайшов пошуком, — до запису */
  r.post('/:id/suggestions', async (req, res) => {
    const body = parse(manualSuggestionSchema, req.body);
    const booking = await ownedBooking(req);
    if (!(await addManualSuggestion(db, booking.id, body))) throw new HttpError(404, 'Деталь не знайдено в каталозі');
    res.status(201).json(await viewOf(req, booking));
  });

  r.delete('/:id/suggestions/:suggestionId', async (req, res) => {
    const booking = await ownedBooking(req);
    const { suggestionId } = parse(suggestionParams, req.params);
    if (!(await deleteSuggestion(db, booking.id, suggestionId))) throw new HttpError(404, 'Підказку не знайдено');
    res.json(await viewOf(req, booking));
  });

  /** «Створити кошторис»: авто, клієнт і підказані деталі запису; уже є — відкриваємо наявний */
  r.post('/:id/estimate', async (req, res) => {
    const result = await estimateFromBooking(db, await ownedBooking(req), catalog);
    res.status(result.created ? 201 : 200).json(result);
  });

  r.use(estimateErrors);
  return r;
}
