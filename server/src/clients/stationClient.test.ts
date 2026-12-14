import { describe, expect, it } from 'vitest';
import { queryTexts, recordingDb, type Query } from '../../test/recordingDb.js';
import { ensureStationClient } from './clientService.js';

const SUPPLIER = 20;
const buyer = { id: 30, name: 'Гараж на Лісовій', phone: '067 123 45 67', city: 'Київ' };

const writes = (log: Query[]) => queryTexts(log).filter((t) => /^(insert|update)/.test(t));
const isLinkedLookup = (q: Query) => q.text.includes('from "clients"') && q.text.includes('"linked_station_id" = $');
const isPhoneLookup = (q: Query) => q.text.includes('from "clients"') && q.text.includes('"clients"."phone" = $');

describe('СТО-покупець у базі клієнтів постачальника', () => {
  it('уже прив’язаний клієнт — той самий, без записів', async () => {
    const { db, log } = recordingDb((q) => (isLinkedLookup(q) ? [[5, 7]] : []));
    expect(await ensureStationClient(db as never, SUPPLIER, buyer)).toEqual({ id: 5, discountPct: 7 });
    expect(writes(log)).toEqual([]);
  });

  it('прив’язаного шукаємо лише в базі цього постачальника', async () => {
    const { db, log } = recordingDb((q) => (isLinkedLookup(q) ? [[5, 0]] : []));
    await ensureStationClient(db as never, SUPPLIER, buyer);
    expect(log.find(isLinkedLookup)!.values.slice(0, 2)).toEqual([SUPPLIER, buyer.id]);
  });

  it('клієнт з тим самим телефоном — прив’язуємо до кабінету СТО', async () => {
    const { db, log } = recordingDb((q) => (isPhoneLookup(q) ? [[6, 5, null]] : []));
    expect(await ensureStationClient(db as never, SUPPLIER, buyer)).toEqual({ id: 6, discountPct: 5 });
    expect(log.find((q) => q.text.startsWith('update "clients"'))!.values).toEqual(expect.arrayContaining([buyer.id, 6, SUPPLIER]));
  });

  it('телефон шукаємо нормалізованим', async () => {
    const { db, log } = recordingDb((q) => (isPhoneLookup(q) ? [[6, 0, null]] : []));
    await ensureStationClient(db as never, SUPPLIER, buyer);
    expect(log.find(isPhoneLookup)!.values).toEqual([SUPPLIER, '+380671234567']);
  });

  it('клієнт з телефоном уже прив’язаний до іншого кабінету — не перепривʼязуємо', async () => {
    const { db, log } = recordingDb((q) => (isPhoneLookup(q) ? [[6, 0, 99]] : []));
    await ensureStationClient(db as never, SUPPLIER, buyer);
    expect(writes(log)).toEqual([]);
  });

  it('нового — створюємо як СТО з прив’язкою до кабінету', async () => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('insert into "clients"') ? [[8, 0]] : []));
    expect(await ensureStationClient(db as never, SUPPLIER, buyer)).toEqual({ id: 8, discountPct: 0 });
    expect(log.find((q) => q.text.startsWith('insert into "clients"'))!.values).toEqual(
      expect.arrayContaining([SUPPLIER, 'sto', 'Гараж на Лісовій', '+380671234567', 'Київ', buyer.id]),
    );
  });

  it('СТО без коректного телефону — створюємо без телефону', async () => {
    const { db, log } = recordingDb((q) => (q.text.startsWith('insert into "clients"') ? [[8, 0]] : []));
    await ensureStationClient(db as never, SUPPLIER, { ...buyer, phone: null });
    expect([log.some(isPhoneLookup), log.find((q) => q.text.startsWith('insert into "clients"'))!.values]).toEqual([
      false,
      expect.arrayContaining([null]),
    ]);
  });
});
