import { isStopword, normalizeText, stem, trigrams, trigramSimilarity } from './normalize.js';

export interface AliasRecord {
  partTypeId: number;
  alias: string;
  /** normalizeText(alias); якщо не задано — обчислюється */
  normalized?: string;
  weight?: number;
}

interface IndexedAlias {
  partTypeId: number;
  alias: string;
  tokens: string[];
  joined: string;
  grams: Set<string>;
  weight: number;
}

export interface Candidate {
  partTypeId: number;
  score: number;
  matchedAlias: string;
}

/** Поріг, з якого збіг вважаємо впевненим */
export const CONFIDENT_SCORE = 0.75;
/** Нижче цього — кандидат не показується взагалі */
export const MIN_SCORE = 0.5;
/** Якщо другий кандидат ближче за цю різницю до першого — питаємо користувача */
export const AMBIGUITY_GAP = 0.08;

/**
 * Словник назв у пам'яті. Тисячі синонімів — це мегабайт, тож тримаємо
 * індекс у процесі і перебудовуємо після змін в адмінці.
 */
export class SynonymIndex {
  private entries: IndexedAlias[] = [];

  constructor(records: AliasRecord[] = []) {
    this.load(records);
  }

  load(records: AliasRecord[]): void {
    this.entries = records
      .map((r) => {
        const normalized = r.normalized ?? normalizeText(r.alias);
        const tokens = normalized.split(' ').filter(Boolean);
        const joined = tokens.join('');
        return {
          partTypeId: r.partTypeId,
          alias: r.alias,
          tokens,
          joined,
          grams: trigrams(joined),
          weight: r.weight ?? 1,
        };
      })
      .filter((e) => e.tokens.length > 0);
  }

  get size(): number {
    return this.entries.length;
  }

  /**
   * @param foldedTokens токени запиту після foldText і без слів-позицій (ще не стемлені)
   */
  match(foldedTokens: string[], limit = 5): Candidate[] {
    const q = foldedTokens
      .filter((t) => !isStopword(t))
      .map(stem)
      .filter(Boolean);
    if (q.length === 0) return [];
    const qJoined = q.join('');
    const qGrams = trigrams(qJoined);
    const qTokenGrams = q.map((t) => trigrams(t));

    const best = new Map<number, Candidate>();

    for (const e of this.entries) {
      let score: number;
      if (qJoined === e.joined) {
        score = 1;
      } else {
        // 1) покриття токенами: кожне слово синоніма має бути в запиті (з допуском на одруківки)
        let simSum = 0;
        let matchedAll = true;
        const usedQuery = new Set<number>();
        for (const at of e.tokens) {
          const atGrams = trigrams(at);
          let bestSim = 0;
          let bestIdx = -1;
          for (let i = 0; i < q.length; i++) {
            const sim = q[i] === at ? 1 : trigramSimilarity(qTokenGrams[i]!, atGrams);
            if (sim > bestSim) {
              bestSim = sim;
              bestIdx = i;
            }
          }
          if (bestSim < 0.6) {
            matchedAll = false;
            break;
          }
          simSum += bestSim;
          usedQuery.add(bestIdx);
        }
        let tokenScore = 0;
        if (matchedAll) {
          const avgSim = simSum / e.tokens.length;
          const queryCoverage = usedQuery.size / q.length;
          tokenScore = (0.7 + 0.25 * queryCoverage) * avgSim;
        }
        // 2) схожість цілого рядка (злиті/розірвані слова, одруківки)
        const wholeScore = 0.85 * trigramSimilarity(qGrams, e.grams);
        score = Math.max(tokenScore, wholeScore);
      }
      score *= e.weight;
      if (score < MIN_SCORE) continue;
      const prev = best.get(e.partTypeId);
      if (!prev || score > prev.score) {
        best.set(e.partTypeId, {
          partTypeId: e.partTypeId,
          score: Math.round(score * 1000) / 1000,
          matchedAlias: e.alias,
        });
      }
    }

    return [...best.values()].sort((a, b) => b.score - a.score).slice(0, limit);
  }
}

export interface Decision {
  /** Впевнено обраний тип (або null) */
  chosen: Candidate | null;
  /** Кілька близьких варіантів — треба уточнити */
  ambiguous: Candidate[];
}

export function decide(candidates: Candidate[]): Decision {
  const [top, second] = candidates;
  if (!top || top.score < CONFIDENT_SCORE) return { chosen: null, ambiguous: [] };
  const close = candidates.filter((c) => c.score >= top.score - AMBIGUITY_GAP && c.score >= 0.6);
  if (second && close.length > 1) return { chosen: null, ambiguous: close.slice(0, 4) };
  return { chosen: top, ambiguous: [] };
}
