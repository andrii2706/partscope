/** /api/station/estimates — кошториси ремонту СТО: рядки деталей і робіт, етапи, комплект ТО, замовлення деталей */
import { Router, type ErrorRequestHandler, type Request } from 'express';
import { z } from 'zod';
import { business, requireStationKind } from '../auth/session.js';
import { loadMaintenanceKit } from '../catalog/maintenanceKit.js';
import { DrizzleMaintenanceKitSource } from '../catalog/maintenanceKitSource.js';
import type { Db } from '../db/client.js';
import { ESTIMATE_LINE_KINDS, ESTIMATE_STAGES } from '../db/schema.js';
import { addLine, addLines, deleteLine, updateLine } from '../estimates/estimateLines.js';
import {
  changeStage,
  createEstimate,
  deleteEstimate,
  EstimateReferenceError,
  estimateCarModification,
  estimateDetail,
  findOwnedEstimate,
  listEstimates,
  orderFromSuppliers,
  updateEstimate,
  type EstimateRow,
} from '../estimates/estimateService.js';
import { EstimateRuleError } from '../estimates/rules.js';
import { kitLines, type NewLine } from '../estimates/view.js';
import { estimateSupplierOrders, placeEstimateOrders } from '../orders/estimateOrders.js';
import { visibleSupplierIds } from '../suppliers/scope.js';
import { HttpError, parse } from './util.js';

const MAX_MARKUP_PCT = 1000;
const MAX_MONEY = 10_000_000;
const MAX_QTY = 10_000;
const TITLE_MAX = 120;
const NOTES_MAX = 2000;
const LINE_NAME_MAX = 200;

const idParam = z.object({ id: z.coerce.number().int().positive() });
const lineParams = idParam.extend({ lineId: z.coerce.number().int().positive() });
const optionalId = z.number().int().positive().nullable().optional();

/** До копійки / до сотої нормогодини */
const hasTwoDecimals = (v: number) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6;
const twoDecimals = (schema: z.ZodNumber) => schema.refine(hasTwoDecimals, 'не більше двох знаків після коми');

const blankToNull = (v: unknown) => (typeof v === 'string' && !v.trim() ? null : v);
const optionalText = (max: number) => z.preprocess(blankToNull, z.string().trim().max(max).nullable().optional());

const estimateSchema = z.object({
  title: optionalText(TITLE_MAX),
  notes: optionalText(NOTES_MAX),
  markupPct: twoDecimals(z.number().min(0, 'націнка — від 0 %').max(MAX_MARKUP_PCT, 'націнка — до 1000 %')).optional(),
  carId: optionalId,
  clientId: optionalId,
  bookingId: optionalId,
});

const listQuery = z.object({ stage: z.enum(ESTIMATE_STAGES).optional(), q: z.string().trim().max(100).optional() });
const stageSchema = z.object({ stage: z.enum(ESTIMATE_STAGES) });
const kitSchema = z.object({ modificationId: z.number().int().positive().optional() });

const lineSchema = z
  .object({
    kind: z.enum(ESTIMATE_LINE_KINDS),
    articleId: optionalId,
    supplierId: optionalId,
    name: z.string().trim().min(1, 'вкажіть назву').max(LINE_NAME_MAX),
    qty: twoDecimals(z.number().positive('кількість має бути більшою за 0').max(MAX_QTY)),
    unitPriceUah: twoDecimals(z.number().min(0, 'ціна не може бути від’ємною').max(MAX_MONEY)),
  })
  .refine((line) => line.kind === 'part' || (!line.articleId && !line.supplierId), {
    message: 'робота не прив’язується до деталі чи постачальника',
  })
  .transform((line): NewLine => ({ ...line, articleId: line.articleId ?? null, supplierId: line.supplierId ?? null }));

const estimateErrors: ErrorRequestHandler = (err, _req, _res, next) => {
  if (err instanceof EstimateReferenceError) return next(new HttpError(404, err.message));
  if (err instanceof EstimateRuleError) return next(new HttpError(409, err.message));
  next(err);
};

