import { describe, expect, it } from 'vitest';
import { journal, pendingFrom } from './migrationStatus.js';

describe('міграції: що не застосовано', () => {
  const entries = [
    { tag: '0006_tecdoc', when: 100 },
    { tag: '0007_variants', when: 200 },
  ];
  it('порівнює з часом останньої застосованої', () => {
    expect(pendingFrom(entries, 100)).toEqual(['0007_variants']);
    expect(pendingFrom(entries, 200)).toEqual([]);
    expect(pendingFrom(entries, null)).toEqual(['0006_tecdoc', '0007_variants']);
  });
  it('журнал проєкту читається', () => {
    expect(journal().map((e) => e.tag)).toContain('0007_variants');
  });
});
