import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DB_REACHED, startServer, unreachableDb, type TestServer } from '../../test/httpHarness.js';
import { authRoutes } from './authRoutes.js';

let server: TestServer;

beforeAll(async () => {
  server = await startServer((app) => app.use('/api/auth', authRoutes(unreachableDb)));
});
afterAll(() => server.close());

const person = { name: 'Андрій', email: 'andrii@test.ua', password: 'password123' };
const register = (body: Record<string, unknown>) => server.request('/api/auth/register', { method: 'POST', body });

describe('реєстрація: три типи кабінету', () => {
  it('особисте користування — без назви й міста', async () => {
    expect((await register({ accountType: 'personal', ...person })).status).toBe(DB_REACHED);
  });

  it.each(['sto', 'shop'])('бізнес-кабінет %s — з назвою', async (accountType) => {
    expect((await register({ accountType, stationName: 'Деталь', ...person })).status).toBe(DB_REACHED);
  });

  it('постачальник без назви — 400', async () => {
    expect((await register({ accountType: 'shop', ...person })).status).toBe(400);
  });

  it('невідомий тип кабінету — 400', async () => {
    expect((await register({ accountType: 'warehouse', stationName: 'Деталь', ...person })).status).toBe(400);
  });
});
