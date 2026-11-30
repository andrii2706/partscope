import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../db/client.js';
import type { Notifier } from '../notify/notifier.js';
import type { SearchService } from '../search/searchService.js';
import { opsRoutes } from './opsRoutes.js';

let base = '';
let close: () => void;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api', opsRoutes({} as Db, {} as SearchService, {} as Notifier, null));
  const srv = app.listen(0);
  await new Promise((r) => srv.once('listening', r));
  base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  close = () => srv.close();
});
afterAll(() => close());

describe('службові адреси для Vercel', () => {
  it('cron оновлення прайсів без ключа не запускається', async () => {
    const res = await fetch(`${base}/api/cron/feeds`);
    expect(res.status).toBe(401);
    const res2 = await fetch(`${base}/api/cron/feeds`, { headers: { authorization: 'Bearer wrong-secret' } });
    expect(res2.status).toBe(401);
  });

  it('вебхук Telegram без бота й секрету відхиляє запит', async () => {
    const res = await fetch(`${base}/api/telegram/webhook`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'x' },
      body: '{}',
    });
    expect(res.status).toBe(401);
  });
});
