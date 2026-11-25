import { randomBytes } from 'node:crypto';
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { config } from '../config.js';
import type { Db } from '../db/client.js';
import {
  articleCrosses,
  articles,
  diagramHotspots,
  diagrams,
  partTypes,
  vehicleModifications,
} from '../db/schema.js';
import { normalizeNumber } from '../search/normalize.js';
import { HttpError, parse } from './util.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
const IMAGE_EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const idParam = z.object({ id: z.coerce.number().int().positive() });

export const diagramsDir = () => path.join(config.uploadDir, 'diagrams');

const modelLabel = sql<string | null>`(select concat_ws(' ', mk.name, md.name, md.generation)
  from vehicle_models md join vehicle_makes mk on mk.id = md.make_id
  where md.id = "diagrams"."model_id")`;

/** Публічне: схеми, на яких є ця деталь (з підсвіткою) */
export function diagramPublicRoutes(db: Db): Router {
  const r = Router();

  r.get('/diagrams/for-article/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { modificationId } = parse(z.object({ modificationId: z.coerce.number().int().positive().optional() }), req.query);

    const [article] = await db
      .select({ id: articles.id, partTypeId: articles.partTypeId, side: articles.side, axle: articles.axle, nn: articles.numberNormalized })
      .from(articles)
      .where(eq(articles.id, id));
    if (!article) throw new HttpError(404, 'Артикул не знайдено');

    // Номер самої деталі + її кроси: на схемі виробника зазвичай стоїть OEM-номер
    const analogs = await db
      .select({ nn: articles.numberNormalized })
      .from(articleCrosses)
      .innerJoin(articles, eq(articles.id, articleCrosses.analogId))
      .where(eq(articleCrosses.articleId, id));
    const numbers = [article.nn, ...analogs.map((a) => a.nn)];

    let modelId: number | null = null;
    if (modificationId) {
      const [m] = await db
        .select({ modelId: vehicleModifications.modelId })
        .from(vehicleModifications)
        .where(eq(vehicleModifications.id, modificationId));
      modelId = m?.modelId ?? null;
    }

    const matchCond = or(
      eq(diagramHotspots.partTypeId, article.partTypeId),
      inArray(sql`upper(regexp_replace(coalesce(${diagramHotspots.oemNumber}, ''), '[^A-Za-z0-9]', '', 'g'))`, numbers),
    );
    // Схеми саме цієї моделі + загальні (modelId = null). Без авто — лише загальні.
    const found = await db
      .selectDistinct({ id: diagramHotspots.diagramId, modelId: diagrams.modelId })
      .from(diagramHotspots)
      .innerJoin(diagrams, eq(diagrams.id, diagramHotspots.diagramId))
      .where(and(matchCond, modelId ? or(eq(diagrams.modelId, modelId), isNull(diagrams.modelId)) : isNull(diagrams.modelId)));
    // Є схема моделі — загальні не показуємо: вона точніша
    const specific = found.filter((d) => d.modelId !== null);
    const chosen = (specific.length ? specific : found).slice(0, 6);
    if (chosen.length === 0) return res.json({ diagrams: [], modelKnown: !!modelId });

    const ids = chosen.map((d) => d.id);
    const ds = await db
      .select({
        id: diagrams.id,
        title: diagrams.title,
        imageUrl: diagrams.imageUrl,
        source: diagrams.source,
        isDemo: diagrams.isDemo,
        generic: sql<boolean>`${diagrams.modelId} is null`,
        modelLabel,
      })
      .from(diagrams)
      .where(inArray(diagrams.id, ids))
      .orderBy(asc(diagrams.id));
    const spots = await db
      .select({
        id: diagramHotspots.id,
        diagramId: diagramHotspots.diagramId,
        label: diagramHotspots.label,
        x: diagramHotspots.x,
        y: diagramHotspots.y,
        labelX: diagramHotspots.labelX,
        labelY: diagramHotspots.labelY,
        partTypeId: diagramHotspots.partTypeId,
        partTypeName: partTypes.name,
        oemNumber: diagramHotspots.oemNumber,
        side: diagramHotspots.side,
        axle: diagramHotspots.axle,
      })
      .from(diagramHotspots)
      .leftJoin(partTypes, eq(partTypes.id, diagramHotspots.partTypeId))
      .where(inArray(diagramHotspots.diagramId, ids))
      .orderBy(asc(diagramHotspots.label));

    /** exact — та сама деталь; mirror — та сама, але схема показує протилежну сторону */
    const matchKind = (s: (typeof spots)[number]): 'exact' | 'mirror' | null => {
      if (s.oemNumber && numbers.includes(normalizeNumber(s.oemNumber))) return 'exact';
      if (s.partTypeId !== article.partTypeId) return null;
      if (article.axle && s.axle && article.axle !== s.axle) return null;
      if (article.side && s.side && article.side !== s.side) return 'mirror';
      return 'exact';
    };

    res.json({
      modelKnown: !!modelId,
      diagrams: ds
        .map((d) => {
        const hs = spots.filter((s) => s.diagramId === d.id).map((s) => ({ ...s, match: matchKind(s) }));
        // Якщо точного збігу немає, підсвічуємо дзеркальну позначку (права ↔ ліва)
        const hasExact = hs.some((h) => h.match === 'exact');
        return {
          ...d,
          mirrored: !hasExact && hs.some((h) => h.match === 'mirror'),
          hotspots: hs.map(({ match, ...h }) => ({ ...h, highlight: match === 'exact' || (!hasExact && match === 'mirror') })),
        };
      })
        // Наприклад, задній амортизатор на схемі передньої підвіски — такої схеми не показуємо
        .filter((d) => d.hotspots.some((h) => h.highlight)),
    });
  });

  return r;
}

