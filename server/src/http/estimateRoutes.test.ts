import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  dbSelecting,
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
import type { Db } from '../db/client.js';
import { recordingDb, type Responder } from '../../test/recordingDb.js';
import { estimateRoutes } from './estimateRoutes.js';

const ESTIMATES = '/api/station/estimates';
const ONE = `${ESTIMATES}/5`;
const LINE = `${ONE}/lines/7`;
const partLine = { kind: 'part', articleId: 3, supplierId: 2, name: 'Фільтр масляний MANN W 712/95', qty: 1, unitPriceUah: 320 };
const labourLine = { kind: 'labour', name: 'Заміна оливи', qty: 0.5, unitPriceUah: 800 };

const ROUTES: Array<[method: string, path: string, body?: unknown]> = [
  ['GET', ESTIMATES],
  ['GET', `${ESTIMATES}?stage=draft&q=Гольф`],
  ['POST', ESTIMATES, { title: 'ТО-60' }],
  ['GET', ONE],
  ['PUT', ONE, { markupPct: 10 }],
  ['DELETE', ONE],
  ['PUT', `${ONE}/stage`, { stage: 'agreed' }],
  ['POST', `${ONE}/lines`, partLine],
  ['PUT', LINE, labourLine],
  ['DELETE', LINE],
  ['POST', `${ONE}/from-kit`, {}],
  ['POST', `${ONE}/order`, {}],
  ['GET', `${ONE}/orders`],
];

async function serverWith(db: Db): Promise<TestServer> {
  return startServer((app) => app.use(ESTIMATES, estimateRoutes(db)));
}

describe('кошториси: доступ лише СТО', () => {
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

  it.each(ROUTES)('постачальнику — 403: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: supplierOwner, method, body })).status).toBe(403);
  });

  it('постачальнику пояснюємо, що це розділ СТО', async () => {
    const res = await server.request(ESTIMATES, { as: supplierStaff });
    expect((await res.json()).error).toMatch(/СТО/);
  });

  it.each(ROUTES)('власник СТО: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: stoOwner, method, body })).status).toBe(DB_REACHED);
  });

  it.each(ROUTES)('співробітник СТО: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: stoStaff, method, body })).status).toBe(DB_REACHED);
  });
});

describe('кошториси: чужий чи відсутній — 404', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  const BY_ID = ROUTES.filter(([, path]) => path.startsWith(ONE));

  it.each(BY_ID)('%s %s', async (method, path, body) => {
    server = await serverWith(dbSelecting([]));
    expect((await server.request(path, { as: stoOwner, method, body })).status).toBe(404);
  });
});

describe('кошториси: перевірка запитів', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await serverWith(unreachableDb);
  });
  afterAll(() => server.close());

  it.each([
    ['невідомий етап у фільтрі', 'GET', `${ESTIMATES}?stage=paid`, undefined],
    ['націнка понад 1000 %', 'POST', ESTIMATES, { markupPct: 1001 }],
    ['від’ємна націнка', 'PUT', ONE, { markupPct: -1 }],
    ['невідомий етап', 'PUT', `${ONE}/stage`, { stage: 'paid' }],
    ['рядок без назви', 'POST', `${ONE}/lines`, { ...labourLine, name: ' ' }],
    ['нульова кількість', 'POST', `${ONE}/lines`, { ...labourLine, qty: 0 }],
    ['від’ємна ціна', 'POST', `${ONE}/lines`, { ...labourLine, unitPriceUah: -5 }],
    ['кількість з трьома знаками', 'POST', `${ONE}/lines`, { ...labourLine, qty: 1.255 }],
    ['невідомий тип рядка', 'POST', `${ONE}/lines`, { ...labourLine, kind: 'fee' }],
    ['робота з деталлю каталогу', 'POST', `${ONE}/lines`, { ...labourLine, articleId: 3 }],
    ['некоректний id авто', 'POST', ESTIMATES, { carId: 'x' }],
  ])('%s — 400', async (_name, method, path, body) => {
    expect((await server.request(path, { as: stoOwner, method, body })).status).toBe(400);
  });
});

