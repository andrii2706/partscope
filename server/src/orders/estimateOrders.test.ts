import { describe, expect, it } from 'vitest';
import { queryTexts, recordingDb, type Query, type Responder } from '../../test/recordingDb.js';
import type { EstimateRow } from '../estimates/estimateService.js';
import type { SupplierOrder } from '../estimates/rules.js';
import { estimateSupplierOrders, placeEstimateOrders, planEstimateOrders } from './estimateOrders.js';

const STO = 30;
const SUPPLIER_STATION = 20;
const WAREHOUSE = 99;
const CATALOG_SUPPLIER = 1;

const partLine = (o: Partial<SupplierOrder['lines'][number]> = {}): SupplierOrder['lines'][number] => ({
  lineId: 1,
  articleId: 9,
  brand: 'BOSCH',
  number: '0986494100',
  name: 'Колодки гальмівні BOSCH 0986494100',
  qty: 2,
  unitPriceUah: 210,
  ...o,
});

const warehouseGroup = (lines = [partLine()]): SupplierOrder => ({
  supplier: { id: WAREHOUSE, name: 'Деталь', phone: null, inApp: true },
  lines,
  totalUah: 0,
});
const catalogGroup: SupplierOrder = {
  supplier: { id: CATALOG_SUPPLIER, name: 'Exist', phone: null, inApp: false },
  lines: [partLine({ lineId: 2 })],
  totalUah: 0,
};
const noSupplierGroup: SupplierOrder = { supplier: null, lines: [partLine({ lineId: 3 })], totalUah: 0 };

const warehouses = new Map([[WAREHOUSE, SUPPLIER_STATION]]);

describe('які замовлення створити з кошторису', () => {
  it('лише постачальникам PartScope — по одному на постачальника', () => {
    const drafts = planEstimateOrders([warehouseGroup(), catalogGroup, noSupplierGroup], warehouses, new Set());
    expect(drafts.map((d) => d.supplierStationId)).toEqual([SUPPLIER_STATION]);
  });

  it('уже замовлене в цього постачальника — вдруге не замовляємо', () => {
    expect(planEstimateOrders([warehouseGroup()], warehouses, new Set([SUPPLIER_STATION]))).toEqual([]);
  });

  it('рядки без деталі каталогу пропускаємо', () => {
    const [draft] = planEstimateOrders([warehouseGroup([partLine(), partLine({ lineId: 4, articleId: null })])], warehouses, new Set());
    expect(draft!.lines).toHaveLength(1);
  });

  it('лише рядки без деталі — замовлення не створюємо', () => {
    expect(planEstimateOrders([warehouseGroup([partLine({ articleId: null })])], warehouses, new Set())).toEqual([]);
  });

  it('дробову кількість округлюємо вгору до цілих штук', () => {
    const [draft] = planEstimateOrders([warehouseGroup([partLine({ qty: 1.5 })])], warehouses, new Set());
    expect(draft!.lines[0]!.qty).toBe(2);
  });

  it('склад, якого вже немає серед постачальників, — пропускаємо', () => {
    expect(planEstimateOrders([warehouseGroup()], new Map(), new Set())).toEqual([]);
  });
});

const now = new Date();
const estimate = (o: Partial<EstimateRow> = {}): EstimateRow => ({
  id: 15,
  stationId: STO,
  carId: null,
  clientId: null,
  bookingId: null,
  title: 'ТО Golf',
  stage: 'ordering',
  markupPct: 0,
  publicToken: 'x'.repeat(24),
  notes: null,
  createdAt: now,
  updatedAt: now,
  ...o,
});

interface Fixture {
  ordered?: number[];
  stock?: unknown[][];
  discountPct?: number;
}

function placementDb(f: Fixture = {}) {
  const respond: Responder = ({ text }) => {
    if (text.startsWith('select') && text.includes('from "suppliers"') && !text.includes('supplier_orders')) return [[WAREHOUSE, SUPPLIER_STATION]];
    if (text.startsWith('select "supplier_station_id" from "supplier_orders"')) return (f.ordered ?? []).map((id) => [id]);
    if (text.startsWith('select') && text.includes('from "stations"') && !text.includes('supplier_orders'))
      return [[STO, 'Гараж', '+380671234567', 'Київ']];
    if (text.includes('from "clients"') && text.includes('"linked_station_id" = $')) return [[3, f.discountPct ?? 0]];
    if (text.startsWith('select') && text.includes('from "stock_items"')) return f.stock ?? [[5, 9, '200.00']];
    if (text.startsWith('insert into "supplier_orders"')) return [[40, SUPPLIER_STATION, 3, STO, 15, null, 'new', null, now, now]];
    if (text.startsWith('select "status" from "supplier_orders"')) return [['new']];
    return [];
  };
  return recordingDb(respond);
}

const insertOf = (log: Query[], table: string) => log.find((q) => q.text.startsWith(`insert into "${table}"`));

