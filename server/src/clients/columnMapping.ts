/**
 * Які колонки файлу клієнтів чим є. Кожну пару (колонка, поле) оцінюємо й розподіляємо глобально, від найсильнішого
 * збігу: точна назва колонки > ключове слово поля > загальне слово («клієнт», «покупець»). Загальне слово є в назвах
 * колонок будь-якого поля («Телефон клієнта»), тож ім'я воно дає лише колонці, де немає слова жодного іншого поля.
 */
import { foldText } from '../search/normalize.js';

export type MappedField = 'name' | 'phone' | 'email' | 'city' | 'notes' | 'tags' | 'discount' | 'kind';
export type ClientMapping = Partial<Record<MappedField, string>>;

/** Порядок — пріоритет при рівній оцінці: ім'я останнє, бо його слова («назва») трапляються й у назвах інших полів */
const FIELD_KEYWORDS: Record<MappedField, string[]> = {
  phone: ['телефон', 'тел', 'мобільний', 'мобильный', 'phone', 'mobile', 'tel'],
  email: ['email', 'e-mail', 'пошта', 'почта', 'mail'],
  discount: ['знижка', 'скидка', 'discount'],
  kind: ['тип', 'категорія', 'категория', 'type', 'kind'],
  city: ['місто', 'город', 'населений пункт', 'city'],
  tags: ['мітки', 'мітка', 'теги', 'тег', 'метки', 'група', 'tags', 'tag'],
  notes: ['примітка', 'примітки', 'нотатки', 'коментар', 'примечание', 'комментарий', 'notes', 'note', 'comment'],
  name: ["ім'я", 'імя', 'піб', 'имя', 'фио', 'назва', 'найменування', 'name'],
};
const FIELDS = Object.keys(FIELD_KEYWORDS) as MappedField[];

/** «покупц» — основа непрямих відмінків («Місто покупця») */
const GENERIC_NAME_WORDS = ['клієнт', 'клиент', 'покупець', 'покупц', 'покупатель', 'контрагент', 'client', 'customer'];

const SCORE = { exact: 3, keyword: 2, generic: 1, none: 0 } as const;
type Score = (typeof SCORE)[keyof typeof SCORE];

interface Header {
  text: string;
  words: string[];
}

interface Candidate {
  column: string;
  columnIndex: number;
  field: MappedField;
  score: Score;
}

function foldHeader(column: string): Header {
  const text = foldText(column);
  return { text, words: text.split(' ') };
}

/** Слова ключа йдуть підряд, і кожне слово колонки починається з відповідного слова ключа («клієнта» ← «клієнт») */
function hasKeywordWords(words: string[], keyword: string[]): boolean {
  return words.some((_, start) => keyword.every((part, offset) => words[start + offset]?.startsWith(part)));
}

function keywordScore(header: Header, keywords: string[]): Score {
  const folded = keywords.map(foldText);
  if (folded.includes(header.text)) return SCORE.exact;
  return folded.some((keyword) => hasKeywordWords(header.words, keyword.split(' '))) ? SCORE.keyword : SCORE.none;
}

function genericNameScore(header: Header): Score {
  const score = keywordScore(header, GENERIC_NAME_WORDS);
  return score === SCORE.keyword ? SCORE.generic : score;
}

function candidatesFor(column: string, columnIndex: number): Candidate[] {
  const header = foldHeader(column);
  const specific = FIELDS.map((field) => ({ column, columnIndex, field, score: keywordScore(header, FIELD_KEYWORDS[field]) })).filter(
    (candidate) => candidate.score !== SCORE.none,
  );
  if (specific.length) return specific;
  const score = genericNameScore(header);
  return score === SCORE.none ? [] : [{ column, columnIndex, field: 'name', score }];
}

const strongestFirst = (a: Candidate, b: Candidate) =>
  b.score - a.score || FIELDS.indexOf(a.field) - FIELDS.indexOf(b.field) || a.columnIndex - b.columnIndex;

/** Кожна колонка — щонайбільше одному полю, кожне поле — щонайбільше одна колонка */
export function guessClientMapping(columns: string[]): ClientMapping {
  const mapping: ClientMapping = {};
  const taken = new Set<string>();
  for (const { column, field } of columns.flatMap(candidatesFor).sort(strongestFirst)) {
    if (mapping[field] || taken.has(column)) continue;
    mapping[field] = column;
    taken.add(column);
  }
  return mapping;
}
