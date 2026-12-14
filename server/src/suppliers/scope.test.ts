import { describe, expect, it } from 'vitest';
import type { Db } from '../db/client.js';
import { stationSuppliers } from '../db/schema.js';
import { canToggleSupplier, isSupplierVisible, offerOrigin, visibleSupplierIds, type SupplierScopeRow } from './scope.js';

const STO_ID = 10;
const SUPPLIER_STATION_ID = 20;

const catalog: SupplierScopeRow = { id: 1, kind: 'catalog', connector: 'feed', stationId: null, stationKind: null };
const ownCustom: SupplierScopeRow = { id: 2, kind: 'custom', connector: 'feed', stationId: STO_ID, stationKind: 'sto' };
const otherStoCustom: SupplierScopeRow = { id: 3, kind: 'custom', connector: 'feed', stationId: 99, stationKind: 'sto' };
const warehouse: SupplierScopeRow = { id: 4, kind: 'custom', connector: 'stock', stationId: SUPPLIER_STATION_ID, stationKind: 'shop' };
const stoWarehouse: SupplierScopeRow = { id: 5, kind: 'custom', connector: 'stock', stationId: 98, stationKind: 'sto' };

const none = new Set<number>();

describe('чиї ціни видно', () => {
  it('гість бачить каталог платформи', () => {
    expect(isSupplierVisible(catalog, null, none)).toBe(true);
  });

  it('гість бачить склади постачальників PartScope', () => {
    expect(isSupplierVisible(warehouse, null, none)).toBe(true);
  });

  it('СТО бачить склади постачальників PartScope', () => {
    expect(isSupplierVisible(warehouse, STO_ID, none)).toBe(true);
  });

  it('інший постачальник бачить склад постачальника', () => {
    expect(isSupplierVisible(warehouse, 777, none)).toBe(true);
  });

  it('постачальник бачить свій склад', () => {
    expect(isSupplierVisible(warehouse, SUPPLIER_STATION_ID, none)).toBe(true);
  });

  it('СТО бачить своїх постачальників', () => {
    expect(isSupplierVisible(ownCustom, STO_ID, none)).toBe(true);
  });

  it('чужих власних постачальників СТО не видно', () => {
    expect(isSupplierVisible(otherStoCustom, STO_ID, none)).toBe(false);
  });

  it('чужих власних постачальників не бачить і гість', () => {
    expect(isSupplierVisible(otherStoCustom, null, none)).toBe(false);
  });

  it('склад є лише в кабінету постачальника', () => {
    expect(isSupplierVisible(stoWarehouse, null, none)).toBe(false);
  });

  it('СТО може вимкнути склад постачальника, як і каталог', () => {
    expect(isSupplierVisible(warehouse, STO_ID, new Set([warehouse.id]))).toBe(false);
  });

  it('вимкнений постачальник каталогу прихований', () => {
    expect(isSupplierVisible(catalog, STO_ID, new Set([catalog.id]))).toBe(false);
  });
});

/** База, що віддає постачальників і вимкнених для СТО залежно від таблиці */
function fakeScopeDb(rows: SupplierScopeRow[], disabledIds: number[]): Db {
  const select = () => ({
    from: (table: unknown) => {
      const result = table === stationSuppliers ? disabledIds.map((id) => ({ id })) : rows;
      const chain = { leftJoin: () => chain, where: async () => result };
      return chain;
    },
  });
  return { select } as unknown as Db;
}

describe('visibleSupplierIds', () => {
  const all = [catalog, ownCustom, otherStoCustom, warehouse, stoWarehouse];

  it('гостю — каталог і склади постачальників', async () => {
    expect(await visibleSupplierIds(fakeScopeDb(all, []), null)).toEqual([catalog.id, warehouse.id]);
  });

  it('СТО — каталог, свої й склади, крім вимкнених', async () => {
    expect(await visibleSupplierIds(fakeScopeDb(all, [catalog.id]), STO_ID)).toEqual([ownCustom.id, warehouse.id]);
  });
});

describe('кого кабінет може вимкнути в себе', () => {
  it('постачальника з каталогу', () => {
    expect(canToggleSupplier(catalog, STO_ID)).toBe(true);
  });

  it('склад постачальника PartScope', () => {
    expect(canToggleSupplier(warehouse, STO_ID)).toBe(true);
  });

  it('не свій склад', () => {
    expect(canToggleSupplier(warehouse, SUPPLIER_STATION_ID)).toBe(false);
  });

  it('не чужого власного постачальника', () => {
    expect(canToggleSupplier(otherStoCustom, STO_ID)).toBe(false);
  });

  it('не свого власного постачальника (його просто видаляють)', () => {
    expect(canToggleSupplier(ownCustom, STO_ID)).toBe(false);
  });
});

describe('звідки пропозиція (підпис у картці деталі)', () => {
  it('каталог платформи', () => {
    expect(offerOrigin(catalog, STO_ID)).toBe('catalog');
  });

  it('власний постачальник кабінету', () => {
    expect(offerOrigin(ownCustom, STO_ID)).toBe('own');
  });

  it('свій склад постачальника', () => {
    expect(offerOrigin(warehouse, SUPPLIER_STATION_ID)).toBe('ownStock');
  });

  it('склад іншого постачальника PartScope', () => {
    expect(offerOrigin(warehouse, STO_ID)).toBe('marketplace');
  });

  it('гість бачить склад як склад постачальника', () => {
    expect(offerOrigin(warehouse, null)).toBe('marketplace');
  });
});
