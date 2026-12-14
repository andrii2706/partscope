/**
 * QA: кожен запит читання й видалення клієнтів обмежений кабінетом-власником — інакше чужий id не дав би 404.
 */
import { describe, expect, it } from 'vitest';
import { recordingDb, type Query } from '../../test/recordingDb.js';
import { clientTags, deleteClient, findOwnedClient, listClients } from './clientService.js';

const OWN_STATION = 10;
const FOREIGN_CLIENT_ID = 77;

const STATION_FILTER = /"clients"\."station_id" = \$\d+/;

async function recorded(run: (db: ReturnType<typeof recordingDb>['db']) => Promise<unknown>): Promise<Query> {
  const { db, log } = recordingDb(() => []);
  await run(db);
  return log[0]!;
}

describe('клієнти: запити лише в межах свого кабінету', () => {
  it('findOwnedClient фільтрує за кабінетом', async () => {
    const q = await recorded((db) => findOwnedClient(db, OWN_STATION, FOREIGN_CLIENT_ID));
    expect(q.text).toMatch(STATION_FILTER);
  });

  it('findOwnedClient передає id кабінету викликача', async () => {
    const q = await recorded((db) => findOwnedClient(db, OWN_STATION, FOREIGN_CLIENT_ID));
    expect(q.values).toEqual(expect.arrayContaining([FOREIGN_CLIENT_ID, OWN_STATION]));
  });

  it('findOwnedClient: чужого клієнта не знаходить', async () => {
    const { db } = recordingDb(() => []);
    expect(await findOwnedClient(db, OWN_STATION, FOREIGN_CLIENT_ID)).toBeNull();
  });

  it('deleteClient видаляє лише в своєму кабінеті', async () => {
    const q = await recorded((db) => deleteClient(db, OWN_STATION, FOREIGN_CLIENT_ID));
    expect(q.text).toMatch(new RegExp(`^delete from "clients" where .*${STATION_FILTER.source}`));
  });

  it('listClients з пошуком і міткою не виходить за межі кабінету', async () => {
    const q = await recorded((db) => listClients(db, OWN_STATION, { q: 'Іван', tag: 'опт' }));
    expect(q.text).toMatch(new RegExp(`where \\(${STATION_FILTER.source} and`));
  });

  it('clientTags — мітки лише свого кабінету', async () => {
    const q = await recorded((db) => clientTags(db, OWN_STATION));
    expect(q.text).toMatch(STATION_FILTER);
  });
});
