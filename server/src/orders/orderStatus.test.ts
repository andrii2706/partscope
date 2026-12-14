/**
 * Зміна статусу замовлення на рівні SQL: справжній drizzle над клієнтом-записувачем.
 * Бази немає — перевіряємо, які запити йдуть, з якими значеннями і чи вони в одній транзакції.
 */
import { describe, expect, it } from 'vitest';
import { queryTexts, recordingDb, type Query, type Responder } from '../../test/recordingDb.js';
import type { SupplierOrderStatus } from '../db/schema.js';
import { changeOrderStatus } from './orderStatus.js';

const STATION = 10;
const BUYER_STATION = 30;
const ORDER_ID = 7;
const ITEM_ID = 5;
const BOOKING_ID = 44;
const WAREHOUSE_ID = 99;
const actor = { stationId: STATION, userId: 1 };

interface Fixture {
  status?: SupplierOrderStatus;
  qtyOnHand?: number;
  qtyReserved?: number;
  minQty?: number;
  lineQty?: number;
  bookingId?: number | null;
  /** Статуси всіх замовлень запису (для «деталі вже на СТО») */
  bookingOrderStatuses?: SupplierOrderStatus[];
}

/** supplier_orders у порядку колонок схеми */
function orderRow(status: SupplierOrderStatus, bookingId: number | null): unknown[] {
  const now = new Date();
  return [ORDER_ID, STATION, 3, bookingId ? BUYER_STATION : null, null, bookingId, status, null, now, now];
}

/** Замовлення з одним рядком на позицію складу ITEM_ID */
function orderDb(f: Fixture = {}) {
  const now = new Date();
  const item = [ITEM_ID, STATION, 1, f.qtyOnHand ?? 10, f.qtyReserved ?? 0, null, '100.00', f.minQty ?? 0, null, now, now];
  const line = [1, ORDER_ID, ITEM_ID, 1, 'BOSCH', '0986494100', 'Колодки гальмівні', f.lineQty ?? 3, '100.00'];
  let status = f.status ?? 'new';
  const respond: Responder = ({ text, values }) => {
    if (text.startsWith('select') && text.includes('from "supplier_orders"') && text.includes('for update'))
      return [orderRow(status, f.bookingId ?? null)];
    if (text.startsWith('update "supplier_orders"')) {
      status = values[0] as SupplierOrderStatus;
      return [orderRow(status, f.bookingId ?? null)];
    }
    if (text.startsWith('select "status" from "supplier_orders"')) return (f.bookingOrderStatuses ?? [status]).map((s) => [s]);
    if (text.includes('from "supplier_order_lines"')) return [line];
    if (text.startsWith('select') && text.includes('from "stock_items"')) return [item];
    if (text.startsWith('update "stock_items"')) return [item];
    if (text.startsWith('select "id" from "suppliers"')) return [[WAREHOUSE_ID]];
    return [];
  };
  return recordingDb(respond);
}

const firstQuery = (log: Query[], prefix: string) => log.find((q) => q.text.startsWith(prefix));
const writes = (log: Query[]) => queryTexts(log).filter((t) => /^(insert|update|delete)/.test(t));

describe('підтвердження: резерв', () => {
  it('резерв позиції збільшується на кількість рядка', async () => {
    const { db, log } = orderDb({ qtyReserved: 2, lineQty: 3 });
    await changeOrderStatus(db, actor, ORDER_ID, 'confirmed');
    expect(firstQuery(log, 'update "stock_items"')!.values).toEqual(expect.arrayContaining([10, 5]));
  });

  it('резерв, статус і пропозиція в пошуку — між begin і commit', async () => {
    const { db, log } = orderDb();
    await changeOrderStatus(db, actor, ORDER_ID, 'confirmed');
    const t = queryTexts(log);
    const inside = t.slice(t.indexOf('begin') + 1, t.indexOf('commit'));
    expect(['update "stock_items"', 'insert into "offers"', 'update "supplier_orders"'].every((s) => inside.some((q) => q.startsWith(s)))).toBe(true);
  });

  it('підтвердження не пише продаж у журнал', async () => {
    const { db, log } = orderDb();
    await changeOrderStatus(db, actor, ORDER_ID, 'confirmed');
    expect(firstQuery(log, 'insert into "stock_movements"')).toBeUndefined();
  });

  it('бракує товару — помилка з назвою, відкат і жодного запису', async () => {
    const { db, log } = orderDb({ qtyOnHand: 2, lineQty: 3 });
    await expect(changeOrderStatus(db, actor, ORDER_ID, 'confirmed')).rejects.toThrow('Недостатньо на складі: BOSCH 0986494100 — доступно 2 шт');
    expect([queryTexts(log).includes('rollback'), writes(log)]).toEqual([true, []]);
  });

  it('позиції складу блокуються лише свого кабінету', async () => {
    const { db, log } = orderDb();
    await changeOrderStatus(db, actor, ORDER_ID, 'confirmed');
    const lock = log.find((q) => q.text.includes('from "stock_items"') && q.text.endsWith('for update'))!;
    expect(lock.values).toEqual(expect.arrayContaining([STATION, ITEM_ID]));
  });

  it('резерв нижче мінімуму — позиція для сповіщення', async () => {
    const { db } = orderDb({ qtyOnHand: 5, minQty: 4, lineQty: 2 });
    expect((await changeOrderStatus(db, actor, ORDER_ID, 'confirmed'))?.crossedItemIds).toEqual([ITEM_ID]);
  });
});

