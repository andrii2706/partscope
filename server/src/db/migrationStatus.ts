/**
 * Чи застосовано всі міграції з папки drizzle/. Без цього сервер стартує,
 * а падає вже на пошуку («column "attrs" does not exist»).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import type { Db } from './client.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// src/db -> ../../drizzle ; dist/db -> ../../drizzle ; у збірці для Vercel шлях задає сама збірка (MIGRATIONS_DIR)
export const MIGRATIONS_FOLDER = process.env.MIGRATIONS_DIR || path.resolve(here, '../../drizzle');

interface JournalEntry {
  tag: string;
  when: number;
}

export function journal(folder = MIGRATIONS_FOLDER): JournalEntry[] {
  const raw = JSON.parse(readFileSync(path.join(folder, 'meta', '_journal.json'), 'utf8')) as { entries?: JournalEntry[] };
  return raw.entries ?? [];
}

/** Міграції, яких ще немає в базі (порівнюємо з часом останньої застосованої, як це робить drizzle) */
export function pendingFrom(entries: JournalEntry[], lastAppliedAt: number | null): string[] {
  return entries.filter((e) => lastAppliedAt === null || e.when > lastAppliedAt).map((e) => e.tag);
}

export async function pendingMigrations(db: Db, folder = MIGRATIONS_FOLDER): Promise<string[]> {
  let last: number | null = null;
  try {
    const res = await db.execute(sql`select max(created_at)::bigint as last from drizzle.__drizzle_migrations`);
    const v = (res.rows[0] as { last: string | number | null } | undefined)?.last;
    last = v === null || v === undefined ? null : Number(v);
  } catch (err) {
    // Таблиці (чи схеми) міграцій ще немає — не застосовано жодної.
    // Інші помилки (база не запущена, неправильний пароль) — показати як є, а не як «немає міграцій»
    const e = err as { code?: string; cause?: { code?: string } };
    const code = e.code ?? e.cause?.code;
    if (code !== '42P01' && code !== '3F000') throw err;
    last = null;
  }
  return pendingFrom(journal(folder), last);
}
