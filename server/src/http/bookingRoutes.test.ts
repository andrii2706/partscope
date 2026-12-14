import { getTableColumns, type Table } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DB_REACHED, personalUser, startServer, stoOwner, stoStaff, supplierOwner, unreachableDb, type TestServer } from '../../test/httpHarness.js';
import { recordingDb, type Query, type Responder } from '../../test/recordingDb.js';
import { seedPartType, seedSearchService } from '../../test/seedSearch.js';
import { BookingPartsAdvisor } from '../booking/bookingAdvisor.js';
import { DrizzleMaintenanceKitSource } from '../catalog/maintenanceKitSource.js';
import type { Db } from '../db/client.js';
import { bookings, DEFAULT_NOTIFY, stations } from '../db/schema.js';
import { bookingRoutes } from './bookingRoutes.js';
import { stationRoutes } from './stationRoutes.js';

const BOOKINGS = '/api/station/bookings';
const ONE = `${BOOKINGS}/9`;
const SUGGESTION = `${ONE}/suggestions/4`;
const STATION_ID = stoOwner.stationId!;
const CV_JOINT = seedPartType('cv-joint-outer');

const ROUTES: Array<[method: string, path: string, body?: unknown]> = [
  ['GET', BOOKINGS],
  ['POST', BOOKINGS, { date: '2026-12-15', time: '09:00', clientName: 'Олена', clientPhone: '0671234567' }],
  ['PATCH', ONE, { status: 'confirmed' }],
  ['POST', `${ONE}/create-car`],
  ['POST', `${ONE}/suggest`],
  ['GET', `${SUGGESTION}/options`],
  ['PUT', SUGGESTION, { articleId: 22 }],
  ['POST', `${ONE}/suggestions`, { articleId: 22 }],
  ['DELETE', SUGGESTION],
  ['POST', `${ONE}/estimate`],
];

/** Рядок у порядку колонок таблиці — так drizzle читає select() без полів */
const rowOf = (table: Table, values: Record<string, unknown>) => Object.keys(getTableColumns(table)).map((key) => values[key] ?? null);

const STATION = {
  id: STATION_ID,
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
  stationId: STATION_ID,
  carId: null,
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
  modificationId: null,
};

type BookingFixture = Record<string, unknown>;

interface Scenario {
  booking?: BookingFixture | null;
  /** Відповіді на окремі запити (перевіряються першими) */
  extra?: Responder;
}

const isSelectFrom = (q: Query, table: string) => q.text.startsWith('select') && q.text.includes(`from "${table}"`);

function scenario({ booking = BOOKING, extra }: Scenario = {}): Responder {
  return (q) => {
    const custom = extra?.(q);
    if (custom?.length) return custom;
    if (isSelectFrom(q, 'stations')) return [rowOf(stations, STATION)];
    if (q.text.includes('count(*)')) return [[0]];
    if (q.text.startsWith('select "start_at", "end_at" from "bookings"')) return [];
    if (isSelectFrom(q, 'bookings') || q.text.startsWith('update "bookings"')) return booking ? [rowOf(bookings, booking)] : [];
    if (q.text.startsWith('insert into "bookings"')) return [rowOf(bookings, { ...BOOKING, ...booking, source: 'manual' })];
    return [];
  };
}

function realAdvisor(db: Db) {
  return new BookingPartsAdvisor(new DrizzleMaintenanceKitSource(db), seedSearchService());
}

async function serve(respond: Responder, { withAdvisor = true } = {}) {
  const { db, log } = recordingDb(respond);
  const server = await startServer((app) => app.use(BOOKINGS, bookingRoutes(db, { advisor: withAdvisor ? realAdvisor(db) : null })));
  return { server, log };
}

const QUOTA_TABLES = ['search_wallets', 'search_charges', 'search_logs'];
const touchesQuota = (log: Query[]) => log.filter((q) => QUOTA_TABLES.some((t) => q.text.includes(`"${t}"`)));
const insertedSuggestions = (log: Query[]) => log.filter((q) => q.text.startsWith('insert into "booking_part_suggestions"'));

describe('записи СТО: доступ', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startServer((app) => app.use(BOOKINGS, bookingRoutes(unreachableDb, {})));
  });
  afterAll(() => server.close());

  it.each(ROUTES)('без входу — 401: %s %s', async (method, path, body) => {
    expect((await server.request(path, { method, body })).status).toBe(401);
  });

  it.each(ROUTES)('особистому кабінету — 403: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: personalUser, method, body })).status).toBe(403);
  });

  it.each(ROUTES)('постачальнику — 403: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: supplierOwner, method, body })).status).toBe(403);
  });

  it.each(ROUTES)('співробітник СТО проходить: %s %s', async (method, path, body) => {
    expect((await server.request(path, { as: stoStaff, method, body })).status).toBe(DB_REACHED);
  });

  it('у кабінеті записи доступні за тією ж адресою', async () => {
    const station = await startServer((app) => app.use('/api/station', stationRoutes(unreachableDb)));
    try {
      expect((await station.request(`${ONE}/suggest`, { as: stoOwner, method: 'POST' })).status).toBe(DB_REACHED);
      expect((await station.request(`${ONE}/suggest`, { as: supplierOwner, method: 'POST' })).status).toBe(403);
    } finally {
      station.close();
    }
  });
});

