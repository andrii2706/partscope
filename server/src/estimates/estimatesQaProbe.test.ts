/** QA-проби фази 5: межі сум, вибір комплекту ТО, доступ до чужого й публічне посилання */
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, stoOwner, type TestServer } from '../../test/httpHarness.js';
import { recordingDb, type Responder } from '../../test/recordingDb.js';
import { kitSpecsFor, pickKitArticle, type KitCandidate } from '../catalog/maintenanceKit.js';
import { estimateRoutes } from '../http/estimateRoutes.js';
import { publicRoutes } from '../http/publicRoutes.js';
import { clientUnitPrice, estimateTotals, lineTotal } from './totals.js';

const TOKEN = 'tok_abcdefghijklmnopqrstu';
const ESTIMATES = '/api/station/estimates';
const ONE = `${ESTIMATES}/5`;
const labourLine = { kind: 'labour', name: 'Заміна оливи', qty: 1, unitPriceUah: 800 };

/** id, station, car, client, booking, title, stage, markup, token, notes, created, updated */
const estimateRow = (stage: string, carId: number | null = null) => [5, 10, carId, null, null, 'ТО', stage, '10', TOKEN, null, new Date(), new Date()];

let server: TestServer | null = null;
afterEach(() => server?.close());

async function stationApi(respond: Responder) {
  server = await startServer((app) => app.use(ESTIMATES, estimateRoutes(recordingDb(respond).db)));
  return server;
}

const answeringEstimate =
  (stage: string, carId: number | null = null, more: Responder = () => []): Responder =>
  (q) =>
    q.text.includes('from "estimates"') ? [estimateRow(stage, carId)] : more(q);

describe('QA: суми кошторису на межах округлення', () => {
  it('націнка 12.5 % на 0.04 ₴ — половина копійки вгору', () => {
    expect(clientUnitPrice({ kind: 'part', qty: 1, unitPriceUah: 0.04 }, 12.5)).toBe(0.05);
  });

  it('пів години роботи по 0.01 ₴ — 0.01 (половина вгору)', () => {
    expect(lineTotal({ kind: 'labour', qty: 0.5, unitPriceUah: 0.01 }, 0)).toBe(0.01);
  });

  it('разом дорівнює сумі округлених рядків', () => {
    const lines = [
      { kind: 'part' as const, qty: 3, unitPriceUah: 33.33 },
      { kind: 'part' as const, qty: 1, unitPriceUah: 0.05 },
      { kind: 'labour' as const, qty: 1.5, unitPriceUah: 333.33 },
    ];
    const sum = lines.reduce((acc, l) => acc + Math.round(lineTotal(l, 10) * 100), 0) / 100;
    expect(estimateTotals(lines, 10).totalUah).toBe(sum);
  });

  it('3 × 33.33 ₴ з націнкою 10 % — 109.98 ₴ (ціна одиниці округлюється до множення)', () => {
    expect(lineTotal({ kind: 'part', qty: 3, unitPriceUah: 33.33 }, 10)).toBe(109.98);
  });
});

describe('QA: комплект ТО', () => {
  it('дизель — без свічок запалювання й без свічок розжарювання', () => {
    expect(kitSpecsFor('diesel').map((s) => s.key)).not.toContain('spark-plug');
  });

  it('у комплекті немає позиції свічок розжарювання для жодного палива', () => {
    const all = (['petrol', 'diesel', 'hybrid', 'electric'] as const).flatMap((f) => kitSpecsFor(f));
    expect(all.some((s) => s.match === 'fitment' && s.partTypeSlug === 'glow-plug')).toBe(false);
  });

  it('гібрид — зі свічками запалювання', () => {
    expect(kitSpecsFor('hybrid').map((s) => s.key)).toContain('spark-plug');
  });

  const art = (id: number, isOem: boolean) => ({ id, brand: 'B', number: `N${id}`, name: 'Фільтр', partTypeName: 'Фільтр', isOem, partTypeId: 1 });
  const offer = (priceUah: number, quantity: number) => ({ supplierId: 1, supplier: 'S', priceUah, quantity, deliveryDays: 1 });

  it('оригінал без наявності програє аналогу в наявності, навіть дорожчому', () => {
    const candidates: KitCandidate[] = [
      { article: art(1, true), offers: [offer(10, 0)] },
      { article: art(2, false), offers: [offer(500, 2)] },
    ];
    expect(pickKitArticle(candidates)?.article.id).toBe(2);
  });

  it('ніде немає в наявності — оригінал як орієнтир', () => {
    const candidates: KitCandidate[] = [
      { article: art(1, false), offers: [] },
      { article: art(2, true), offers: [offer(10, 0)] },
    ];
    expect(pickKitArticle(candidates)?.article.id).toBe(2);
  });
});

