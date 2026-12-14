/**
 * Підключення до бази постачальника: прайс CSV, Excel (XLSX), XML/YML або JSON-API за посиланням.
 *
 * Більшість дистриб'юторів дають партнерам (СТО, магазинам) персональне посилання на прайс
 * або REST-ендпойнт із ключем. Ми регулярно завантажуємо його, зіставляємо позиції з каталогом
 * за номером (+ брендом) і оновлюємо таблицю offers саме для цього постачальника.
 */
import { lookup } from 'node:dns/promises';
import ExcelJS from 'exceljs';
import { XMLParser } from 'fast-xml-parser';
import { getCatalogBuilder, isOemBrand, type CatalogBuilder } from './catalogBuilder.js';
import { isIP } from 'node:net';
import { and, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { articles, offers, suppliers, type FeedMapping } from '../db/schema.js';
import { decryptJson } from '../lib/crypto.js';
import { foldText, normalizeNumber } from '../search/normalize.js';

export type FeedAuth =
  | { type: 'none' }
  | { type: 'bearer'; token: string }
  | { type: 'header'; headerName: string; token: string }
  | { type: 'basic'; username: string; password: string };

export interface FeedConfig {
  feedUrl: string;
  feedFormat: FeedFormat;
  feedMapping: FeedMapping;
  auth: FeedAuth | null;
  defaultDeliveryDays: number;
}

export const FEED_FORMATS = ['csv', 'xlsx', 'xml', 'json'] as const;
export type FeedFormat = (typeof FEED_FORMATS)[number];

export interface FeedLine {
  brand: string | null;
  number: string;
  /** Назва товару в прайсі (для нових деталей) */
  name?: string | null;
  price: number;
  quantity: number;
  deliveryDays: number | null;
}

const MAX_BYTES = 60 * 1024 * 1024;
const TIMEOUT_MS = 60_000;

// ---------- захист від запитів у внутрішню мережу (SSRF) ----------

function isPrivateIp(ip: string): boolean {
  if (ip.includes(':')) {
    const v = ip.toLowerCase();
    return v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v === '::';
  }
  const [a, b] = ip.split('.').map(Number);
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b! >= 16 && b! <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b! >= 64 && b! <= 127)
  );
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Некоректне посилання');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Підтримуються лише http/https посилання');
  if (process.env.ALLOW_PRIVATE_FEEDS === 'true') return url;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (addresses.some(isPrivateIp)) throw new Error('Посилання веде у внутрішню мережу — так не можна');
  return url;
}

// ---------- завантаження ----------

export function authHeaders(auth: FeedAuth | null): Record<string, string> {
  if (!auth || auth.type === 'none') return {};
  if (auth.type === 'bearer') return { Authorization: `Bearer ${auth.token}` };
  if (auth.type === 'header') return { [auth.headerName]: auth.token };
  return { Authorization: `Basic ${Buffer.from(`${auth.username}:${auth.password}`).toString('base64')}` };
}

/** Завантажує прайс як є (байти): текстові формати розкодовує parseFeed, XLSX — двійковий */
export async function downloadFeed(cfg: Pick<FeedConfig, 'feedUrl' | 'auth'>): Promise<Buffer> {
  const url = await assertPublicUrl(cfg.feedUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: authHeaders(cfg.auth), signal: controller.signal, redirect: 'error' });
    if (res.status === 401 || res.status === 403) throw new Error(`Постачальник відмовив у доступі (${res.status}) — перевірте логін/ключ`);
    if (!res.ok) throw new Error(`Постачальник відповів помилкою ${res.status}`);
    const len = Number(res.headers.get('content-length') ?? 0);
    if (len > MAX_BYTES) throw new Error('Прайс завеликий (понад 60 МБ)');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error('Прайс завеликий (понад 60 МБ)');
    return buf;
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw new Error('Постачальник не відповів за 60 секунд');
    if ((err as Error).message?.startsWith('fetch failed')) throw new Error('Не вдалося з’єднатися з постачальником');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- розбір ----------

/** Текст прайсу: UTF-8 (з BOM чи без), а якщо не вийшло — Windows-1251, у якій досі живе багато прайсів */
export function decodeText(buf: Buffer): string {
  const utf8 = buf.toString('utf8');
  return utf8.includes('\uFFFD') ? new TextDecoder('windows-1251').decode(buf) : utf8;
}

