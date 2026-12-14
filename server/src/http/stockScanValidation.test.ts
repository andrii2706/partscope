/** QA: межі запиту POST /api/station/stock/scan */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DB_REACHED, startServer, supplierOwner, supplierStaff, unreachableDb, type TestServer } from '../../test/httpHarness.js';
import { stockRoutes } from './stockRoutes.js';

const STOCK = '/api/station/stock';
const MAX_CODE = 64;

describe('склад: сканування — межі запиту', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startServer((app) => app.use(STOCK, stockRoutes(unreachableDb)));
  });
  afterAll(() => server.close());

  const scan = (body: unknown) => server.request(`${STOCK}/scan`, { as: supplierOwner, method: 'POST', body });

  it.each([
    ['без режиму', { code: '4006381333931' }],
    ['без коду', { mode: 'find' }],
    ['код довший за межу', { code: '1'.repeat(MAX_CODE + 1), mode: 'find' }],
    ['від’ємна кількість', { code: '4006381333931', mode: 'receipt', qty: -1 }],
    ['кількість рядком', { code: '4006381333931', mode: 'receipt', qty: '2' }],
    ['видача нуля штук', { code: '4006381333931', mode: 'issue', qty: 0 }],
    ['інвентаризація з від’ємним фактом', { code: '4006381333931', mode: 'count', qty: -3 }],
    ['код числом', { code: 4006381333931, mode: 'find' }],
  ])('%s — 400', async (_name, body) => {
    expect((await scan(body)).status).toBe(400);
  });

  it.each([
    ['код рівно на межі', { code: '1'.repeat(MAX_CODE), mode: 'find' }],
    ['інвентаризація з нулем', { code: '4006381333931', mode: 'count', qty: 0 }],
    ['пошук з кількістю ігнорує її', { code: '4006381333931', mode: 'find', qty: 5 }],
    ['прихід кількох штук', { code: '4006381333931', mode: 'receipt', qty: 12 }],
  ])('%s — доходить до бази', async (_name, body) => {
    expect((await scan(body)).status).toBe(DB_REACHED);
  });

  it('працівник постачальника теж сканує', async () => {
    const res = await server.request(`${STOCK}/scan`, { as: supplierStaff, method: 'POST', body: { code: '4006381333931', mode: 'issue' } });
    expect(res.status).toBe(DB_REACHED);
  });
});
