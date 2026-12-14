/**
 * QA-проба фази 6: межі валідації, власність і «безкоштовність» записів СТО
 * (кабінет /api/station/bookings і публічний /api/public/stations/:slug/bookings).
 */
import { getTableColumns, type Table } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, stoOwner, type TestServer } from '../../test/httpHarness.js';
import { recordingDb, type Query, type Responder } from '../../test/recordingDb.js';
import { seedSearchService } from '../../test/seedSearch.js';
import { BookingPartsAdvisor } from '../booking/bookingAdvisor.js';
import { DrizzleMaintenanceKitSource } from '../catalog/maintenanceKitSource.js';
import type { Db } from '../db/client.js';
import { bookings, DEFAULT_NOTIFY, stations } from '../db/schema.js';
import { bookingRoutes } from './bookingRoutes.js';
import { publicRoutes } from './publicRoutes.js';

const rowOf = (table: Table, values: Record<string, unknown>) => Object.keys(getTableColumns(table)).map((key) => values[key] ?? null);
const isSelectFrom = (q: Query, table: string) => q.text.startsWith('select') && q.text.includes(`from "${table}"`);
const insertedSuggestions = (log: Query[]) => log.filter((q) => q.text.startsWith('insert into "booking_part_suggestions"'));
const QUOTA = /"search_(wallets|charges|logs)"/;

const STATION = {
  id: stoOwner.stationId!,
  kind: 'sto',
  name: 'Гараж',
  slug: 'garazh',
  timezone: 'Europe/Kyiv',
  workHours: { '2': { open: '09:00', close: '18:00' } },
  slotMinutes: 60,
  bays: 2,
  bookingDaysAhead: 14,
  onlineBooking: true,
  notify: DEFAULT_NOTIFY,
  createdAt: '2026-01-01T00:00:00Z',
};

const BOOKING = {
  id: 9,
  stationId: STATION.id,
  clientName: 'Олена',
  clientPhone: '+380671234567',
  carText: 'Golf 7',
  startAt: '2026-12-15T07:00:00Z',
  endAt: '2026-12-15T08:00:00Z',
  status: 'new',
  source: 'online',
  createdAt: '2026-12-14T09:00:00Z',
  kind: 'repair',
  problem: 'граната ліва стукає',
};

function respondWith(station: Record<string, unknown>, booking: Record<string, unknown> = BOOKING): Responder {
  return (q) => {
    if (isSelectFrom(q, 'stations')) return [rowOf(stations, station)];
    if (q.text.includes('count(*)')) return [[0]];
    if (q.text.startsWith('select "start_at", "end_at" from "bookings"')) return [];
    if (isSelectFrom(q, 'bookings') || q.text.startsWith('update "bookings"')) return [rowOf(bookings, booking)];
    if (q.text.startsWith('insert into "bookings"')) return [rowOf(bookings, booking)];
    return [];
  };
}

const advisorOf = (db: Db) => new BookingPartsAdvisor(new DrizzleMaintenanceKitSource(db), seedSearchService());

let server: TestServer | null = null;
afterEach(() => server?.close());

async function cabinet() {
  const { db, log } = recordingDb(respondWith(STATION));
  server = await startServer((app) => app.use('/api/station/bookings', bookingRoutes(db, { advisor: advisorOf(db) })));
  return { request: (path: string, init: { method?: string; body?: unknown } = {}) => server!.request(`/api/station/bookings${path}`, { as: stoOwner, ...init }), log };
}

describe('кабінет: власність і валідація', () => {
  const manual = { date: '2026-12-15', time: '09:00', clientName: 'Олена', clientPhone: '0671234567' };

  it('новий запис з авто іншого кабінету — 404, запис не створюється', async () => {
    const { request, log } = await cabinet();
    const res = await request('', { method: 'POST', body: { ...manual, carId: 77 } });
    expect(res.status).toBe(404);
    expect(log.some((q) => q.text.startsWith('insert into "bookings"'))).toBe(false);
  });

  it('невідомий статус деталей — 400', async () => {
    const { request } = await cabinet();
    expect((await request('/9', { method: 'PATCH', body: { partsStatus: 'lost' } })).status).toBe(400);
  });

  it('зміна лише статусу деталей не перераховує підбір', async () => {
    const { request, log } = await cabinet();
    expect((await request('/9', { method: 'PATCH', body: { partsStatus: 'ordered' } })).status).toBe(200);
    expect(log.some((q) => q.text.startsWith('delete from "booking_part_suggestions"'))).toBe(false);
  });

  it('поломка з описом із самих пробілів — 400', async () => {
    const { request } = await cabinet();
    expect((await request('/9', { method: 'PATCH', body: { problem: '   ' } })).status).toBe(400);
  });

  it.each([0, 101, 1.5])('ручна деталь з кількістю %s — 400', async (qty) => {
    const { request } = await cabinet();
    expect((await request('/9/suggestions', { method: 'POST', body: { articleId: 22, qty } })).status).toBe(400);
  });

  it('від’ємний пробіг — 400', async () => {
    const { request } = await cabinet();
    expect((await request('', { method: 'POST', body: { ...manual, mileageKm: -1 } })).status).toBe(400);
  });

  it('«Підібрати ще раз» не чіпає пошуки', async () => {
    const { request, log } = await cabinet();
    await request('/9/suggest', { method: 'POST' });
    expect(log.filter((q) => QUOTA.test(q.text))).toEqual([]);
  });
});

describe('публічний онлайн-запис', () => {
  const request = { date: '2026-12-15', time: '10:00', clientName: 'Олена', clientPhone: '+380 67 123 45 67', carText: 'Golf 7' };

  async function book(body: Record<string, unknown>, station: Record<string, unknown> = STATION) {
    const stored = { ...BOOKING, kind: body.kind ?? 'maintenance', problem: body.problem ?? null };
    const { db, log } = recordingDb(respondWith(station, stored));
    server = await startServer((app) =>
      app.use('/api/public', publicRoutes(db, { advisor: advisorOf(db), now: () => new Date('2026-12-14T08:00:00Z') })),
    );
    const res = await server.request('/api/public/stations/garazh/bookings', { method: 'POST', body: { ...request, ...body } });
    return { res, log };
  }

  it('кабінет постачальника — 404, нічого не записується', async () => {
    const { res, log } = await book({}, { ...STATION, kind: 'shop' });
    expect(res.status).toBe(404);
    expect(log.some((q) => q.text.startsWith('insert'))).toBe(false);
  });

  it('поломка з описом із самих пробілів — 400', async () => {
    const { res } = await book({ kind: 'repair', problem: '   ' });
    expect(res.status).toBe(400);
  });

  it('опис довший за 1000 символів — 400', async () => {
    const { res } = await book({ kind: 'repair', problem: 'а'.repeat(1001) });
    expect(res.status).toBe(400);
  });

  it('пробіг дробовим числом — 400', async () => {
    const { res } = await book({ mileageKm: 1000.5 });
    expect(res.status).toBe(400);
  });

  it('планове ТО гостя без авто з каталогу — запис є, пошуки не списуються', async () => {
    const { res, log } = await book({ kind: 'maintenance' });
    expect(res.status).toBe(201);
    expect(log.filter((q) => QUOTA.test(q.text))).toEqual([]);
  });

  it('у підказки не потрапляє нічого для планового ТО без модифікації', async () => {
    const { log } = await book({ kind: 'maintenance' });
    expect(insertedSuggestions(log)).toEqual([]);
  });
});