type XmlNode = Record<string, unknown>;

/** Рядок XML-позиції → плоский запис: атрибути й дочірні теги стають колонками */
function flattenXml(node: XmlNode): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(node)) {
    if (v === null || v === undefined) continue;
    if (typeof v !== 'object') out[k] = String(v);
    else if (!Array.isArray(v) && '#text' in (v as XmlNode)) out[k] = String((v as XmlNode)['#text']);
    else if (Array.isArray(v) && v.length && typeof v[0] !== 'object') out[k] = String(v[0]);
  }
  return out;
}

/** Найбільший масив однотипних вузлів у дереві — це і є позиції прайсу (offer, item, product, row…) */
function largestArray(node: unknown, depth = 0): XmlNode[] {
  if (!node || typeof node !== 'object' || depth > 8) return [];
  let best: XmlNode[] = [];
  for (const v of Object.values(node as XmlNode)) {
    if (Array.isArray(v)) {
      const objs = v.filter((x): x is XmlNode => !!x && typeof x === 'object');
      if (objs.length > best.length) best = objs;
      for (const x of objs.slice(0, 1)) {
        const inner = largestArray(x, depth + 1);
        if (inner.length > best.length) best = inner;
      }
    } else if (v && typeof v === 'object') {
      const inner = largestArray(v, depth + 1);
      if (inner.length > best.length) best = inner;
    }
  }
  return best;
}

/** XML і YML (yml_catalog → shop → offers → offer) */
export function parseXml(text: string, itemsPath?: string): Record<string, string>[] {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '',
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
    // Без розкриття сутностей: захист від «XML-бомб» у чужих прайсах
    processEntities: false,
    isArray: (_name, jpath) => (itemsPath ? jpath === itemsPath : false),
  });
  let data: unknown;
  try {
    data = parser.parse(text);
  } catch {
    throw new Error('Файл не схожий на XML');
  }
  let items: XmlNode[] = [];
  if (itemsPath) {
    let cur: unknown = data;
    for (const key of itemsPath.split('.').filter(Boolean)) cur = (cur as XmlNode)?.[key];
    items = Array.isArray(cur) ? (cur as XmlNode[]) : cur && typeof cur === 'object' ? [cur as XmlNode] : [];
  } else {
    items = largestArray(data);
  }
  if (!items.length) throw new Error('У XML не знайдено списку позицій — вкажіть шлях до нього (напр. yml_catalog.shop.offers.offer)');
  return items.map(flattenXml);
}

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if ('result' in v) return cellText((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
    if ('richText' in v) return (v as ExcelJS.CellRichTextValue).richText.map((t) => t.text).join('');
    if ('text' in v) return String((v as ExcelJS.CellHyperlinkValue).text);
    return '';
  }
  return String(v);
}

/** Excel (.xlsx): перший аркуш, перший заповнений рядок — заголовки */
export async function parseXlsx(buf: Buffer): Promise<Record<string, string>[]> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    throw new Error('Файл не схожий на Excel .xlsx (старі .xls попросіть зберегти як .xlsx або CSV)');
  }
  const ws = wb.worksheets.find((w) => w.actualRowCount > 0);
  if (!ws) return [];
  let header: string[] | null = null;
  const rows: Record<string, string>[] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const values = (row.values as ExcelJS.CellValue[]).slice(1).map(cellText);
    if (!header) {
      if (values.filter((v) => v.trim()).length >= 2) header = values.map((v, i) => v.trim() || `col${i + 1}`);
      return;
    }
    const rec: Record<string, string> = {};
    header.forEach((h, i) => (rec[h] = (values[i] ?? '').trim()));
    if (Object.values(rec).some(Boolean)) rows.push(rec);
  });
  return rows;
}

