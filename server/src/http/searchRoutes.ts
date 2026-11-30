import { createHash } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { actorOf } from '../billing/actor.js';
import { chargeSearch } from '../billing/quota.js';
import { config } from '../config.js';
import multer from 'multer';
import { z } from 'zod';
import type { ImageMediaType, PhotoReader } from '../llm/claude.js';
import type { Db } from '../db/client.js';
import type { SearchService } from '../search/searchService.js';
import { visibleSupplierIds } from '../suppliers/scope.js';
import type { SupplierApiService } from '../suppliers/api/service.js';
import { extractNumbers } from '../search/parseQuery.js';
import { HttpError, parse } from './util.js';

const searchSchema = z.object({
  q: z.string().trim().min(1, 'введіть запит').max(200),
  modificationId: z.coerce.number().int().positive().optional(),
  side: z.enum(['left', 'right']).optional(),
  axle: z.enum(['front', 'rear']).optional(),
  partTypeId: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  /** Відповіді на уточнення варіанта: { repairSize: "0.25", absTeeth: "?" } */
  attrs: z
    .record(z.string().regex(/^[a-zA-Z]{2,30}$/), z.string().max(40))
    .refine((o) => Object.keys(o).length <= 12, 'забагато параметрів')
    .optional(),
  /** Можлива дата випуску авто, РРРРММ: { from: 201506, to: 201506 } */
  production: z
    .object({ from: z.number().int().min(195001).max(210012).optional(), to: z.number().int().min(195001).max(210012).optional() })
    .optional(),
  productionUnknown: z.boolean().optional(),
});

const IMAGE_TYPES: ImageMediaType[] = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

export function searchRoutes(db: Db, service: SearchService, photoReader: PhotoReader | null, supplierApi: SupplierApiService | null = null): Router {
  const r = Router();

  /** Списати пошук згідно з тарифом (або пропустити, якщо білінг вимкнено) */
  const charge = (req: Request, res: Response, query: string) =>
    config.billingOff ? Promise.resolve(null) : chargeSearch(db, actorOf(req, res), query);

  r.post('/search', async (req, res) => {
    const input = parse(searchSchema, req.body);
    const quota = await charge(req, res, input.q);
    const supplierIds = await visibleSupplierIds(db, req.auth?.stationId);
    // Пошук за номером: спершу питаємо API постачальників — так знаходяться й номери, яких ще немає в каталозі
    if (supplierApi) {
      const { numbers } = extractNumbers(input.q);
      for (const n of numbers.slice(0, 2)) await supplierApi.refresh({ number: n }, supplierIds);
    }
    res.json({ ...(await service.search({ ...input, supplierIds })), quota });
  });

  r.post('/search/photo', upload.single('image'), async (req, res) => {
    if (!photoReader) throw new HttpError(503, 'Пошук за фото потребує ключа Claude (ANTHROPIC_API_KEY)');
    const file = req.file;
    if (!file) throw new HttpError(400, 'Додайте фото деталі');
    const mediaType = file.mimetype as ImageMediaType;
    if (!IMAGE_TYPES.includes(mediaType)) throw new HttpError(400, 'Підтримуються JPEG, PNG, WebP, GIF');
    const modificationId = req.body?.modificationId ? Number(req.body.modificationId) : undefined;
    // Те саме фото повторно не списується
    const quota = await charge(req, res, `фото ${createHash('sha256').update(file.buffer).digest('hex').slice(0, 16)}`);

    const reading = await photoReader.read(file.buffer, mediaType, service.getCatalog());
    const mods = modificationId ? [modificationId] : [];
    const supplierIds = await visibleSupplierIds(db, req.auth?.stationId);
    const byNumber = reading.numbers.length ? await service.searchNumbersExact(reading.numbers, mods, supplierIds) : [];
    // Якщо номерів не видно або їх немає в базі — шукаємо за розпізнаним типом
    const topType = reading.partTypeIds[0];
    const byType =
      byNumber.length === 0 && topType
        ? await service.search({ q: service.partTypeName(topType) ?? '', partTypeId: topType, modificationId, supplierIds })
        : null;

    res.json({
      reading: {
        ...reading,
        partTypes: reading.partTypeIds.map((id) => ({ id, name: service.partTypeName(id) })),
      },
      byNumber,
      byType,
      quota,
    });
  });

  return r;
}
