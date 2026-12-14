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
import { internalItemCode } from '../stock/itemCode.js';
import { stockRoutes } from './stockRoutes.js';

const STOCK = '/api/station/stock';

const validMovement = { kind: 'sale', qty: 1 };
const validItem = { priceUah: 100, minQty: 1, location: 'A-1', costUah: null };

const ROUTES: Array<[method: string, path: string, body?: unknown]> = [
  ['GET', STOCK],
  ['GET', `${STOCK}/low`],
  ['GET', `${STOCK}/export`],
  ['GET', `${STOCK}/articles?q=GDB1550`],
  ['POST', STOCK, { articleId: 1, ...validItem }],
  ['POST', `${STOCK}/scan`, { code: '4006381333931', mode: 'receipt' }],
  ['POST', `${STOCK}/import/resolve`, { items: [{ articleId: 1, priceUah: 100, quantity: 2 }] }],
  ['GET', `${STOCK}/5`],
  ['PUT', `${STOCK}/5`, validItem],
  ['DELETE', `${STOCK}/5`],
  ['GET', `${STOCK}/5/movements`],
  ['POST', `${STOCK}/5/movements`, validMovement],
  ['POST', `${STOCK}/5/barcodes`, { code: '4006381333931' }],
  ['DELETE', `${STOCK}/5/barcodes/9`],
];

describe('склад: лише кабінет постачальника', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startServer((app) => app.use(STOCK, stockRoutes(unreachableDb)));
  });
  afterAll(() => server.close());

  it.each(ROUTES)('СТО — 403: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: stoOwner, method, body })).status).toBe(403);
  });

  it.each(ROUTES)('працівнику СТО — 403: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: stoStaff, method, body })).status).toBe(403);
  });

  it.each(ROUTES)('особистому кабінету — 403: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: personalUser, method, body })).status).toBe(403);
  });

  it.each(ROUTES)('без входу — 401: %s %s', async (method, path, body) => {
    expect((await server.request(path, { method, body })).status).toBe(401);
  });

  it.each(ROUTES)('постачальник проходить до бази: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: supplierOwner, method, body })).status).toBe(DB_REACHED);
  });

  it('працівник постачальника теж веде склад', async () => {
    expect((await server.request(STOCK, { as: supplierStaff })).status).toBe(DB_REACHED);
  });

  it('СТО не бачить і інших написань шляху', async () => {
    expect((await server.request(`${STOCK.toUpperCase()}/5`, { as: stoOwner })).status).not.toBe(DB_REACHED);
  });
});

describe('склад: чужа чи відсутня позиція — 404', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  const ITEM_ROUTES = ROUTES.filter(([, path]) => /\/5(\/|$)/.test(path));

  it.each(ITEM_ROUTES)('%s %s', async (method, path, body) => {
    server = await startServer((app) => app.use(STOCK, stockRoutes(dbSelecting([]))));
    expect((await server.request(path, { as: supplierOwner, method, body })).status).toBe(404);
  });
});

describe('склад: перевірка запитів', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startServer((app) => app.use(STOCK, stockRoutes(unreachableDb)));
  });
  afterAll(() => server.close());

  it.each([
    ['невідомий вид руху', { kind: 'gift', qty: 1 }],
    ['дробова кількість', { kind: 'sale', qty: 1.5 }],
    ['без кількості', { kind: 'receipt' }],
  ])('рух: %s — 400', async (_name, body) => {
    expect((await server.request(`${STOCK}/5/movements`, { as: supplierOwner, method: 'POST', body })).status).toBe(400);
  });

  it('ціна має бути більшою за нуль', async () => {
    const res = await server.request(STOCK, { as: supplierOwner, method: 'POST', body: { articleId: 1, priceUah: 0 } });
    expect(res.status).toBe(400);
  });

  it('невідомий фільтр стану — 400', async () => {
    expect((await server.request(`${STOCK}?state=lost`, { as: supplierOwner })).status).toBe(400);
  });

  it('експорт лише в CSV чи XLSX', async () => {
    expect((await server.request(`${STOCK}/export?format=pdf`, { as: supplierOwner })).status).toBe(400);
  });

  it('пошук деталі для зіставлення — щонайменше 3 символи номера', async () => {
    expect((await server.request(`${STOCK}/articles?q=a`, { as: supplierOwner })).status).toBe(400);
  });

  it('імпорт без файлу — 400', async () => {
    expect((await server.request(`${STOCK}/import`, { as: supplierOwner, method: 'POST', body: {} })).status).toBe(400);
  });
});

describe('склад: правила руху товару — зрозумілі відповіді', () => {
  const item = { id: 5, stationId: 10, articleId: 1, qtyOnHand: 2, qtyReserved: 0, minQty: 0, priceUah: 100, costUah: null, location: null };

  /** База з однією позицією: і звичайний вибір, і вибір «для оновлення» в транзакції */
  function dbWithItem(): Db {
    const chain = { from: () => chain, where: () => Object.assign(Promise.resolve([item]), { for: async () => [item] }) };
    const db = { select: () => chain, transaction: async (fn: (tx: unknown) => unknown) => fn(db) };
    return db as unknown as Db;
  }

  let server: TestServer;
  beforeAll(async () => {
    server = await startServer((app) => app.use(STOCK, stockRoutes(dbWithItem())));
  });
  afterAll(() => server.close());

  it('продаж понад залишок — 400 з поясненням', async () => {
    const res = await server.request(`${STOCK}/5/movements`, { as: supplierOwner, method: 'POST', body: { kind: 'sale', qty: 3 } });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Недостатньо на складі: доступно 2 шт');
  });
});

describe('склад: сканування — перевірка запиту', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startServer((app) => app.use(STOCK, stockRoutes(unreachableDb)));
  });
  afterAll(() => server.close());

  const scan = (body: unknown) => server.request(`${STOCK}/scan`, { as: supplierOwner, method: 'POST', body });

  it.each([
    ['невідомий режим', { code: '4006381333931', mode: 'gift' }],
    ['порожній код', { code: '  ', mode: 'find' }],
    ['дробова кількість', { code: '4006381333931', mode: 'receipt', qty: 1.5 }],
    ['прихід нуля штук', { code: '4006381333931', mode: 'receipt', qty: 0 }],
    ['інвентаризація без кількості', { code: '4006381333931', mode: 'count' }],
  ])('%s — 400', async (_name, body) => {
    expect((await scan(body)).status).toBe(400);
  });

  it('інвентаризація без кількості — пояснення', async () => {
    expect((await (await scan({ code: '4006381333931', mode: 'count' })).json()).error).toBe('Для інвентаризації вкажіть фактичну кількість');
  });
});

describe('склад: сканування невідомого коду', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startServer((app) => app.use(STOCK, stockRoutes(dbSelecting([]))));
  });
  afterAll(() => server.close());

  const scan = (code: string) => server.request(`${STOCK}/scan`, { as: supplierOwner, method: 'POST', body: { code, mode: 'receipt' } });

  it('невідомий штрихкод — 200, а не помилка', async () => {
    expect((await scan('5901234123457')).status).toBe(200);
  });

  it('невідомий штрихкод — found: false з кодом', async () => {
    expect(await (await scan('5901234123457')).json()).toEqual({ found: false, code: '5901234123457' });
  });

  it('етикетка позиції чужого кабінету — теж «не знайдено»', async () => {
    expect((await (await scan(internalItemCode(5))).json()).found).toBe(false);
  });
});
