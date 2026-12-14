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
import { clientRoutes } from './clientRoutes.js';

const CLIENTS = '/api/station/clients';
const validClient = { name: 'Іван Петренко', phone: '067 123 45 67' };

const ROUTES: Array<[method: string, path: string, body?: unknown]> = [
  ['GET', CLIENTS],
  ['GET', `${CLIENTS}?q=Іван&tag=опт`],
  ['GET', `${CLIENTS}/tags`],
  ['POST', CLIENTS, validClient],
  ['GET', `${CLIENTS}/5`],
  ['GET', `${CLIENTS}/5?ordersPeriod=90`],
  ['GET', `${CLIENTS}/5?ordersPeriod=all`],
  ['PUT', `${CLIENTS}/5`, validClient],
  ['DELETE', `${CLIENTS}/5`],
];

const LINK = `${CLIENTS}/5/link`;

async function serverWith(db: Db): Promise<TestServer> {
  return startServer((app) => app.use(CLIENTS, clientRoutes(db)));
}

describe('клієнти: доступ', () => {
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

  it.each(ROUTES)('СТО веде своїх клієнтів: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: stoStaff, method, body })).status).toBe(DB_REACHED);
  });

  it.each(ROUTES)('постачальник веде своїх клієнтів: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: supplierStaff, method, body })).status).toBe(DB_REACHED);
  });

  it('імпорт без входу — 401', async () => {
    expect((await server.request(`${CLIENTS}/import`, { method: 'POST', body: {} })).status).toBe(401);
  });

  it('прив’язка до кабінету PartScope — лише постачальнику', async () => {
    expect((await server.request(LINK, { as: stoOwner, method: 'PUT', body: { stationId: 3 } })).status).toBe(403);
  });

  it('постачальник може прив’язати клієнта', async () => {
    expect((await server.request(LINK, { as: supplierOwner, method: 'PUT', body: { stationId: 3 } })).status).toBe(DB_REACHED);
  });
});

describe('клієнти: чужий чи відсутній клієнт — 404', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  const BY_ID: Array<[method: string, path: string, body?: unknown]> = [
    ...ROUTES.filter(([, path]) => path.endsWith('/5')),
    ['PUT', LINK, { stationId: 3 }],
  ];

  it.each(BY_ID)('%s %s', async (method, path, body) => {
    server = await serverWith(dbSelecting([]));
    expect((await server.request(path, { as: supplierOwner, method, body })).status).toBe(404);
  });

  it('СТО теж не бачить чужого клієнта', async () => {
    server = await serverWith(dbSelecting([]));
    expect((await server.request(`${CLIENTS}/5`, { as: stoOwner })).status).toBe(404);
  });
});

describe('клієнти: перевірка запитів', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await serverWith(unreachableDb);
  });
  afterAll(() => server.close());

  it.each([
    ['без імені', { phone: '0671234567' }],
    ['некоректний телефон', { name: 'Іван', phone: '12' }],
    ['некоректний email', { name: 'Іван', email: 'ivan' }],
    ['знижка понад 100 %', { name: 'Іван', discountPct: 101 }],
    ['від’ємна знижка', { name: 'Іван', discountPct: -1 }],
    ['невідомий тип клієнта', { name: 'Іван', kind: 'vip' }],
  ])('%s — 400', async (_name, body) => {
    expect((await server.request(CLIENTS, { as: supplierOwner, method: 'POST', body })).status).toBe(400);
  });

  it('повідомлення про телефон підказує формат', async () => {
    const res = await server.request(CLIENTS, { as: stoOwner, method: 'POST', body: { name: 'Іван', phone: '12' } });
    expect((await res.json()).error).toMatch(/\+380/);
  });

  it('імпорт без файлу — 400', async () => {
    expect((await server.request(`${CLIENTS}/import`, { as: supplierOwner, method: 'POST', body: {} })).status).toBe(400);
  });

  it('прив’язка: некоректний id кабінету — 400', async () => {
    expect((await server.request(LINK, { as: supplierOwner, method: 'PUT', body: { stationId: 'x' } })).status).toBe(400);
  });

  it('невідомий період суми замовлень — 400', async () => {
    expect((await server.request(`${CLIENTS}/5?ordersPeriod=7`, { as: supplierOwner })).status).toBe(400);
  });
});

describe('клієнти: той самий телефон удруге — 409', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await serverWith(dbSelecting([{ id: 3 }]));
  });
  afterAll(() => server.close());

  it('відповідає, хто вже має цей номер', async () => {
    const res = await server.request(CLIENTS, { as: stoOwner, method: 'POST', body: validClient });
    expect(res.status).toBe(409);
    expect((await res.json()).existingClientId).toBe(3);
  });
});
