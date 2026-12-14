/**
 * Імпорт залишків складу з Excel/CSV: той самий розбір файлів і зіставлення з каталогом, що й для прайсів постачальників.
 */
import type { FeedMapping } from '../db/schema.js';
import { normalizeNumber } from '../search/normalize.js';
import {
  guessColumn,
  guessMapping,
  parseFeed,
  pickArticle,
  toNumber,
  toQuantity,
  type ArticleCandidate,
  type FeedFormat,
} from '../suppliers/feed.js';

export interface StockLine {
  brand: string | null;
  number: string;
  name: string | null;
  priceUah: number;
  /** null — у файлі немає колонки кількості, залишок не змінюємо */
  quantity: number | null;
  costUah: number | null;
  minQty: number | null;
  location: string | null;
}

/** Ціна й кількості рядка — те, що імпорт записує в позицію складу */
export type StockValues = Pick<StockLine, 'priceUah' | 'quantity' | 'costUah' | 'minQty' | 'location'>;

export interface StockMapping extends Pick<FeedMapping, 'brand' | 'number' | 'name' | 'price' | 'quantity'> {
  cost?: string;
  minQty?: string;
  location?: string;
}

export interface MatchedStockLine {
  articleId: number;
  line: StockLine;
}

const EXTRA_COLUMNS: Record<'cost' | 'minQty' | 'location', string[]> = {
  cost: ['собівартість', 'себестоимость', 'закупівельна ціна', 'закупочная цена', 'вхідна ціна', 'cost', 'purchase_price'],
  minQty: ['мін залишок', 'мінімальний залишок', 'мінімум', 'минимум', 'min_qty', 'min', 'minimum'],
  location: ['місце', 'комірка', 'полиця', 'стелаж', 'ячейка', 'место', 'location', 'shelf'],
};

const FORMAT_BY_EXTENSION: Record<string, FeedFormat> = { xlsx: 'xlsx', csv: 'csv', txt: 'csv', xml: 'xml', json: 'json' };
const MAX_TEXT = 300;

export function guessStockMapping(columns: string[]): StockMapping {
  const { brand, number, name, price, quantity } = guessMapping(columns);
  const mapping: StockMapping = { brand, number, name, price, quantity };
  for (const [field, variants] of Object.entries(EXTRA_COLUMNS) as Array<[keyof typeof EXTRA_COLUMNS, string[]]>) {
    const column = guessColumn(columns, variants);
    if (column && column !== price && column !== quantity) mapping[field] = column;
  }
  return mapping;
}

function textCell(row: Record<string, unknown>, column: string | undefined): string | null {
  if (!column) return null;
  return (
    String(row[column] ?? '')
      .trim()
      .slice(0, MAX_TEXT) || null
  );
}

function numberCell(row: Record<string, unknown>, column: string | undefined): number | null {
  return column ? toNumber(row[column]) : null;
}

const roundMoney = (n: number) => Math.round(n * 100) / 100;

function toStockLine(row: Record<string, unknown>, m: StockMapping & { number: string; price: string }): StockLine | null {
  const number = textCell(row, m.number);
  const price = numberCell(row, m.price);
  if (!number || price === null || price <= 0) return null;
  const cost = numberCell(row, m.cost);
  const minQty = numberCell(row, m.minQty);
  return {
    brand: textCell(row, m.brand),
    number,
    name: textCell(row, m.name),
    priceUah: roundMoney(price),
    quantity: m.quantity ? toQuantity(row[m.quantity]) : null,
    costUah: cost !== null && cost >= 0 ? roundMoney(cost) : null,
    minQty: minQty !== null && minQty >= 0 ? Math.floor(minQty) : null,
    location: textCell(row, m.location),
  };
}

export function toStockLines(rows: Record<string, unknown>[], mapping: StockMapping): { lines: StockLine[]; skipped: number } {
  const { number, price } = mapping;
  if (!number || !price) throw new Error('У файлі не знайдено колонок з номером деталі й ціною (напр. «Артикул» і «Ціна»)');
  const lines: StockLine[] = [];
  for (const row of rows) {
    const parsed = toStockLine(row, { ...mapping, number, price });
    if (parsed) lines.push(parsed);
  }
  return { lines, skipped: rows.length - lines.length };
}

export function feedFormatOf(fileName: string): FeedFormat {
  const extension = fileName.toLowerCase().split('.').pop() ?? '';
  if (extension === 'xls') throw new Error('Старі файли .xls збережіть як .xlsx або CSV');
  const format = FORMAT_BY_EXTENSION[extension];
  if (!format) throw new Error('Підтримуються файли Excel (.xlsx) і CSV');
  return format;
}

export async function readStockFile(data: Buffer, fileName: string): Promise<{ lines: StockLine[]; skipped: number }> {
  const { rows, columns } = await parseFeed(data, feedFormatOf(fileName), {});
  return toStockLines(rows, guessStockMapping(columns));
}

/** Нормалізовані номери рядків — для пошуку кандидатів у каталозі */
export function lineNumbers(lines: StockLine[]): string[] {
  return [...new Set(lines.map((l) => normalizeNumber(l.number)))];
}

/** Рядки, які впізнали в каталозі, і решта — їх користувач зіставляє вручну або пропускає */
export function splitMatched(
  lines: StockLine[],
  candidates: Map<string, ArticleCandidate[]>,
  opts: { catalogFromFeeds: boolean },
): { matched: MatchedStockLine[]; unmatched: StockLine[] } {
  const matched: MatchedStockLine[] = [];
  const unmatched: StockLine[] = [];
  for (const line of lines) {
    const article = pickArticle(line, candidates.get(normalizeNumber(line.number)) ?? [], opts);
    if (article) matched.push({ articleId: article.id, line });
    else unmatched.push(line);
  }
  return { matched: uniqueByArticle(matched), unmatched };
}

/** Кілька рядків про ту саму деталь — як у таблиці: останній рядок перекриває попередні */
export function uniqueByArticle<T extends { articleId: number }>(rows: T[]): T[] {
  const byArticle = new Map<number, T>();
  for (const row of rows) byArticle.set(row.articleId, row);
  return [...byArticle.values()];
}
