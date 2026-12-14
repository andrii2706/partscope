import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { personalUser, startServer, unreachableDb, type TestServer } from '../../test/httpHarness.js';
import { clientRoutes } from '../http/clientRoutes.js';
import { normalizePhone, phoneSql } from '../lib/phone.js';
import { guessClientMapping } from './importFile.js';

/** Гілки CASE з phoneSql, переписані дослівно: регулярки й довжини саме ті, що йдуть у PostgreSQL */
function phoneBySqlRule(input: string | null): string | null {
  const d = (input ?? '').replace(/[^0-9]/g, '');
  if (/^0[0-9]{9}$/.test(d)) return `+38${d}`;
  if (/^80[0-9]{9}$/.test(d)) return `+3${d}`;
  if (d.startsWith('380') && d.length !== 12) return null;
  if (d.length >= 8 && d.length <= 15) return `+${d}`;
  return null;
}

const SQL_BRANCHES = [
  "WHEN d ~ '^0[0-9]{9}$' THEN '+38' || d",
  "WHEN d ~ '^80[0-9]{9}$' THEN '+3' || d",
  "WHEN d LIKE '380%' AND length(d) <> 12 THEN NULL",
  "WHEN length(d) BETWEEN 8 AND 15 THEN '+' || d",
];

describe('phoneSql: переписані гілки — ті самі, що в SQL', () => {
  it.each(SQL_BRANCHES)('%s', (branch) => {
    expect(phoneSql('x')).toContain(branch);
  });
});

describe('normalizePhone і правило SQL дають той самий телефон', () => {
  it.each([
    null,
    '',
    '1234567',
    '12345678',
    '123456789012345',
    '1234567890123456',
    '0671234567',
    '067123456',
    '06712345678',
    '80671234567',
    '8067123456',
    '380671234567',
    '38067123456',
    '3806712345678',
    '+38 (067) 123-45-67',
    '+48 600 123 456',
    'тел. 067-123-45-67 (Іван)',
    '00380671234567',
  ])('«%s»', (input) => {
    expect(normalizePhone(input)).toBe(phoneBySqlRule(input));
  });
});

describe('імпорт клієнтів: особистому кабінету — 403', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startServer((app) => app.use('/api/station/clients', clientRoutes(unreachableDb)));
  });
  afterAll(() => server.close());

  it('без файлу', async () => {
    const res = await server.request('/api/station/clients/import', { as: personalUser, method: 'POST', body: {} });
    expect(res.status).toBe(403);
  });
});

describe('guessClientMapping: порядок колонок не міняє, що чим є', () => {
  const columns = ['Тип клієнта', 'Назва клієнта', 'Телефон'];

  it('ім’я — з колонки назви, а не з колонки типу', () => {
    expect(guessClientMapping(columns).name).toBe('Назва клієнта');
  });

  it('тип — з колонки типу', () => {
    expect(guessClientMapping(columns).kind).toBe('Тип клієнта');
  });
});
