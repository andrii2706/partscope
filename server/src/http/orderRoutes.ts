/** /api/station/orders — замовлення покупців постачальнику: від СТО з кошторису або вручну; резерв, видача, накладна */
import { Router, type ErrorRequestHandler, type Request } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { requireStationKind } from '../auth/session.js';
import type { Db } from '../db/client.js';
import { stations, SUPPLIER_ORDER_STATUSES } from '../db/schema.js';
import type { Notifier } from '../notify/notifier.js';
import { deliveryNote } from '../orders/deliveryNote.js';
import { findOwnedOrder, listOrders, orderDetail, type OrderRow } from '../orders/orderQueries.js';
import {
  addOrderLine,
  addScannedLine,
  createOrder,
  deleteOrderLine,
  OrderReferenceError,
  updateOrder,
  updateOrderLine,
} from '../orders/orderService.js';
import { changeOrderStatus } from '../orders/orderStatus.js';
import { OrderRuleError } from '../orders/rules.js';
import { alertLowStock, type StockActor } from '../stock/stockService.js';
import { HttpError, parse } from './util.js';

const MAX_QTY = 10_000;
const MAX_MONEY = 10_000_000;
const MAX_LINES = 200;
const COMMENT_MAX = 500;
const CODE_MAX = 64;

const idParam = z.object({ id: z.coerce.number().int().positive() });
const lineParams = idParam.extend({ lineId: z.coerce.number().int().positive() });

const blankToNull = (v: unknown) => (typeof v === 'string' && !v.trim() ? null : v);
const optionalText = (max: number) => z.preprocess(blankToNull, z.string().trim().max(max).nullable().optional());

const hasTwoDecimals = (v: number) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6;
const price = z.number().min(0, 'ціна не може бути від’ємною').max(MAX_MONEY).refine(hasTwoDecimals, 'не більше двох знаків після коми');
const quantity = z.number().int('кількість — ціле число').min(1, 'кількість — щонайменше 1 шт').max(MAX_QTY);

const lineSchema = z.object({ stockItemId: z.number().int().positive(), qty: quantity, priceUah: price.optional() });
const lineUpdateSchema = z.object({ qty: quantity, priceUah: price });
const clientId = z.number().int().positive().nullable().optional();

const createSchema = z.object({
  clientId,
  comment: optionalText(COMMENT_MAX),
  lines: z.array(lineSchema).max(MAX_LINES).default([]),
});
const updateSchema = z.object({ clientId, comment: optionalText(COMMENT_MAX) });
const statusSchema = z.object({ status: z.enum(SUPPLIER_ORDER_STATUSES) });
const scanSchema = z.object({ code: z.string().trim().min(1, 'порожній код').max(CODE_MAX), qty: quantity.optional() });
const listQuery = z.object({ status: z.enum(SUPPLIER_ORDER_STATUSES).optional(), q: z.string().trim().max(100).optional() });

const orderErrors: ErrorRequestHandler = (err, _req, _res, next) => {
  if (err instanceof OrderReferenceError) return next(new HttpError(404, err.message));
  if (err instanceof OrderRuleError) return next(new HttpError(409, err.message));
  next(err);
};

const ORDER_NOT_FOUND = 'Замовлення не знайдено';
const LINE_NOT_FOUND = 'Рядок не знайдено';

export function orderRoutes(db: Db, notifier: Notifier | null = null): Router {
  const r = Router();
  r.use(requireStationKind('shop'));
  const sid = (req: Request) => req.auth!.stationId!;
  const actor = (req: Request): StockActor => ({ stationId: sid(req), userId: req.auth!.userId });

  async function ownedOrder(req: Request): Promise<OrderRow> {
    const { id } = parse(idParam, req.params);
    const order = await findOwnedOrder(db, sid(req), id);
    if (!order) throw new HttpError(404, ORDER_NOT_FOUND);
    return order;
  }

  const sendDetail = async (res: { json: (body: unknown) => void }, order: OrderRow) => res.json(await orderDetail(db, order));

  async function supplierProfile(stationId: number) {
    const [station] = await db
      .select({ name: stations.name, city: stations.city, address: stations.address, phone: stations.phone })
      .from(stations)
      .where(eq(stations.id, stationId));
    return station!;
  }

  r.get('/', async (req, res) => {
    res.json(await listOrders(db, sid(req), parse(listQuery, req.query)));
  });

  /** Замовлення вручну: клієнт прийшов чи подзвонив */
  r.post('/', async (req, res) => {
    const order = await createOrder(db, sid(req), parse(createSchema, req.body));
    res.status(201);
    await sendDetail(res, order);
  });

  r.get('/:id', async (req, res) => {
    await sendDetail(res, await ownedOrder(req));
  });

  r.put('/:id', async (req, res) => {
    const body = parse(updateSchema, req.body);
    await sendDetail(res, await updateOrder(db, await ownedOrder(req), body));
  });

  /** Підтвердити (резерв), зібрати, видати (продаж зі складу), скасувати (зняти резерв) */
  r.put('/:id/status', async (req, res) => {
    const { status } = parse(statusSchema, req.body);
    const { id } = parse(idParam, req.params);
    const outcome = await changeOrderStatus(db, actor(req), id, status);
    if (!outcome) throw new HttpError(404, ORDER_NOT_FOUND);
    alertLowStock(db, notifier, sid(req), outcome.crossedItemIds);
    await sendDetail(res, outcome.order);
  });

  r.post('/:id/lines', async (req, res) => {
    const line = parse(lineSchema, req.body);
    const order = await addOrderLine(db, await ownedOrder(req), line);
    res.status(201);
    await sendDetail(res, order);
  });

  /** Скан у замовлення: позиція за штрихкодом чи кодом етикетки. Невідомий код — 200 { found: false, code } */
  r.post('/:id/lines/scan', async (req, res) => {
    const scan = parse(scanSchema, req.body);
    const order = await ownedOrder(req);
    const outcome = await addScannedLine(db, actor(req), order, scan);
    if (!outcome.found) return void res.json(outcome);
    res.json({ found: true, item: outcome.item, detail: await orderDetail(db, (await findOwnedOrder(db, sid(req), order.id))!) });
  });

  r.put('/:id/lines/:lineId', async (req, res) => {
    const values = parse(lineUpdateSchema, req.body);
    const { lineId } = parse(lineParams, req.params);
    const order = await ownedOrder(req);
    if (!(await updateOrderLine(db, order, lineId, values))) throw new HttpError(404, LINE_NOT_FOUND);
    await sendDetail(res, order);
  });

  r.delete('/:id/lines/:lineId', async (req, res) => {
    const { lineId } = parse(lineParams, req.params);
    const order = await ownedOrder(req);
    if (!(await deleteOrderLine(db, order, lineId))) throw new HttpError(404, LINE_NOT_FOUND);
    await sendDetail(res, order);
  });

  /** Видаткова накладна для друку (не фіскальний чек) */
  r.get('/:id/delivery-note', async (req, res) => {
    const detail = await orderDetail(db, await ownedOrder(req));
    res.json(deliveryNote({ detail, supplier: await supplierProfile(sid(req)), now: new Date() }));
  });

  r.use(orderErrors);
  return r;
}
