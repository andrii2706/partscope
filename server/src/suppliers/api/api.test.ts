import { describe, expect, it, vi } from 'vitest';
import type { SupplierApiConfig } from '../../db/schema.js';
import { extractItems, fillTemplate, genericJson, getPath, itemsToLines } from './adapters.js';

process.env.ALLOW_PRIVATE_FEEDS = 'true';

const CFG: SupplierApiConfig = {
  adapter: 'generic-json',
  method: 'GET',
  url: 'https://api.example.com/search?code={number}&brand={brand}',
  itemsPath: 'data.offers',
  fields: { brand: 'maker.name', number: 'code', name: 'title', price: 'price.uah', quantity: 'stock', delivery: 'days' },
  priceFactor: 1.1,
};

const BODY = {
  data: {
    offers: [
      { maker: { name: 'TRW' }, code: 'GDB 1550', title: 'Колодки гальмівні передні', price: { uah: 1000 }, stock: 4, days: 2 },
      { maker: { name: 'BOSCH' }, code: '0 986 494 525', title: 'Колодки', price: { uah: '1 250,50' }, stock: '>10', days: null },
      { maker: { name: 'X' }, code: '', price: { uah: 5 } },
    ],
  },
};

describe('API постачальника: універсальний JSON', () => {
  it('шаблони: номер кодується в URL і екранується в JSON', () => {
    expect(fillTemplate('https://a/x?q={number}&b={brand}', { number: 'GDB 1550/A', brand: 'TRW' }, 'url')).toBe(
      'https://a/x?q=GDB%201550%2FA&b=TRW',
    );
    expect(fillTemplate('{"code":"{number}"}', { number: 'a"b' }, 'json')).toBe('{"code":"a\\"b"}');
  });

  it('шляхи в JSON і пошук масиву', () => {
    expect(getPath({ a: [{ b: 7 }] }, 'a.0.b')).toBe(7);
    expect(extractItems({ meta: 1, rows: [{ x: 1 }] })).toEqual([{ x: 1 }]);
    expect(() => extractItems({ a: 1 }, 'data.items')).toThrow(/масиву/);
  });

  it('позиції → рядки з множником ціни; без номера — відкидаються', () => {
    const lines = itemsToLines(extractItems(BODY, CFG.itemsPath), CFG, 1);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({
      brand: 'TRW',
      number: 'GDB 1550',
      name: 'Колодки гальмівні передні',
      price: 1100,
      quantity: 4,
      deliveryDays: 2,
    });
    expect(lines[1]?.price).toBeCloseTo(1375.55, 2);
    expect(lines[1]?.deliveryDays).toBe(1);
  });

  it('запит GET з авторизацією; 404 — порожньо; 401 — зрозуміла помилка', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(BODY)));
    const r = await genericJson.query(
      CFG,
      { type: 'bearer', token: 't0k' },
      { number: 'GDB1550', brand: 'TRW' },
      1,
      fetchMock as unknown as typeof fetch,
    );
    expect(r.itemsFound).toBe(3);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe('https://api.example.com/search?code=GDB1550&brand=TRW');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer t0k');

    const nf = await genericJson.query(CFG, null, { number: 'X1' }, 1, (async () => new Response('', { status: 404 })) as unknown as typeof fetch);
    expect(nf.lines).toEqual([]);
    await expect(
      genericJson.query(CFG, null, { number: 'X1' }, 1, (async () => new Response('', { status: 401 })) as unknown as typeof fetch),
    ).rejects.toThrow(/ключ/);
  });

  it('POST з тілом-шаблоном', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(BODY)));
    await genericJson.query(
      { ...CFG, method: 'POST', url: 'https://api.example.com/find', body: '{"article":"{number}"}' },
      null,
      { number: 'GDB1550' },
      1,
      fetchMock as unknown as typeof fetch,
    );
    const init = (fetchMock.mock.calls[0] as unknown as [URL, RequestInit])[1];
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"article":"GDB1550"}');
  });
});
