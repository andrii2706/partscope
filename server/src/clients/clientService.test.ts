/**
 * Запити бази клієнтів: справжній drizzle над фейком-записувачем. Перевіряємо, що кожен запит обмежений
 * кабінетом-власником і що прив'язка до кабінету PartScope можлива лише за збігом телефону.
 */
import { describe, expect, it } from 'vitest';
import { queryTexts, recordingDb, type Query } from '../../test/recordingDb.js';
import {
  clientCard,
  ClientConflictError,
  createClient,
  findOrCreateClientByPhone,
  importClients,
  linkClientStation,
  listClients,
  updateClient,
  type ClientInput,
  type ClientRow,
} from './clientService.js';
import type { ClientLine } from './importFile.js';

const STATION = 10;
const STO = { stationId: STATION, stationKind: 'sto' as const };
const SUPPLIER = { stationId: STATION, stationKind: 'shop' as const };
const PHONE = '+380671234567';

const input: ClientInput = {
  kind: 'shop',
  name: 'Іван',
  phone: PHONE,
  email: null,
  city: null,
  notes: null,
  tags: [' опт ', 'ОПТ'],
  discountPct: 0,
  smsConsent: false,
};

const now = new Date();
const client: ClientRow = {
  id: 5,
  stationId: STATION,
  kind: 'private',
  name: 'Іван',
  phone: PHONE,
  email: null,
  city: null,
  notes: null,
  tags: [],
  discountPct: 0,
  linkedStationId: null,
  smsConsent: false,
  createdAt: now,
  updatedAt: now,
};
/** Рядок клієнта в порядку колонок таблиці — так його читає drizzle */
const clientRow = (c: ClientRow) => Object.values(c);

const writes = (log: Query[]) => log.filter((q) => /^(insert|update|delete)/i.test(q.text.trim()));
const firstWrite = (log: Query[], table: string) => writes(log).find((q) => q.text.includes(`"${table}"`));

describe('createClient', () => {
  it('у СТО клієнт завжди приватна особа, мітки без повторів', async () => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('insert') ? [clientRow(client)] : []));
    await createClient(db, STO, input);
    const insert = firstWrite(log, 'clients')!;
    expect(insert.values).toContain('private');
    expect(insert.values).not.toContain('shop');
    expect(insert.values).toContain('{"опт"}');
  });

  it('телефон шукаємо лише серед клієнтів свого кабінету', async () => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('insert') ? [clientRow(client)] : []));
    await createClient(db, SUPPLIER, input);
    const lookup = log.find((q) => q.text.startsWith('select'))!;
    expect(lookup.text).toContain('"station_id" = $1');
    expect(lookup.values).toEqual([STATION, PHONE]);
  });

  it('телефон уже є — конфлікт з id наявного клієнта, нічого не пише', async () => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('select') ? [[3]] : []));
    await expect(createClient(db, SUPPLIER, input)).rejects.toEqual(new ClientConflictError(3));
    expect(writes(log)).toHaveLength(0);
  });

  it('СТО: авто свого кабінету без клієнта з тим самим телефоном власника — прив’язуються', async () => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('insert') ? [clientRow(client)] : []));
    await createClient(db, STO, input);
    const link = firstWrite(log, 'cars')!;
    expect(link.text).toContain('"cars"."client_id" is null');
    expect(link.text).toContain('regexp_replace(coalesce("cars"."owner_phone"');
    expect(link.values).toEqual(expect.arrayContaining([STATION, PHONE]));
  });

  it('гонка двох збережень з тим самим телефоном — конфлікт, а не помилка сервера', async () => {
    const { db } = recordingDb((q) => {
      if (q.text.startsWith('insert')) throw Object.assign(new Error('duplicate key'), { code: '23505' });
      return [];
    });
    await expect(createClient(db, SUPPLIER, input)).rejects.toBeInstanceOf(ClientConflictError);
  });

  it('постачальник: авто не чіпаємо', async () => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('insert') ? [clientRow(client)] : []));
    await createClient(db, SUPPLIER, input);
    expect(firstWrite(log, 'cars')).toBeUndefined();
  });
});

