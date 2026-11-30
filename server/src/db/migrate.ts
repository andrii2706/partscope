import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { config, describeDatabase, explainDbError } from '../config.js';
import { db, pool } from './client.js';
import { MIGRATIONS_FOLDER as migrationsFolder } from './migrationStatus.js';

console.log(`База: ${describeDatabase()} (адреса з: ${config.databaseUrlSource})`);
try {
  await migrate(db, { migrationsFolder });
  console.log('Міграції застосовано');
} catch (err) {
  console.error(`\n✖ ${explainDbError(err) ?? 'Міграція не вдалася'}\n`);
  if (!explainDbError(err)) console.error(err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
