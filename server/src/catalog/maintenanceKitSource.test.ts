/** Запити комплекту ТО: справжній drizzle над фейком-записувачем — перевіряємо фільтри, без бази */
import { describe, expect, it } from 'vitest';
import { recordingDb } from '../../test/recordingDb.js';
import { DrizzleMaintenanceKitSource } from './maintenanceKitSource.js';

describe('DrizzleMaintenanceKitSource', () => {
  it('паливо модифікації; немає — null', async () => {
    const { db } = recordingDb(() => [['diesel']]);
    expect(await new DrizzleMaintenanceKitSource(db).modificationFuel(9)).toBe('diesel');
    const empty = recordingDb(() => []);
    expect(await new DrizzleMaintenanceKitSource(empty.db).modificationFuel(9)).toBeNull();
  });

  it('деталі лише з застосовністю до модифікації і потрібних типів', async () => {
    const { db, log } = recordingDb(() => [[1, 'MANN', 'W 712/95', 'Фільтр', 'Фільтр масляний', false, 7, 'oil-filter']]);
    const rows = await new DrizzleMaintenanceKitSource(db).fittingArticles(9, ['oil-filter', 'air-filter']);
    expect(rows).toEqual([
      { id: 1, brand: 'MANN', number: 'W 712/95', name: 'Фільтр', partTypeName: 'Фільтр масляний', isOem: false, partTypeId: 7, partTypeSlug: 'oil-filter' },
    ]);
    const query = log[0]!;
    expect(query.text).toContain('"fitments"."modification_id" = $');
    expect(query.values).toEqual(expect.arrayContaining([9, 'oil-filter', 'air-filter']));
  });

  it('деталі типу для авто: сторона — та сама або без сторони', async () => {
    const { db, log } = recordingDb(() => [[4, 'GKN', '305123', 'ШРКШ', 'ШРКШ зовнішній', false, 26]]);
    const rows = await new DrizzleMaintenanceKitSource(db).fittingArticlesOfType(9, 26, { side: 'left', axle: null });
    expect(rows).toEqual([{ id: 4, brand: 'GKN', number: '305123', name: 'ШРКШ', partTypeName: 'ШРКШ зовнішній', isOem: false, partTypeId: 26 }]);
    const query = log[0]!;
    expect(query.text).toContain('"fitments"."modification_id" = $');
    expect(query.text).toContain('"articles"."side" is null or "articles"."side" = $');
    expect(query.text).not.toContain('"articles"."axle"');
    expect(query.values).toEqual(expect.arrayContaining([9, 26, 'left']));
  });

  it('за назвою — лише те, що є в наявності у видимих постачальників', async () => {
    const { db, log } = recordingDb(() => []);
    await new DrizzleMaintenanceKitSource(db).articlesByName(['масло мотор', '50%_'], [3, 4]);
    const query = log[0]!;
    expect(query.text.toLowerCase()).toContain('o.quantity > 0');
    expect(query.values).toEqual(expect.arrayContaining(['%масло мотор%', '%50\\%\\_%', 3, 4]));
  });

  it('ціни — лише видимих постачальників і в наявності', async () => {
    const { db, log } = recordingDb(() => [[1, 3, 'Автодеталь', '320.00', 5, 1]]);
    const offers = await new DrizzleMaintenanceKitSource(db).offersFor([1], [3]);
    expect(offers).toEqual([{ articleId: 1, supplierId: 3, supplier: 'Автодеталь', priceUah: 320, quantity: 5, deliveryDays: 1 }]);
    expect(log[0]!.text).toContain('"offers"."quantity" > $');
  });
});
