import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  DB_REACHED,
  personalUser,
  startServer,
  stoOwner,
  stoStaff,
  supplierOwner,
  supplierStaff,
  unreachableDb,
  type TestServer,
} from '../../test/httpHarness.js';
import { recordingDb, type Responder } from '../../test/recordingDb.js';
import type { Db } from '../db/client.js';
import type { SupplierOrderStatus } from '../db/schema.js';
import type { Notifier } from '../notify/notifier.js';
import { orderRoutes } from './orderRoutes.js';

const ORDERS = '/api/station/orders';
const ONE = `${ORDERS}/7`;
const LINE = `${ONE}/lines/3`;
const lineBody = { stockItemId: 5, qty: 2 };

const ROUTES: Array<[method: string, path: string, body?: unknown]> = [
  ['GET', ORDERS],
  ['GET', `${ORDERS}?status=confirmed&q=Гараж`],
  ['POST', ORDERS, { comment: 'Подзвонив' }],
  ['GET', ONE],
  ['PUT', ONE, { comment: 'Забере ввечері' }],
  ['PUT', `${ONE}/status`, { status: 'confirmed' }],
  ['POST', `${ONE}/lines`, lineBody],
  ['POST', `${ONE}/lines/scan`, { code: '4006381333931' }],
  ['PUT', LINE, { qty: 1, priceUah: 199.5 }],
  ['DELETE', LINE],
  ['GET', `${ONE}/delivery-note`],
];

async function serverWith(db: Db): Promise<TestServer> {
  return startServer((app) => app.use(ORDERS, orderRoutes(db)));
}

describe('замовлення: доступ лише постачальнику', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await serverWith(unreachableDb);
  });
  afterAll(() => server.close());

  it.each(ROUTES)('без входу — 401: %s %s', async (method, path, body) => {
    expect((await server.request(path, { method, body })).status).toBe(401);
  });

  it.each(ROUTES)('особистому кабінету — 403: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: personalUser, method, body })).status).toBe(403);
  });

  it.each(ROUTES)('власнику СТО — 403: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: stoOwner, method, body })).status).toBe(403);
  });

  it.each(ROUTES)('співробітнику СТО — 403: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: stoStaff, method, body })).status).toBe(403);
  });

  it('СТО пояснюємо, що це розділ постачальника', async () => {
    const res = await server.request(ORDERS, { as: stoOwner });
    expect((await res.json()).error).toMatch(/постачальника/);
  });

  it.each(ROUTES)('власник-постачальник: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: supplierOwner, method, body })).status).toBe(DB_REACHED);
  });

  it.each(ROUTES)('співробітник постачальника: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: supplierStaff, method, body })).status).toBe(DB_REACHED);
  });
});

describe('замовлення: чуже чи відсутнє — 404', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  const BY_ID = ROUTES.filter(([, path]) => path.startsWith(ONE));

  it.each(BY_ID)('%s %s', async (method, path, body) => {
    server = await serverWith(recordingDb(() => []).db);
    expect((await server.request(path, { as: supplierOwner, method, body })).status).toBe(404);
  });

  it('нове замовлення з чужим клієнтом — 404', async () => {
    server = await serverWith(recordingDb(() => []).db);
    expect((await server.request(ORDERS, { as: supplierOwner, method: 'POST', body: { clientId: 99 } })).status).toBe(404);
  });

  it('нове замовлення з чужою позицією складу — 404', async () => {
    server = await serverWith(recordingDb(() => []).db);
    expect((await server.request(ORDERS, { as: supplierOwner, method: 'POST', body: { lines: [lineBody] } })).status).toBe(404);
  });

  it('рядок із чужою позицією складу — 404', async () => {
    server = await serverWith(orderDb('new'));
    expect((await server.request(`${ONE}/lines`, { as: supplierOwner, method: 'POST', body: lineBody })).status).toBe(404);
  });

  it('рядок іншого замовлення — 404', async () => {
    server = await serverWith(orderDb('new'));
    expect((await server.request(LINE, { as: supplierOwner, method: 'DELETE' })).status).toBe(404);
  });

  it('замовлення шукаємо лише свого кабінету', async () => {
    const { db, log } = recordingDb(() => []);
    server = await serverWith(db);
    await server.request(ONE, { as: supplierOwner });
    expect(log[0]!.values).toEqual([7, supplierOwner.stationId]);
  });
});

/** Будь-який запит до замовлення бачить замовлення 7 у цьому статусі, решта — порожньо */
function orderDb(status: SupplierOrderStatus): Db {
  const now = new Date();
  const respond: Responder = ({ text }) =>
    text.startsWith('select') && text.includes('from "supplier_orders"')
      ? [[7, supplierOwner.stationId, null, null, null, null, status, null, now, now]]
      : [];
  return recordingDb(respond).db;
}

