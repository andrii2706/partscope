import { foldText } from './normalize.js';
import { findPhrase } from './parseQuery.js';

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
}

function phrases<T>(names: string[], item: T): Phrase<T>[] {
  return [...new Set(names.map((n) => foldText(n)).filter(Boolean))].map((n) => ({
    tokens: n.split(' '),
    item,
  }));
}

/**
 * Розпізнає марку/модель у вільному запиті: «колодки на гольф 7», «бмв ф30 сайлент».
 * Довші фрази мають пріоритет («гольф 7» перед «гольф»).
 */
export class VehicleIndex {
  private makes: Phrase<MakeRecord>[] = [];
  private models: Phrase<ModelRecord>[] = [];
  private makeById = new Map<number, MakeRecord>();

  constructor(makes: MakeRecord[] = [], models: ModelRecord[] = []) {
    this.load(makes, models);
  }

  load(makes: MakeRecord[], models: ModelRecord[]): void {
    this.makeById = new Map(makes.map((m) => [m.id, m]));
    this.makes = makes
      .flatMap((m) => phrases([m.name, ...m.aliases], m))
      .sort((a, b) => b.tokens.length - a.tokens.length);
    this.models = models
      .flatMap((m) => phrases(m.aliases, m))
      .sort((a, b) => b.tokens.length - a.tokens.length);
  }

  detect(foldedTokens: string[]): VehicleHint {
    const consumed = new Set<number>();
    let make: MakeRecord | null = null;

    for (const p of this.makes) {
      const hit = findPhrase(foldedTokens, p.tokens);
      if (hit) {
        make = p.item;
        hit.forEach((i) => consumed.add(i));
        break;
      }
    }

    let found: ModelRecord[] = [];
    let bestLen = 0;
    for (const p of this.models) {
      if (p.tokens.length < bestLen) break;
      if (make && p.item.makeId !== make.id) continue;
      const hit = findPhrase(foldedTokens, p.tokens);
      if (hit) {
        if (p.tokens.length > bestLen) {
          found = [];
          bestLen = p.tokens.length;
        }
        if (!found.some((m) => m.id === p.item.id)) found.push(p.item);
        hit.forEach((i) => consumed.add(i));
      }
    }

    if (!make && found.length > 0) {
      const makeIds = new Set(found.map((m) => m.makeId));
      if (makeIds.size === 1) make = this.makeById.get(found[0]!.makeId) ?? null;
    }

    return { makeId: make?.id ?? null, makeName: make?.name ?? null, models: found, consumed };
  }
}