describe('кошториси: правила', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  const estimateRow = (stage: string, carId: number | null = null) => [
    5,
    10,
    carId,
    null,
    null,
    'ТО',
    stage,
    '0',
    'tok_abcdefghijklmnopqrstu',
    null,
    new Date(),
    new Date(),
  ];

  async function serverAnswering(respond: Responder) {
    server = await startServer((app) => app.use(ESTIMATES, estimateRoutes(recordingDb(respond).db)));
    return server;
  }

  it('недозволений перехід етапу — 409', async () => {
    const srv = await serverAnswering((q) => (q.text.includes('from "estimates"') ? [estimateRow('draft')] : []));
    const res = await srv.request(`${ONE}/stage`, { as: stoOwner, method: 'PUT', body: { stage: 'done' } });
    expect(res.status).toBe(409);
  });

  it('закритий кошторис — рядки не додаються, 409', async () => {
    const srv = await serverAnswering((q) => (q.text.includes('from "estimates"') ? [estimateRow('done')] : []));
    expect((await srv.request(`${ONE}/lines`, { as: stoOwner, method: 'POST', body: labourLine })).status).toBe(409);
  });

  it('комплект ТО без модифікації авто — 400 з підказкою', async () => {
    const srv = await serverAnswering((q) => (q.text.includes('from "estimates"') ? [estimateRow('draft')] : []));
    const res = await srv.request(`${ONE}/from-kit`, { as: stoOwner, method: 'POST', body: {} });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/модифікацію/);
  });

  it('постачальник, якого кабінет не бачить, — 404', async () => {
    const srv = await serverAnswering((q) => {
      if (q.text.includes('from "estimates"')) return [estimateRow('draft')];
      if (q.text.includes('from "articles"')) return [[3]];
      return [];
    });
    expect((await srv.request(`${ONE}/lines`, { as: stoOwner, method: 'POST', body: partLine })).status).toBe(404);
  });

  it('чуже авто в новому кошторисі — 404', async () => {
    const srv = await serverAnswering(() => []);
    expect((await srv.request(ESTIMATES, { as: stoOwner, method: 'POST', body: { carId: 3 } })).status).toBe(404);
  });
});

describe('кошториси: замовлення постачальникам PartScope', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  const WAREHOUSE = 99;
  const SUPPLIER_STATION = 20;
  const now = new Date();
  const agreed = [5, 10, null, null, null, 'ТО', 'agreed', '0', 'tok_abcdefghijklmnopqrstu', null, now, now];
  /** Рядок кошторису з деталлю зі складу постачальника PartScope */
  const warehouseLine = [
    1,
    9,
    'BOSCH',
    '0986494100',
    'Колодки',
    '2',
    '210.00',
    WAREHOUSE,
    'Деталь',
    null,
    'custom',
    'stock',
    SUPPLIER_STATION,
    'shop',
  ];

  const respond: Responder = ({ text }) => {
    if (text.includes('from "estimate_lines"')) return [warehouseLine];
    if (text.includes('from "estimates"') || text.startsWith('update "estimates"')) return [agreed];
    if (text.startsWith('select "id", "station_id" from "suppliers"')) return [[WAREHOUSE, SUPPLIER_STATION]];
    if (text.startsWith('select "id", "name", "phone", "city" from "stations"')) return [[10, 'Гараж', null, 'Київ']];
    if (text.startsWith('insert into "clients"')) return [[3, '0']];
    if (text.startsWith('insert into "supplier_orders"')) return [[40]];
    return [];
  };

  it('«Замовити в постачальників» створює вхідне замовлення постачальнику', async () => {
    const { db, log } = recordingDb(respond);
    server = await startServer((app) => app.use(ESTIMATES, estimateRoutes(db)));
    await server.request(`${ONE}/order`, { as: stoOwner, method: 'POST', body: {} });
    expect(log.find((q) => q.text.startsWith('insert into "supplier_orders"'))!.values).toEqual(expect.arrayContaining([SUPPLIER_STATION, 10, 5]));
  });

  it('відповідь містить список замовлень кошторису', async () => {
    server = await startServer((app) => app.use(ESTIMATES, estimateRoutes(recordingDb(respond).db)));
    const res = await server.request(`${ONE}/order`, { as: stoOwner, method: 'POST', body: {} });
    expect(await res.json()).toMatchObject({ suppliers: [{ supplier: { id: WAREHOUSE, inApp: true } }], placed: [] });
  });
});
