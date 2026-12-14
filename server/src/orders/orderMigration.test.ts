import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { journal } from '../db/migrationStatus.js';

const MIGRATION_TAG = '0015_supplier_orders';
const migration = readFileSync(new URL(`../../drizzle/${MIGRATION_TAG}.sql`, import.meta.url), 'utf8');
const statements = migration.split('--> statement-breakpoint').map((s) => s.trim());

describe('міграція 0015: замовлення постачальнику', () => {
  it('є в журналі міграцій', () => {
    expect(journal().map((e) => e.tag)).toContain(MIGRATION_TAG);
  });

  it('створює замовлення й рядки замовлень', () => {
    expect(migration).toContain('CREATE TABLE "supplier_orders"');
    expect(migration).toContain('CREATE TABLE "supplier_order_lines"');
  });

  it('нові замовлення — зі статусом «нове»', () => {
    expect(migration).toMatch(/"status" text DEFAULT 'new' NOT NULL/);
  });

  it('рух складу посилається на замовлення, а видалене замовлення лишає журнал', () => {
    expect(migration).toMatch(/"stock_movements".*FOREIGN KEY \("order_id"\) REFERENCES "public"\."supplier_orders"\("id"\) ON DELETE set null/);
  });

  it('лише додає: нічого не видаляє, не перейменовує й не змінює типів', () => {
    expect(migration).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN|TRUNCATE/i);
  });

  it('не видаляє даних', () => {
    expect(statements.filter((s) => /^DELETE\b/i.test(s))).toEqual([]);
  });
});
