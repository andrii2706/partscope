import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { phoneSql } from '../lib/phone.js';

const migration = readFileSync(new URL('../../drizzle/0012_client_databases.sql', import.meta.url), 'utf8');
const statements = migration.split('--> statement-breakpoint').map((s) => s.trim());
const backfill = statements.find((s) => s.includes('INSERT INTO "clients"')) ?? '';
const linkCars = statements.find((s) => s.includes('UPDATE "cars"')) ?? '';

describe('міграція 0012: клієнти СТО з телефонів власників авто', () => {
  it('нормалізує телефон тим самим правилом, що й normalizePhone', () => {
    expect(backfill).toContain(phoneSql('c.owner_phone'));
    expect(linkCars).toContain(phoneSql('c.owner_phone'));
  });

  it('створює клієнтів лише для кабінетів СТО', () => {
    expect(backfill).toMatch(/s\.kind = 'sto'/);
  });

  it('один клієнт на телефон у кабінеті', () => {
    expect(backfill).toContain('DISTINCT ON (c.station_id, p.phone)');
    expect(backfill).toContain('ON CONFLICT DO NOTHING');
  });

  it('прив’язує авто лише до клієнта свого кабінету', () => {
    expect(linkCars).toContain('cl.station_id = c.station_id');
    expect(linkCars).toContain('c.client_id IS NULL');
  });

  it('нічого не видаляє й не перейменовує', () => {
    expect(migration).not.toMatch(/\b(DROP|RENAME)\b/i);
  });
});