describe('записи СТО: чужий чи відсутній — 404', () => {
  let current: TestServer | null = null;
  afterEach(() => current?.close());

  const BY_ID = ROUTES.filter(([, path]) => path.startsWith(ONE));

  it.each(BY_ID)('запис іншого кабінету: %s %s', async (method, path, body) => {
    const { server, log } = await serve(scenario({ booking: null }));
    current = server;
    expect((await server.request(path, { as: stoOwner, method, body })).status).toBe(404);
    const lookup = log.find((q) => isSelectFrom(q, 'bookings'));
    expect(lookup?.values).toEqual(expect.arrayContaining([9, STATION_ID]));
  });

  it.each([
    ['GET', `${SUGGESTION}/options`],
    ['PUT', SUGGESTION, { articleId: 22 }],
    ['DELETE', SUGGESTION],
  ] as Array<[string, string, unknown?]>)('підказка іншого запису: %s %s', async (method, path, body) => {
    const { server, log } = await serve(scenario({ booking: { ...BOOKING, modificationId: 5 } }));
    current = server;
    expect((await server.request(path, { as: stoOwner, method, body })).status).toBe(404);
    const lookup = log.find((q) => q.text.includes('"booking_part_suggestions"') && (q.text.startsWith('select') || q.text.startsWith('delete')));
    expect(lookup?.values).toEqual(expect.arrayContaining([4, 9]));
  });

  it('авто іншого кабінету в записі — 404', async () => {
    const { server } = await serve(scenario());
    current = server;
    const res = await server.request(ONE, { as: stoOwner, method: 'PATCH', body: { carId: 77 } });
    expect(res.status).toBe(404);
  });

  it('невідома деталь у ручній підказці — 404', async () => {
    const { server } = await serve(scenario());
    current = server;
    const res = await server.request(`${ONE}/suggestions`, { as: stoOwner, method: 'POST', body: { articleId: 22 } });
    expect(res.status).toBe(404);
  });
});

describe('записи СТО: тип запису й опис', () => {
  let current: TestServer | null = null;
  afterEach(() => current?.close());

  const manual = { date: '2026-12-15', time: '09:00', clientName: 'Олена', clientPhone: '0671234567' };

  it('поломка без опису — 400', async () => {
    const { server } = await serve(scenario());
    current = server;
    const res = await server.request(BOOKINGS, { as: stoOwner, method: 'POST', body: { ...manual, kind: 'repair' } });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/опишіть/i);
  });

  it('змінити на «Поломку» запис без опису — 400', async () => {
    const { server } = await serve(scenario({ booking: { ...BOOKING, kind: 'maintenance', problem: null } }));
    current = server;
    const res = await server.request(ONE, { as: stoOwner, method: 'PATCH', body: { kind: 'repair' } });
    expect(res.status).toBe(400);
  });

  it('невідомий тип запису — 400', async () => {
    const { server } = await serve(scenario());
    current = server;
    const res = await server.request(BOOKINGS, { as: stoOwner, method: 'POST', body: { ...manual, kind: 'tuning' } });
    expect(res.status).toBe(400);
  });

  it('ручний запис зберігає тип, опис, пробіг і одразу підбирає деталі', async () => {
    const { server, log } = await serve(scenario());
    current = server;
    const res = await server.request(BOOKINGS, {
      as: stoOwner,
      method: 'POST',
      body: { ...manual, kind: 'repair', problem: 'граната ліва стукає', mileageKm: 182000 },
    });
    expect(res.status).toBe(201);
    const insert = log.find((q) => q.text.startsWith('insert into "bookings"'))!;
    expect(insert.values).toEqual(expect.arrayContaining(['repair', 'граната ліва стукає', 182000]));
    expect(insertedSuggestions(log)[0]?.values).toEqual(expect.arrayContaining(['folk', CV_JOINT.id, 'left']));
  });

  it('новий тип чи опис — підбір перераховується; лише статус — ні', async () => {
    const { server, log } = await serve(scenario());
    current = server;
    await server.request(ONE, { as: stoOwner, method: 'PATCH', body: { status: 'confirmed' } });
    expect(insertedSuggestions(log)).toHaveLength(0);
    await server.request(ONE, { as: stoOwner, method: 'PATCH', body: { problem: 'скрипить ремінь генератора' } });
    expect(log.some((q) => q.text.startsWith('delete from "booking_part_suggestions"'))).toBe(true);
  });
});

