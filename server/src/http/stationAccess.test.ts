import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
import type { Notifier } from '../notify/notifier.js';
import { billingRoutes } from './billingRoutes.js';
import { notifyRoutes } from './notifyRoutes.js';
import { stationRoutes } from './stationRoutes.js';

let server: TestServer;

beforeAll(async () => {
  server = await startServer((app) => {
    app.use('/api/station/notify', notifyRoutes(unreachableDb, {} as Notifier));
    app.use('/api/station', stationRoutes(unreachableDb));
    app.use('/api/billing', billingRoutes(unreachableDb));
  });
});
afterAll(() => server.close());

const STO_ONLY: Array<[method: string, path: string]> = [
  ['GET', '/api/station/cars'],
  ['GET', '/api/station/cars/5'],
  ['POST', '/api/station/cars'],
  ['PUT', '/api/station/cars/5'],
  ['DELETE', '/api/station/cars/5'],
  ['GET', '/api/station/bookings'],
  ['POST', '/api/station/bookings'],
  ['PATCH', '/api/station/bookings/5'],
  ['POST', '/api/station/bookings/5/create-car'],
  ['GET', '/api/station/slots?date=2026-12-14'],
];

describe('розділи СТО (авто клієнтів, записи)', () => {
  it.each(STO_ONLY)('постачальнику — 403: %s %s', async (method, path) => {
    const res = await server.request(path, { as: supplierOwner, method, body: {} });
    expect(res.status).toBe(403);
  });

  it.each([
    '/api/station/cars',
    '/api/station/bookings',
    '/api/station/slots?date=2026-12-14',
    '/api/station/notify',
  ])('СТО пропускає далі: GET %s', async (path) => {
    expect((await server.request(path, { as: stoStaff })).status).toBe(DB_REACHED);
  });

  it('особистому кабінету — 403', async () => {
    expect((await server.request('/api/station/cars', { as: personalUser })).status).toBe(403);
  });

  it('без входу — 401', async () => {
    expect((await server.request('/api/station/bookings')).status).toBe(401);
  });
});

describe('спільні розділи кабінету доступні і СТО, і постачальнику', () => {
  it.each(['/api/station', '/api/station/staff', '/api/station/suppliers', '/api/station/notify', '/api/station/notify/log'])(
    'постачальник: GET %s',
    async (path) => {
      expect((await server.request(path, { as: supplierStaff })).status).toBe(DB_REACHED);
    },
  );

  it('постачальник вмикає сповіщення «товар закінчується»', async () => {
    const body = { newBookingTelegram: false, newBookingSms: false, smsPhone: null, clientSms: false, lowStockTelegram: true };
    expect((await server.request('/api/station/notify/settings', { as: supplierOwner, method: 'PUT', body })).status).toBe(DB_REACHED);
  });

  it('налаштування сповіщень: «товар закінчується» — так чи ні', async () => {
    const body = { newBookingTelegram: false, newBookingSms: false, smsPhone: null, clientSms: false, lowStockTelegram: 'так' };
    expect((await server.request('/api/station/notify/settings', { as: supplierOwner, method: 'PUT', body })).status).toBe(400);
  });
});

describe('налаштування, працівники й підписка — лише власнику', () => {
  const OWNER_ONLY: Array<[method: string, path: string]> = [
    ['PUT', '/api/station'],
    ['POST', '/api/station/staff'],
    ['DELETE', '/api/station/staff/2'],
    ['PUT', '/api/station/notify/settings'],
    ['POST', '/api/station/notify/telegram/link'],
    ['DELETE', '/api/station/notify/telegram'],
  ];

  it.each(OWNER_ONLY)('працівнику СТО — 403: %s %s', async (method, path) => {
    expect((await server.request(path, { as: stoStaff, method, body: {} })).status).toBe(403);
  });

  it.each(OWNER_ONLY)('працівнику постачальника — 403: %s %s', async (method, path) => {
    expect((await server.request(path, { as: supplierStaff, method, body: {} })).status).toBe(403);
  });

  it('власник додає працівника', async () => {
    const body = { name: 'Олег', email: 'oleg@test.ua', password: 'password123' };
    expect((await server.request('/api/station/staff', { as: supplierOwner, method: 'POST', body })).status).toBe(DB_REACHED);
  });

  it('працівник не оплачує підписку', async () => {
    const res = await server.request('/api/billing/checkout', { as: supplierStaff, method: 'POST', body: { product: 'subscription' } });
    expect(res.status).toBe(403);
  });

  it('власник СТО може перейти до оплати', async () => {
    const res = await server.request('/api/billing/checkout', { as: stoOwner, method: 'POST', body: { product: 'subscription' } });
    expect(res.status).not.toBe(403);
  });
});
