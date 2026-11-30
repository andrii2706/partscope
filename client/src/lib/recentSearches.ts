/** Останні запити користувача (лише в цьому браузері) — для підказок під полем пошуку */
const KEY = 'ps_recent_searches';
const MAX = 8;

export function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, MAX) : [];
  } catch {
    return [];
  }
}

function write(list: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    /* приватний режим — історії просто не буде */
  }
}

export function rememberSearch(q: string): void {
  const t = q.trim();
  if (!t) return;
  write([t, ...readRecent().filter((x) => x.toLocaleLowerCase('uk') !== t.toLocaleLowerCase('uk'))]);
}

export function forgetSearch(q: string): string[] {
  const next = readRecent().filter((x) => x !== q);
  write(next);
  return next;
}

export function clearRecent(): void {
  write([]);
}