describe('listClients', () => {
  it('% і _ у пошуку — звичайні символи, не шаблон', async () => {
    const { db, log } = recordingDb(() => []);
    await listClients(db, STATION, { q: '50%_' });
    expect(log[0]!.values).toContain('%50\\%\\_%');
  });
});

describe('updateClient', () => {
  const NEW_PHONE = '+380501112233';
  const saved = (changes: Partial<ClientInput>) => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('update "clients"') ? [clientRow({ ...client, ...changes })] : []));
    return { db, log, update: () => updateClient(db, STO, client, { ...input, ...changes }) };
  };
  const carOwnerWrites = (log: Query[]) =>
    writes(log).filter((q) => /^update "?cars/.test(q.text.trim()) && !q.text.includes('"cars"."client_id" is null'));

  it('оновлює лише клієнта свого кабінету', async () => {
    const { log, update } = saved({});
    await update();
    expect(firstWrite(log, 'clients')!.text).toMatch(/where \("clients"\."id" = \$\d+ and "clients"\."station_id" = \$\d+\)/);
  });

  it('ім’я й телефон ті самі (напр. додали мітку) — власників авто не переписуємо', async () => {
    const { log, update } = saved({ tags: ['VIP'] });
    await update();
    expect(carOwnerWrites(log)).toHaveLength(0);
  });

  it('нове ім’я — лише в авто свого кабінету, де стояло старе ім’я або порожньо', async () => {
    const { log, update } = saved({ name: 'Іван Петренко' });
    await update();
    const [rename] = carOwnerWrites(log);
    expect(rename!.text).toContain('cars.owner_name is null or cars.owner_name = v."previousName"');
    expect(rename!.text).toContain('cars.station_id = $2');
    expect(rename!.values[1]).toBe(STATION);
    expect(JSON.parse(String(rename!.values[0]))).toEqual([{ id: client.id, name: 'Іван Петренко', previousName: 'Іван' }]);
  });

  it('новий телефон — у всіх авто клієнта', async () => {
    const { log, update } = saved({ phone: NEW_PHONE });
    await update();
    const [rephone] = carOwnerWrites(log);
    expect(rephone!.text).toContain('"owner_phone" = $1');
    expect(rephone!.values).toEqual(expect.arrayContaining([NEW_PHONE, STATION, client.id]));
  });

  it('телефон очищено — телефон в авто лишається', async () => {
    const { log, update } = saved({ phone: null });
    await update();
    expect(carOwnerWrites(log)).toHaveLength(0);
  });

  it('СТО: новий телефон клієнта забирає авто без клієнта з тим самим телефоном', async () => {
    const { log, update } = saved({});
    await update();
    const link = writes(log).find((q) => q.text.includes('"cars"."client_id" is null'));
    expect(link?.values).toEqual(expect.arrayContaining([STATION, PHONE]));
  });
});

describe('linkClientStation', () => {
  it('кабінет, чий телефон не збігається, — відмова без запису', async () => {
    const { db, log } = recordingDb(() => []);
    expect(await linkClientStation(db, client, 77)).toBe(false);
    expect(writes(log)).toHaveLength(0);
  });

  it('запропонований за телефоном кабінет — прив’язуємо', async () => {
    const { db, log } = recordingDb((q) => (q.text.includes('from "stations"') ? [[77, 'Гараж', 'Київ', 'sto']] : []));
    expect(await linkClientStation(db, client, 77)).toBe(true);
    expect(firstWrite(log, 'clients')!.values).toContain(77);
  });

  it('пропозиції — інші кабінети з тим самим нормалізованим телефоном', async () => {
    const { db, log } = recordingDb(() => []);
    await linkClientStation(db, client, 77);
    const suggest = log.find((q) => q.text.includes('from "stations"'))!;
    expect(suggest.text).toContain('"stations"."id" <> $1');
    expect(suggest.text).toContain('regexp_replace(coalesce("stations"."phone"');
    expect(suggest.values).toEqual([STATION, PHONE, 3]);
  });

  it('відв’язати можна завжди', async () => {
    const { db, log } = recordingDb(() => []);
    expect(await linkClientStation(db, { ...client, linkedStationId: 77 }, null)).toBe(true);
    expect(firstWrite(log, 'clients')!.values).toContain(null);
  });
});