describe('замовлення: правила — 409', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  it('видане замовлення не скасувати', async () => {
    server = await serverWith(orderDb('handed_over'));
    const res = await server.request(`${ONE}/status`, { as: supplierOwner, method: 'PUT', body: { status: 'cancelled' } });
    expect([res.status, (await res.json()).error]).toEqual([409, 'Не можна змінити статус «Видано» → «Скасовано»']);
  });

  it('у підтверджене замовлення рядки не додаються', async () => {
    server = await serverWith(orderDb('confirmed'));
    expect((await server.request(`${ONE}/lines`, { as: supplierOwner, method: 'POST', body: lineBody })).status).toBe(409);
  });

  it('скасоване замовлення не друкуємо', async () => {
    server = await serverWith(orderDb('cancelled'));
    expect((await server.request(`${ONE}/delivery-note`, { as: supplierOwner })).status).toBe(409);
  });

  it('невідомий код у замовленні — 200 з found: false', async () => {
    server = await serverWith(orderDb('new'));
    const res = await server.request(`${ONE}/lines/scan`, { as: supplierOwner, method: 'POST', body: { code: '5901234123457' } });
    expect([res.status, await res.json()]).toEqual([200, { found: false, code: '5901234123457' }]);
  });
});

describe('замовлення: перевірка запитів — 400', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await serverWith(unreachableDb);
  });
  afterAll(() => server.close());

  it.each([
    ['невідомий статус у фільтрі', 'GET', `${ORDERS}?status=paid`, undefined],
    ['невідомий статус', 'PUT', `${ONE}/status`, { status: 'paid' }],
    ['нульова кількість', 'POST', `${ONE}/lines`, { ...lineBody, qty: 0 }],
    ['дробова кількість', 'POST', `${ONE}/lines`, { ...lineBody, qty: 1.5 }],
    ['від’ємна ціна', 'PUT', LINE, { qty: 1, priceUah: -1 }],
    ['ціна з трьома знаками', 'PUT', LINE, { qty: 1, priceUah: 1.005 }],
    ['рядок без позиції складу', 'POST', `${ONE}/lines`, { qty: 1 }],
    ['порожній код скану', 'POST', `${ONE}/lines/scan`, { code: '  ' }],
    ['некоректний id клієнта', 'POST', ORDERS, { clientId: 'x' }],
    ['некоректний id замовлення', 'GET', `${ORDERS}/abc`, undefined],
  ])('%s', async (_name, method, path, body) => {
    expect((await server.request(path, { as: supplierOwner, method, body })).status).toBe(400);
  });
});

describe('замовлення: видача нижче мінімуму — сповіщення про залишки', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  const STATION = supplierOwner.stationId!;
  const now = new Date();
  const view = [5, 1, 'TRW', 'GDB1550', 'Колодки', 'Колодки гальмівні', 3, 0, 4, null, '100.00', null, now, []];

  /** Підтверджене замовлення на 2 шт; резерв уже зняли, тож видача опускає доступне 5 → 3 при мінімумі 4 */
  function handOverDb() {
    return recordingDb(({ text }) => {
      if (text.startsWith('select') && text.includes('from "supplier_orders"') && text.endsWith('for update'))
        return [[7, STATION, null, null, null, null, 'confirmed', null, now, now]];
      if (text.startsWith('update "supplier_orders"')) return [[7, STATION, null, null, null, null, 'handed_over', null, now, now]];
      if (text.startsWith('select') && text.includes('from "supplier_order_lines"') && !text.includes('left join'))
        return [[1, 7, 5, 1, 'TRW', 'GDB1550', 'Колодки', 2, '100.00']];
      if (text.includes('inner join "articles"')) return [view];
      if (text.startsWith('select') && text.includes('from "stock_items"')) return [[5, STATION, 1, 5, 0, null, '100.00', 4, null, now, now]];
      if (text.startsWith('update "stock_items"')) return [[5, STATION, 1, 3, 0, null, '100.00', 4, null, now, now]];
      if (text.startsWith('select "id" from "suppliers"')) return [[99]];
      return [];
    }).db;
  }

  it('сповіщення йде своєму кабінету', async () => {
    const calls: number[] = [];
    const notifier = { stockLow: async (stationId: number) => (calls.push(stationId), 1) } as unknown as Notifier;
    server = await startServer((app) => app.use(ORDERS, orderRoutes(handOverDb(), notifier)));
    const res = await server.request(`${ONE}/status`, { as: supplierOwner, method: 'PUT', body: { status: 'handed_over' } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect([res.status, calls]).toEqual([200, [STATION]]);
  });
});