export function estimateRoutes(db: Db): Router {
  const r = Router();
  r.use(requireStationKind('sto'));
  const kitSource = new DrizzleMaintenanceKitSource(db);
  const stationId = (req: Request) => business(req).stationId;

  async function ownedEstimate(req: Request): Promise<EstimateRow> {
    const { id } = parse(idParam, req.params);
    const estimate = await findOwnedEstimate(db, stationId(req), id);
    if (!estimate) throw new HttpError(404, 'Кошторис не знайдено');
    return estimate;
  }

  const sendDetail = async (res: { json: (body: unknown) => void }, estimate: EstimateRow, extra: Record<string, unknown> = {}) =>
    res.json({ ...(await estimateDetail(db, estimate)), ...extra });

  r.get('/', async (req, res) => {
    res.json(await listEstimates(db, stationId(req), parse(listQuery, req.query)));
  });

  r.post('/', async (req, res) => {
    const body = parse(estimateSchema, req.body);
    const estimate = await createEstimate(db, stationId(req), body);
    res.status(201).json(await estimateDetail(db, estimate));
  });

  r.get('/:id', async (req, res) => {
    await sendDetail(res, await ownedEstimate(req));
  });

  r.put('/:id', async (req, res) => {
    const body = parse(estimateSchema, req.body);
    await sendDetail(res, await updateEstimate(db, await ownedEstimate(req), body));
  });

  r.delete('/:id', async (req, res) => {
    await deleteEstimate(db, await ownedEstimate(req));
    res.json({ ok: true });
  });

  r.put('/:id/stage', async (req, res) => {
    const { stage } = parse(stageSchema, req.body);
    await sendDetail(res, await changeStage(db, await ownedEstimate(req), stage));
  });

  r.post('/:id/lines', async (req, res) => {
    const line = parse(lineSchema, req.body);
    const saved = await addLine(db, await ownedEstimate(req), line);
    res.status(201);
    await sendDetail(res, saved);
  });

  r.put('/:id/lines/:lineId', async (req, res) => {
    const line = parse(lineSchema, req.body);
    const { lineId } = parse(lineParams, req.params);
    const saved = await updateLine(db, await ownedEstimate(req), lineId, line);
    if (!saved) throw new HttpError(404, 'Рядок не знайдено');
    await sendDetail(res, saved);
  });

  r.delete('/:id/lines/:lineId', async (req, res) => {
    const { lineId } = parse(lineParams, req.params);
    const saved = await deleteLine(db, await ownedEstimate(req), lineId);
    if (!saved) throw new HttpError(404, 'Рядок не знайдено');
    await sendDetail(res, saved);
  });

  /** Комплект ТО авто кошторису (або вказаної модифікації) — рядками деталей. Безкоштовно */
  r.post('/:id/from-kit', async (req, res) => {
    const body = parse(kitSchema, req.body ?? {});
    const estimate = await ownedEstimate(req);
    const modificationId = body.modificationId ?? (await estimateCarModification(db, estimate));
    if (!modificationId) throw new HttpError(400, 'Оберіть модифікацію авто з каталогу, щоб підібрати комплект ТО');
    const kit = await loadMaintenanceKit(kitSource, { modificationId, supplierIds: await visibleSupplierIds(db, estimate.stationId) });
    if (!kit) throw new HttpError(404, 'Модифікацію не знайдено');
    const { lines, missing } = kitLines(kit.items);
    await sendDetail(res, await addLines(db, estimate, lines), { added: lines.length, missing });
  });

  /**
   * «Замовити в постачальників»: етап «Замовлення деталей», деталі за постачальниками
   * і вхідні замовлення постачальникам PartScope (placed) — повторний виклик їх не дублює
   */
  r.post('/:id/order', async (req, res) => {
    const { estimate, suppliers } = await orderFromSuppliers(db, await ownedEstimate(req));
    res.json({ estimate, suppliers, placed: await placeEstimateOrders(db, estimate, suppliers) });
  });

  /** Статуси замовлень постачальникам PartScope з цього кошторису */
  r.get('/:id/orders', async (req, res) => {
    res.json(await estimateSupplierOrders(db, await ownedEstimate(req)));
  });

  r.use(estimateErrors);
  return r;
}
