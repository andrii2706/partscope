import { describe, expect, it } from 'vitest';
import { EMPTY_BURST, feedKeystroke, type BurstState, type Keystroke } from './fastInput';

/** Набрати рядок з однаковим проміжком між клавішами, у кінці Enter */
function typeKeys(text: string, gapMs: number, start = 1000): Keystroke[] {
  const keys = [...text, 'Enter'];
  return keys.map((key, i) => ({ key, time: start + i * gapMs }));
}

function feedAll(strokes: Keystroke[], state: BurstState = EMPTY_BURST) {
  const codes: string[] = [];
  for (const stroke of strokes) {
    const result = feedKeystroke(state, stroke);
    state = result.state;
    if (result.code) codes.push(result.code);
  }
  return { codes, state };
}

describe('розпізнавання сканера-«клавіатури»', () => {
  it('швидкий набір із Enter у кінці — один скан', () => {
    expect(feedAll(typeKeys('4006381333931', 10)).codes).toEqual(['4006381333931']);
  });

  it('повільний набір людиною — не скан', () => {
    expect(feedAll(typeKeys('4006381333931', 120)).codes).toEqual([]);
  });

  it('межа: 49 мс між клавішами — ще скан', () => {
    expect(feedAll(typeKeys('12345678', 49)).codes).toEqual(['12345678']);
  });

  it('межа: 50 мс — уже не скан (потрібно менше 50 мс)', () => {
    expect(feedAll(typeKeys('12345678', 50)).codes).toEqual([]);
  });

  it('пауза посередині — береться лише швидкий хвіст', () => {
    const strokes = [{ key: '9', time: 0 }, ...typeKeys('4006381333931', 10, 500)];
    expect(feedAll(strokes).codes).toEqual(['4006381333931']);
  });

  it('Enter після паузи — не скан (людина натиснула Enter)', () => {
    const strokes = typeKeys('12345678', 10);
    strokes[strokes.length - 1]!.time += 500;
    expect(feedAll(strokes).codes).toEqual([]);
  });

  it('закороткий код (менше 3 символів) — не скан', () => {
    expect(feedAll(typeKeys('12', 5)).codes).toEqual([]);
  });

  it('два скани поспіль — два коди', () => {
    const strokes = [...typeKeys('11111111', 5, 0), ...typeKeys('22222222', 5, 1000)];
    expect(feedAll(strokes).codes).toEqual(['11111111', '22222222']);
  });

  it('службові клавіші (Shift) не потрапляють у код і не рвуть серію', () => {
    const strokes: Keystroke[] = [
      { key: 'Shift', time: 0 },
      { key: 'A', time: 5 },
      { key: 'Shift', time: 8 },
      { key: 'B', time: 12 },
      { key: '1', time: 18 },
      { key: 'Enter', time: 24 },
    ];
    expect(feedAll(strokes).codes).toEqual(['AB1']);
  });

  it('після скану буфер порожній', () => {
    expect(feedAll(typeKeys('12345678', 5)).state).toEqual(EMPTY_BURST);
  });
});
