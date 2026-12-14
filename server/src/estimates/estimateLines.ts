/** Рядки кошторису: деталі (з каталогу, у видимого постачальника) і роботи */
import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { articles, estimateLines } from '../db/schema.js';
import { visibleSupplierIds } from '../suppliers/scope.js';
import { EstimateReferenceError, touchEstimate, type EstimateRow } from './estimateService.js';
import { assertEditable } from './rules.js';
import type { NewLine } from './view.js';

async function assertArticleExists(db: Db, articleId: number): Promise<void> {
  const [article] = await db.select({ id: articles.id }).from(articles).where(eq(articles.id, articleId));
  if (!article) throw new EstimateReferenceError('Деталь не знайдено в каталозі');
}

async function assertSupplierVisible(db: Db, stationId: number, supplierId: number): Promise<void> {
  if (!(await visibleSupplierIds(db, stationId)).includes(supplierId)) throw new EstimateReferenceError('Постачальника не знайдено');
}

async function assertReferences(db: Db, estimate: EstimateRow, line: NewLine): Promise<void> {
  if (line.articleId) await assertArticleExists(db, line.articleId);
  if (line.supplierId) await assertSupplierVisible(db, estimate.stationId, line.supplierId);
}

async function nextPosition(db: Db, estimateId: number): Promise<number> {
  const [row] = await db
    .select({ last: sql<number>`coalesce(max(${estimateLines.position}), 0)` })
    .from(estimateLines)
    .where(eq(estimateLines.estimateId, estimateId));
  return Number(row?.last ?? 0) + 1;
}

/** Рядки, які вже перевірено (напр. комплект ТО з каталогу), — одним запитом у кінець списку */
export async function addLines(db: Db, estimate: EstimateRow, lines: readonly NewLine[]): Promise<EstimateRow> {
  assertEditable(estimate.stage);
  if (!lines.length) return estimate;
  const first = await nextPosition(db, estimate.id);
  await db.insert(estimateLines).values(lines.map((line, i) => ({ ...line, estimateId: estimate.id, position: first + i })));
  return touchEstimate(db, estimate);
}

export async function addLine(db: Db, estimate: EstimateRow, line: NewLine): Promise<EstimateRow> {
  assertEditable(estimate.stage);
  await assertReferences(db, estimate, line);
  return addLines(db, estimate, [line]);
}

const ownLine = (estimateId: number, lineId: number) => and(eq(estimateLines.id, lineId), eq(estimateLines.estimateId, estimateId));

/** null — рядка в цьому кошторисі немає; інакше — кошторис з новим часом зміни */
export async function updateLine(db: Db, estimate: EstimateRow, lineId: number, line: NewLine): Promise<EstimateRow | null> {
  assertEditable(estimate.stage);
  await assertReferences(db, estimate, line);
  const updated = await db.update(estimateLines).set(line).where(ownLine(estimate.id, lineId)).returning({ id: estimateLines.id });
  if (!updated.length) return null;
  return touchEstimate(db, estimate);
}

export async function deleteLine(db: Db, estimate: EstimateRow, lineId: number): Promise<EstimateRow | null> {
  assertEditable(estimate.stage);
  const deleted = await db.delete(estimateLines).where(ownLine(estimate.id, lineId)).returning({ id: estimateLines.id });
  if (!deleted.length) return null;
  return touchEstimate(db, estimate);
}
