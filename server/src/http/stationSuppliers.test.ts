import { afterEach, describe, expect, it } from 'vitest';
import { startServer, stoOwner, supplierOwner, type TestServer } from '../../test/httpHarness.js';
import type { Db } from '../db/client.js';
import { suppliers } from '../db/schema.js';
import { stationRoutes } from './stationRoutes.js';

/** База, де жоден постачальник не належить кабінету: update нічого не знаходить, а delete запам'ятовуємо */
function foreignSupplierDb() {
  const deletes: unknown[] = [];
  const db = {
    update: () => ({ set: () => ({ where: () => ({ returning: async () => [] }) }) }),
    delete: (table: unknown) => {
      deletes.push(table);
      return { where: () => ({ returning: async () => [] }) };
    },
  } as unknown as Db;
  return { db, deletes };
}

const linkBody = { name: 'Exist', connector: 'link', searchUrl: 'https://exist.ua/search?q={number}' };

describe('постачальники кабінету: чужі не чіпаємо', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  it('PUT чужого постачальника — 404', async () => {
    const { db } = foreignSupplierDb();
    server = await startServer((app) => app.use('/api/station', stationRoutes(db)));
    const res = await server.request('/api/station/suppliers/77', { as: stoOwner, method: 'PUT', body: linkBody });
    expect(res.status).toBe(404);
  });

  it('перехід на «лише посилання» не стирає ціни чужого постачальника', async () => {
    const { db, deletes } = foreignSupplierDb();
    server = await startServer((app) => app.use('/api/station', stationRoutes(db)));
    await server.request('/api/station/suppliers/77', { as: stoOwner, method: 'PUT', body: linkBody });
    expect(deletes).toEqual([]);
  });
});

describe('профіль кабінету й склад у пошуку', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  const profile = {
    name: 'Деталь Плюс',
    city: 'Львів',
    address: null,
    phone: '+380671112233',
    workHours: Object.fromEntries(['1', '2', '3', '4', '5', '6', '7'].map((day) => [day, null])),
    slotMinutes: 60,
    bays: 1,
    bookingDaysAhead: 14,
    onlineBooking: false,
  };

  /** Запам'ятовує, що й у якій таблиці оновлено */
  function recordingDb() {
    const updates: Array<{ table: unknown; values: unknown }> = [];
    const db = {
      update: (table: unknown) => ({
        set: (values: unknown) => {
          updates.push({ table, values });
          const where = Object.assign(Promise.resolve([]), { returning: async () => [{ id: 10, telegramLinkCode: null, ...profile }] });
          return { where: () => where };
        },
      }),
    } as unknown as Db;
    return { db, updates };
  }

  it('нова назва й контакти йдуть і в склад постачальника', async () => {
    const { db, updates } = recordingDb();
    server = await startServer((app) => app.use('/api/station', stationRoutes(db)));
    await server.request('/api/station', { as: supplierOwner, method: 'PUT', body: profile });
    expect(updates.find((u) => u.table === suppliers)?.values).toEqual({ name: 'Деталь Плюс', city: 'Львів', phone: '+380671112233' });
  });
});
