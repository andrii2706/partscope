/** /api/station/clients — база клієнтів кабінету. СТО й постачальник ведуть кожен свою базу */
import { Router, type ErrorRequestHandler, type Request } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { business, requireAuth, requireStationKind } from '../auth/session.js';
import {
  clientCard,
  ClientConflictError,
  clientTags,
  createClient,
  deleteClient,
  findOwnedClient,
  importClients,
  linkClientStation,
  listClients,
  updateClient,
  type ClientOwner,
  type ClientRow,
} from '../clients/clientService.js';
import { CLIENT_TEXT_LIMITS } from '../clients/clientRules.js';
import { readClientFile } from '../clients/importFile.js';
import type { Db } from '../db/client.js';
import { CLIENT_KINDS } from '../db/schema.js';
import { normalizePhone } from '../lib/phone.js';
import { HttpError, parse } from './util.js';

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const MAX_DISCOUNT_PCT = 100;
/** Скільки відхилених рядків імпорту показуємо користувачу */
const REJECTED_LIMIT = 100;
export const PHONE_HINT = 'вкажіть номер з кодом, напр. +380 67 123 45 67';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES } });

const idParam = z.object({ id: z.coerce.number().int().positive() });

/** Порожній рядок і пробіли — те саме, що «не вказано» */
const blankToNull = (v: unknown) => (typeof v === 'string' && !v.trim() ? null : v);

const optionalText = (max: number) => z.preprocess(blankToNull, z.string().trim().max(max).nullable().optional()).transform((v) => v ?? null);

/** Телефон зберігаємо нормалізованим: +380XXXXXXXXX */
export const clientPhone = z.preprocess(blankToNull, z.string().trim().max(40).nullable().optional()).transform((v, ctx) => {
  if (!v) return null;
  const phone = normalizePhone(v);
  if (!phone) ctx.addIssue({ code: 'custom', message: PHONE_HINT });
  return phone;
});

const clientSchema = z.object({
  kind: z.enum(CLIENT_KINDS).optional(),
  name: z.string().trim().min(1, 'вкажіть ім’я чи назву клієнта').max(CLIENT_TEXT_LIMITS.name),
  phone: clientPhone,
  email: z
    .preprocess(blankToNull, z.string().trim().toLowerCase().email('некоректний email').max(CLIENT_TEXT_LIMITS.email).nullable().optional())
    .transform((v) => v ?? null),
  city: optionalText(CLIENT_TEXT_LIMITS.city),
  notes: optionalText(CLIENT_TEXT_LIMITS.notes),
  tags: z.array(z.string().max(60)).max(50).default([]),
  discountPct: z.number().min(0, 'знижка — від 0 %').max(MAX_DISCOUNT_PCT, 'знижка — до 100 %').default(0),
  smsConsent: z.boolean().default(false),
});

const listQuery = z.object({ q: z.string().trim().max(100).optional(), tag: z.string().trim().max(60).optional() });

/** Період суми замовлень у картці клієнта постачальника: днів або «за весь час» */
const ORDER_PERIODS: Record<'30' | '90' | '365' | 'all', number | null> = { '30': 30, '90': 90, '365': 365, all: null };
const cardQuery = z.object({
  ordersPeriod: z
    .enum(['30', '90', '365', 'all'])
    .optional()
    .transform((p) => (p === undefined ? undefined : ORDER_PERIODS[p])),
});
const linkSchema = z.object({ stationId: z.number().int().positive().nullable() });

const clientErrors: ErrorRequestHandler = (err, _req, _res, next) => {
  if (err instanceof ClientConflictError)
    return next(new HttpError(409, err.message, err.existingClientId ? { existingClientId: err.existingClientId } : undefined));
  next(err);
};

/** Ім'я файлу з браузера приходить у latin1 — повертаємо кирилицю */
const uploadedName = (file: Express.Multer.File) => Buffer.from(file.originalname, 'latin1').toString('utf8');

export function clientRoutes(db: Db): Router {
  const r = Router();
  r.use(requireAuth);
  const owner = (req: Request): ClientOwner => ({ stationId: business(req).stationId, stationKind: business(req).stationKind });

  async function ownedClient(req: Request): Promise<ClientRow> {
    const { id } = parse(idParam, req.params);
    const client = await findOwnedClient(db, owner(req).stationId, id);
    if (!client) throw new HttpError(404, 'Клієнта не знайдено');
    return client;
  }

  r.get('/', async (req, res) => {
    res.json(await listClients(db, owner(req).stationId, parse(listQuery, req.query)));
  });

  r.get('/tags', async (req, res) => {
    res.json(await clientTags(db, owner(req).stationId));
  });

  r.post('/', async (req, res) => {
    const body = parse(clientSchema, req.body);
    res.status(201).json(await createClient(db, owner(req), body));
  });

  r.post('/import', upload.single('file'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Додайте файл клієнтів (Excel .xlsx або CSV)');
    const parsed = await readClientFile(req.file.buffer, uploadedName(req.file)).catch((err: Error) => {
      throw new HttpError(400, err.message);
    });
    const outcome = await importClients(db, owner(req), parsed);
    res.json({ ...outcome, rejected: outcome.rejected.slice(0, REJECTED_LIMIT), rejectedCount: outcome.rejected.length });
  });

  r.get('/:id', async (req, res) => {
    const { ordersPeriod } = parse(cardQuery, req.query);
    const client = await ownedClient(req);
    res.json(await clientCard(db, client, { stationKind: owner(req).stationKind, orderPeriodDays: ordersPeriod }));
  });

  r.put('/:id', async (req, res) => {
    const body = parse(clientSchema, req.body);
    const client = await ownedClient(req);
    res.json(await updateClient(db, owner(req), client, body));
  });

  r.delete('/:id', async (req, res) => {
    const client = await ownedClient(req);
    await deleteClient(db, owner(req).stationId, client.id);
    res.json({ ok: true });
  });

  /** Постачальник прив'язує клієнта до його кабінету PartScope — лише за явною дією користувача */
  r.put('/:id/link', requireStationKind('shop'), async (req, res) => {
    const { stationId } = parse(linkSchema, req.body);
    const client = await ownedClient(req);
    if (!(await linkClientStation(db, client, stationId))) throw new HttpError(404, 'Кабінет PartScope з таким телефоном не знайдено');
    res.json(await clientCard(db, (await findOwnedClient(db, client.stationId, client.id))!, { stationKind: owner(req).stationKind }));
  });

  r.use(clientErrors);
  return r;
}