describe('QA: чуже в кошторисі — 404', () => {
  it('PUT з клієнтом іншого кабінету — 404', async () => {
    const srv = await stationApi(answeringEstimate('draft'));
    expect((await srv.request(ONE, { as: stoOwner, method: 'PUT', body: { clientId: 99 } })).status).toBe(404);
  });

  it('PUT із записом іншого кабінету — 404', async () => {
    const srv = await stationApi(answeringEstimate('draft'));
    expect((await srv.request(ONE, { as: stoOwner, method: 'PUT', body: { bookingId: 99 } })).status).toBe(404);
  });

  it('PUT рядка з іншого кошторису — 404', async () => {
    const srv = await stationApi(answeringEstimate('draft'));
    expect((await srv.request(`${ONE}/lines/77`, { as: stoOwner, method: 'PUT', body: labourLine })).status).toBe(404);
  });

  it('нечисловий id кошторису — 400, не 500', async () => {
    const srv = await stationApi(() => []);
    expect((await srv.request(`${ESTIMATES}/abc`, { as: stoOwner })).status).toBe(400);
  });
});

describe('QA: закритий кошторис і комплект ТО', () => {
  it('комплект ТО до виконаного кошторису — 409', async () => {
    const srv = await stationApi(
      answeringEstimate('done', 3, (q) => {
        if (q.text.includes('from "cars"')) return [[3, 'Golf', null, null, 42, null]];
        if (q.text.includes('"vehicle_modifications"')) return [['electric']];
        return [];
      }),
    );
    expect((await srv.request(`${ONE}/from-kit`, { as: stoOwner, method: 'POST', body: {} })).status).toBe(409);
  });
});

describe('QA: публічне посилання /e/:token', () => {
  const stationCols = (kind: string) => ['Гараж', 'Львів', null, null, kind];
  const lineRow = [1, 'part', 3, 2, 'Автодеталь', 'MANN', 'W 712/95', 'Фільтр', '2', '100', 1];

  async function publicEstimate(kind: string) {
    const respond: Responder = (q) => {
      if (q.text.includes('from "estimates"')) return [[...estimateRow('agreed'), ...stationCols(kind)]];
      if (q.text.includes('from "estimate_lines"')) return [lineRow];
      return [];
    };
    server = await startServer((app) => app.use('/api/public', publicRoutes(recordingDb(respond).db)));
    return server.request(`/api/public/estimates/${TOKEN}`);
  }

  it('кошторис постачальника за токеном не відкривається — 404', async () => {
    expect((await publicEstimate('shop')).status).toBe(404);
  });

  it('у відповіді немає токена, націнки й закупівельної ціни', async () => {
    const text = JSON.stringify(await (await publicEstimate('sto')).json());
    expect([TOKEN, 'markupPct', 'publicToken', 'supplier'].filter((s) => text.includes(s))).toEqual([]);
  });

  it('клієнт бачить ціну одиниці з націнкою (110), а не закупівлю (100)', async () => {
    const body = await (await publicEstimate('sto')).json();
    expect(body.lines[0].unitPriceUah).toBe(110);
  });
});
