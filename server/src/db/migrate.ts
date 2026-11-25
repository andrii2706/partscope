import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { config, describeDatabase, explainDbError } from '../config.js';
import { db, pool } from './client.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// src/db -> ../../drizzle ; dist/db -> ../../drizzle
const migrationsFolder = path.resolve(here, '../../drizzle');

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
