/** Імпорт клієнтів з Excel/CSV: той самий розбір файлів, що й для прайсів і залишків складу */
import type { ClientKind } from '../db/schema.js';
import { normalizePhone } from '../lib/phone.js';
import { feedFormatOf } from '../stock/importFile.js';
import { parseFeed, toNumber } from '../suppliers/feed.js';
import { CLIENT_TEXT_LIMITS, parseClientKind, splitTags } from './clientRules.js';
import { guessClientMapping, type ClientMapping } from './columnMapping.js';

export { guessClientMapping, type ClientMapping };

export interface ClientLine {
  /** Рядок файлу (заголовок — рядок 1; порожні рядки не рахуються) */
  row: number;
  /** null — у файлі імені немає: збережене не змінюємо, новому клієнту ім'ям стає телефон */
  name: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  notes: string | null;
  tags: string[];
  /** null — у файлі знижки немає, збережену не змінюємо */
  discountPct: number | null;
  /** null — тип не вказано, збережений не змінюємо */
  kind: ClientKind | null;
}

export interface RejectedRow {
  row: number;
  reason: string;
}

const MAX_TEXT = 300;
const MAX_DISCOUNT_PCT = 100;
const FIRST_DATA_ROW = 2;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class RowRejected extends Error {}

function cell(row: Record<string, unknown>, column: string | undefined, max = MAX_TEXT): string | null {
  if (!column) return null;
  return (
    String(row[column] ?? '')
      .trim()
      .slice(0, max) || null
  );
}

function phoneCell(raw: string | null): string | null {
  if (!raw) return null;
  const phone = normalizePhone(raw);
  if (!phone) throw new RowRejected(`некоректний телефон «${raw}»`);
  return phone;
}

function emailCell(raw: string | null): string | null {
  if (raw && raw.length > CLIENT_TEXT_LIMITS.email) throw new RowRejected(`email довший за ${CLIENT_TEXT_LIMITS.email} символів`);
  if (raw && !EMAIL.test(raw)) throw new RowRejected(`некоректний email «${raw}»`);
  return raw?.toLowerCase() ?? null;
}

function discountCell(raw: string | null): number | null {
  if (!raw) return null;
  const value = toNumber(raw);
  if (value === null || value < 0 || value > MAX_DISCOUNT_PCT) throw new RowRejected(`знижка має бути від 0 до 100 %, а не «${raw}»`);
  return Math.round(value * 100) / 100;
}

const kindCell = (raw: string | null): ClientKind | null => (raw ? parseClientKind(raw) : null);

function toClientLine(row: Record<string, unknown>, m: ClientMapping, rowNumber: number): ClientLine | null {
  const phone = phoneCell(cell(row, m.phone));
  const name = cell(row, m.name, CLIENT_TEXT_LIMITS.name);
  if (!name && !phone) return null;
  return {
    row: rowNumber,
    name,
    phone,
    email: emailCell(cell(row, m.email)),
    city: cell(row, m.city, CLIENT_TEXT_LIMITS.city),
    notes: cell(row, m.notes, CLIENT_TEXT_LIMITS.notes),
    tags: splitTags(cell(row, m.tags) ?? ''),
    discountPct: discountCell(cell(row, m.discount)),
    kind: kindCell(cell(row, m.kind)),
  };
}

export function toClientLines(rows: Record<string, unknown>[], mapping: ClientMapping): { lines: ClientLine[]; rejected: RejectedRow[] } {
  if (!mapping.name && !mapping.phone) throw new Error('У файлі не знайдено колонок з ім’ям або телефоном клієнта (напр. «Ім’я» і «Телефон»)');
  const lines: ClientLine[] = [];
  const rejected: RejectedRow[] = [];
  rows.forEach((row, index) => {
    const rowNumber = index + FIRST_DATA_ROW;
    try {
      const line = toClientLine(row, mapping, rowNumber);
      if (line) lines.push(line);
    } catch (err) {
      if (!(err instanceof RowRejected)) throw err;
      rejected.push({ row: rowNumber, reason: err.message });
    }
  });
  return { lines, rejected };
}

export async function readClientFile(data: Buffer, fileName: string): Promise<{ lines: ClientLine[]; rejected: RejectedRow[] }> {
  const { rows, columns } = await parseFeed(data, feedFormatOf(fileName), {});
  return toClientLines(rows, guessClientMapping(columns));
}
