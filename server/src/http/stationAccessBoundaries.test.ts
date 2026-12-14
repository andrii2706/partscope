import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { dbSelecting, DB_REACHED, startServer, stoStaff, supplierOwner, supplierStaff, unreachableDb, type TestServer } from '../../test/httpHarness.js';
import { DEFAULT_NOTIFY } from '../db/schema.js';
import type { Notifier } from '../notify/notifier.js';
import { notifyRoutes } from './notifyRoutes.js';
import { publicRoutes } from './publicRoutes.js';
import { stationRoutes } from './stationRoutes.js';

describe('межі гарду типу кабінету: інші написання шляху', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startServer((app) => {
      app.use('/api/station/notify', notifyRoutes(unreachableDb, {} as Notifier));
      app.use('/api/station', stationRoutes(unreachableDb));
    });
  });
  afterAll(() => server.close());

  it.each([
    ['GET', '/api/station/CARS'],
    ['GET', '/api/station/Bookings'],
    ['GET', '/api/station/cars/'],
    ['GET', '/api/station/bookings/'],
    ['HEAD', '/api/station/cars'],
  ])('постачальник не доходить до бази СТО: %s %s', async (method, path) => {
    const body = method === 'POST' ? {} : undefined;
    const res = await server.request(path, { as: supplierOwner, method, body });
    expect(res.status).not.toBe(DB_REACHED);
  });

  it('працівник постачальника не прив’язує Telegram (mock-link) — лише власник', async () => {
    const res = await server.request('/api/station/notify/telegram/mock-link', { as: supplierStaff, method: 'POST', body: {} });
    expect(res.status).toBe(403);
  });

  it('працівник СТО не прив’язує Telegram (mock-link) — лише власник', async () => {
    const res = await server.request('/api/station/notify/telegram/mock-link', { as: stoStaff, method: 'POST', body: {} });
    expect(res.status).toBe(403);
  });
});

describe('публічна сторінка: онлайн-запис на постачальника', () => {
  const shopStation = {
    id: 2,
    kind: 'shop',
    name: 'Деталь',
    slug: 'detal',
    city: 'Львів',
    address: null,
    phone: null,
    timezone: 'Europe/Kyiv',
    workHours: {},
    slotMinutes: 60,
    bays: 1,
    bookingDaysAhead: 14,
    onlineBooking: true,
    notify: DEFAULT_NOTIFY,
  };
  const booking = { date: '2026-12-15', time: '10:00', clientName: 'Олег', clientPhone: '+380671234567', carText: 'Golf 5' };

  let server: TestServer | null = null;
  afterEach(() => server?.close());

  it('POST запису на постачальника — 404, навіть з увімкненим онлайн-записом', async () => {
    server = await startServer((app) => app.use('/api/public', publicRoutes(dbSelecting([shopStation]))));
    const res = await server.request('/api/public/stations/detal/bookings', { method: 'POST', body: booking });
    expect(res.status).toBe(404);
  });

  it('невідома адреса — 404', async () => {
    server = await startServer((app) => app.use('/api/public', publicRoutes(dbSelecting([]))));
    expect((await server.request('/api/public/stations/nema')).status).toBe(404);
  });
});
