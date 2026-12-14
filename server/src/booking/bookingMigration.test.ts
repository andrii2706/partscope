import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(new URL('../../drizzle/0014_booking_kinds_and_parts.sql', import.meta.url), 'utf8');
const statements = migration.split('--> statement-breakpoint').map((s) => s.trim());
const backfill = statements.find((s) => s.includes('UPDATE "bookings"')) ?? '';

describe('міграція 0014: ТО чи поломка, підбір деталей до записів', () => {
  it('наявні записи стають плановим ТО', () => {
    expect(migration).toContain(`ADD COLUMN "kind" text DEFAULT 'maintenance' NOT NULL`);
  });

  it('клієнта запису бере з авто того самого кабінету й не перезаписує вже вказаного', () => {
    expect(backfill).toContain('"cars"."station_id" = "bookings"."station_id"');
    expect(backfill).toContain('"bookings"."client_id" IS NULL');
  });

  it('лише додає: нічого не видаляє, не перейменовує й не змінює типів', () => {
    expect(migration).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN|TRUNCATE/i);
    expect(statements.filter((s) => /^DELETE\b/i.test(s))).toEqual([]);
  });
});