/** Адмінка: завантаження схем і розстановка позначок */
export function diagramAdminRoutes(db: Db): Router {
  const r = Router();

  r.get('/diagrams', async (_req, res) => {
    const rows = await db
      .select({
        id: diagrams.id,
        title: diagrams.title,
        imageUrl: diagrams.imageUrl,
        source: diagrams.source,
        isDemo: diagrams.isDemo,
        modelId: diagrams.modelId,
        modelLabel,
        hotspotCount: sql<number>`(select count(*)::int from diagram_hotspots h where h.diagram_id = "diagrams"."id")`,
      })
      .from(diagrams)
      .orderBy(desc(diagrams.createdAt));
    res.json(rows);
  });

  r.get('/diagrams/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const [d] = await db.select({ diagram: diagrams, modelLabel }).from(diagrams).where(eq(diagrams.id, id));
    if (!d) throw new HttpError(404, 'Схему не знайдено');
    const hotspots = await db.select().from(diagramHotspots).where(eq(diagramHotspots.diagramId, id)).orderBy(asc(diagramHotspots.label));
    res.json({ ...d.diagram, modelLabel: d.modelLabel, hotspots });
  });

  r.post('/diagrams', upload.single('image'), async (req, res) => {
    const body = parse(
      z.object({
        title: z.string().trim().min(2, 'вкажіть назву схеми').max(200),
        /** Порожньо — загальна схема для всіх моделей */
        modelId: z.preprocess((v) => (v === '' || v === undefined || v === 'null' ? null : v), z.coerce.number().int().positive().nullable()),
        source: z.string().trim().max(200).optional(),
      }),
      req.body,
    );
    const file = req.file;
    if (!file) throw new HttpError(400, 'Додайте зображення схеми');
    const ext = IMAGE_EXT[file.mimetype];
    if (!ext) throw new HttpError(400, 'Підтримуються PNG, JPEG, WebP');
    mkdirSync(diagramsDir(), { recursive: true });
    const name = `${randomBytes(8).toString('hex')}.${ext}`;
    writeFileSync(path.join(diagramsDir(), name), file.buffer);
    const [d] = await db
      .insert(diagrams)
      .values({ title: body.title, modelId: body.modelId, source: body.source, imageUrl: `/uploads/diagrams/${name}` })
      .returning();
    res.status(201).json(d);
  });

  r.put('/diagrams/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const body = parse(
      z.object({
        title: z.string().trim().min(2).max(200),
        modelId: z.number().int().positive().nullable(),
        source: z.string().trim().max(200).nullable().optional(),
      }),
      req.body,
    );
    const [d] = await db.update(diagrams).set(body).where(eq(diagrams.id, id)).returning();
    if (!d) throw new HttpError(404, 'Схему не знайдено');
    res.json(d);
  });

  /** Зберегти всі позначки схеми разом (редактор надсилає повний список) */
  r.put('/diagrams/:id/hotspots', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { hotspots } = parse(
      z.object({
        hotspots: z
          .array(
            z.object({
              label: z.string().trim().min(1).max(20),
              x: z.number().min(0).max(100),
              y: z.number().min(0).max(100),
              labelX: z.number().min(0).max(100).nullable().optional(),
              labelY: z.number().min(0).max(100).nullable().optional(),
              partTypeId: z.number().int().positive().nullable(),
              oemNumber: z.string().trim().max(40).nullable().optional(),
              side: z.enum(['left', 'right']).nullable().optional(),
              axle: z.enum(['front', 'rear']).nullable().optional(),
            }),
          )
          .max(300),
      }),
      req.body,
    );
    const [d] = await db.select({ id: diagrams.id }).from(diagrams).where(eq(diagrams.id, id));
    if (!d) throw new HttpError(404, 'Схему не знайдено');
    await db.transaction(async (tx) => {
      await tx.delete(diagramHotspots).where(eq(diagramHotspots.diagramId, id));
      if (hotspots.length) await tx.insert(diagramHotspots).values(hotspots.map((h) => ({ ...h, diagramId: id })));
    });
    res.json({ ok: true, count: hotspots.length });
  });

  r.delete('/diagrams/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const [d] = await db.delete(diagrams).where(eq(diagrams.id, id)).returning();
    if (!d) throw new HttpError(404, 'Схему не знайдено');
    if (d.imageUrl.startsWith('/uploads/diagrams/')) {
      try {
        unlinkSync(path.join(diagramsDir(), path.basename(d.imageUrl)));
      } catch {
        /* файлу вже немає */
      }
    }
    res.json({ ok: true });
  });

  return r;
}