export function parseCsv(text: string, delimiter?: string): Record<string, string>[] {
  const firstLine = text.slice(0, text.indexOf('\n') > 0 ? text.indexOf('\n') : text.length);
  const delim = delimiter || ([';', '\t', ',', '|'] as const).map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0]![0];

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);

  const [header, ...body] = rows;
  if (!header) return [];
  const keys = header.map((h) => h.replace(/^﻿/, '').trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

export function parseJson(text: string, itemsPath?: string): Record<string, unknown>[] {
  let data: unknown = JSON.parse(text);
  if (itemsPath) {
    for (const key of itemsPath.split('.').filter(Boolean)) data = (data as Record<string, unknown>)?.[key];
  } else if (!Array.isArray(data) && data && typeof data === 'object') {
    // перший масив у відповіді — найчастіше це і є позиції
    data = Object.values(data).find(Array.isArray) ?? [];
  }
  if (!Array.isArray(data)) throw new Error('У відповіді не знайдено масиву позицій — вкажіть шлях до нього');
  return data.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');
}

const GUESS: Record<keyof Omit<FeedMapping, 'delimiter' | 'itemsPath'>, string[]> = {
  brand: ['brand', 'бренд', 'виробник', 'производитель', 'manufacturer', 'maker', 'марка', 'vendor'],
  number: [
    'number',
    'артикул',
    'код',
    'article',
    'partnumber',
    'part_number',
    'sku',
    'номер',
    'catalog_number',
    'vendorcode',
    'vendor_code',
    'oem',
    'code',
  ],
  price: ['price', 'ціна', 'цена', 'price_uah', 'cost', 'вартість', 'стоимость'],
  name: ['name', 'назва', 'найменування', 'наименование', 'товар', 'title', 'product', 'description', 'опис', 'описание'],
  quantity: ['quantity', 'qty', 'кількість', 'количество', 'наявність', 'наличие', 'stock', 'залишок', 'остаток', 'stock_quantity', 'available'],
  delivery: ['delivery', 'термін', 'срок', 'delivery_days', 'days', 'доставка'],
};

export function guessMapping(columns: string[]): FeedMapping {
  const out: FeedMapping = {};
  for (const [field, variants] of Object.entries(GUESS) as Array<[keyof typeof GUESS, string[]]>) {
    const hit = guessColumn(columns, variants);
    if (hit) out[field] = hit;
  }
  return out;
}

const columnKey = (name: string) => foldText(name).replace(/\s+/g, '_');

/** Колонка, назва якої збігається з одним із варіантів: спершу точний збіг, потім входження */
export function guessColumn(columns: string[], variants: string[]): string | undefined {
  return exactColumn(columns, variants) ?? partialColumn(columns, variants);
}

function exactColumn(columns: string[], variants: string[]): string | undefined {
  return columns.find((c) => variants.some((v) => columnKey(c) === columnKey(v)));
}

function partialColumn(columns: string[], variants: string[]): string | undefined {
  return columns.find((c) => variants.some((v) => columnKey(c).includes(foldText(v))));
}

export function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v
    .replace(/\s| /g, '')
    .replace(',', '.')
    .replace(/[^0-9.\-]/g, '');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** «>10», «є», «в наявності» → кількість */
export function toQuantity(v: unknown): number {
  const n = toNumber(v);
  if (n !== null) return Math.max(0, Math.floor(n));
  if (typeof v === 'string' && /є|есть|yes|true|так|в наявн|в наличии|\+/i.test(v)) return 1;
  return 0;
}

export function toFeedLines(rows: Record<string, unknown>[], m: FeedMapping, defaultDelivery: number): FeedLine[] {
  if (!m.number || !m.price) throw new Error('Не вказано колонки з номером і ціною');
  const out: FeedLine[] = [];
  for (const r of rows) {
    const number = String(r[m.number] ?? '').trim();
    const price = toNumber(r[m.price]);
    if (!number || price === null || price <= 0) continue;
    out.push({
      brand: m.brand ? String(r[m.brand] ?? '').trim() || null : null,
      number,
      ...(m.name
        ? {
            name:
              String(r[m.name] ?? '')
                .trim()
                .slice(0, 300) || null,
          }
        : {}),
      price: Math.round(price * 100) / 100,
      quantity: m.quantity ? toQuantity(r[m.quantity]) : 1,
      deliveryDays: m.delivery ? (toNumber(r[m.delivery]) ?? defaultDelivery) : defaultDelivery,
    });
  }
  return out;
}

export async function parseFeed(data: Buffer | string, format: FeedFormat, mapping: FeedMapping) {
  const text = () => (typeof data === 'string' ? data : decodeText(data));
  let rows: Record<string, unknown>[];
  if (format === 'xlsx') {
    if (typeof data === 'string') throw new Error('Excel-файл має бути двійковим');
    rows = await parseXlsx(data);
  } else if (format === 'xml') rows = parseXml(text(), mapping.itemsPath);
  else if (format === 'json') rows = parseJson(text(), mapping.itemsPath);
  else rows = parseCsv(text(), mapping.delimiter);
  const columns = rows[0] ? Object.keys(rows[0]) : [];
  return { rows, columns };
}

// ---------- синхронізація ----------

const brandKey = (b: string) => foldText(b).split(' ')[0] ?? '';

/** Артикул каталогу, з яким можна зіставити рядок прайсу */
export interface ArticleCandidate {
  id: number;
  brand: string;
  /** Нормалізований номер */
  nn: string;
  partTypeId: number;
  attrs: Record<string, string>;
}

const LOOKUP_CHUNK = 5000;

/** Артикули каталогу за нормалізованими номерами: номер → кандидати різних брендів */
export async function findArticlesByNumbers(db: Db, numbers: string[]): Promise<Map<string, ArticleCandidate[]>> {
  const byNumber = new Map<string, ArticleCandidate[]>();
  for (let i = 0; i < numbers.length; i += LOOKUP_CHUNK) {
    const found = await db
      .select({ id: articles.id, brand: articles.brand, nn: articles.numberNormalized, partTypeId: articles.partTypeId, attrs: articles.attrs })
      .from(articles)
      .where(inArray(articles.numberNormalized, numbers.slice(i, i + LOOKUP_CHUNK)));
    for (const a of found) byNumber.set(a.nn, [...(byNumber.get(a.nn) ?? []), a]);
  }
  return byNumber;
}

/**
 * Котрий із кандидатів з тим самим номером — ця деталь.
 * Бренд у прайсі пишуть по-різному («LEMFORDER», «Lemförder»): порівнюємо перше слово.
 * Без бренду в прайсі — єдиний кандидат за номером. Якщо каталог будується з прайсів,
 * інший бренд з тим самим номером — це інша деталь, а не ця.
 */
export function pickArticle<T extends Pick<ArticleCandidate, 'brand'>>(
  line: { brand: string | null },
  candidates: T[],
  opts: { catalogFromFeeds: boolean },
): T | undefined {
  const sameBrand = line.brand ? candidates.find((a) => brandKey(a.brand) === brandKey(line.brand!)) : undefined;
  if (sameBrand) return sameBrand;
  const onlyCandidate = candidates.length === 1 && (!opts.catalogFromFeeds || !line.brand);
  return onlyCandidate ? candidates[0] : undefined;
}

export interface SyncResult {
  total: number;
  matched: number;
  /** Нових деталей, доданих у каталог із цього прайсу */
  created: number;
  unmatched: number;
  unmatchedSample: string[];
}

/** Зіставлення позицій прайсу з артикулами каталогу і запис у offers */
export async function applyFeedLines(
  db: Db,
  supplierId: number,
  lines: FeedLine[],
  catalog: CatalogBuilder | null = getCatalogBuilder(),
  /** Часткове оновлення (API за номером): прибирати застарілі пропозиції лише для цих номерів */
  opts: { onlyNumbers?: string[] } = {},
): Promise<SyncResult> {
  const byNumber = new Map<string, FeedLine[]>();
  for (const l of lines) {
    const n = normalizeNumber(l.number);
    if (n.length < 3) continue;
    byNumber.set(n, [...(byNumber.get(n) ?? []), l]);
  }
  const numbers = [...byNumber.keys()];
  const upserts = new Map<number, { price: number; quantity: number; deliveryDays: number }>();
  const unmatched: string[] = [];
  // Рядки, яких немає в каталозі, але є бренд і назва — стануть новими деталями
  const toCreate = new Map<string, { line: FeedLine; nn: string }>();
  const retype = new Map<number, string>();
  const fillAttrs = new Map<number, Record<string, string>>();
  let unmatchedCount = lines.length - [...byNumber.values()].reduce((n, l) => n + l.length, 0);

  const candidates = await findArticlesByNumbers(db, numbers);
  for (const n of numbers) {
    const arts = candidates.get(n) ?? [];
    for (const line of byNumber.get(n)!) {
      const art = pickArticle(line, arts, { catalogFromFeeds: !!catalog });
      if (!art && catalog && line.brand && line.name) {
        const key = `${brandKey(line.brand)}|${n}`;
        const prev = toCreate.get(key);
        if (!prev || line.price < prev.line.price) toCreate.set(key, { line, nn: n });
        continue;
      }
      if (!art) {
        unmatchedCount++;
        if (unmatched.length < 20) unmatched.push([line.brand, line.number].filter(Boolean).join(' '));
        continue;
      }
      // Раніше не розпізнали тип (словник поповнили) — спробуємо ще раз за назвою з прайсу
      if (catalog?.otherTypeId && art.partTypeId === catalog.otherTypeId && line.name && !retype.has(art.id)) retype.set(art.id, line.name);
      // Параметри варіанта (шліци, ремонтний розмір…) беремо з назви, якщо в деталі їх ще немає
      else if (catalog?.variants && line.name && Object.keys(art.attrs ?? {}).length === 0 && !fillAttrs.has(art.id)) {
        const attrs = catalog.variants(art.partTypeId, line.name);
        if (Object.keys(attrs).length) fillAttrs.set(art.id, attrs);
      }
      const prev = upserts.get(art.id);
      // Кілька рядків на одну позицію — беремо дешевший
      if (!prev || line.price < prev.price) upserts.set(art.id, { price: line.price, quantity: line.quantity, deliveryDays: line.deliveryDays ?? 1 });
    }
  }

  let reclassified = 0;
  if (catalog && retype.size) {
    for (const [id, name] of retype) {
      const c = catalog.classify(name);
      if (!c.recognized) continue;
      await db
        .update(articles)
        .set({ partTypeId: c.partTypeId, side: c.side, axle: c.axle, attrs: c.attrs ?? {} })
        .where(eq(articles.id, id));
      reclassified++;
    }
  }
  for (const [id, attrs] of fillAttrs) await db.update(articles).set({ attrs }).where(eq(articles.id, id));

  let created = 0;
  if (catalog && toCreate.size) {
    const rows = [...toCreate.values()].map(({ line, nn }) => {
      const c = catalog.classify(line.name!);
      return {
        brand: line.brand!.trim(),
        number: line.number.trim(),
        numberNormalized: nn,
        name: line.name!,
        partTypeId: c.partTypeId,
        side: c.side,
        axle: c.axle,
        isOem: isOemBrand(line.brand!),
        isDemo: false,
        attrs: c.attrs ?? {},
        _line: line,
      };
    });
    for (let i = 0; i < rows.length; i += 1000) {
      const chunk = rows.slice(i, i + 1000);
      const inserted = await db
        .insert(articles)
        .values(chunk.map(({ _line, ...r }) => r))
        .onConflictDoNothing()
        .returning({ id: articles.id, brand: articles.brand, nn: articles.numberNormalized });
      created += inserted.length;
      const idByKey = new Map(inserted.map((a) => [`${a.brand}|${a.nn}`, a.id]));
      for (const r of chunk) {
        const id = idByKey.get(`${r.brand}|${r.numberNormalized}`);
        if (!id) continue;
        upserts.set(id, { price: r._line.price, quantity: r._line.quantity, deliveryDays: r._line.deliveryDays ?? 1 });
      }
    }
  }

  const now = new Date();
  const values = [...upserts].map(([articleId, v]) => ({
    articleId,
    supplierId,
    priceUah: v.price,
    quantity: v.quantity,
    deliveryDays: v.deliveryDays,
    updatedAt: now,
  }));
  await db.transaction(async (tx) => {
    for (let i = 0; i < values.length; i += 2000) {
      await tx
        .insert(offers)
        .values(values.slice(i, i + 2000))
        .onConflictDoUpdate({
          target: [offers.articleId, offers.supplierId],
          set: {
            priceUah: sql`excluded.price_uah`,
            quantity: sql`excluded.quantity`,
            deliveryDays: sql`excluded.delivery_days`,
            updatedAt: sql`excluded.updated_at`,
          },
        });
    }
    // Те, чого вже немає в прайсі, прибираємо (для API — лише серед запитаних номерів)
    if (opts.onlyNumbers) {
      if (opts.onlyNumbers.length)
        await tx
          .delete(offers)
          .where(
            and(
              eq(offers.supplierId, supplierId),
              lt(offers.updatedAt, now),
              inArray(offers.articleId, tx.select({ id: articles.id }).from(articles).where(inArray(articles.numberNormalized, opts.onlyNumbers))),
            ),
          );
    } else {
      await tx.delete(offers).where(and(eq(offers.supplierId, supplierId), lt(offers.updatedAt, now)));
    }
  });

  if ((created || reclassified) && catalog) await catalog.onCreated(created);
  return { total: lines.length, matched: upserts.size - created, created, unmatched: unmatchedCount, unmatchedSample: unmatched };
}

export async function supplierFeedConfig(db: Db, supplierId: number): Promise<FeedConfig & { id: number; name: string }> {
  const [s] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
  if (!s) throw new Error('Постачальника не знайдено');
  if (s.connector === 'api') throw new Error('Ціни з API оновлюються самі, коли деталь шукають за номером або відкривають');
  if (s.connector !== 'feed' || !s.feedUrl) throw new Error('Для цього постачальника не налаштовано посилання на базу');
  return {
    id: s.id,
    name: s.name,
    feedUrl: s.feedUrl,
    feedFormat: s.feedFormat,
    feedMapping: s.feedMapping,
    auth: decryptJson<FeedAuth>(s.credentialsEnc),
    defaultDeliveryDays: s.defaultDeliveryDays,
  };
}

export async function syncSupplier(db: Db, supplierId: number): Promise<SyncResult> {
  try {
    const cfg = await supplierFeedConfig(db, supplierId);
    const raw = await downloadFeed(cfg);
    const { rows, columns } = await parseFeed(raw, cfg.feedFormat, cfg.feedMapping);
    const mapping = { ...guessMapping(columns), ...cfg.feedMapping };
    const lines = toFeedLines(rows, mapping, cfg.defaultDeliveryDays);
    const result = await applyFeedLines(db, supplierId, lines);
    await db
      .update(suppliers)
      .set({
        lastSyncAt: new Date(),
        lastSyncStatus: 'ok',
        lastSyncMessage:
          `Позицій у прайсі: ${result.total}, зіставлено з каталогом: ${result.matched}` +
          (result.created ? `, нових деталей у каталозі: ${result.created}` : ''),
      })
      .where(eq(suppliers.id, supplierId));
    return result;
  } catch (err) {
    await db
      .update(suppliers)
      .set({ lastSyncAt: new Date(), lastSyncStatus: 'error', lastSyncMessage: (err as Error).message })
      .where(eq(suppliers.id, supplierId));
    throw err;
  }
}

/** Оновити прайси, яким уже час (за «оновлювати кожні N год» постачальника). Повертає, скільки оновлено. */
export async function syncDueFeeds(db: Db, opts: { deadline?: number } = {}): Promise<{ synced: number; failed: number; skipped: number }> {
  const due = await db
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(
      and(
        eq(suppliers.connector, 'feed'),
        sql`${suppliers.feedUrl} is not null`,
        or(isNull(suppliers.lastSyncAt), sql`${suppliers.lastSyncAt} < now() - make_interval(hours => ${suppliers.syncEveryHours})`),
      ),
    )
    .orderBy(sql`${suppliers.lastSyncAt} asc nulls first`);
  let synced = 0;
  let failed = 0;
  for (const [i, s] of due.entries()) {
    // На Vercel функція має ліміт часу: решта прайсів — наступного запуску
    if (opts.deadline && Date.now() > opts.deadline) return { synced, failed, skipped: due.length - i };
    try {
      await syncSupplier(db, s.id);
      synced++;
    } catch (err) {
      failed++;
      console.warn(`[feed] постачальник ${s.id}: ${(err as Error).message}`);
    }
  }
  return { synced, failed, skipped: 0 };
}

/** Фонове оновлення у звичайному процесі: раз на 15 хв перевіряємо, чий прайс застарів */
export function startFeedScheduler(db: Db): NodeJS.Timeout {
  void syncDueFeeds(db).catch(() => {});
  return setInterval(() => void syncDueFeeds(db).catch(() => {}), 15 * 60_000);
}
