import { foldText } from './normalize.js';

export interface MakeRecord {
  id: number;
  name: string;
  aliases: string[];
}

export interface ModelRecord {
  id: number;
  makeId: number;
  name: string;
  generation: string | null;
  yearFrom: number;
  yearTo: number | null;
  /** Аліас з «@» спрацьовує лише разом з маркою («мазда @3», «nissan @leaf») */
  aliases: string[];
}

export interface VehicleHint {
  makeId: number | null;
  makeName: string | null;
  models: ModelRecord[];
  /** Індекси токенів запиту, які зайняла згадка авто */
  consumed: Set<number>;
}

interface Phrase<T> {
  tokens: string[];
  item: T;
  /** Лише коли в запиті є марка цієї моделі */
  needsMake: boolean;
}

function phrases<T>(names: string[], item: T): Phrase<T>[] {
  const seen = new Set<string>();
  const out: Phrase<T>[] = [];
  for (const raw of names) {
    const needsMake = raw.startsWith('@');
    const folded = foldText(needsMake ? raw.slice(1) : raw);
    if (!folded) continue;
    const key = `${needsMake ? '@' : ''}${folded}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ tokens: folded.split(' '), item, needsMake });
  }
  return out;
}

/**
 * Відмінкові закінчення (у згорнутій формі: і→и, й→и): «на тойоту», «для ланоса», «від опеля», «на камрі».
 * Лише для кириличних назв від 4 літер — «логан»→«логана», «тойота»→«тойоти».
 */
const ENDINGS = ['а', 'у', 'и', 'е', 'я', 'ю', 'ом', 'ем', 'ою', 'ею', 'ови', 'еви', 'ах', 'ях', 'ам', 'ям', 'ами', 'ями', 'еи', 'ии', 'ои'];
const STRIP_VOWEL = /[аяоеиу]$/;
const CYRILLIC = /^[а-яґєії]+$/;

function tokenMatches(query: string, alias: string): boolean {
  if (query === alias) return true;
  if (alias.length < 4 || !CYRILLIC.test(alias) || query.length <= alias.length - 1) return false;
  const stem = STRIP_VOWEL.test(alias) ? alias.slice(0, -1) : alias;
  if (stem.length < 3 || !query.startsWith(stem)) return false;
  return ENDINGS.includes(query.slice(stem.length));
}

function findPhraseInflected(tokens: string[], phrase: string[]): number[] | null {
  if (phrase.length === 0 || phrase.length > tokens.length) return null;
  for (let i = 0; i + phrase.length <= tokens.length; i++) {
    let ok = true;
    for (let j = 0; j < phrase.length; j++) {
      if (!tokenMatches(tokens[i + j]!, phrase[j]!)) {
        ok = false;
        break;
      }
    }
    if (ok) return phrase.map((_, j) => i + j);
  }
  return null;
}

/**
 * Розпізнає марку/модель у вільному запиті: «колодки на гольф 7», «бмв ф30 сайлент», «стійка на тойоту рав 4».
 * Довші фрази мають пріоритет («гольф 7» перед «гольф»).
 */
export class VehicleIndex {
  private makes: Phrase<MakeRecord>[] = [];
  private models: Phrase<ModelRecord>[] = [];
  private makeById = new Map<number, MakeRecord>();
  private modelsByMake = new Map<number, ModelRecord[]>();

  constructor(makes: MakeRecord[] = [], models: ModelRecord[] = []) {
    this.load(makes, models);
  }

  load(makes: MakeRecord[], models: ModelRecord[]): void {
    this.makeById = new Map(makes.map((m) => [m.id, m]));
    this.makes = makes.flatMap((m) => phrases([m.name, ...m.aliases], m)).sort((a, b) => b.tokens.length - a.tokens.length);
    this.models = models.flatMap((m) => phrases(m.aliases, m)).sort((a, b) => b.tokens.length - a.tokens.length);
    this.modelsByMake = new Map();
    for (const m of models) {
      const list = this.modelsByMake.get(m.makeId) ?? [];
      list.push(m);
      this.modelsByMake.set(m.makeId, list);
    }
    for (const list of this.modelsByMake.values()) list.sort((a, b) => a.name.localeCompare(b.name) || a.yearFrom - b.yearFrom);
  }

  /** Усі моделі марки (для уточнення «Яке саме авто?», коли в запиті лише марка) */
  modelsOf(makeId: number): ModelRecord[] {
    return this.modelsByMake.get(makeId) ?? [];
  }

  detect(foldedTokens: string[]): VehicleHint {
    const consumed = new Set<number>();
    let make: MakeRecord | null = null;

    for (const p of this.makes) {
      const hit = findPhraseInflected(foldedTokens, p.tokens);
      if (hit) {
        make = p.item;
        hit.forEach((i) => consumed.add(i));
        break;
      }
    }

    let found: ModelRecord[] = [];
    let bestLen = 0;
    let bestExact = false;
    for (const p of this.models) {
      if (p.tokens.length < bestLen) break;
      if (make && p.item.makeId !== make.id) continue;
      if (p.needsMake && !make) continue;
      const hit = findPhraseInflected(foldedTokens, p.tokens);
      if (!hit) continue;
      // Точний збіг важливіший за відмінкову форму: «рог» ≠ «роуг»
      const exact = hit.every((ti, j) => foldedTokens[ti] === p.tokens[j]);
      if (p.tokens.length > bestLen || (exact && !bestExact)) {
        found = [];
        bestLen = p.tokens.length;
        bestExact = exact;
      } else if (!exact && bestExact) continue;
      if (!found.some((m) => m.id === p.item.id)) found.push(p.item);
      hit.forEach((i) => consumed.add(i));
    }

    if (!make && found.length > 0) {
      const makeIds = new Set(found.map((m) => m.makeId));
      if (makeIds.size === 1) make = this.makeById.get(found[0]!.makeId) ?? null;
    }

    return { makeId: make?.id ?? null, makeName: make?.name ?? null, models: found, consumed };
  }
}