describe('clientCard', () => {
  it('СТО: авто й візити лише свого кабінету', async () => {
    const { db, log } = recordingDb(() => []);
    const card = await clientCard(db, client, { stationKind: 'sto' });
    expect(card).toMatchObject({ cars: [], bookings: [], linkedStation: null });
    const texts = queryTexts(log);
    expect(texts.find((t) => t.includes('from "cars"'))).toContain('"cars"."station_id" = $1');
    expect(texts.find((t) => t.includes('from "bookings"'))).toContain('"bookings"."station_id" = $1');
  });

  it('СТО: кошториси клієнта лише свого кабінету', async () => {
    const { db, log } = recordingDb(() => []);
    expect(await clientCard(db, client, { stationKind: 'sto' })).toMatchObject({ estimates: [] });
    expect(queryTexts(log).find((t) => t.includes('from "estimates"'))).toContain('"estimates"."station_id" = $');
  });

  it('постачальник: кошторисів СТО у картці немає', async () => {
    const { db, log } = recordingDb(() => []);
    expect(await clientCard(db, client, { stationKind: 'shop' })).not.toHaveProperty('estimates');
    expect(queryTexts(log).some((t) => t.includes('from "estimates"'))).toBe(false);
  });

  it('постачальник: замовлень ще немає — порожня історія', async () => {
    const { db } = recordingDb(() => []);
    expect(await clientCard(db, client, { stationKind: 'shop' })).toMatchObject({
      orders: { items: [], count: 0, totalUah: 0, lastOrder: null },
      linkSuggestions: [],
    });
  });

  it('постачальник: сума замовлень типово — за останні 30 днів', async () => {
    const { db } = recordingDb(() => []);
    expect(await clientCard(db, client, { stationKind: 'shop' })).toMatchObject({ orders: { periodDays: 30 } });
  });

  it('постачальник: період можна змінити', async () => {
    const { db } = recordingDb(() => []);
    expect(await clientCard(db, client, { stationKind: 'shop', orderPeriodDays: null })).toMatchObject({ orders: { periodDays: null } });
  });

  it('постачальник: замовлення клієнта лише свого кабінету', async () => {
    const { db, log } = recordingDb(() => []);
    await clientCard(db, client, { stationKind: 'shop' });
    const orders = log.find((q) => q.text.includes('from "supplier_orders"'))!;
    expect([orders.text, orders.values]).toEqual([
      expect.stringContaining('"supplier_orders"."supplier_station_id" = $'),
      expect.arrayContaining([STATION, 5]),
    ]);
  });

  it('СТО: замовлень постачальнику в картці немає', async () => {
    const { db, log } = recordingDb(() => []);
    expect(await clientCard(db, client, { stationKind: 'sto' })).not.toHaveProperty('orders');
    expect(queryTexts(log).some((t) => t.includes('from "supplier_orders"'))).toBe(false);
  });

  it('постачальник: уже прив’язаний клієнт — без пропозицій', async () => {
    const { db, log } = recordingDb((q) => (q.text.includes('from "stations"') ? [[77, 'Гараж', 'Київ', 'sto']] : []));
    const card = await clientCard(db, { ...client, linkedStationId: 77 }, { stationKind: 'shop' });
    expect(card.linkedStation).toEqual({ id: 77, name: 'Гараж', city: 'Київ', kind: 'sto' });
    expect(card).toMatchObject({ linkSuggestions: [] });
    expect(queryTexts(log).filter((t) => t.includes('from "stations"'))).toHaveLength(1);
  });
});

describe('findOrCreateClientByPhone', () => {
  it('телефон уже є — той самий клієнт, без запису', async () => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('select') ? [[3]] : []));
    expect(await findOrCreateClientByPhone(db as never, STATION, { name: 'Іван', phone: PHONE })).toBe(3);
    expect(writes(log)).toHaveLength(0);
  });

  it('нового телефону — створюємо приватну особу в цьому кабінеті', async () => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('insert') ? [[8]] : []));
    expect(await findOrCreateClientByPhone(db as never, STATION, { name: 'Іван', phone: PHONE })).toBe(8);
    expect(firstWrite(log, 'clients')!.values).toEqual(expect.arrayContaining([STATION, 'private', 'Іван', PHONE]));
  });
});

