/** /api/catalog/maintenance-kit — комплект планового ТО для авто. Безкоштовно: пошуки не списуються */
import { Router } from 'express';
import { z } from 'zod';
import { loadMaintenanceKit } from '../catalog/maintenanceKit.js';
import { DrizzleMaintenanceKitSource } from '../catalog/maintenanceKitSource.js';
import type { Db } from '../db/client.js';
import { visibleSupplierIds } from '../suppliers/scope.js';
import { HttpError, parse } from './util.js';

const kitQuery = z.object({ modificationId: z.coerce.number().int().positive() });

export function maintenanceKitRoutes(db: Db): Router {
  const r = Router();
  const source = new DrizzleMaintenanceKitSource(db);

  r.get('/maintenance-kit', async (req, res) => {
    const { modificationId } = parse(kitQuery, req.query);
    const supplierIds = await visibleSupplierIds(db, req.auth?.stationId);
    const kit = await loadMaintenanceKit(source, { modificationId, supplierIds });
    if (!kit) throw new HttpError(404, 'Модифікацію не знайдено');
    res.json(kit);
  });

  return r;
}
