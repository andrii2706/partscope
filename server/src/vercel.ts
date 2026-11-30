/**
 * Точка входу функції Vercel: один екземпляр сервера на «теплу» функцію.
 * Перший запит після холодного старту чекає на ініціалізацію (перевірка бази, словники пошуку в пам'ять).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer, SetupError, type Server } from './bootstrap.js';
import { explainDbError } from './config.js';

let ready: Promise<Server> | null = null;

function server(): Promise<Server> {
  ready ??= createServer().catch((err: unknown) => {
    ready = null; // наступний запит спробує ще раз (база могла прокинутися)
    throw err;
  });
  return ready;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let s: Server;
  try {
    s = await server();
  } catch (err) {
    const message = err instanceof SetupError ? err.message : (explainDbError(err) ?? 'Сервер не запустився');
    console.error('PartScope startup:', err);
    res.statusCode = 503;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: message }));
    return;
  }
  s.app(req as Parameters<Server['app']>[0], res as Parameters<Server['app']>[1]);
}
