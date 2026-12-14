/** /api/station/stock — склад постачальника: позиції, рух товару, штрихкоди, імпорт і експорт */
import { Router, type ErrorRequestHandler, type Request } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requireStationKind } from '../auth/session.js';
import type { Db } from '../db/client.js';
import { STOCK_MOVEMENT_KINDS } from '../db/schema.js';
import type { Notifier } from '../notify/notifier.js';
import { stockCsv, stockXlsx } from '../stock/exportFile.js';
import { readStockFile } from '../stock/importFile.js';
import { SCAN_MODES, StockRuleError } from '../stock/rules.js';
import { scanStock } from '../stock/scan.js';
import {
  exportRows,
  findOwnedItem,
  isNumberSearchable,
  itemBarcodes,
  itemMovements,
  itemView,
  listItems,
  lookupArticles,
  STOCK_FILTERS,
  type StockItemRow,
} from '../stock/stockQueries.js';
import {
  addBarcode,
  alertLowStock,
  applyStockLines,
  createItem,
  deleteItem,
  importStockLines,
  recordMovement,
  removeBarcode,
  StockConflictError,
  updateItem,
  type StockActor,
} from '../stock/stockService.js';
import { HttpError, parse } from './util.js';

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_QTY = 1_000_000;
const MAX_MONEY = 10_000_000;
/** Скільки незіставлених рядків віддаємо на ручне зіставлення за раз */
const UNMATCHED_LIMIT = 1000;
const RESOLVE_LIMIT = 5000;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES } });

const idParam = z.object({ id: z.coerce.number().int().positive() });
const barcodeParams = idParam.extend({ barcodeId: z.coerce.number().int().positive() });

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => v || null);

const price = z.number().positive('ціна має бути більшою за 0').max(MAX_MONEY);
const cost = z.number().min(0).max(MAX_MONEY).nullable().optional();
const quantity = z.number().int('кількість — ціле число').min(0).max(MAX_QTY);

const itemFieldsSchema = z.object({
  priceUah: price,
  costUah: cost,
  minQty: quantity.optional(),
  location: optionalText(60),
});

const createSchema = itemFieldsSchema.extend({
  articleId: z.number().int().positive(),
  qtyOnHand: quantity.optional(),
});

const movementSchema = z.object({
  kind: z.enum(STOCK_MOVEMENT_KINDS),
  qty: quantity,
  comment: optionalText(300),
});

const BARCODE_MAX = 64;

const barcodeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, 'штрихкод — щонайменше 3 символи')
    .max(BARCODE_MAX)
    .regex(/^[\x21-\x7E]+$/, 'штрихкод — латинські літери, цифри й символи без пробілів'),
});

/** Прихід і видача — щонайменше 1 шт; інвентаризація — будь-яка фактична кількість від 0 */
const scanSchema = z
  .object({
    code: z.string().trim().min(1, 'порожній код').max(BARCODE_MAX),
    mode: z.enum(SCAN_MODES),
    qty: quantity.optional(),
  })
  .refine((s) => s.mode === 'count' || s.qty === undefined || s.qty >= 1, { message: 'кількість — щонайменше 1 шт', path: ['qty'] });

const resolveSchema = z.object({
  items: z
    .array(
      z.object({
        articleId: z.number().int().positive(),
        priceUah: price,
        quantity: quantity.nullable(),
        costUah: cost.transform((v) => v ?? null),
        minQty: quantity
          .nullable()
          .optional()
          .transform((v) => v ?? null),
        location: optionalText(60),
      }),
    )
    .min(1, 'немає рядків для збереження')
    .max(RESOLVE_LIMIT),
});

const listQuery = z.object({ q: z.string().trim().max(100).optional(), state: z.enum(STOCK_FILTERS).optional() });
const exportQuery = z.object({ format: z.enum(['csv', 'xlsx']).default('csv') });
const lookupQuery = z.object({ q: z.string().trim().max(60).refine(isNumberSearchable, 'вкажіть щонайменше 3 символи номера') });

const EXPORT_TYPES = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;

/** Помилки правил складу — зрозумілі користувачу відповіді, а не 500 */
const stockErrors: ErrorRequestHandler = (err, _req, _res, next) => {
  if (err instanceof StockRuleError) return next(new HttpError(400, err.message));
  if (err instanceof StockConflictError)
    return next(new HttpError(409, err.message, err.existingItemId ? { existingItemId: err.existingItemId } : undefined));
  next(err);
};

/** Ім'я файлу з браузера приходить у latin1 — повертаємо кирилицю */
const uploadedName = (file: Express.Multer.File) => Buffer.from(file.originalname, 'latin1').toString('utf8');

