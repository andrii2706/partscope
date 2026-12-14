import { getTableColumns } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, stoOwner, supplierOwner, type TestServer } from '../../test/httpHarness.js';
import { recordingDb, type Query } from '../../test/recordingDb.js';
import { bookings, cars } from '../db/schema.js';
import { stationRoutes } from './stationRoutes.js';

const STATION = stoOwner.stationId!;
const CLIENT_ID = 55;
const BOOKING = {
  id: 9,
  stationId: STATION,
  carId: null,
  clientName: 'Олена',
  clientPhone: '067 123 45 67',
  carText: 'Skoda Octavia',
  comment: null,
  startAt: '2026-12-15T09:00:00Z',
  endAt: '2026-12-15T10:00:00Z',
  status: 'new',
  source: 'online',
  createdAt: '2026-12-14T09:00:00Z',
};

/** Рядок у порядку колонок таблиці — так його читає drizzle при select() без полів */
const rowOf = (table: typeof bookings | typeof cars, values: Record<string, unknown>) =>
  Object.keys(getTableColumns(table)).map((key) => values[key] ?? null);

const carRow = rowOf(cars, { id: 31, stationId: STATION, title: 'Skoda Octavia', clientId: CLIENT_ID, createdAt: '2026-12-14T09:00:00Z' });

function respondTo(booking: typeof BOOKING) {
  return (q: Query): unknown[][] => {
    if (q.text.startsWith('select') && q.text.includes('from "bookings"')) return [rowOf(bookings, booking)];
    if (q.text.startsWith('insert into "clients"')) return [[CLIENT_ID]];
    if (q.text.startsWith('insert into "cars"')) return [carRow];
    return [];
  };
}

const CREATE_CAR = `/api/station/bookings/${BOOKING.id}/create-car`;

describe('авто з онлайн-запису: клієнт за телефоном', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  async function createCarFrom(booking: typeof BOOKING, as = stoOwner) {
    const { db, log } = recordingDb(respondTo(booking));
    server = await startServer((app) => app.use('/api/station', stationRoutes(db)));
    const res = await server.request(CREATE_CAR, { as, method: 'POST' });
    return { res, log };
  }

  const clientLookup = (log: Query[]) => log.find((q) => q.text.startsWith('select') && q.text.includes('from "clients"'));

  it('шукає клієнта за нормалізованим телефоном лише у своєму кабінеті', async () => {
    const { log } = await createCarFrom(BOOKING);
    expect(clientLookup(log)?.values).toEqual([STATION, '+380671234567']);
  });

  it('нового клієнта створює й прив’язує до авто', async () => {
    const { res, log } = await createCarFrom(BOOKING);
    expect(res.status).toBe(201);
    expect(log.find((q) => q.text.startsWith('insert into "cars"'))?.values).toContain(CLIENT_ID);
  });

  it('в авто — нормалізований телефон клієнта, як і в інших картках авто', async () => {
    const { log } = await createCarFrom(BOOKING);
    const insert = log.find((q) => q.text.startsWith('insert into "cars"'))!;
    expect(insert.values).toContain('+380671234567');
    expect(insert.values).not.toContain(BOOKING.clientPhone);
  });

  it('некоректний телефон у записі — авто без клієнта, базу клієнтів не чіпає', async () => {
    const { res, log } = await createCarFrom({ ...BOOKING, clientPhone: '12' });
    expect(res.status).toBe(201);
    expect(clientLookup(log)).toBeUndefined();
  });

  it('кабінету постачальника — 403', async () => {
    const { res } = await createCarFrom(BOOKING, supplierOwner);
    expect(res.status).toBe(403);
  });
});
