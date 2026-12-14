import { afterEach, describe, expect, it } from 'vitest';
import { dbSelecting, DB_REACHED, startServer, stoOwner, unreachableDb, type TestServer } from '../../test/httpHarness.js';
import { recordingDb, type Query } from '../../test/recordingDb.js';
import type { Db } from '../db/client.js';
import { stationRoutes } from './stationRoutes.js';

const CARS = '/api/station/cars';
const car = { title: 'Audi A4 B9', clientId: 7 };

describe('авто СТО: прив’язка до клієнта', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  async function serverWith(db: Db) {
    server = await startServer((app) => app.use('/api/station', stationRoutes(db)));
    return server;
  }

  it.each([
    ['POST', CARS],
    ['PUT', `${CARS}/5`],
  ])('чужий клієнт — 404: %s %s', async (method, path) => {
    const res = await (await serverWith(dbSelecting([]))).request(path, { as: stoOwner, method, body: car });
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('Клієнта не знайдено');
  });

  it('некоректний id клієнта — 400', async () => {
    const res = await (await serverWith(unreachableDb)).request(CARS, { as: stoOwner, method: 'POST', body: { ...car, clientId: 'x' } });
    expect(res.status).toBe(400);
  });

  it('авто без клієнта — як раніше', async () => {
    const res = await (
      await serverWith(unreachableDb)
    ).request(CARS, { as: stoOwner, method: 'POST', body: { title: 'Audi A4 B9', clientId: null } });
    expect(res.status).toBe(DB_REACHED);
  });
});

describe('авто СТО: пошук за телефоном власника', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  it('знаходить нормалізований телефон за цифрами, як їх набрали', async () => {
    const { db, log } = recordingDb(() => []);
    server = await startServer((app) => app.use('/api/station', stationRoutes(db)));
    await server.request(`${CARS}?q=${encodeURIComponent('067 123')}`, { as: stoOwner });
    const query = log.find((q) => q.text.includes('from "cars"'))!;
    expect(query.text).toContain('regexp_replace');
    expect(query.values).toContain('%067123%');
  });
});

describe('авто СТО: власник авто — з картки клієнта', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  const CLIENT_ID = 7;
  const now = new Date();
  const clientRow = [CLIENT_ID, stoOwner.stationId, 'private', 'Іван Петренко', '+380671234567', null, null, null, [], 0, null, false, now, now];
  const isPhoneLookup = (text: string) => text.startsWith('select "id" from "clients"');
  const isClientCard = (text: string) => text.startsWith('select "id", "station_id"') && text.includes('from "clients"');

  async function send(method: string, path: string, body: object, carClientId: number | null = null) {
    const recording = recordingDb((q) => {
      if (q.text.startsWith('select "client_id" from "cars"')) return [[carClientId]];
      if (isPhoneLookup(q.text)) return [[CLIENT_ID]];
      if (isClientCard(q.text)) return [clientRow];
      return [];
    });
    server = await startServer((app) => app.use('/api/station', stationRoutes(recording.db)));
    await server.request(path, { as: stoOwner, method, body });
    return recording.log;
  }
  const carWrite = (log: Query[]) => log.find((q) => /^(insert into|update) "cars"/.test(q.text))!;

  it('PUT без clientId: авто лишається за своїм клієнтом, ім’я й телефон — з його картки', async () => {
    const log = await send('PUT', `${CARS}/5`, { title: 'Audi A4 B9', ownerName: 'Хтось інший', ownerPhone: '0500000000' }, CLIENT_ID);
    expect(carWrite(log).values).toEqual(expect.arrayContaining(['Іван Петренко', '+380671234567', CLIENT_ID]));
    expect(carWrite(log).values).not.toContain('Хтось інший');
  });

  it('без clientId, але з телефоном наявного клієнта — авто прив’язується до нього', async () => {
    const log = await send('POST', CARS, { title: 'Audi A4 B9', ownerName: 'Іван', ownerPhone: '067 123 45 67' });
    expect(carWrite(log).values).toEqual(expect.arrayContaining([CLIENT_ID, 'Іван Петренко']));
  });

  it('картка клієнта без телефону — набраний телефон власника авто лишається', async () => {
    const clientWithoutPhone = [...clientRow];
    clientWithoutPhone[4] = null;
    const recording = recordingDb((q) => (isClientCard(q.text) ? [clientWithoutPhone] : []));
    server = await startServer((app) => app.use('/api/station', stationRoutes(recording.db)));
    await server.request(CARS, { as: stoOwner, method: 'POST', body: { title: 'Audi A4 B9', ownerPhone: '067 123 45 67', clientId: CLIENT_ID } });
    expect(carWrite(recording.log).values).toEqual(expect.arrayContaining(['Іван Петренко', '067 123 45 67']));
  });

  it('clientId: null — явно без клієнта, телефоном не шукаємо', async () => {
    const log = await send('POST', CARS, { title: 'Audi A4 B9', ownerName: 'Іван', ownerPhone: '067 123 45 67', clientId: null });
    expect(log.some((q) => isPhoneLookup(q.text))).toBe(false);
    expect(carWrite(log).values).toContain('Іван');
  });
});