export function stockRoutes(db: Db, notifier: Notifier | null = null): Router {
  const r = Router();
  r.use(requireStationKind('shop'));
  const sid = (req: Request) => req.auth!.stationId!;
  const actor = (req: Request): StockActor => ({ stationId: sid(req), userId: req.auth!.userId });

  async function ownedItem(req: Request): Promise<StockItemRow> {
    const { id } = parse(idParam, req.params);
    const item = await findOwnedItem(db, sid(req), id);
    if (!item) throw new HttpError(404, 'Позицію складу не знайдено');
    return item;
  }

  async function respondWithItem(req: Request, itemId: number) {
    return (await itemView(db, sid(req), itemId))!;
  }

  r.get('/', async (req, res) => {
    const { q, state } = parse(listQuery, req.query);
    res.json(await listItems(db, sid(req), { q, filter: state }));
  });

  r.get('/low', async (req, res) => {
    res.json(await listItems(db, sid(req), { filter: 'attention' }));
  });

  r.get('/export', async (req, res) => {
    const { format } = parse(exportQuery, req.query);
    const rows = await exportRows(db, sid(req));
    const body = format === 'csv' ? stockCsv(rows) : await stockXlsx(rows);
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', EXPORT_TYPES[format]);
    res.setHeader('Content-Disposition', `attachment; filename="stock-${date}.${format}"`);
    res.send(body);
  });

  r.get('/articles', async (req, res) => {
    const { q } = parse(lookupQuery, req.query);
    res.json(await lookupArticles(db, sid(req), q));
  });

  r.post('/', async (req, res) => {
    const body = parse(createSchema, req.body);
    const id = await createItem(db, actor(req), body);
    res.status(201).json(await respondWithItem(req, id));
  });

  r.post('/import', upload.single('file'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Додайте файл залишків (Excel .xlsx або CSV)');
    const fileName = uploadedName(req.file);
    const parsed = await readStockFile(req.file.buffer, fileName).catch((err: Error) => {
      throw new HttpError(400, err.message);
    });
    const outcome = await importStockLines(db, actor(req), parsed, fileName);
    alertLowStock(db, notifier, sid(req), outcome.crossedItemIds);
    res.json({ ...outcome, unmatched: outcome.unmatched.slice(0, UNMATCHED_LIMIT) });
  });

  /** Один скан: позиція за штрихкодом чи внутрішнім кодом + рух товару. Невідомий код — 200 { found: false, code } */
  r.post('/scan', async (req, res) => {
    const outcome = await scanStock(db, actor(req), parse(scanSchema, req.body));
    if (outcome.found && outcome.crossedBelowMinimum) alertLowStock(db, notifier, sid(req), [outcome.item.id]);
    res.json(outcome);
  });

  /** Рядки імпорту, які користувач зіставив з каталогом вручну */
  r.post('/import/resolve', async (req, res) => {
    const { items } = parse(resolveSchema, req.body);
    const matched = items.map(({ articleId, ...line }) => ({ articleId, line }));
    const outcome = await applyStockLines(db, actor(req), matched, 'Імпорт: зіставлено вручну');
    alertLowStock(db, notifier, sid(req), outcome.crossedItemIds);
    res.json(outcome);
  });

  r.get('/:id', async (req, res) => {
    const item = await ownedItem(req);
    res.json({ item: await respondWithItem(req, item.id), barcodes: await itemBarcodes(db, item.id) });
  });

  r.put('/:id', async (req, res) => {
    const body = parse(itemFieldsSchema, req.body);
    const item = await ownedItem(req);
    await updateItem(db, sid(req), item.id, body);
    res.json(await respondWithItem(req, item.id));
  });

  r.delete('/:id', async (req, res) => {
    const item = await ownedItem(req);
    await deleteItem(db, sid(req), item.id);
    res.json({ ok: true });
  });

  r.get('/:id/movements', async (req, res) => {
    const item = await ownedItem(req);
    res.json(await itemMovements(db, item.id));
  });

  r.post('/:id/movements', async (req, res) => {
    const body = parse(movementSchema, req.body);
    const owned = await ownedItem(req);
    const result = await recordMovement(db, actor(req), owned.id, body);
    if (!result) throw new HttpError(404, 'Позицію складу не знайдено');
    if (result.crossedBelowMinimum) alertLowStock(db, notifier, sid(req), [owned.id]);
    res.status(201).json({ movement: result.movement, item: await respondWithItem(req, owned.id) });
  });

  r.post('/:id/barcodes', async (req, res) => {
    const { code } = parse(barcodeSchema, req.body);
    const item = await ownedItem(req);
    res.status(201).json(await addBarcode(db, sid(req), item, code));
  });

  r.delete('/:id/barcodes/:barcodeId', async (req, res) => {
    const { barcodeId } = parse(barcodeParams, req.params);
    const item = await ownedItem(req);
    if (!(await removeBarcode(db, sid(req), item.id, barcodeId))) throw new HttpError(404, 'Штрихкод не знайдено');
    res.json({ ok: true });
  });

  r.use(stockErrors);
  return r;
}
