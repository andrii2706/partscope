import { describe, expect, it } from 'vitest';
import type { ClientLine } from './importFile.js';
import { importedClient, mergeImportedClient, planClientImport, type StoredClientFields } from './importPlan.js';

const line = (overrides: Partial<ClientLine>): ClientLine => ({
  row: 2,
  name: 'Клієнт',
  phone: null,
  email: null,
  city: null,
  notes: null,
  tags: [],
  discountPct: null,
  kind: null,
  ...overrides,
});

describe('planClientImport', () => {
  it('новий телефон — новий клієнт', () => {
    const plan = planClientImport([line({ phone: '+380500000001' })], new Map());
    expect(plan.creates).toHaveLength(1);
    expect(plan.updates).toEqual([]);
  });

  it('телефон уже є в базі — оновлюємо того клієнта', () => {
    const plan = planClientImport([line({ phone: '+380500000001', name: 'Нове ім’я' })], new Map([['+380500000001', 7]]));
    expect(plan.updates).toEqual([{ id: 7, line: expect.objectContaining({ name: 'Нове ім’я' }) }]);
    expect(plan.creates).toEqual([]);
  });

  it('той самий телефон двічі у файлі — останній рядок перекриває попередній', () => {
    const plan = planClientImport([line({ phone: '+380500000001', name: 'Перший' }), line({ phone: '+380500000001', name: 'Другий' })], new Map());
    expect(plan.creates.map((l) => l.name)).toEqual(['Другий']);
  });

  it('рядки без телефону завжди створюють клієнтів', () => {
    const plan = planClientImport([line({ name: 'А' }), line({ name: 'А' })], new Map());
    expect(plan.creates).toHaveLength(2);
  });

  it('порожній файл — нічого не робимо', () => {
    expect(planClientImport([], new Map())).toEqual({ creates: [], updates: [] });
  });
});

describe('importedClient — новий клієнт з рядка файлу', () => {
  it('без знижки у файлі — 0 %', () => {
    expect(importedClient(line({}), 'shop').discountPct).toBe(0);
  });

  it('постачальник бере тип покупця з файлу', () => {
    expect(importedClient(line({ kind: 'sto' }), 'shop').kind).toBe('sto');
  });

  it('без імені у файлі — ім’ям нового клієнта стає телефон', () => {
    expect(importedClient(line({ name: null, phone: '+380500000001' }), 'shop').name).toBe('+380500000001');
  });

  it('у СТО тип із файлу не важить — приватна особа', () => {
    expect(importedClient(line({ kind: 'shop' }), 'sto').kind).toBe('private');
  });
});

describe('mergeImportedClient — оновлення наявного клієнта', () => {
  const stored: StoredClientFields = {
    name: 'Старе ім’я',
    email: 'old@test.ua',
    city: 'Київ',
    notes: 'давній клієнт',
    tags: ['опт'],
    discountPct: 10,
    kind: 'sto',
  };

  it('ім’я з файлу замінює збережене', () => {
    expect(mergeImportedClient(stored, line({ name: 'Нове' }), 'shop').name).toBe('Нове');
  });

  it('порожні клітинки лишають збережені значення', () => {
    expect(mergeImportedClient(stored, line({}), 'shop')).toMatchObject({
      email: 'old@test.ua',
      city: 'Київ',
      notes: 'давній клієнт',
      discountPct: 10,
      kind: 'sto',
    });
  });

  it('заповнені клітинки замінюють збережені', () => {
    expect(mergeImportedClient(stored, line({ city: 'Львів', discountPct: 0 }), 'shop')).toMatchObject({ city: 'Львів', discountPct: 0 });
  });

  it('мітки з файлу додаються до збережених без повторів', () => {
    expect(mergeImportedClient(stored, line({ tags: ['ОПТ', 'VIP'] }), 'shop').tags).toEqual(['опт', 'VIP']);
  });

  it('у СТО тип лишається приватна особа', () => {
    expect(mergeImportedClient({ ...stored, kind: 'private' }, line({ kind: 'sto' }), 'sto').kind).toBe('private');
  });
});