describe('замовлення з кошторису в базі', () => {
  it('замовлення постачальнику від кабінету СТО з посиланням на кошторис', async () => {
    const { db, log } = placementDb();
    await placeEstimateOrders(db, estimate(), [warehouseGroup()]);
    expect(insertOf(log, 'supplier_orders')!.values).toEqual(expect.arrayContaining([SUPPLIER_STATION, 3, STO, 15]));
  });

  it('усе — між begin і commit', async () => {
    const { db, log } = placementDb();
    await placeEstimateOrders(db, estimate(), [warehouseGroup()]);
    const t = queryTexts(log);
    const inside = t.slice(t.indexOf('begin') + 1, t.indexOf('commit'));
    expect(['insert into "supplier_orders"', 'insert into "supplier_order_lines"'].every((s) => inside.some((q) => q.startsWith(s)))).toBe(true);
  });

  it('ціна рядка — ціна складу постачальника зі знижкою СТО', async () => {
    const { db, log } = placementDb({ discountPct: 5 });
    await placeEstimateOrders(db, estimate(), [warehouseGroup()]);
    expect(insertOf(log, 'supplier_order_lines')!.values).toEqual(expect.arrayContaining([40, 5, 9, 2, '190']));
  });

  it('деталі вже немає на складі — рядок без позиції складу з ціною з кошторису', async () => {
    const { db, log } = placementDb({ stock: [] });
    await placeEstimateOrders(db, estimate(), [warehouseGroup()]);
    expect(insertOf(log, 'supplier_order_lines')!.values).toEqual(expect.arrayContaining([null, 9, '210']));
  });

  it('склад постачальника шукаємо за деталями лише в його кабінеті', async () => {
    const { db, log } = placementDb();
    await placeEstimateOrders(db, estimate(), [warehouseGroup()]);
    expect(log.find((q) => q.text.includes('from "stock_items"'))!.values).toEqual(expect.arrayContaining([SUPPLIER_STATION, 9]));
  });

  it('склади — лише склади постачальників PartScope', async () => {
    const { db, log } = placementDb();
    await placeEstimateOrders(db, estimate(), [warehouseGroup()]);
    const lookup = log.find((q) => q.text.includes('from "suppliers"'))!;
    expect(lookup.values).toEqual(expect.arrayContaining(['stock', WAREHOUSE]));
  });

  it('кошторис блокується до перевірки, що вже замовлено (подвійне натискання не дублює)', async () => {
    const { db, log } = placementDb();
    await placeEstimateOrders(db, estimate(), [warehouseGroup()]);
    const t = queryTexts(log);
    const lock = t.findIndex((q) => q.includes('from "estimates"') && q.endsWith('for update'));
    const orderedLookup = t.findIndex((q) => q.startsWith('select "supplier_station_id" from "supplier_orders"'));
    expect([lock > t.indexOf('begin'), lock < orderedLookup]).toEqual([true, true]);
  });
  it('постачальнику вже замовлено — нового замовлення немає', async () => {
    const { db, log } = placementDb({ ordered: [SUPPLIER_STATION] });
    await placeEstimateOrders(db, estimate(), [warehouseGroup()]);
    expect(insertOf(log, 'supplier_orders')).toBeUndefined();
  });

  it('уже замовлене шукаємо серед незакритих замовлень цього кошторису від цього СТО', async () => {
    const { db, log } = placementDb();
    await placeEstimateOrders(db, estimate(), [warehouseGroup()]);
    const lookup = log.find((q) => q.text.startsWith('select "supplier_station_id" from "supplier_orders"'))!;
    expect(lookup.values).toEqual([15, STO, 'cancelled']);
  });

  it('лише сторонні постачальники — жодних записів', async () => {
    const { db, log } = placementDb();
    await placeEstimateOrders(db, estimate(), [catalogGroup, noSupplierGroup]);
    expect(queryTexts(log).filter((t) => /^(insert|update)/.test(t))).toEqual([]);
  });

  it('кошторис із записом — деталі запису «замовлено»', async () => {
    const { db, log } = placementDb();
    await placeEstimateOrders(db, estimate({ bookingId: 44 }), [warehouseGroup()]);
    expect(log.find((q) => q.text.startsWith('update "bookings"'))!.values).toEqual(['ordered', 44, STO]);
  });

  it('кошторис без запису — записів не чіпаємо', async () => {
    const { db, log } = placementDb();
    await placeEstimateOrders(db, estimate(), [warehouseGroup()]);
    expect(log.find((q) => q.text.startsWith('update "bookings"'))).toBeUndefined();
  });
});

describe('замовлення кошторису для СТО', () => {
  it('лише замовлення цього кошторису від цього СТО', async () => {
    const { db, log } = recordingDb(() => []);
    await estimateSupplierOrders(db, estimate());
    expect(log[0]!.values).toEqual(expect.arrayContaining([15, STO]));
  });

  it('сума й кількість рядків — числами', async () => {
    const { db } = recordingDb(() => [[40, 'confirmed', SUPPLIER_STATION, 'Деталь', WAREHOUSE, now, now, '2', '380.00']]);
    expect((await estimateSupplierOrders(db, estimate()))[0]).toMatchObject({ id: 40, supplierId: WAREHOUSE, lineCount: 2, totalUah: 380 });
  });
});
