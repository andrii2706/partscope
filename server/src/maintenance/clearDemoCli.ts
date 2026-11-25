/** npm run db:clear-demo — видаляє демо-деталі, демо-ціни й демо-кабінет СТО */
import { describeDatabase } from '../config.js';
import { db, pool } from '../db/client.js';
import { clearDemoData, demoStats } from './demoData.js';

const stats = await demoStats(db);
console.log(`База: ${describeDatabase()}`);
if (!stats.articles && !stats.suppliers && !stats.demoStation) {
  console.log('Демо-даних немає — нічого видаляти.');
} else {
  await clearDemoData(db);
  console.log(
    `Видалено: ${stats.articles} демо-деталей, ${stats.suppliers} демо-постачальників (${stats.offers} цін)` +
      (stats.demoStation ? ', демо-кабінет СТО' : '') +
      '.',
  );
  if (stats.realArticles === 0)
    console.log('Каталог тепер порожній: підключіть прайс постачальника — деталі з нього з’являться в пошуку автоматично.');
}
await pool.end();
