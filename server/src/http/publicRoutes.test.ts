import { afterEach, describe, expect, it } from 'vitest';
import { dbSelecting, startServer, type TestServer } from '../../test/httpHarness.js';
import { getTableColumns, type Table } from 'drizzle-orm';
import { seedSearchService } from '../../test/seedSearch.js';
import { BookingPartsAdvisor } from '../booking/bookingAdvisor.js';
import { DrizzleMaintenanceKitSource } from '../catalog/maintenanceKitSource.js';
import { bookings, DEFAULT_NOTIFY, stations } from '../db/schema.js';
import { recordingDb, type Query, type Responder } from '../../test/recordingDb.js';
import { publicRoutes } from './publicRoutes.js';

const rowOf = (table: Table, values: Record<string, unknown>) => Object.keys(getTableColumns(table)).map((key) => values[key] ?? null);

const station = {
  id: 1,
  kind: 'sto',
  name: 'Гараж',
  slug: 'garazh',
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

let server: TestServer | null = null;
afterEach(() => server?.close());

async function publicPageOf(row: typeof station, path = '') {
  server = await startServer((app) => app.use('/api/public', publicRoutes(dbSelecting([row]))));
  return server.request(`/api/public/stations/${row.slug}${path}`);
}

describe('публічна сторінка онлайн-запису /s/:slug', () => {
  it('СТО відкривається', async () => {
    const res = await publicPageOf(station);
    expect(res.status).toBe(200);
    expect((await res.json()).name).toBe('Гараж');
  });

  it('постачальника не знаходить: запис на ремонт лише для СТО', async () => {
    expect((await publicPageOf({ ...station, kind: 'shop' })).status).toBe(404);
  });

  it('вільні години постачальника — теж 404, навіть з увімкненим онлайн-записом', async () => {
    expect((await publicPageOf({ ...station, kind: 'shop' }, '/slots?date=2026-12-14')).status).toBe(404);
  });
});

describe('публічний кошторис /e/:token', () => {
  const TOKEN = 'tok_abcdefghijklmnopqrstu';
  const estimateRow = [5, 1, null, null, null, 'ТО-60', 'agreed', '10', TOKEN, null, new Date(), new Date()];

  async function estimatePage(respond: Responder, token = TOKEN) {
    server = await startServer((app) => app.use('/api/public', publicRoutes(recordingDb(respond).db)));
    return server.request(`/api/public/estimates/${token}`);
  }

  it('невідомий токен — 404', async () => {
    expect((await estimatePage(() => [])).status).toBe(404);
  });

  it('некоректний токен — 404, до бази не доходить', async () => {
    const res = await estimatePage(() => {
      throw new Error('не має звертатися до бази');
    }, 'abc');
    expect(res.status).toBe(404);
  });

  it('клієнт бачить кошторис без входу: ціни з націнкою, без постачальників', async () => {
    const res = await estimatePage((q) => {
      if (q.text.includes('from "estimates"')) return [[...estimateRow, 'Гараж', 'Львів', null, null, 'sto']];
      if (q.text.includes('from "estimate_lines"')) return [[1, 'part', 3, 2, 'Автодеталь', 'MANN', 'W 712/95', 'Фільтр', '2', '100', 1]];
      return [];
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ title: 'ТО-60', stage: 'agreed', totals: { totalUah: 220 } });
    expect(JSON.stringify(body)).not.toContain('Автодеталь');
  });
});

describe('онлайн-запис: планове ТО чи поломка', () => {
  const day = '2026-12-15';
  const openStation = { ...station, workHours: { '2': { open: '09:00', close: '18:00' } } };
  const request = { date: day, time: '10:00', clientName: 'Олена', clientPhone: '+380 67 123 45 67', carText: 'Golf 7' };
  const bookingRow = rowOf(bookings, { id: 9, stationId: 1, clientName: 'Олена', clientPhone: '+380 67 123 45 67', kind: 'repair', problem: 'граната ліва стукає' });

  function respond(q: Query): unknown[][] {
    if (q.text.startsWith('select') && q.text.includes('from "stations"')) return [rowOf(stations, openStation)];
    if (q.text.includes('count(*)')) return [[0]];
    if (q.text.startsWith('insert into "bookings"')) return [bookingRow];
    if (q.text.startsWith('select') && q.text.includes('from "vehicle_modifications"')) return q.values.includes(404) ? [] : [[5]];
    return [];
  }

  async function book(body: Record<string, unknown>) {
    const { db, log } = recordingDb(respond);
    const advisor = new BookingPartsAdvisor(new DrizzleMaintenanceKitSource(db), seedSearchService());
    server = await startServer((app) => app.use('/api/public', publicRoutes(db, { advisor, now: () => new Date('2026-12-14T08:00:00Z') })));
    const res = await server.request('/api/public/stations/garazh/bookings', { method: 'POST', body: { ...request, ...body } });
    return { res, log };
  }

  it('поломка без опису — 400 «опишіть, що турбує»', async () => {
    const { res } = await book({ kind: 'repair' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/опишіть/);
  });

  it('поломка з описом, пробігом і авто з каталогу зберігається', async () => {
    const { res, log } = await book({ kind: 'repair', problem: 'граната ліва стукає', mileageKm: 182000, modificationId: 5, vin: 'wvwzzzauzhp000001' });
    expect(res.status).toBe(201);
    const insert = log.find((q) => q.text.startsWith('insert into "bookings"'))!;
    expect(insert.values).toEqual(expect.arrayContaining(['repair', 'граната ліва стукає', 182000, 5, 'WVWZZZAUZHP000001', 'online']));
  });

  it('після запису деталі підбираються одразу, а пошуки клієнта не списуються', async () => {
    const { log } = await book({ kind: 'repair', problem: 'граната ліва стукає' });
    const suggestions = log.find((q) => q.text.startsWith('insert into "booking_part_suggestions"'));
    expect(suggestions?.values).toEqual(expect.arrayContaining(['folk', 'left']));
    expect(log.filter((q) => /"search_(wallets|charges|logs)"/.test(q.text))).toEqual([]);
  });

  it('без типу — планове ТО (старі сторінки запису працюють як раніше)', async () => {
    const { res, log } = await book({});
    expect(res.status).toBe(201);
    expect(log.find((q) => q.text.startsWith('insert into "bookings"'))!.values).toContain('maintenance');
  });

  it('невідоме авто з каталогу — 400', async () => {
    const { res } = await book({ modificationId: 404 });
    expect(res.status).toBe(400);
  });

  it('клієнта з таким телефоном прив’язуємо до запису (лише в цьому СТО)', async () => {
    const { log } = await book({});
    const lookup = log.find((q) => q.text.startsWith('select') && q.text.includes('from "clients"'));
    expect(lookup?.values).toEqual([1, '+380671234567']);
  });
});
