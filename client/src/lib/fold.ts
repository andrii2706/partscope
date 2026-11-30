/** Згортання тексту для пошуку в списках: регістр, і/и, є/е, апострофи, роздільники («RAV-4» = «рав 4» не стане, але «рав4» = «рав 4») */
const FOLD: Record<string, string> = { ё: 'е', є: 'е', э: 'е', ї: 'и', і: 'и', ы: 'и', й: 'и', ґ: 'г', ь: '', ъ: '', "'": '', '’': '', ʼ: '' };

export function fold(raw: string): string {
  let out = '';
  for (const ch of raw.toLocaleLowerCase('uk-UA')) out += FOLD[ch] ?? ch;
  return out
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Чи підходить хоч одна з назв під запит: «тойо» → Toyota (аліас «тойота»), «рав4» → «рав 4» */
export function matchesQuery(query: string, names: Array<string | null | undefined>): boolean {
  const q = fold(query);
  if (!q) return true;
  const qTight = q.replace(/ /g, '');
  return names.some((n) => {
    if (!n) return false;
    const f = fold(n);
    return f.includes(q) || f.replace(/ /g, '').includes(qTight);
  });
}

/** «1 модель», «3 моделі», «12 моделей» */
export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  const word = m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
  return `${n} ${word}`;
}
