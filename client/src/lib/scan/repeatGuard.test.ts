import { describe, expect, it } from 'vitest';
import { isRepeatedRead, REPEAT_WINDOW_MS } from './repeatGuard';

describe('камера: той самий код кілька кадрів поспіль', () => {
  it('той самий код одразу — повтор, не новий скан', () => {
    expect(isRepeatedRead({ code: '123', time: 0 }, { code: '123', time: 200 })).toBe(true);
  });

  it('той самий код після паузи — новий скан', () => {
    expect(isRepeatedRead({ code: '123', time: 0 }, { code: '123', time: REPEAT_WINDOW_MS + 1 })).toBe(false);
  });

  it('інший код — новий скан', () => {
    expect(isRepeatedRead({ code: '123', time: 0 }, { code: '456', time: 100 })).toBe(false);
  });

  it('перший код — новий скан', () => {
    expect(isRepeatedRead(null, { code: '123', time: 0 })).toBe(false);
  });
});
