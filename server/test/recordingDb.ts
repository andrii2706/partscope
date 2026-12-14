import { drizzle } from 'drizzle-orm/node-postgres';
import type { Db } from '../src/db/client.js';
import * as schema from '../src/db/schema.js';

export interface Query {
  text: string;
  values: unknown[];
}

/** Рядки-відповіді на запит (масивами, у порядку колонок — так їх читає drizzle) */
export type Responder = (q: Query) => unknown[][];

/** Справжній drizzle (node-postgres) над клієнтом-записувачем: бази немає, перевіряємо, які запити йдуть */
export function recordingDb(respond: Responder): { db: Db; log: Query[] } {
  const log: Query[] = [];
  const client = {
    async query(config: string | { text: string; values?: unknown[] }, values?: unknown[]) {
      const q = typeof config === 'string' ? { text: config, values: values ?? [] } : { text: config.text, values: config.values ?? values ?? [] };
      log.push(q);
      const rows = respond(q);
      return { rows, rowCount: rows.length, command: '', fields: [] };
    },
  };
  return { db: drizzle(client as never, { schema }) as unknown as Db, log };
}

export const queryTexts = (log: Query[]) => log.map((q) => q.text.toLowerCase());
