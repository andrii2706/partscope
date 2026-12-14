import { afterEach, describe, expect, it, vi } from 'vitest';
import { daysFromNow } from './time.js';

afterEach(() => vi.useRealTimers());

describe('daysFromNow', () => {
  it('рахує цілі доби від поточного моменту', () => {
    vi.useFakeTimers({ now: new Date('2026-12-14T10:00:00Z') });
    expect(daysFromNow(14).toISOString()).toBe('2026-12-28T10:00:00.000Z');
  });
});
