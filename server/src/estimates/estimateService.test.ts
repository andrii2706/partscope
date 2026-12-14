/**
 * Кошториси: справжній drizzle над фейком-записувачем. Перевіряємо, що кожен запит обмежений кабінетом,
 * що чужі авто/клієнти/записи не прив'язати і що закритий кошторис не змінюється.
 */
import { describe, expect, it } from 'vitest';
import { queryTexts, recordingDb, type Query, type Responder } from '../../test/recordingDb.js';
import type { EstimateStage } from '../db/schema.js';
import { EstimateRuleError } from './rules.js';
import {
  changeStage,
  createEstimate,
  EstimateReferenceError,
  estimatesOfClient,
  findOwnedEstimate,
  listEstimates,
  orderFromSuppliers,
  publicEstimate,
  updateEstimate,
  type EstimateRow,
} from './estimateService.js';

const STATION = 10;
const now = new Date('2026-12-01T10:00:00Z');

const estimate = (overrides: Partial<EstimateRow> = {}): EstimateRow => ({
  id: 5,
  stationId: STATION,
  carId: null,
  clientId: null,
  bookingId: null,
  title: 'ТО',
  stage: 'draft',
  markupPct: 10,
  publicToken: 'tok_abcdefghijklmnopqrstu',
  notes: null,
  createdAt: now,
  updatedAt: now,
  ...overrides,
});
const row = (e: EstimateRow) => Object.values(e);

const writes = (log: Query[]) => log.filter((q) => /^(insert|update|delete)/i.test(q.text.trim()));
const startsWith =
  (prefix: string): Responder =>
  (q) =>
    q.text.startsWith(prefix) ? [[1]] : [];

describe('findOwnedEstimate', () => {
  it('шукає лише серед кошторисів свого кабінету', async () => {
    const { db, log } = recordingDb(() => []);
    expect(await findOwnedEstimate(db, STATION, 5)).toBeNull();
    expect(log[0]!.text).toContain('"estimates"."station_id" = $');
    expect(log[0]!.values).toEqual([5, STATION]);
  });
});

describe('listEstimates', () => {
  it('лише свій кабінет; етап і пошук — додаткові умови', async () => {
    const { db, log } = recordingDb(() => []);
    expect(await listEstimates(db, STATION, { stage: 'agreed', q: 'гольф' })).toEqual([]);
    const text = log[0]!.text;
    expect(text).toContain('"estimates"."station_id" = $1');
    expect(text).toContain('"estimates"."stage" = $');
    expect(log[0]!.values).toEqual(expect.arrayContaining([STATION, 'agreed', '%гольф%']));
  });
});

describe('createEstimate', () => {
  it('чуже чи відсутнє авто — помилка посилання, нічого не записано', async () => {
    const { db, log } = recordingDb(() => []);
    await expect(createEstimate(db, STATION, { carId: 3 })).rejects.toThrow(EstimateReferenceError);
    expect(writes(log)).toEqual([]);
    expect(log[0]!.text).toContain('"cars"."station_id" = $');
  });

  it.each([
    ['clientId', '"clients"."station_id" = $'],
    ['bookingId', '"bookings"."station_id" = $'],
  ])('чужий %s — помилка посилання', async (field, condition) => {
    const { db, log } = recordingDb(() => []);
    await expect(createEstimate(db, STATION, { [field]: 4 })).rejects.toThrow(EstimateReferenceError);
    expect(log[0]!.text).toContain(condition);
  });

  it('клієнта й назву бере з авто; посилання для клієнта — випадковий токен', async () => {
    const { db, log } = recordingDb((q) => {
      if (q.text.includes('from "cars"')) return [[3, 'Golf 7 1.6 TDI', 8]];
      if (q.text.startsWith('insert')) return [row(estimate({ carId: 3, clientId: 8, title: 'Golf 7 1.6 TDI' }))];
      return [];
    });
    await createEstimate(db, STATION, { carId: 3 });
    const insert = writes(log)[0]!;
    expect(insert.values).toEqual(expect.arrayContaining([STATION, 3, 8, 'Golf 7 1.6 TDI']));
    const token = insert.values.find((v) => typeof v === 'string' && /^[A-Za-z0-9_-]{24}$/.test(v));
    expect(token).toBeDefined();
  });

  it('без авто — назва за замовчуванням', async () => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('insert') ? [row(estimate())] : []));
    await createEstimate(db, STATION, {});
    expect(writes(log)[0]!.values).toContain('Кошторис');
  });
});

describe('updateEstimate', () => {
  it('закритий кошторис не змінюється', async () => {
    const { db, log } = recordingDb(() => []);
    await expect(updateEstimate(db, estimate({ stage: 'done' }), { markupPct: 5 })).rejects.toThrow(EstimateRuleError);
    expect(writes(log)).toEqual([]);
  });

  it('оновлення обмежене кабінетом', async () => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('update') ? [row(estimate({ markupPct: 5 }))] : []));
    await updateEstimate(db, estimate(), { markupPct: 5 });
    expect(writes(log)[0]!.text).toContain('"station_id" = $');
  });
});

