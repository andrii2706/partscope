import { describe, expect, it } from 'vitest';
import { INITIAL_SESSION, RECENT_LIMIT, scanSessionReducer, type ScanEntry, type ScanSession } from './scanSession';

const item = { id: 5, code: '2900000000056', brand: 'BOSCH', number: '0986494100', name: 'Колодки', partTypeName: 'Колодки', qtyOnHand: 3 };

function entry(overrides: Partial<ScanEntry> = {}): ScanEntry {
  return { id: 1, code: '4006381333931', mode: 'receipt', status: 'ok', item, message: '+1 шт', at: 0, ...overrides };
}

const apply = (entries: ScanEntry[], start: ScanSession = INITIAL_SESSION) =>
  entries.reduce((s, e) => scanSessionReducer(s, { type: 'scanned', entry: e }), start);

describe('сесія сканування: лічильник і останні скани', () => {
  it('новий скан — нагорі списку', () => {
    expect(apply([entry({ id: 1 }), entry({ id: 2 })]).recent.map((e) => e.id)).toEqual([2, 1]);
  });

  it('лічильник рахує лише вдалі скани', () => {
    expect(apply([entry(), entry({ status: 'unknown' }), entry({ status: 'error' }), entry()]).okCount).toBe(2);
  });

  it('невдалі скани рахуються окремо', () => {
    expect(apply([entry({ status: 'unknown' }), entry({ status: 'error' }), entry()]).failedCount).toBe(2);
  });

  it(`список обрізається до ${RECENT_LIMIT} записів`, () => {
    const many = Array.from({ length: RECENT_LIMIT + 5 }, (_, i) => entry({ id: i }));
    expect(apply(many).recent).toHaveLength(RECENT_LIMIT);
  });

  it('скидання очищає сесію', () => {
    expect(scanSessionReducer(apply([entry()]), { type: 'reset' })).toEqual(INITIAL_SESSION);
  });
});

describe('сесія сканування: інвентаризація', () => {
  const counted = (s: ScanSession) => s.counts.map((c) => [c.item.id, c.counted]);
  const scanFor = (s: ScanSession, scanned = item) => scanSessionReducer(s, { type: 'counted', item: scanned });

  it('перший скан позиції — 1 шт', () => {
    expect(counted(scanFor(INITIAL_SESSION))).toEqual([[5, 1]]);
  });

  it('повторний скан тієї ж позиції додає 1 шт', () => {
    expect(counted(scanFor(scanFor(INITIAL_SESSION)))).toEqual([[5, 2]]);
  });

  it('інша позиція — окремий рядок нагорі', () => {
    const s = scanFor(scanFor(INITIAL_SESSION), { ...item, id: 6 });
    expect(counted(s)).toEqual([
      [6, 1],
      [5, 1],
    ]);
  });

  it('кількість можна виправити вручну', () => {
    const s = scanSessionReducer(scanFor(INITIAL_SESSION), { type: 'setCount', itemId: 5, counted: 12 });
    expect(counted(s)).toEqual([[5, 12]]);
  });

  it('від’ємну кількість не приймаємо', () => {
    const s = scanSessionReducer(scanFor(INITIAL_SESSION), { type: 'setCount', itemId: 5, counted: -3 });
    expect(counted(s)).toEqual([[5, 0]]);
  });

  it('записану позицію прибираємо зі списку', () => {
    const s = scanSessionReducer(scanFor(INITIAL_SESSION), { type: 'countSaved', itemId: 5 });
    expect(s.counts).toEqual([]);
  });

  it('скидання не губить непроведену інвентаризацію', () => {
    expect(counted(scanSessionReducer(scanFor(INITIAL_SESSION), { type: 'reset' }))).toEqual([[5, 1]]);
  });
});
