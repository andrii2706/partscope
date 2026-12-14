/**
 * QA-перевірки фази 7 (замовлення постачальнику): межі правил складу, кінцеві статуси,
 * доступ до чужих замовлень і кошторисів — без жодного запису в базу.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, stoOwner, supplierOwner, type TestServer } from '../../test/httpHarness.js';
import { queryTexts, recordingDb, type Query, type Responder } from '../../test/recordingDb.js';
import type { Db } from '../db/client.js';
import { SUPPLIER_ORDER_STATUSES, type SupplierOrderStatus } from '../db/schema.js';
import { estimateRoutes } from '../http/estimateRoutes.js';
import { orderRoutes } from '../http/orderRoutes.js';
import { canChangeStatus, OrderRuleError, planStockChanges, stockEffect, type StockLevelsRow } from './rules.js';

const ITEM: StockLevelsRow = { id: 5, qtyOnHand: 10, qtyReserved: 0, minQty: 0 };
const itemsOf = (item: StockLevelsRow) => new Map([[item.id, item]]);
const lineOf = (qty: number) => [{ stockItemId: ITEM.id, qty, label: 'BOSCH 0986494100' }];

describe('QA: кінцеві й заборонені статуси', () => {
  const FINAL: SupplierOrderStatus[] = ['handed_over', 'cancelled'];

  it.each(FINAL.flatMap((from) => SUPPLIER_ORDER_STATUSES.map((to) => [from, to] as const)))('%s → %s заборонено', (from, to) => {
    expect(canChangeStatus(from, to)).toBe(false);
  });

  it('нове не видається без підтвердження (резерву)', () => {
    expect(canChangeStatus('new', 'handed_over')).toBe(false);
  });

  it('зібране не повертається в «підтверджено» (повторний резерв)', () => {
    expect(canChangeStatus('picked', 'confirmed')).toBe(false);
  });

  it('скасування нового замовлення не знімає чужий резерв', () => {
    expect(stockEffect('new', 'cancelled')).toBeNull();
  });
});

describe('QA: резерв враховує інші замовлення', () => {
  it('товар, зарезервований іншим замовленням, недоступний', () => {
    const reservedByOthers = { ...ITEM, qtyOnHand: 5, qtyReserved: 4 };
    expect(() => planStockChanges('reserve', lineOf(2), itemsOf(reservedByOthers))).toThrow(OrderRuleError);
  });

  it('рівно залишок після чужого резерву — можна', () => {
    const reservedByOthers = { ...ITEM, qtyOnHand: 5, qtyReserved: 3 };
    expect(planStockChanges('reserve', lineOf(2), itemsOf(reservedByOthers)).changes[0]!.qtyReserved).toBe(5);
  });

  it('видача знімає лише свій резерв — резерв інших замовлень лишається', () => {
    const sharedReserve = { ...ITEM, qtyOnHand: 10, qtyReserved: 5 };
    expect(planStockChanges('handOver', lineOf(2), itemsOf(sharedReserve)).changes[0]).toMatchObject({ qtyOnHand: 8, qtyReserved: 3, saleQty: 2 });
  });

  it('скасування знімає лише свій резерв', () => {
    const sharedReserve = { ...ITEM, qtyReserved: 5 };
    expect(planStockChanges('release', lineOf(2), itemsOf(sharedReserve)).changes[0]!.qtyReserved).toBe(3);
  });
});

const writes = (log: Query[]) => queryTexts(log).filter((t) => /^(insert|update|delete)/.test(t));

describe('QA: чуже замовлення — 404 і жодного запису', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  const ACTIONS: Array<[method: string, path: string, body?: unknown]> = [
    ['PUT', '/api/station/orders/7/status', { status: 'confirmed' }],
    ['PUT', '/api/station/orders/7/status', { status: 'handed_over' }],
    ['PUT', '/api/station/orders/7/status', { status: 'cancelled' }],
    ['PUT', '/api/station/orders/7', { comment: 'чуже' }],
    ['POST', '/api/station/orders/7/lines', { stockItemId: 5, qty: 1 }],
    ['POST', '/api/station/orders/7/lines/scan', { code: '2900000000056' }],
    ['PUT', '/api/station/orders/7/lines/3', { qty: 1, priceUah: 1 }],
    ['DELETE', '/api/station/orders/7/lines/3'],
  ];

  it.each(ACTIONS)('%s %s', async (method, path, body) => {
    const { db, log } = recordingDb(() => []);
    server = await startServer((app) => app.use('/api/station/orders', orderRoutes(db)));
    const res = await server.request(path, { as: supplierOwner, method, body });
    expect([res.status, writes(log)]).toEqual([404, []]);
  });
});

/** Нове замовлення 7 свого кабінету; клієнтів і позицій складу інших кабінетів база не віддає */
function newOrderDb(status: SupplierOrderStatus = 'new'): { db: Db; log: Query[] } {
  const now = new Date();
  const respond: Responder = ({ text }) =>
    text.startsWith('select') && text.includes('from "supplier_orders"') ? [[7, supplierOwner.stationId, null, null, null, null, status, null, now, now]] : [];
  return recordingDb(respond);
}

describe('QA: посилання на чуже з власного замовлення', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  it('прив’язати клієнта іншого кабінету — 404', async () => {
    const { db } = newOrderDb();
    server = await startServer((app) => app.use('/api/station/orders', orderRoutes(db)));
    const res = await server.request('/api/station/orders/7', { as: supplierOwner, method: 'PUT', body: { clientId: 99 } });
    expect(res.status).toBe(404);
  });

  it('скан у підтверджене замовлення — 409 без пошуку коду', async () => {
    const { db, log } = newOrderDb('confirmed');
    server = await startServer((app) => app.use('/api/station/orders', orderRoutes(db)));
    const res = await server.request('/api/station/orders/7/lines/scan', { as: supplierOwner, method: 'POST', body: { code: '2900000000056' } });
    expect([res.status, log.some((q) => q.text.includes('stock_barcodes'))]).toEqual([409, false]);
  });
});

describe('QA: СТО не замовляє з чужого кошторису', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  it.each([
    ['POST', '/api/station/estimates/5/order'],
    ['GET', '/api/station/estimates/5/orders'],
  ])('%s %s — 404 і жодного замовлення', async (method, path) => {
    const { db, log } = recordingDb(() => []);
    server = await startServer((app) => app.use('/api/station/estimates', estimateRoutes(db)));
    const res = await server.request(path, { as: stoOwner, method, body: method === 'POST' ? {} : undefined });
    expect([res.status, writes(log)]).toEqual([404, []]);
  });
});
