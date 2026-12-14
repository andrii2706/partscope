import { afterEach, describe, expect, it } from 'vitest';
import { startServer, stoOwner, type TestServer } from '../../test/httpHarness.js';
import { recordingDb, type Responder } from '../../test/recordingDb.js';
import { maintenanceKitRoutes } from './maintenanceKitRoutes.js';

const KIT = '/api/catalog/maintenance-kit';

describe('GET /api/catalog/maintenance-kit', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  async function serverAnswering(respond: Responder) {
    const { db, log } = recordingDb(respond);
    server = await startServer((app) => app.use('/api/catalog', maintenanceKitRoutes(db)));
    return { server, log };
  }

  it('без модифікації — 400', async () => {
    const { server } = await serverAnswering(() => []);
    expect((await server.request(KIT)).status).toBe(400);
  });

  it('невідома модифікація — 404', async () => {
    const { server } = await serverAnswering(() => []);
    expect((await server.request(`${KIT}?modificationId=9`)).status).toBe(404);
  });

  it('гість теж бачить комплект, і пошуки не списуються', async () => {
    const { server, log } = await serverAnswering((q) => (q.text.includes('"vehicle_modifications"') ? [['electric']] : []));
    const res = await server.request(`${KIT}?modificationId=9`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ modificationId: 9, fuel: 'electric', items: [{ key: 'cabin-filter', article: null }] });
    expect(log.some((q) => q.text.includes('search_charges') || q.text.includes('search_wallets'))).toBe(false);
  });

  it('кабінету — ціни з урахуванням його постачальників', async () => {
    const { server, log } = await serverAnswering(() => []);
    await server.request(`${KIT}?modificationId=9`, { as: stoOwner });
    expect(log.some((q) => q.text.includes('"station_suppliers"'))).toBe(true);
  });
});