describe('видача: продаж із номером замовлення', () => {
  it('у журнал іде продаж зі знаком мінус і номером замовлення', async () => {
    const { db, log } = orderDb({ status: 'confirmed', qtyReserved: 3, lineQty: 3 });
    await changeOrderStatus(db, actor, ORDER_ID, 'handed_over');
    expect(firstQuery(log, 'insert into "stock_movements"')!.values).toEqual(expect.arrayContaining(['sale', -3, 7, ORDER_ID]));
  });

  it('залишок зменшується, резерв знімається', async () => {
    const { db, log } = orderDb({ status: 'picked', qtyOnHand: 10, qtyReserved: 3, lineQty: 3 });
    await changeOrderStatus(db, actor, ORDER_ID, 'handed_over');
    expect(firstQuery(log, 'update "stock_items"')!.values.slice(0, 2)).toEqual([7, 0]);
  });

  it('продаж нижче мінімуму (резерв знято вручну) — позиція для сповіщення', async () => {
    const { db } = orderDb({ status: 'confirmed', qtyOnHand: 5, qtyReserved: 0, minQty: 4, lineQty: 2 });
    expect((await changeOrderStatus(db, actor, ORDER_ID, 'handed_over'))?.crossedItemIds).toEqual([ITEM_ID]);
  });
});

describe('скасування', () => {
  it('підтверджене — резерв знімається, продажу немає', async () => {
    const { db, log } = orderDb({ status: 'confirmed', qtyReserved: 3, lineQty: 3 });
    await changeOrderStatus(db, actor, ORDER_ID, 'cancelled');
    expect([firstQuery(log, 'update "stock_items"')!.values.slice(0, 2), firstQuery(log, 'insert into "stock_movements"')]).toEqual([
      [10, 0],
      undefined,
    ]);
  });

  it('нове — склад не чіпаємо', async () => {
    const { db, log } = orderDb({ status: 'new' });
    await changeOrderStatus(db, actor, ORDER_ID, 'cancelled');
    expect(queryTexts(log).some((t) => t.includes('"stock_items"'))).toBe(false);
  });
});

describe('правила й доступ', () => {
  it('заборонений перехід — помилка й жодного запису', async () => {
    const { db, log } = orderDb({ status: 'handed_over' });
    await expect(changeOrderStatus(db, actor, ORDER_ID, 'cancelled')).rejects.toThrow('Не можна змінити статус');
    expect(writes(log)).toEqual([]);
  });

  it('чуже чи відсутнє замовлення — null, без записів', async () => {
    const { db, log } = recordingDb(() => []);
    expect(await changeOrderStatus(db, actor, ORDER_ID, 'confirmed')).toBeNull();
    expect(writes(log)).toEqual([]);
  });

  it('замовлення шукаємо лише свого кабінету й блокуємо', async () => {
    const { db, log } = recordingDb(() => []);
    await changeOrderStatus(db, actor, ORDER_ID, 'confirmed');
    const lock = log.find((q) => q.text.includes('from "supplier_orders"'))!;
    expect([lock.text.endsWith('for update'), lock.values]).toEqual([true, [ORDER_ID, STATION]]);
  });
});

describe('статус деталей у записі СТО', () => {
  const bookingUpdate = (log: Query[]) => firstQuery(log, 'update "bookings"');

  it('усі замовлення запису видані — «уже на СТО»', async () => {
    const { db, log } = orderDb({ status: 'confirmed', qtyReserved: 3, bookingId: BOOKING_ID, bookingOrderStatuses: ['handed_over', 'handed_over'] });
    await changeOrderStatus(db, actor, ORDER_ID, 'handed_over');
    expect(bookingUpdate(log)!.values).toEqual(['at_station', BOOKING_ID, BUYER_STATION]);
  });

  it('інше замовлення запису ще не видане — «замовлено»', async () => {
    const { db, log } = orderDb({ status: 'confirmed', qtyReserved: 3, bookingId: BOOKING_ID, bookingOrderStatuses: ['handed_over', 'picked'] });
    await changeOrderStatus(db, actor, ORDER_ID, 'handed_over');
    expect(bookingUpdate(log)!.values[0]).toBe('ordered');
  });

  it('запис оновлюємо лише в кабінеті СТО, що замовив', async () => {
    const { db, log } = orderDb({ status: 'confirmed', qtyReserved: 3, bookingId: BOOKING_ID, bookingOrderStatuses: ['handed_over'] });
    await changeOrderStatus(db, actor, ORDER_ID, 'handed_over');
    expect(bookingUpdate(log)!.text).toMatch(/"bookings"\."id" = \$\d+ and "bookings"\."station_id" = \$\d+/);
  });

  it('статуси беремо лише замовлень цього СТО для цього запису', async () => {
    const { db, log } = orderDb({ status: 'confirmed', qtyReserved: 3, bookingId: BOOKING_ID });
    await changeOrderStatus(db, actor, ORDER_ID, 'handed_over');
    expect(firstQuery(log, 'select "status" from "supplier_orders"')!.values).toEqual([BOOKING_ID, BUYER_STATION]);
  });

  it('замовлення без запису — записів СТО не чіпаємо', async () => {
    const { db, log } = orderDb({ status: 'confirmed', qtyReserved: 3, bookingId: null });
    await changeOrderStatus(db, actor, ORDER_ID, 'handed_over');
    expect(bookingUpdate(log)).toBeUndefined();
  });
});
