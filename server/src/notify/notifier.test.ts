import { describe, expect, it } from 'vitest';
import type { Db } from '../db/client.js';
import { DEFAULT_NOTIFY } from '../db/schema.js';
import { MockChannel, type Channels } from './channels.js';
import { Notifier } from './notifier.js';

const supplierStation = {
  id: 20,
  name: 'Деталь',
  address: null,
  phone: null,
  timezone: 'Europe/Kyiv',
  notify: { ...DEFAULT_NOTIFY },
  telegramChatId: '555',
};

/** База, що віддає станцію і запам'ятовує записи журналу сповіщень */
function fakeDb(station: typeof supplierStation) {
  const logged: Array<Record<string, unknown>> = [];
  const db = {
    select: () => ({ from: () => ({ where: async () => [station] }) }),
    insert: () => ({ values: async (row: Record<string, unknown>) => void logged.push(row) }),
  } as unknown as Db;
  return { db, logged };
}

function channels(sent: string[]): Channels {
  return { telegram: new MockChannel('telegram', (l) => sent.push(l)), sms: new MockChannel('sms', () => {}), telegramApi: null };
}

const pads = { brand: 'TRW', number: 'GDB1550', name: 'Колодки', available: 1, minQty: 3 };

describe('Notifier: товар закінчується', () => {
  it('надсилає в Telegram постачальника', async () => {
    const sent: string[] = [];
    const { db } = fakeDb(supplierStation);
    await new Notifier(db, channels(sent), 'https://partscope.ua').stockLow(20, [pads]);
    expect(sent[0]).toContain('TRW GDB1550');
  });

  it('пише в журнал подію stock_low', async () => {
    const { db, logged } = fakeDb(supplierStation);
    await new Notifier(db, channels([]), '').stockLow(20, [pads]);
    expect(logged[0]).toMatchObject({ event: 'stock_low', stationId: 20, bookingId: null, status: 'sent' });
  });

  it('вимкнено в налаштуваннях — нічого не надсилає', async () => {
    const sent: string[] = [];
    const { db } = fakeDb({ ...supplierStation, notify: { ...DEFAULT_NOTIFY, lowStockTelegram: false } });
    expect(await new Notifier(db, channels(sent), '').stockLow(20, [pads])).toBe(0);
    expect(sent).toEqual([]);
  });
});