describe('importClients', () => {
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

  it('наявний телефон — одне масове оновлення в межах кабінету, новий — вставка', async () => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('select') ? [clientRow({ ...client, tags: ['опт'] })] : []));
    const outcome = await importClients(db, SUPPLIER, {
      lines: [line({ phone: PHONE, name: 'Іван Оновлений', tags: ['VIP'] }), line({ phone: '+380500000001', name: 'Новий' })],
      rejected: [{ row: 4, reason: 'некоректний телефон «1»' }],
    });
    expect(outcome).toMatchObject({ total: 3, created: 1, updated: 1 });
    const bulk = writes(log).find((q) => q.text.includes('jsonb_to_recordset'))!;
    expect(bulk.text).toContain('c.station_id = $2');
    expect(bulk.values[1]).toBe(STATION);
    expect(JSON.parse(String(bulk.values[0]))).toEqual([expect.objectContaining({ id: 5, name: 'Іван Оновлений', tags: ['опт', 'VIP'] })]);
  });

  it('СТО: нове ім’я з файлу — лише в авто, де стояло старе ім’я або порожньо', async () => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('select') ? [clientRow(client)] : []));
    await importClients(db, STO, { lines: [line({ phone: PHONE, name: 'Іван Оновлений' })], rejected: [] });
    const rename = writes(log).find((q) => q.text.trim().startsWith('update cars'))!;
    expect(rename.text).toContain('cars.owner_name is null or cars.owner_name = v."previousName"');
    expect(rename.text).toContain('cars.station_id = $2');
    expect(JSON.parse(String(rename.values[0]))).toEqual([{ id: client.id, name: 'Іван Оновлений', previousName: 'Іван' }]);
  });

  it('СТО: ім’я у файлі те саме — авто не чіпаємо', async () => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('select') ? [clientRow(client)] : []));
    await importClients(db, STO, { lines: [line({ phone: PHONE, name: client.name, tags: ['VIP'] })], rejected: [] });
    expect(writes(log).filter((q) => /^update "?cars/.test(q.text))).toHaveLength(0);
  });

  it('усе в одній транзакції', async () => {
    const { db, log } = recordingDb(() => []);
    await importClients(db, SUPPLIER, { lines: [line({ name: 'Новий' })], rejected: [] });
    const texts = queryTexts(log);
    expect(texts[0]).toBe('begin');
    expect(texts.at(-1)).toBe('commit');
  });

  it('рядки без телефону рахуємо окремо: повторний імпорт створить їх знову', async () => {
    const { db } = recordingDb(() => []);
    const outcome = await importClients(db, SUPPLIER, { lines: [line({ name: 'А' }), line({ name: 'Б', phone: PHONE })], rejected: [] });
    expect(outcome).toMatchObject({ created: 2, withoutPhone: 1 });
  });

  it('паралельне збереження з тим самим телефоном — конфлікт, а не помилка сервера', async () => {
    const { db } = recordingDb((q) => {
      if (q.text.startsWith('insert')) throw Object.assign(new Error('duplicate key'), { code: '23505' });
      return [];
    });
    await expect(importClients(db, SUPPLIER, { lines: [line({ phone: PHONE })], rejected: [] })).rejects.toBeInstanceOf(ClientConflictError);
  });

  it('СТО: нові клієнти з телефоном забирають свої авто без клієнта', async () => {
    const { db, log } = recordingDb(() => []);
    await importClients(db, STO, { lines: [line({ phone: PHONE }), line({ name: 'Без телефону' })], rejected: [] });
    const link = firstWrite(log, 'cars')!;
    expect(link.text).toContain('"cars"."client_id" is null');
    expect(link.values).toEqual(expect.arrayContaining([STATION, PHONE]));
  });

  it('постачальник: імпорт авто не чіпає', async () => {
    const { db, log } = recordingDb(() => []);
    await importClients(db, SUPPLIER, { lines: [line({ phone: PHONE })], rejected: [] });
    expect(firstWrite(log, 'cars')).toBeUndefined();
  });
});
