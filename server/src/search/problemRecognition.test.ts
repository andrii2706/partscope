import { describe, expect, it } from 'vitest';
import { seedPartType, seedSearchService } from '../../test/seedSearch.js';

const search = seedSearchService();
const topMatch = async (problem: string) => (await search.recognizeProblem(problem))[0]?.matches[0];

describe('SearchService.recognizeProblem — опис несправності словником народних назв', () => {
  it('«граната ліва стукає» — зовнішній ШРКШ, ліва сторона', async () => {
    const match = await topMatch('граната ліва стукає');
    expect(match).toMatchObject({ partTypeId: seedPartType('cv-joint-outer').id, side: 'left', axle: null });
  });

  it('симптом не заважає впевненості: «граната» без «стукає» дає той самий бал', async () => {
    const [withSymptom, plain] = await Promise.all([topMatch('граната ліва стукає'), topMatch('граната ліва')]);
    expect(withSymptom?.score).toBe(plain?.score);
  });

  it('сторона береться лише для деталей, що мають сторону', async () => {
    const match = await topMatch('масляний фільтр лівий');
    expect(match).toMatchObject({ partTypeId: seedPartType('oil-filter').id, side: null });
  });

  it('кожна несправність в описі — окремо', async () => {
    const clauses = await search.recognizeProblem('стукає граната права, скрипить ремінь генератора');
    expect(clauses.map((c) => c.matches[0]?.partTypeId)).toEqual([seedPartType('cv-joint-outer').id, seedPartType('serpentine-belt').id]);
  });

  it('лише симптоми й позиція («стукає спереду справа») — жодної деталі', async () => {
    const [clause] = await search.recognizeProblem('стукає спереду справа');
    expect(clause?.matches).toEqual([]);
  });

  it('порожній опис — без частин', async () => {
    expect(await search.recognizeProblem('   ')).toEqual([]);
  });
});
