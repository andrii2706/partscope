/** Повторний імпорт оновлює наявних клієнтів: те, чого у файлі немає, лишається як було */
import { describe, expect, it } from 'vitest';
import { toClientLines } from './importFile.js';
import { mergeImportedClient, type StoredClientFields } from './importPlan.js';

const PHONE = '+380671234567';

const stored: StoredClientFields = {
  name: 'Олена Коваль',
  email: 'olena@test.ua',
  city: 'Київ',
  notes: 'бере оптом',
  tags: ['опт'],
  discountPct: 5,
  kind: 'sto',
};

function reimport(rows: Record<string, unknown>[], mapping: Record<string, string>): StoredClientFields {
  const [line] = toClientLines(rows, mapping).lines;
  return mergeImportedClient(stored, line!, 'shop');
}

describe('повторний імпорт: порожнє лишає збережене', () => {
  it('файл без колонки імені (лише телефон і знижка) не затирає ім’я телефоном', () => {
    const merged = reimport([{ phone: '067 123 45 67', discount: '10' }], { phone: 'phone', discount: 'discount' });
    expect(merged.name).toBe(stored.name);
  });

  it('порожня клітинка імені не затирає ім’я телефоном', () => {
    const merged = reimport([{ name: '', phone: PHONE }], { name: 'name', phone: 'phone' });
    expect(merged.name).toBe(stored.name);
  });

  it('нове ім’я у файлі замінює збережене', () => {
    const merged = reimport([{ name: 'Олена К.', phone: PHONE }], { name: 'name', phone: 'phone' });
    expect(merged.name).toBe('Олена К.');
  });

  it('порожня клітинка типу лишає збережений тип', () => {
    const merged = reimport([{ name: 'Олена', phone: PHONE, kind: '' }], { name: 'name', phone: 'phone', kind: 'kind' });
    expect(merged.kind).toBe('sto');
  });

  it('порожня клітинка знижки лишає збережену', () => {
    const merged = reimport([{ name: 'Олена', phone: PHONE, discount: '' }], { name: 'name', phone: 'phone', discount: 'discount' });
    expect(merged.discountPct).toBe(5);
  });
});
