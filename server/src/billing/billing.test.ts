import { describe, expect, it } from 'vitest';
import { DEFAULT_PRICING, pricingSchema } from './pricing.js';
import { ownerOf, queryKey } from './quota.js';

describe('ліміти пошуку', () => {
  it('той самий запит з іншим регістром і пробілами — той самий ключ (уточнення не списуються)', () => {
    expect(queryKey('Граната  ЛІВА')).toBe(queryKey('граната ліва'));
    expect(queryKey('GDB-1550')).toBe('gdb 1550');
    expect(queryKey('колодки')).not.toBe(queryKey('диски'));
  });
  it('власник гаманця', () => {
    expect(ownerOf({ type: 'user', userId: 7 })).toBe('user:7');
    expect(ownerOf({ type: 'business', stationId: 3, userId: 1 })).toBe('station:3');
    expect(ownerOf({ type: 'guest', guestId: 'abc', ip: '1.1.1.1' })).toBe('guest:abc');
  });
  it('стартові тарифи валідні: 3 безкоштовні, пакети 15 і 20, підписка', () => {
    const p = pricingSchema.parse(DEFAULT_PRICING);
    expect(p.freeSearches).toBe(3);
    expect(p.packs.map((x) => x.searches)).toEqual([15, 20]);
    expect(p.subscription.days).toBe(30);
    expect(pricingSchema.safeParse({ ...p, packs: [] }).success).toBe(false);
  });
});
