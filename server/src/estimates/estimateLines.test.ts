/** Рядки кошторису: деталь — лише з каталогу, постачальник — лише видимий кабінету, закритий кошторис не змінюється */
import { describe, expect, it } from 'vitest';
import { recordingDb, type Query, type Responder } from '../../test/recordingDb.js';
import { addLine, addLines, deleteLine, updateLine } from './estimateLines.js';
import { EstimateReferenceError, type EstimateRow } from './estimateService.js';
import { EstimateRuleError } from './rules.js';
import type { NewLine } from './view.js';

const now = new Date();
const estimate = (overrides: Partial<EstimateRow> = {}): EstimateRow => ({
  id: 5,
  stationId: 10,
  carId: null,
  clientId: null,
  bookingId: null,
  title: 'ТО',
  stage: 'draft',
  markupPct: 0,
  publicToken: 'tok_abcdefghijklmnopqrstu',
  notes: null,
  createdAt: now,
  updatedAt: now,
  ...overrides,
});

const part: NewLine = { kind: 'part', articleId: 3, supplierId: 2, name: 'Фільтр', qty: 1, unitPriceUah: 320 };
const labour: NewLine = { kind: 'labour', articleId: null, supplierId: null, name: 'Заміна', qty: 0.5, unitPriceUah: 800 };

const writes = (log: Query[]) => log.filter((q) => /^(insert|update|delete)/i.test(q.text.trim()));
const lineInserts = (log: Query[]) => writes(log).filter((q) => q.text.includes('"estimate_lines"'));

/** Каталог знає деталь 3, кабінет бачить постачальника 2 (каталог платформи) */
const catalogWith: Responder = (q) => {
  if (q.text.includes('from "articles"')) return [[3]];
  if (q.text.includes('from "suppliers"')) return [[2, 'catalog', 'feed', null, null]];
  if (q.text.includes('max(')) return [[4]];
  if (q.text.startsWith('insert') || q.text.startsWith('update')) return [[1]];
  return [];
};

describe('addLine', () => {
  it('робота — без перевірок каталогу, у кінець списку', async () => {
    const { db, log } = recordingDb(catalogWith);
    await addLine(db, estimate(), labour);
    expect(log.some((q) => q.text.includes('from "articles"'))).toBe(false);
    expect(lineInserts(log)[0]!.values).toEqual(expect.arrayContaining([5, 'labour', 'Заміна', 5]));
  });

  it('деталь, якої немає в каталозі, — помилка посилання', async () => {
    const { db, log } = recordingDb((q) => (q.text.includes('from "articles"') ? [] : catalogWith(q)));
    await expect(addLine(db, estimate(), part)).rejects.toThrow(EstimateReferenceError);
    expect(lineInserts(log)).toEqual([]);
  });

  it('постачальник, якого кабінет не бачить, — помилка посилання', async () => {
    const { db, log } = recordingDb((q) => (q.text.includes('from "suppliers"') ? [] : catalogWith(q)));
    await expect(addLine(db, estimate(), part)).rejects.toThrow(EstimateReferenceError);
    expect(lineInserts(log)).toEqual([]);
  });

  it('деталь з каталогу й видимий постачальник — записано, кошторис оновлено', async () => {
    const { db, log } = recordingDb(catalogWith);
    await addLine(db, estimate(), part);
    expect(lineInserts(log)).toHaveLength(1);
    expect(writes(log).some((q) => q.text.startsWith('update "estimates"'))).toBe(true);
  });

  it.each(['done', 'cancelled'] as const)('кошторис %s — рядки не додаються', async (stage) => {
    const { db, log } = recordingDb(catalogWith);
    await expect(addLine(db, estimate({ stage }), labour)).rejects.toThrow(EstimateRuleError);
    expect(writes(log)).toEqual([]);
  });
});

describe('addLines', () => {
  it('порожньо — нічого не пише', async () => {
    const { db, log } = recordingDb(catalogWith);
    await addLines(db, estimate(), []);
    expect(writes(log)).toEqual([]);
  });

  it('усі рядки одним запитом, позиції підряд після наявних', async () => {
    const { db, log } = recordingDb(catalogWith);
    await addLines(db, estimate(), [part, { ...part, articleId: 4 }]);
    const insert = lineInserts(log)[0]!;
    expect(lineInserts(log)).toHaveLength(1);
    expect(insert.values.filter((v) => v === 5 || v === 6)).toEqual(expect.arrayContaining([5, 6]));
  });
});

describe('updateLine / deleteLine', () => {
  it('змінює лише рядок цього кошторису', async () => {
    const { db, log } = recordingDb(catalogWith);
    expect(await updateLine(db, estimate(), 7, labour)).not.toBeNull();
    const update = lineInserts(log)[0]!;
    expect(update.text).toContain('"estimate_lines"."estimate_id" = $');
    expect(update.values).toEqual(expect.arrayContaining([7, 5]));
  });

  it('чужий рядок — null (404)', async () => {
    const { db } = recordingDb((q) => (q.text.startsWith('update "estimate_lines"') ? [] : catalogWith(q)));
    expect(await updateLine(db, estimate(), 7, labour)).toBeNull();
  });

  it('видалення — лише рядок цього кошторису; чужий — null', async () => {
    const { db, log } = recordingDb(() => []);
    expect(await deleteLine(db, estimate(), 7)).toBeNull();
    expect(log[0]!.text).toContain('"estimate_lines"."estimate_id" = $');
  });

  it('закритий кошторис — видаляти рядки не можна', async () => {
    const { db } = recordingDb(() => []);
    await expect(deleteLine(db, estimate({ stage: 'done' }), 7)).rejects.toThrow(EstimateRuleError);
  });
});
