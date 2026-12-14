import { foldText, looksLikePartNumber, normalizeNumber } from './normalize.js';

export type Side = 'left' | 'right';
export type Axle = 'front' | 'rear';

/** Де стоїть деталь; null — не вказано чи деталь без сторони / осі */
export interface PartPosition {
  side: Side | null;
  axle: Axle | null;
}

/** Фрагмент номера: «38137», «01», «HU», «6002», «z», «8K0-407-151». */
function isNumberFragment(token: string): boolean {
  const t = token.trim();
  if (!t) return false;
  // Окремий рік («2015») — це рік випуску, а не шматок номера
  if (/^(19|20)\d\d$/.test(t)) return false;
  // Об'єм двигуна («1.6», «2,0») — не шматок номера: «пежо 308 1.6 hdi»
  if (/^\d[.,]\d$/.test(t)) return false;
  // Лише латиниця/цифри/кириличні двійники та розділювачі номерів
  if (!/^[0-9A-Za-zАВЕЄКМНІЇОРСТХУавеєкмніїорстху.\-/]+$/.test(t)) return false;
  if (/[0-9]/.test(t)) return true;
  // короткі латинські хвости типу «Z», «A», «HU» (але не кириличні слова)
  return t.length <= 2 && /^[A-Za-z]+$/.test(t);
}

export interface ExtractedNumbers {
  /** Нормалізовані кандидати в номери (без дублів) */
  numbers: string[];
  /** Решта запиту (слова), з якої прибрано фрагменти номерів */
  rest: string;
}

/**
 * Витягує номери з довільного запиту. Номер може бути розбитий пробілами
 * («38137 01», «HU 6002 z»), тому сусідні фрагменти склеюються, а окремі
 * токени теж перевіряються («06L115562 HU6002z» → обидва номери).
 */
export function extractNumbers(raw: string): ExtractedNumbers {
  const tokens = raw.split(/\s+/).filter(Boolean);
  const candidates = new Set<string>();
  const restTokens: string[] = [];

  let run: string[] = [];
  const flush = () => {
    if (run.length === 0) return;
    const joined = normalizeNumber(run.join(''));
    if (looksLikePartNumber(joined)) {
      candidates.add(joined);
      if (run.length > 1) {
        for (const piece of run) {
          const n = normalizeNumber(piece);
          if (looksLikePartNumber(n)) candidates.add(n);
        }
      }
    } else {
      restTokens.push(...run);
    }
    run = [];
  };

  for (const token of tokens) {
    if (isNumberFragment(token)) {
      run.push(token);
    } else {
      flush();
      restTokens.push(token);
    }
  }
  flush();

  // Літеру O часто плутають з нулем («5Q0 4O7…») — шукаємо обидва варіанти
  for (const n of [...candidates]) {
    if (n.includes('O')) candidates.add(n.replace(/O/g, '0'));
  }

  return { numbers: [...candidates], rest: restTokens.join(' ') };
}

const SIDE_PREFIXES: Array<[string, Side]> = [
  ['ливор', 'left'],
  ['лив', 'left'],
  ['лев', 'left'],
  ['злив', 'left'],
  ['слев', 'left'],
  ['left', 'left'],
  ['праворуч', 'right'],
  ['прав', 'right'],
  ['справ', 'right'],
  ['right', 'right'],
  ['lew', 'left'], // пол. lewy/lewa
  ['praw', 'right'], // пол. prawy/prawa
];
/**
 * Слова, які приймаємо лише цілком. Нім. «links» свідомо не тут: англ. «drop links» / «end links»
 * означає стійки стабілізатора, а не «ліва».
 */
const SIDE_EXACT: Record<string, Side> = {
  linke: 'left',
  linker: 'left',
  linkes: 'left',
  rechts: 'right',
  rechte: 'right',
  rechter: 'right',
  rechtes: 'right',
};
const AXLE_PREFIXES: Array<[string, Axle]> = [
  ['перед', 'front'],
  ['сперед', 'front'],
  ['front', 'front'],
  ['зад', 'rear'],
  ['ззад', 'rear'],
  ['сзад', 'rear'],
  ['rear', 'rear'],
  ['przedn', 'front'], // пол. przedni
  ['przod', 'front'],
  ['vorder', 'front'], // нім. Vorderachse
  ['vorn', 'front'],
  ['tyln', 'rear'], // пол. tylny
  ['tył', 'rear'],
  ['hinter', 'rear'], // нім. Hinterachse
  ['hinten', 'rear'],
];

export interface ExtractedPosition {
  side?: Side;
  axle?: Axle;
  /** Згорнуті токени без слів-позицій */
  tokens: string[];
}

/** «передній лівий амортизатор» → side=left, axle=front, tokens=[амортизатор] */
export function extractPosition(foldedTokens: string[]): ExtractedPosition {
  let side: Side | undefined;
  let axle: Axle | undefined;
  const tokens: string[] = [];
  for (const t of foldedTokens) {
    if (SIDE_EXACT[t]) {
      side = SIDE_EXACT[t];
      continue;
    }
    const s = SIDE_PREFIXES.find(([p]) => t.startsWith(p));
    // «правило», «праворульний» тощо — рідкість у пошуку деталей, приймаємо ризик
    if (s && t.length <= 9) {
      side = s[1];
      continue;
    }
    const a = AXLE_PREFIXES.find(([p]) => t.startsWith(p));
    if (a && t.length <= 9) {
      axle = a[1];
      continue;
    }
    tokens.push(t);
  }
  return { side, axle, tokens };
}

export function foldedTokens(raw: string): string[] {
  return foldText(raw).split(' ').filter(Boolean);
}

/**
 * Знаходить у токенах фразу (послідовність токенів) і повертає індекси,
 * які вона займає, або null.
 */
export function findPhrase(tokens: string[], phrase: string[]): number[] | null {
  if (phrase.length === 0 || phrase.length > tokens.length) return null;
  for (let i = 0; i + phrase.length <= tokens.length; i++) {
    let ok = true;
    for (let j = 0; j < phrase.length; j++) {
      if (tokens[i + j] !== phrase[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return phrase.map((_, j) => i + j);
  }
  return null;
}
