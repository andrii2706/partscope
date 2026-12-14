import express, { type Express } from 'express';
import type { AddressInfo } from 'node:net';
import type { AuthInfo } from '../src/auth/session.js';
import type { Db } from '../src/db/client.js';
import { errorHandler, HttpError } from '../src/http/util.js';

/** Статус, яким відповідає {@link unreachableDb}: запит пройшов усі перевірки доступу й дійшов до бази */
export const DB_REACHED = 418;

/** База-заглушка: будь-яке звернення відповідає {@link DB_REACHED} */
export const unreachableDb = new Proxy(
  {},
  {
    get() {
      throw new HttpError(DB_REACHED, 'запит дійшов до бази');
    },
  },
) as Db;

/** База, у якої кожен select().from().where() повертає ці рядки */
export function dbSelecting(rows: unknown[]): Db {
  const chain = { from: () => chain, where: async () => rows };
  return { select: () => chain } as unknown as Db;
}

export function businessUser(overrides: Partial<AuthInfo> = {}): AuthInfo {
  return {
    userId: 1,
    kind: 'business',
    stationId: 10,
    stationKind: 'sto',
    role: 'owner',
    name: 'Тест',
    email: 'owner@test.ua',
    stationName: 'Гараж',
    stationSlug: 'garazh',
    ...overrides,
  };
}

export const stoOwner = businessUser();
export const stoStaff = businessUser({ role: 'staff' });
export const supplierOwner = businessUser({ stationKind: 'shop', stationName: 'Деталь', stationSlug: 'detal' });
export const supplierStaff = businessUser({ stationKind: 'shop', role: 'staff' });
export const personalUser: AuthInfo = { ...businessUser(), kind: 'personal', stationId: null, stationKind: null, stationName: null, stationSlug: null };

const AUTH_HEADER = 'x-test-auth';

export interface TestServer {
  request: (path: string, options?: { as?: AuthInfo | null; method?: string; body?: unknown }) => Promise<Response>;
  close: () => void;
}

/** Express із підставленою сесією: замість cookie — користувач із параметра `as` */
export async function startServer(mount: (app: Express) => void): Promise<TestServer> {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const header = req.headers[AUTH_HEADER];
    req.auth = typeof header === 'string' ? (JSON.parse(decodeURIComponent(header)) as AuthInfo) : null;
    next();
  });
  mount(app);
  app.use(errorHandler);
  const srv = app.listen(0);
  await new Promise((resolve) => srv.once('listening', resolve));
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  return {
    request: (path, { as = null, method = 'GET', body } = {}) =>
      fetch(`${base}${path}`, {
        method,
        headers: { 'content-type': 'application/json', ...(as ? { [AUTH_HEADER]: encodeURIComponent(JSON.stringify(as)) } : {}) },
        body: body === undefined || method === 'GET' ? undefined : JSON.stringify(body),
      }),
    close: () => srv.close(),
  };
}
