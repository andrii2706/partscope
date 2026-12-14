/** Правила бази клієнтів: тип клієнта й мітки. Чисті функції, без бази. */
import type { ClientKind, StationKind } from '../db/schema.js';
import { foldText } from '../search/normalize.js';

/** Межі текстових полів клієнта — однакові для форми (API) й імпорту з файлу */
export const CLIENT_TEXT_LIMITS = { name: 120, email: 120, city: 80, notes: 2000 } as const;

export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 30;

/** У СТО клієнт — власник авто; постачальник сам обирає тип покупця */
export function clientKindFor(stationKind: StationKind, requested: ClientKind | undefined): ClientKind {
  if (stationKind === 'sto') return 'private';
  return requested ?? 'private';
}

/** Без порожніх міток і повторів (регістр не важить); перше написання лишається */
export function normalizeTags(tags: readonly string[]): string[] {
  const byKey = new Map<string, string>();
  for (const raw of tags) {
    const tag = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH);
    const key = tag.toLowerCase();
    if (tag && !byKey.has(key)) byKey.set(key, tag);
  }
  return [...byKey.values()].slice(0, MAX_TAGS);
}

/** «опт, VIP; Київ» → ['опт', 'VIP', 'Київ'] */
export function splitTags(cell: string): string[] {
  return normalizeTags(cell.split(/[,;]/));
}

const KIND_WORDS: Array<[ClientKind, string[]]> = [
  ['sto', ['сто', 'sto', 'автосервіс', 'автосервис', 'сервіс']],
  ['shop', ['магазин', 'shop', 'перепродаж']],
];

/** Тип покупця, як його пишуть у таблицях; невідоме — приватна особа */
export function parseClientKind(cell: string): ClientKind {
  const folded = foldText(cell.trim());
  const match = KIND_WORDS.find(([, words]) => words.some((w) => folded === foldText(w)));
  return match?.[0] ?? 'private';
}
