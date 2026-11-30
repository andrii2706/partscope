/**
 * Розпізнавання параметрів варіантів у тексті: запит користувача, назва в прайсі, критерій TecDoc.
 */
import { foldText } from '../search/normalize.js';
import { ATTRS, COMBOS, PART_VARIANTS, type AttrOption, type TypeVariant, type VariantAttr } from './definitions.js';

export type Attrs = Record<string, string>;

/** Нижній регістр, десяткова кома → крапка, «27 х 36» / «27×36» → «27x36» */
export function prep(text: string): string {
  return text
    .toLocaleLowerCase('uk-UA')
    .replace(/ё/g, 'е')
    .replace(/[’ʼ`]/g, "'")
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/(\d)\s*[xх×*]\s*(?=\d)/g, '$1x')
    .replace(/\s+/g, ' ')
    .trim();
}

interface Span {
  start: number;
  end: number;
}

class Mask {
  private used: boolean[];
  constructor(len: number) {
    this.used = new Array<boolean>(len).fill(false);
  }
  free(s: Span): boolean {
    for (let i = s.start; i < s.end; i++) if (this.used[i]) return false;
    return true;
  }
  take(s: Span): void {
    for (let i = s.start; i < s.end; i++) this.used[i] = true;
  }
}

function* matches(re: RegExp, text: string): Generator<RegExpExecArray> {
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  let m: RegExpExecArray | null;
  while ((m = r.exec(text))) {
    if (m[0].length === 0) {
      r.lastIndex++;
      continue;
    }
    yield m;
  }
}

function rangeOf(attr: VariantAttr, tv?: TypeVariant): [number, number] | undefined {
  return tv?.range ?? attr.range;
}

/** Числове значення з перевіркою діапазону; «без ABS» (без групи) → 0 */
export function numberValue(attr: VariantAttr, raw: string | undefined, tv?: TypeVariant): string | null {
  if (raw === undefined) return attr.key === 'absTeeth' ? '0' : null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  if (attr.key === 'absTeeth' && n === 0) return '0';
  const range = rangeOf(attr, tv);
  if (range && (n < range[0] || n > range[1])) return null;
  return attr.decimal ? String(Math.round(n * 100) / 100) : String(Math.round(n));
}

function textValue(attr: VariantAttr, m: RegExpExecArray): string {
  if (attr.key === 'thread') return `M${m[1]}${m[2] ? `x${m[2]}` : ''}`;
  if (m[3] !== undefined && m[1] !== undefined && m[2] !== undefined) return `${Number(m[1])}x${Number(m[2])}x${Number(m[3])}`;
  return m[0].replace(/\s+/g, '').toUpperCase();
}

function valueOf(attr: VariantAttr, m: RegExpExecArray, tv?: TypeVariant): string | null {
  if (attr.kind === 'number') return numberValue(attr, m[1], tv);
  if (attr.kind === 'text') return textValue(attr, m);
  return null;
}

function enumHit(attr: VariantAttr, text: string, mask: Mask): { option: AttrOption; span: Span } | null {
  for (const option of attr.options ?? []) {
    if (!option.match) continue;
    for (const m of matches(option.match, text)) {
      const span = { start: m.index, end: m.index + m[0].length };
      if (mask.free(span)) return { option, span };
    }
  }
  return null;
}

function patternHit(attr: VariantAttr, patterns: RegExp[], text: string, mask: Mask, tv?: TypeVariant): { value: string; span: Span } | null {
  for (const re of patterns) {
    for (const m of matches(re, text)) {
      const span = { start: m.index, end: m.index + m[0].length };
      if (!mask.free(span)) continue;
      const value = valueOf(attr, m, tv);
      if (value !== null) return { value, span };
    }
  }
  return null;
}

export function variantsOf(slug: string): Array<{ tv: TypeVariant; attr: VariantAttr }> {
  return (PART_VARIANTS[slug] ?? []).flatMap((tv) => {
    const attr = ATTRS.get(tv.attr);
    return attr ? [{ tv, attr }] : [];
  });
}

/**
 * Параметри варіанта для конкретного типу деталі.
 * axle — «передній/задній» з запиту (для параметрів на кшталт «сальник передній/задній»).
 */
export function extractVariants(text: string, slug: string, axle?: 'front' | 'rear' | null): Attrs {
  const list = variantsOf(slug);
  if (list.length === 0) return {};
  const t = prep(text);
  const mask = new Mask(t.length);
  const out: Attrs = {};
  const byKey = new Map(list.map((x) => [x.attr.key, x]));

  // 1. Комбіновані записи: «27/36/48», «6PK1050», «137x25», «288x25»
  for (const combo of COMBOS) {
    if (!byKey.has(combo.keys[0]!)) continue;
    for (const m of matches(combo.re, t)) {
      const span = { start: m.index, end: m.index + m[0].length };
      if (!mask.free(span)) continue;
      const vals: Array<[string, string]> = [];
      let ok = true;
      combo.keys.forEach((key, i) => {
        const raw = m[i + 1];
        const x = byKey.get(key);
        if (raw === undefined || !x) return;
        const v = numberValue(x.attr, raw, x.tv);
        if (v === null) ok = false;
        else vals.push([key, v]);
      });
      if (!ok || vals.length === 0) continue;
      for (const [k, v] of vals) if (!(k in out)) out[k] = v;
      mask.take(span);
      break;
    }
  }

  // 2. Точні вирази й перелічувані значення, 3. загальні вирази
  for (const pass of ['exact', 'generic'] as const) {
    for (const { attr, tv } of list) {
      if (attr.key in out) continue;
      if (attr.kind === 'enum') {
        if (pass === 'generic') continue;
        const hit = enumHit(attr, t, mask);
        if (hit) {
          out[attr.key] = hit.option.value;
          mask.take(hit.span);
        }
        continue;
      }
      const hit = patternHit(attr, (pass === 'exact' ? attr.patterns : attr.generic) ?? [], t, mask, tv);
      if (hit) {
        out[attr.key] = hit.value;
        mask.take(hit.span);
      }
    }
  }

  // 4. «передній/задній» з запиту
  if (axle) {
    for (const { attr } of list) {
      if (!(attr.key in out) && attr.fromAxle) out[attr.key] = attr.fromAxle[axle];
    }
  }
  return out;
}

const ALL_PATTERNS: RegExp[] = [
  ...COMBOS.map((c) => c.re),
  ...[...ATTRS.values()].flatMap((a) => [
    ...(a.patterns ?? []),
    ...(a.generic ?? []),
    ...(a.options ?? []).flatMap((o) => (o.match ? [o.match] : [])),
  ]),
];

/** «abs 48» — це кільце ABS, а не датчик ABS, навіть якщо «abs» є в словнику */
const ALWAYS_STRIP = new Set(['abs', 'абс']);

/**
 * Прибирає з запиту записи параметрів («27/36», «abs 48», «+0.25», «6pk1050», «з датчиком»),
 * щоб вони не заважали розпізнати тип деталі й номер.
 * Слова, що є в словнику назв (protectedWords), лишаються: «двомасовий маховик», «шрус зовнішній».
 */
export function stripVariants(text: string, protectedWords: Set<string>): string {
  const t = prep(text);
  const remove: Span[] = [];
  for (const re of ALL_PATTERNS) {
    for (const m of matches(re, t)) {
      // Прибираємо слова збігу, крім тих, що є в словнику назв («зовнішній» у «зовнішній 27»)
      for (const w of matches(/\S+/gu, m[0])) {
        const words = foldText(w[0]).split(' ').filter(Boolean);
        if (words.length > 0 && words.every((x) => protectedWords.has(x) && !ALWAYS_STRIP.has(x))) continue;
        remove.push({ start: m.index + w.index, end: m.index + w.index + w[0].length });
      }
    }
  }
  if (remove.length === 0) return t;
  const mask = new Mask(t.length);
  for (const s of remove) mask.take(s);
  let out = '';
  for (let i = 0; i < t.length; i++) out += mask.free({ start: i, end: i + 1 }) ? t[i] : ' ';
  return out.replace(/\s+/g, ' ').trim();
}

// ---------- підписи ----------

export function valueLabel(attr: VariantAttr, value: string): string {
  if (attr.kind === 'enum') return attr.options?.find((o) => o.value === value)?.label ?? value;
  if (attr.key === 'absTeeth' && value === '0') return 'Без ABS';
  return attr.unit ? `${value} ${attr.unit}` : value;
}

/** Короткий підпис для чипа в картці: «+0.25 мм», «зовн. шліців 27», «ABS 48», «диск 288 мм» */
export function chipLabel(attr: VariantAttr, value: string): string {
  if (attr.kind === 'enum') return valueLabel(attr, value);
  if (attr.key === 'absTeeth' && value === '0') return 'без ABS';
  const unit = attr.unit ? ` ${attr.unit}` : '';
  const short = attr.short && attr.short !== attr.unit ? `${attr.short} ` : '';
  return `${short}${value}${unit}`;
}

/** Параметри деталі як чипи в порядку довідника */
export function describeVariants(
  slug: string,
  attrs: Attrs | null | undefined,
): Array<{ key: string; label: string; value: string; text: string; valueText: string }> {
  if (!attrs) return [];
  return variantsOf(slug).flatMap(({ attr }) => {
    const v = attrs[attr.key];
    return v === undefined || v === ''
      ? []
      : [{ key: attr.key, label: attr.label, value: v, text: chipLabel(attr, v), valueText: valueLabel(attr, v) }];
  });
}

/** Значення критерію TecDoc → параметр нашого довідника (для типу деталі) */
export function fromTecDocCriteria(slug: string, criteria: Array<{ name: string; value: string }>): Attrs {
  const out: Attrs = {};
  for (const { attr, tv } of variantsOf(slug)) {
    if (!attr.tecdoc) continue;
    for (const c of criteria) {
      if (!attr.tecdoc.test(c.name)) continue;
      const parsed = extractVariants(`${c.name} ${c.value}`, slug)[attr.key];
      if (parsed !== undefined) {
        out[attr.key] = parsed;
        break;
      }
      if (attr.kind === 'number') {
        const v = numberValue(attr, /(\d+(?:[.,]\d+)?)/.exec(c.value)?.[1]?.replace(',', '.'), tv);
        if (v !== null) {
          out[attr.key] = v;
          break;
        }
      }
    }
  }
  return out;
}
