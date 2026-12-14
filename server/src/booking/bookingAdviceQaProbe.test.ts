/**
 * QA-проба фази 6: опис поломки → підказки деталей (словник seed, без бази).
 * Перевіряє приймальні критерії й реалістичні формулювання клієнтів.
 */
import { describe, expect, it } from 'vitest';
import { seedPartType, seedSearchService } from '../../test/seedSearch.js';
import { repairAdvice } from './partSuggestions.js';

const search = seedSearchService();
const CV_JOINT_OUTER = seedPartType('cv-joint-outer').id;

const adviceFor = async (problem: string) => repairAdvice(await search.recognizeProblem(problem));

describe('приймальний критерій: «граната ліва стукає»', () => {
  it('дає одну підказку — ШРКШ зовнішній, ліва сторона', async () => {
    const advice = await adviceFor('граната ліва стукає');
    expect(advice).toMatchObject({ state: 'suggested', drafts: [{ source: 'folk', partTypeId: CV_JOINT_OUTER, side: 'left' }] });
  });

  it('великі літери й інший порядок слів не заважають', async () => {
    const advice = await adviceFor('Стукає ліва граната');
    expect(advice.drafts[0]).toMatchObject({ partTypeId: CV_JOINT_OUTER, side: 'left' });
  });

  it('обставина «при повороті» не робить опис неоднозначним', async () => {
    const advice = await adviceFor('граната ліва стукає при повороті');
    expect(advice.drafts[0]).toMatchObject({ partTypeId: CV_JOINT_OUTER, side: 'left' });
  });

  it('права сторона — справа', async () => {
    const advice = await adviceFor('граната права хрустить');
    expect(advice.drafts[0]).toMatchObject({ partTypeId: CV_JOINT_OUTER, side: 'right' });
  });
});

describe('підказки-чипи форми «Що турбує?»', () => {
  it('«стукає граната при повороті» — ШРКШ зовнішній', async () => {
    const advice = await adviceFor('стукає граната при повороті');
    expect(advice.drafts[0]?.partTypeId).toBe(CV_JOINT_OUTER);
  });

  it.each(['стукає спереду справа', 'скрипить при гальмуванні'])('«%s» (лише симптом) — неоднозначно', async (hint) => {
    expect((await adviceFor(hint)).state).toBe('ambiguous');
  });
});

describe('кілька несправностей', () => {
  it('«граната ліва стукає і скрипить ремінь генератора» — дві підказки', async () => {
    const advice = await adviceFor('граната ліва стукає і скрипить ремінь генератора');
    expect(advice.drafts.map((d) => d.partTypeId)).toEqual([CV_JOINT_OUTER, seedPartType('serpentine-belt').id]);
  });
});

describe('межі', () => {
  it('порожній опис — неоднозначно', async () => {
    expect(await adviceFor('')).toEqual({ state: 'ambiguous', drafts: [] });
  });

  it('дуже довгий опис не падає', async () => {
    const advice = await adviceFor(`граната ліва стукає, ${'а'.repeat(5000)}`);
    expect(advice.drafts[0]?.partTypeId).toBe(CV_JOINT_OUTER);
  });
});
