import { describe, expect, it } from 'vitest';
import { warehouseOffer } from './warehouse.js';

describe('пропозиція складу в пошуку', () => {
  const item = { articleId: 3, priceUah: 1200, qtyOnHand: 5, qtyReserved: 2 };

  it('кількість — доступна (залишок мінус резерв)', () => {
    expect(warehouseOffer(9, item).quantity).toBe(3);
  });

  it('ціна продажу й постачальник-склад', () => {
    expect(warehouseOffer(9, item)).toMatchObject({ articleId: 3, supplierId: 9, priceUah: 1200 });
  });

  it('зі свого складу — без очікування доставки', () => {
    expect(warehouseOffer(9, item).deliveryDays).toBe(0);
  });
});
