import { afterEach, describe, expect, it } from 'vitest';
import {
  dbSelecting,
  DB_REACHED,
  personalUser,
  startServer,
  stoOwner,
  supplierOwner,
  unreachableDb,
  type TestServer,
} from '../../test/httpHarness.js';
import type { Db } from '../db/client.js';
import { MAX_USER_CARS, myCarsRoutes } from './myCarsRoutes.js';

const MY_CARS = '/api/me/cars';
const car = { modificationId: 12, title: 'Мій Golf', vin: 'wvwzzzauzfw123456' };

const ROUTES: Array<[method: string, path: string, body?: unknown]> = [
  ['GET', MY_CARS],
  ['POST', MY_CARS, car],
  ['PUT', `${MY_CARS}/5`, car],
  ['DELETE', `${MY_CARS}/5`],
];

let server: TestServer | null = null;
afterEach(() => server?.close());

async function serverWith(db: Db): Promise<TestServer> {
  server = await startServer((app) => app.use(MY_CARS, myCarsRoutes(db)));
  return server;
}

describe('мої авто: доступ', () => {
  it.each(ROUTES)('без входу — 401: %s %s', async (method, path, body) => {
    expect((await (await serverWith(unreachableDb)).request(path, { method, body })).status).toBe(401);
  });

  it.each(ROUTES)('СТО — 403: %s %s', async (method, path, body) => {
    expect((await (await serverWith(unreachableDb)).request(path, { as: stoOwner, method, body })).status).toBe(403);
  });

  it.each(ROUTES)('постачальнику — 403: %s %s', async (method, path, body) => {
    expect((await (await serverWith(unreachableDb)).request(path, { as: supplierOwner, method, body })).status).toBe(403);
  });

  it.each(ROUTES)('приватна особа проходить: %s %s', async (method, path, body) => {
    expect((await (await serverWith(unreachableDb)).request(path, { as: personalUser, method, body })).status).toBe(DB_REACHED);
  });
});

describe('мої авто: чуже чи відсутнє авто — 404', () => {
  it.each(ROUTES.filter(([, path]) => path.endsWith('/5')))('%s %s', async (method, path, body) => {
    expect((await (await serverWith(dbSelecting([]))).request(path, { as: personalUser, method, body })).status).toBe(404);
  });
});

describe('мої авто: перевірка запитів', () => {
  it.each([
    ['без модифікації', { title: 'Golf' }],
    ['некоректний VIN', { modificationId: 12, vin: 'VIN-1' }],
    ['VIN з літерою O', { modificationId: 12, vin: 'WVWZZZAUZFO123456' }],
  ])('%s — 400', async (_name, body) => {
    expect((await (await serverWith(unreachableDb)).request(MY_CARS, { as: personalUser, method: 'POST', body })).status).toBe(400);
  });

  it(`не більше ${MAX_USER_CARS} авто`, async () => {
    const res = await (await serverWith(dbSelecting([{ count: MAX_USER_CARS }]))).request(MY_CARS, { as: personalUser, method: 'POST', body: car });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(String(MAX_USER_CARS));
  });

  it('модифікації немає в каталозі — 400', async () => {
    const res = await (await serverWith(dbSelecting([]))).request(MY_CARS, { as: personalUser, method: 'POST', body: car });
    expect(res.status).toBe(400);
  });
});
