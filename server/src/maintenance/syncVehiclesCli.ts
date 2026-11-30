/** npm run db:vehicles — оновлює довідник марок і моделей, не чіпаючи каталог, ціни й кабінети */
import { describeDatabase } from '../config.js';
import { db, pool } from '../db/client.js';
import { syncVehicles } from './syncVehicles.js';

console.log(`База: ${describeDatabase()}`);
const s = await syncVehicles(db);
console.log(
  `Додано марок: ${s.makesAdded}, поколінь моделей: ${s.modelsAdded}, модифікацій: ${s.modsAdded}. Оновлено назв для пошуку: ${s.updated} марок.`,
);
console.log('Перезапустіть сервер, щоб пошук підхопив нові назви авто.');
await pool.end();
