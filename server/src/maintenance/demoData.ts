/**
 * Демо-дані: згенеровані деталі з вигаданими номерами, демо-постачальники зі згенерованими цінами
 * і демо-кабінет СТО. Видаляються однією дією — у адмінці чи командою `npm run db:clear-demo`.
 *
 * Не чіпає: словник, марки й моделі авто, загальні схеми, Exist.ua / DOK.ua, справжні кабінети СТО,
 * деталі й ціни з підключених прайсів.
 */
import { eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { articles, stations, suppliers, users } from '../db/schema.js';
import { DEMO_EMAILS } from '../seed/demoConstants.js';

export interface DemoStats {
  articles: number;
  suppliers: number;
  offers: number;
  demoStation: boolean;
  /** Справжні деталі (з прайсів) — щоб попередити, що після видалення каталог буде порожній */
  realArticles: number;
}

export async function demoStats(db: Db): Promise<DemoStats> {
  const r = await db.execute<{ a: number; s: number; o: number; st: number; real: number }>(sql`
    select
      (select count(*)::int from articles where is_demo) as a,
      (select count(*)::int from suppliers where is_demo) as s,
      (select count(*)::int from offers o join suppliers s on s.id = o.supplier_id where s.is_demo) as o,
      (select count(*)::int from users where email in (${sql.join(
        DEMO_EMAILS.map((e) => sql`${e}`),
        sql`, `,
      )})) as st,
      (select count(*)::int from articles where not is_demo) as real
  `);
  const row = r.rows[0]!;
  return { articles: row.a, suppliers: row.s, offers: row.o, demoStation: row.st > 0, realArticles: row.real };
}

export async function clearDemoData(db: Db): Promise<DemoStats> {
  const before = await demoStats(db);
  await db.transaction(async (tx) => {
    // Постачальники → їхні ціни й вибір СТО (каскадом)
    await tx.delete(suppliers).where(eq(suppliers.isDemo, true));
    // Деталі → крос-номери, застосовність, ціни (каскадом)
    await tx.delete(articles).where(eq(articles.isDemo, true));
    // Демо-кабінет: шукаємо СТО за демо-користувачем, а не за назвою — справжнє СТО могло назватися «demo»
    const demoUsers = await tx.select({ id: users.id, stationId: users.stationId }).from(users).where(inArray(users.email, DEMO_EMAILS));
    for (const u of demoUsers) {
      if (u.stationId) await tx.delete(stations).where(eq(stations.id, u.stationId));
      else await tx.delete(users).where(eq(users.id, u.id));
    }
  });
  return before;
}
