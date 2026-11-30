/**
 * Адаптери API постачальників: «спитати пропозиції за номером деталі».
 *
 * generic-json — налаштовуваний: URL і тіло з {number}/{brand}, авторизація, шляхи до полів у JSON.
 * Під конкретного постачальника (Exist, DOK, дистриб'ютори) додається свій адаптер у ADAPTERS,
 * коли буде їхня документація: він отримує ту саму конфігурацію й повертає FeedLine[].
 */
import type { SupplierApiConfig } from '../../db/schema.js';
import { assertPublicUrl, authHeaders, toFeedLines, type FeedAuth, type FeedLine } from '../feed.js';

export interface ApiQuery {
  number: string;
  brand?: string | null;
}

export interface ApiResult {
  lines: FeedLine[];
  /** Скорочена «сира» відповідь — для перевірки налаштувань у формі */
  rawSample: string;
  itemsFound: number;
}

export interface SupplierApiAdapter {
  id: string;
  label: string;
  query(cfg: SupplierApiConfig, auth: FeedAuth | null, q: ApiQuery, defaultDelivery: number, fetchImpl?: typeof fetch): Promise<ApiResult>;
}

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 5 * 1024 * 1024;

/** {number} і {brand} у шаблоні: для URL — з кодуванням, для JSON-тіла — з екрануванням */
export function fillTemplate(tpl: string, q: ApiQuery, mode: 'url' | 'json'): string {
  const enc = (v: string) => (mode === 'url' ? encodeURIComponent(v) : JSON.stringify(v).slice(1, -1));
  return tpl.replaceAll('{number}', enc(q.number)).replaceAll('{brand}', enc(q.brand ?? ''));
}

/** «data.items», «result.0.offers», «price.value» */
export function getPath(obj: unknown, path: string | undefined): unknown {
  if (!path) return obj;
  let cur: unknown = obj;
  for (const key of path.split('.').filter(Boolean)) {
    if (cur === null || cur === undefined) return undefined;
    cur = Array.isArray(cur) && /^\d+$/.test(key) ? cur[Number(key)] : (cur as Record<string, unknown>)[key];
  }
  return cur;
}

export function extractItems(data: unknown, itemsPath?: string): Record<string, unknown>[] {
  let list = getPath(data, itemsPath);
  if (!itemsPath && !Array.isArray(list) && list && typeof list === 'object') {
    list = Object.values(list as object).find(Array.isArray) ?? [];
  }
  if (!Array.isArray(list)) throw new Error('У відповіді не знайдено масиву позицій — вкажіть шлях до нього (напр. data.items)');
  return list.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');
}

/** Позиції відповіді → рядки, як у прайсі (бренд, номер, назва, ціна, кількість, термін) */
export function itemsToLines(items: Record<string, unknown>[], cfg: SupplierApiConfig, defaultDelivery: number): FeedLine[] {
  const flat = items.map((it) => {
    const row: Record<string, unknown> = {};
    for (const [field, path] of Object.entries(cfg.fields)) if (path) row[field] = getPath(it, path);
    return row;
  });
  const mapping = Object.fromEntries(
    Object.keys(cfg.fields)
      .filter((k) => cfg.fields[k as keyof typeof cfg.fields])
      .map((k) => [k, k]),
  );
  const lines = toFeedLines(flat, mapping, defaultDelivery);
  const factor = cfg.priceFactor && cfg.priceFactor > 0 ? cfg.priceFactor : 1;
  return factor === 1 ? lines : lines.map((l) => ({ ...l, price: Math.round(l.price * factor * 100) / 100 }));
}

export const genericJson: SupplierApiAdapter = {
  id: 'generic-json',
  label: 'Універсальний JSON (налаштовується)',
  async query(cfg, auth, q, defaultDelivery, fetchImpl = fetch) {
    const url = await assertPublicUrl(fillTemplate(cfg.url, q, 'url'));
    const headers: Record<string, string> = { accept: 'application/json', ...authHeaders(auth) };
    let body: string | undefined;
    if (cfg.method === 'POST') {
      headers['content-type'] = 'application/json';
      body = fillTemplate(cfg.body ?? '{"number":"{number}","brand":"{brand}"}', q, 'json');
    }
    let res: Response;
    try {
      res = await fetchImpl(url, { method: cfg.method, headers, body, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      const timeout = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
      throw new Error(timeout ? 'Постачальник не відповів за 10 секунд' : 'Не вдалося з’єднатися з API постачальника');
    }
    if (res.status === 401 || res.status === 403) throw new Error(`API відмовило в доступі (${res.status}) — перевірте ключ`);
    if (res.status === 404) return { lines: [], rawSample: '', itemsFound: 0 };
    if (!res.ok) throw new Error(`API постачальника відповіло помилкою ${res.status}`);
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new Error('Відповідь API завелика');
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('API повернуло не JSON');
    }
    const items = extractItems(data, cfg.itemsPath);
    return { lines: itemsToLines(items, cfg, defaultDelivery), rawSample: text.slice(0, 1500), itemsFound: items.length };
  },
};

/** Реєстр адаптерів. Новий постачальник з документацією → новий об'єкт тут. */
export const ADAPTERS: Record<string, SupplierApiAdapter> = {
  [genericJson.id]: genericJson,
};

export function adapterFor(id: string): SupplierApiAdapter {
  const a = ADAPTERS[id];
  if (!a) throw new Error(`Адаптер «${id}» не знайдено`);
  return a;
}
