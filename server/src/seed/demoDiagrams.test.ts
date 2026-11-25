import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEMO_DIAGRAMS } from './demoDiagrams.js';
import { CATEGORIES } from './partTypes.js';

const assets = path.join(path.dirname(fileURLToPath(import.meta.url)), 'assets');

describe('загальні демо-схеми', () => {
  it('кожен тип деталі з каталогу є хоча б на одній схемі', () => {
    const onDiagrams = new Set(DEMO_DIAGRAMS.flatMap((d) => d.spots.map((s) => s[5])));
    const missing = CATEGORIES.flatMap((c) => c.types.map((t) => t.slug)).filter((slug) => !onDiagrams.has(slug));
    expect(missing).toEqual([]);
  });

  it('на схемах лише відомі типи деталей', () => {
    const known = new Set(CATEGORIES.flatMap((c) => c.types.map((t) => t.slug)));
    expect(DEMO_DIAGRAMS.flatMap((d) => d.spots.map((s) => s[5])).filter((slug) => !known.has(slug))).toEqual([]);
  });

  for (const d of DEMO_DIAGRAMS) {
    it(`${d.title}: файл, розміри, номери`, () => {
      const file = path.join(assets, d.file);
      expect(existsSync(file)).toBe(true);
      const svg = readFileSync(file, 'utf8');
      expect(svg).toContain(`viewBox="0 0 ${d.width} ${d.height}"`);
      // Самостійний SVG без скриптів і зовнішніх ресурсів
      expect(svg).not.toMatch(/<script|href=|xlink/i);
      const labels = d.spots.map((s) => s[0]);
      expect(new Set(labels).size).toBe(labels.length);
      for (const [label, x, y, lx, ly] of d.spots) {
        for (const [vx, vy] of [[x, y], ...(lx === null || ly === null ? [] : [[lx, ly]])] as [number, number][]) {
          expect(vx, `№${label} x`).toBeGreaterThan(0);
          expect(vx, `№${label} x`).toBeLessThan(d.width);
          expect(vy, `№${label} y`).toBeGreaterThan(0);
          expect(vy, `№${label} y`).toBeLessThan(d.height);
        }
      }
    });
  }

  it('номери-виноски не налазять один на одного', () => {
    for (const d of DEMO_DIAGRAMS) {
      const pts = d.spots.map((s) => ({ label: s[0], x: s[3] ?? s[1], y: s[4] ?? s[2] }));
      for (let i = 0; i < pts.length; i++)
        for (let j = i + 1; j < pts.length; j++) {
          const dist = Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y);
          expect(dist, `${d.title}: №${pts[i]!.label} і №${pts[j]!.label}`).toBeGreaterThan(d.width * 0.03);
        }
    }
  });
});
