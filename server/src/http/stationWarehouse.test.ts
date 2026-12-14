/**
 * Склад постачальника в розділі «Постачальники» і сповіщення про залишки — на рівні HTTP.
 * Справжній drizzle над клієнтом-записувачем: видно SQL, який дійшов би до бази.
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, supplierOwner, type TestServer } from '../../test/httpHarness.js';
import type { Db } from '../db/client.js';
import * as schema from '../db/schema.js';
import type { Notifier } from '../notify/notifier.js';
import { stationRoutes } from './stationRoutes.js';
import { errorHandler } from './util.js';
import { stockRoutes } from './stockRoutes.js';

interface Query {
  text: string;
  values: unknown[];
}

function recordingDb(respond: (q: Query) => unknown[][] = () => []): { db: Db; log: Query[] } {
  const log: Query[] = [];
  const client = {
    async query(config: string | { text: string; values?: unknown[] }, values?: unknown[]) {
      const q = typeof config === 'string' ? { text: config, values: values ?? [] } : { text: config.text, values: config.values ?? values ?? [] };
      log.push(q);
      const rows = respond(q);
      return { rows, rowCount: rows.length, command: '', fields: [] };
    },
  };
  return { db: drizzle(client as never, { schema }) as unknown as Db, log };
}

const STATION = supplierOwner.stationId!;
const WAREHOUSE_ID = 99;

describe('власний склад не редагується як звичайний постачальник', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  async function call(method: string, path: string, body?: unknown) {
    const { db, log } = recordingDb();
    server = await startServer((app) => app.use('/api/station', stationRoutes(db)));
    const res = await server.request(`/api/station/suppliers/${WAREHOUSE_ID}${path}`, { as: supplierOwner, method, body });
    return { res, log };
  }

  it.each([
    ['DELETE', ''],
    ['POST', '/sync'],
  ])('%s %s відсікає склад умовою connector <> stock', async (method, path) => {
    const { log } = await call(method, path);
    const query = log.find((q) => q.text.includes('from "suppliers"') || q.text.startsWith('delete from "suppliers"'))!;
    expect(query.values).toContain(schema.WAREHOUSE_CONNECTOR);
  });

  it('PUT відсікає склад умовою connector <> stock', async () => {
    const { log } = await call('PUT', '', { name: 'Склад', connector: 'link', searchUrl: 'https://x.ua/s?q={number}' });
    const update = log.find((q) => q.text.startsWith('update "suppliers"'))!;
    expect(update.text).toMatch(/"suppliers"\."connector" <> \$\d+/);
  });

  it('свій склад не вимикається в себе — 404', async () => {
    const { db } = recordingDb(({ text }) => (text.includes('from "suppliers"') ? [[WAREHOUSE_ID, 'custom', 'stock', STATION, 'shop']] : []));
    server = await startServer((app) => app.use('/api/station', stationRoutes(db)));
    const res = await server.request(`/api/station/suppliers/${WAREHOUSE_ID}/enabled`, { as: supplierOwner, method: 'PUT', body: { enabled: false } });
    expect(res.status).toBe(404);
  });

  it('склад іншого постачальника вимикається в себе', async () => {
    const { db } = recordingDb(({ text }) => (text.includes('from "suppliers"') ? [[WAREHOUSE_ID, 'custom', 'stock', 77, 'shop']] : []));
    server = await startServer((app) => app.use('/api/station', stationRoutes(db)));
    const res = await server.request(`/api/station/suppliers/${WAREHOUSE_ID}/enabled`, { as: supplierOwner, method: 'PUT', body: { enabled: false } });
    expect(res.status).toBe(200);
  });
});

describe('продаж нижче мінімуму → сповіщення постачальнику', () => {
  let server: TestServer | null = null;
  afterEach(() => server?.close());

  const now = new Date();
  const item = (qtyOnHand: number) => [5, STATION, 1, qtyOnHand, 0, null, '100.00', 3, null, now, now];
  const view = [5, 1, 'TRW', 'GDB1550', 'Колодки', 'Колодки гальмівні', 2, 0, 3, null, '100.00', null, now, []];

  function stockDb() {
    return recordingDb(({ text }) => {
      if (text.startsWith('select "id", "station_id"') && text.includes('from "stock_items"')) return [item(3)];
      if (text.startsWith('insert into "stock_movements"')) return [[1, 5, 'sale', -1, 2, 1, null, null, now]];
      if (text.startsWith('update "stock_items"')) return [item(2)];
      if (text.startsWith('select "id" from "suppliers"')) return [[WAREHOUSE_ID]];
      if (text.includes('inner join "articles"')) return [view];
      return [];
    });
  }

  function notifierSpy() {
    const calls: Array<{ stationId: number; items: unknown[] }> = [];
    const notifier = {
      stockLow: async (stationId: number, items: unknown[]) => {
        calls.push({ stationId, items });
        return 1;
      },
    } as unknown as Notifier;
    return { notifier, calls };
  }

  async function sell() {
    const { db } = stockDb();
    const { notifier, calls } = notifierSpy();
    server = await startServer((app) => app.use('/api/station/stock', stockRoutes(db, notifier)));
    const res = await server.request('/api/station/stock/5/movements', { as: supplierOwner, method: 'POST', body: { kind: 'sale', qty: 1 } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { res, calls };
  }

  it('рух записано — 201', async () => {
    expect((await sell()).res.status).toBe(201);
  });

  it('позиція у відповіді позначена «Закінчується»', async () => {
    const { res } = await sell();
    expect((await res.json()).item.state).toBe('low');
  });

  it('сповіщення йде своєму кабінету', async () => {
    const { calls } = await sell();
    expect(calls.map((c) => c.stationId)).toEqual([STATION]);
  });
});

describe('імпорт залишків з CSV: зіставлене — на склад і в пошук, решта — на ручне зіставлення', () => {
  const csv = '\uFEFFБренд;Артикул;Ціна;Кількість\nTRW;GDB 1550;1200;4\nNONAME;NOPE-1;10;1\n';

  async function importCsv() {
    const now = new Date();
    const { db, log } = recordingDb(({ text }) => {
      if (text.includes('from "articles"') && text.includes('"number_normalized" in')) return [[1, 'TRW', 'GDB1550', 7, {}]];
      if (text.startsWith('insert into "stock_items"')) return [[5]];
      if (text.startsWith('select "id", "station_id"') && text.includes('from "stock_items"')) return [[5, STATION, 1, 0, 0, null, '1200.00', 0, null, now, now]];
      if (text.startsWith('select "id" from "suppliers"')) return [[WAREHOUSE_ID]];
      return [];
    });
    const app = express();
    app.use((req, _res, next) => {
      req.auth = supplierOwner;
      next();
    });
    app.use('/api/station/stock', stockRoutes(db));
    app.use(errorHandler);
    const srv = app.listen(0);
    close = () => srv.close();
    await new Promise((resolve) => srv.once('listening', resolve));
    const form = new FormData();
    form.append('file', new Blob([csv], { type: 'text/csv' }), 'stock.csv');
    const port = (srv.address() as AddressInfo).port;
    const res = await fetch('http://127.0.0.1:' + port + '/api/station/stock/import', { method: 'POST', body: form });
    return { res, log };
  }

  let close: (() => void) | null = null;
  afterEach(() => close?.());

  it('відповідь: 1 нова позиція, 1 незіставлений рядок', async () => {
    const { res } = await importCsv();
    const body = await res.json();
    expect({ created: body.created, unmatched: body.unmatched.map((l: { number: string }) => l.number) }).toEqual({ created: 1, unmatched: ['NOPE-1'] });
  });

  it('зіставлена позиція йде в пошук з ціною й кількістю', async () => {
    const { log } = await importCsv();
    const offer = log.find((q) => q.text.startsWith('insert into "offers"'))!;
    expect(offer.values.slice(0, 4)).toEqual([1, WAREHOUSE_ID, '1200', 4]);
  });
});