describe('автопідбір деталей до запису — безкоштовно', () => {
  let current: TestServer | null = null;
  afterEach(() => current?.close());

  it('поломка «граната ліва стукає» — підказка ШРКШ зовнішній, зліва; пошуки не списуються', async () => {
    const { server, log } = await serve(scenario());
    current = server;
    const res = await server.request(`${ONE}/suggest`, { as: stoOwner, method: 'POST' });
    expect(res.status).toBe(200);
    expect(insertedSuggestions(log)[0]?.values).toEqual(expect.arrayContaining([9, 'folk', CV_JOINT.id, 'left']));
    expect(log.find((q) => q.text.startsWith('update "bookings"'))?.values).toContain('suggested');
    expect(touchesQuota(log)).toEqual([]);
  });

  it('ручні підказки майстра під час перерахунку лишаються', async () => {
    const { server, log } = await serve(scenario());
    current = server;
    await server.request(`${ONE}/suggest`, { as: stoOwner, method: 'POST' });
    const cleanup = log.find((q) => q.text.startsWith('delete from "booking_part_suggestions"'))!;
    expect(cleanup.values).toEqual(expect.arrayContaining(['kit', 'folk']));
    expect(cleanup.values).not.toContain('manual');
  });

  it('планове ТО з авто з каталогу — комплект ТО', async () => {
    const fitting = (q: Query) => (isSelectFrom(q, 'fitments') ? [[11, 'MANN', 'W 712/95', 'Фільтр', 'Фільтр масляний', false, 42, 'oil-filter']] : []);
    const fuel = (q: Query) => (isSelectFrom(q, 'vehicle_modifications') ? [['petrol']] : fitting(q));
    const { server, log } = await serve(scenario({ booking: { ...BOOKING, kind: 'maintenance', problem: null, modificationId: 5 }, extra: fuel }));
    current = server;
    await server.request(`${ONE}/suggest`, { as: stoOwner, method: 'POST' });
    const insert = insertedSuggestions(log)[0]!;
    expect(insert.values).toEqual(expect.arrayContaining(['kit', 42, 11, 'Фільтр масляний']));
    expect(touchesQuota(log)).toEqual([]);
  });

  it('незрозумілий опис — «неоднозначно», без підказок', async () => {
    const { server, log } = await serve(scenario({ booking: { ...BOOKING, problem: 'стукає спереду справа' } }));
    current = server;
    await server.request(`${ONE}/suggest`, { as: stoOwner, method: 'POST' });
    expect(insertedSuggestions(log)).toHaveLength(0);
    expect(log.find((q) => q.text.startsWith('update "bookings"'))?.values).toContain('ambiguous');
  });

  it('«Швидкий підбір» без авто з каталогу — 400 з поясненням', async () => {
    const suggestion = (q: Query) => (isSelectFrom(q, 'booking_part_suggestions') ? [[4, 9, 'folk', CV_JOINT.id, null, 'ШРКШ', 'left', null, '1', '1']] : []);
    const { server } = await serve(scenario({ extra: suggestion }));
    current = server;
    const res = await server.request(`${SUGGESTION}/options`, { as: stoOwner });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/авто/);
  });
});

describe('«Створити кошторис» із запису', () => {
  let current: TestServer | null = null;
  afterEach(() => current?.close());

  it('кошторис уже є — повертаємо його, нового не створюємо', async () => {
    const existing = (q: Query) => (isSelectFrom(q, 'estimates') ? [[51]] : []);
    const { server, log } = await serve(scenario({ booking: { ...BOOKING, carId: 31 }, extra: existing }));
    current = server;
    const res = await server.request(`${ONE}/estimate`, { as: stoOwner, method: 'POST' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ estimateId: 51, created: false });
    expect(log.some((q) => q.text.startsWith('insert into "estimates"'))).toBe(false);
  });

  it('новий кошторис — з авто, клієнтом і записом; деталі з підказок', async () => {
    const respond = (q: Query) => {
      if (isSelectFrom(q, 'cars')) return [[31, 'Golf 7', 55]];
      if (isSelectFrom(q, 'clients')) return [[55]];
      if (q.text.startsWith('insert into "estimates"')) return [[61, STATION_ID, 31, 55, 9, 'Ремонт: граната ліва стукає', 'draft', '0', 'tok', null, new Date(), new Date()]];
      if (isSelectFrom(q, 'booking_part_suggestions')) return [[4, 9, 'folk', CV_JOINT.id, 'ШРКШ зовнішній', null, null, null, null, 'ШРКШ зовнішній', 'left', null, '1', '1']];
      return [];
    };
    const { server, log } = await serve(scenario({ booking: { ...BOOKING, carId: 31, clientId: 55 }, extra: respond }));
    current = server;
    const res = await server.request(`${ONE}/estimate`, { as: stoOwner, method: 'POST' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ estimateId: 61, created: true });
    const estimate = log.find((q) => q.text.startsWith('insert into "estimates"'))!;
    expect(estimate.values).toEqual(expect.arrayContaining([STATION_ID, 31, 55, 9, 'Ремонт: граната ліва стукає']));
    const line = log.find((q) => q.text.startsWith('insert into "estimate_lines"'))!;
    expect(line.values).toEqual(expect.arrayContaining(['part', 'ШРКШ зовнішній, зліва']));
  });
});
