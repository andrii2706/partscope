import { attachDatabasePool } from '@vercel/functions';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { config } from '../config.js';
import { onVercel } from '../runtime.js';
import * as schema from './schema.js';

// На Vercel кожен екземпляр функції тримає свій пул: невеликий, і з закриттям простих з'єднань
// перед «заморожуванням» функції (інакше база впирається в ліміт з'єднань)
export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: onVercel ? 5 : 10, idleTimeoutMillis: onVercel ? 5_000 : 10_000 });
if (onVercel) attachDatabasePool(pool);
export const db = drizzle(pool, { schema });
export type Db = typeof db;