describe('changeStage', () => {
  it('недозволений перехід — помилка правила', async () => {
    const { db, log } = recordingDb(() => []);
    await expect(changeStage(db, estimate(), 'done')).rejects.toThrow(EstimateRuleError);
    expect(writes(log)).toEqual([]);
  });

  it('дозволений — записує новий етап', async () => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('update') ? [row(estimate({ stage: 'agreed' }))] : []));
    expect((await changeStage(db, estimate(), 'agreed')).stage).toBe('agreed');
    expect(writes(log)[0]!.values).toContain('agreed');
  });
});

describe('orderFromSuppliers', () => {
  const partRows = [
    [1, 3, 'MANN', 'W 712/95', 'Фільтр масляний', '1', '320', 2, 'Автодеталь', null, 'custom', 'feed', 10, 'sto'],
    [2, null, null, null, 'Свічки', '4', '150', null, null, null, null, null, null, null],
  ];
  const respond =
    (stage: EstimateStage): Responder =>
    (q) => {
      if (q.text.includes('from "estimate_lines"')) return partRows;
      if (q.text.startsWith('update')) return [row(estimate({ stage }))];
      return [];
    };

  it.each<EstimateStage>(['in_progress', 'done', 'cancelled'])('з етапу %s замовляти не можна', async (stage) => {
    const { db } = recordingDb(respond(stage));
    await expect(orderFromSuppliers(db, estimate({ stage }))).rejects.toThrow(EstimateRuleError);
  });

  it('ставить етап «Замовлення деталей» і групує деталі за постачальниками', async () => {
    const { db, log } = recordingDb(respond('ordering'));
    const result = await orderFromSuppliers(db, estimate({ stage: 'agreed' }));
    expect(result.estimate.stage).toBe('ordering');
    expect(result.suppliers.map((s) => s.supplier?.name ?? null)).toEqual(['Автодеталь', null]);
    expect(result.suppliers[0]).toMatchObject({ totalUah: 320, supplier: { id: 2, inApp: false } });
    expect(writes(log)[0]!.values).toContain('ordering');
    expect(queryTexts(log).find((t) => t.includes('from "estimate_lines"'))).toContain(`"estimate_lines"."kind" = $`);
  });

  it('уже на етапі замовлення — повторно етап не пише', async () => {
    const { db, log } = recordingDb(respond('ordering'));
    await orderFromSuppliers(db, estimate({ stage: 'ordering' }));
    expect(writes(log)).toEqual([]);
  });

  it('склад постачальника PartScope — можна буде замовити в застосунку', async () => {
    const warehouseRow = [1, 3, 'MANN', 'W 712/95', 'Фільтр', '1', '320', 2, 'Склад', null, 'custom', 'stock', 44, 'shop'];
    const { db } = recordingDb((q) => (q.text.includes('from "estimate_lines"') ? [warehouseRow] : [row(estimate({ stage: 'ordering' }))]));
    const result = await orderFromSuppliers(db, estimate({ stage: 'ordering' }));
    expect(result.suppliers[0]!.supplier?.inApp).toBe(true);
  });
});

describe('publicEstimate', () => {
  it('невідомий токен — null', async () => {
    const { db } = recordingDb(() => []);
    expect(await publicEstimate(db, 'tok_abcdefghijklmnopqrstu')).toBeNull();
  });

  it('клієнт бачить ціни з націнкою, без закупівлі й постачальника', async () => {
    const { db } = recordingDb((q) => {
      if (q.text.includes('from "estimates"')) return [[...row(estimate()), 'Гараж', 'Київ', 'вул. Шевченка 1', '+380441234567', 'sto']];
      if (q.text.includes('from "estimate_lines"')) return [[1, 'part', 3, 2, 'Автодеталь', 'MANN', 'W 712/95', 'Фільтр', '1', '300', 1]];
      return [];
    });
    const view = await publicEstimate(db, 'tok_abcdefghijklmnopqrstu');
    expect(view?.station).toEqual({ name: 'Гараж', city: 'Київ', address: 'вул. Шевченка 1', phone: '+380441234567' });
    expect(view?.lines).toEqual([{ kind: 'part', name: 'Фільтр', brand: 'MANN', number: 'W 712/95', qty: 1, unitPriceUah: 330, totalUah: 330 }]);
    expect(view?.totals).toEqual({ partsUah: 330, labourUah: 0, totalUah: 330 });
    expect(JSON.stringify(view)).not.toMatch(/Автодеталь|markupPct|publicToken/);
  });
});

describe('estimatesOfClient', () => {
  it('кошториси клієнта лише свого кабінету', async () => {
    const { db, log } = recordingDb(startsWith('never'));
    expect(await estimatesOfClient(db, STATION, 8)).toEqual([]);
    expect(log[0]!.text).toContain('"estimates"."station_id" = $');
    expect(log[0]!.values).toEqual(expect.arrayContaining([STATION, 8]));
  });
});
