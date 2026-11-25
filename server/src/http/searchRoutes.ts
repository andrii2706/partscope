import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { ImageMediaType, PhotoReader } from '../llm/claude.js';
import type { Db } from '../db/client.js';
import type { SearchService } from '../search/searchService.js';
import { visibleSupplierIds } from '../suppliers/scope.js';
import { HttpError, parse } from './util.js';

const searchSchema = z.object({
  q: z.string().trim().min(1, 'введіть запит').max(200),
  modificationId: z.coerce.number().int().positive().optional(),
  side: z.enum(['left', 'right']).optional(),
  axle: z.enum(['front', 'rear']).optional(),
  partTypeId: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const IMAGE_TYPES: ImageMediaType[] = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

export function searchRoutes(db: Db, service: SearchService, photoReader: PhotoReader | null): Router {
  const r = Router();

  r.post('/search', async (req, res) => {
    const input = parse(searchSchema, req.body);
    const supplierIds = await visibleSupplierIds(db, req.auth?.stationId);
    res.json(await service.search({ ...input, supplierIds }));
  });

  r.post('/search/photo', upload.single('image'), async (req, res) => {
    if (!photoReader) throw new HttpError(503, 'Пошук за фото потребує ключа Claude (ANTHROPIC_API_KEY)');
    const file = req.file;
    if (!file) throw new HttpError(400, 'Додайте фото деталі');
    const mediaType = file.mimetype as ImageMediaType;
    if (!IMAGE_TYPES.includes(mediaType)) throw new HttpError(400, 'Підтримуються JPEG, PNG, WebP, GIF');
    const modificationId = req.body?.modificationId ? Number(req.body.modificationId) : undefined;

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
    });
  });

  return r;
}
