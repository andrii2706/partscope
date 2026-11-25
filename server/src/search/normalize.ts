/**
 * Нормалізація номерів і тексту.
 *
 * Номери: «8К0 407-151.В» (з кириличними К і В) → «8K0407151B».
 * Текст: зводимо українські/російські варіанти до спільної форми, щоб
 * «пильовик», «пыльник», «пильник» і «сайлент-блок»/«сайлентблок» зустрічались.
 */

/** Кириличні літери, які виглядають як латинські (найчастіша причина «нічого не знайдено»). */
const CYR_TO_LAT: Record<string, string> = {
  А: 'A',
  В: 'B',
  Е: 'E',
  Є: 'E',
  К: 'K',
  М: 'M',
  Н: 'H',
  І: 'I',
  Ї: 'I',
  О: 'O',
  Р: 'P',
  С: 'C',
  Т: 'T',
  Х: 'X',
  У: 'Y',
};

export function normalizeNumber(raw: string): string {
  let out = '';
  for (const ch of raw.toUpperCase()) {
    const mapped = CYR_TO_LAT[ch] ?? ch;
    if (/[A-Z0-9]/.test(mapped)) out += mapped;
  }
  return out;
}

/** Чи схожий уже нормалізований рядок на номер деталі. */
export function looksLikePartNumber(normalized: string): boolean {
  if (normalized.length < 5 || normalized.length > 24) return false;
  const digits = normalized.replace(/[^0-9]/g, '').length;
  return digits >= 3;
}

const FOLD: Record<string, string> = {
  ё: 'е',
  є: 'е',
  э: 'е',
  ї: 'и',
  і: 'и',
  ы: 'и',
  й: 'и',
  ґ: 'г',
  ь: '',
  ъ: '',
  "'": '',
  '’': '',
  'ʼ': '',
  '`': '',
  ß: 'ss',
  ö: 'o',
  ä: 'a',
  ü: 'u',
};

/** Нижній регістр, згортання укр/рос варіантів, прибирання розділювачів. */
export function foldText(raw: string): string {
  let out = '';
  for (const ch of raw.toLocaleLowerCase('uk-UA')) {
    const mapped = FOLD[ch];
    out += mapped !== undefined ? mapped : ch;
  }
  return out
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Службові слова (у згорнутій формі), які не несуть сенсу для пошуку. */
const STOPWORDS = new Set([
  'для',
  'на',
  'в',
  'у',
  'до',
  'и',
  'та',
  'з',
  'из',
  'со',
  'с',
  'от',
  'вид',
  'под',
  'пид',
  'по',
  'не',
  'а',
  'або',
  'или',
  'мени',
  'мне',
  'треба',
  'нужен',
  'нужна',
  'нужно',
  'потрибен',
  'потрибна',
  'потрибно',
  'купити',
  'купить',
  'шукаю',
  'ищу',
  'ціна',
  'цина',
  'цена',
  'де',
  'где',
  'як',
  'как',
  'що',
  'что',
  'шт',
  'комплект',
  'к-т',
  'кт',
]);

/** Закінчення (у згорнутій формі), від довших до коротших. */
const ENDINGS = [
  'ами',
  'ями',
  'ого',
  'ему',
  'ими',
  'ова',
  'ов',
  'ев',
  'ив',
  'еи',
  'ах',
  'ях',
  'ом',
  'ем',
  'ою',
  'ею',
  'ии',
  'ая',
  'яя',
  'ое',
  'ие',
  'и',
  'а',
  'я',
  'у',
  'ю',
  'е',
  'о',
];

/** Легкий стемер: «гранату», «гранати», «граната» → «гранат». */
export function stem(token: string): string {
  if (!/\p{Script=Cyrillic}/u.test(token)) return token;
  for (const end of ENDINGS) {
    if (token.endsWith(end) && token.length - end.length >= 4) {
      return token.slice(0, -end.length);
    }
  }
  return token;
}

export function isStopword(foldedToken: string): boolean {
  return STOPWORDS.has(foldedToken);
}

/** Повний конвеєр для словника: згорнути → токени → без службових слів → стем. */
export function textTokens(raw: string): string[] {
  return foldText(raw)
    .split(' ')
    .filter((t) => t && !isStopword(t))
    .map(stem);
}

/** Нормалізована форма, яка зберігається в part_aliases.normalized. */
export function normalizeText(raw: string): string {
  return textTokens(raw).join(' ');
}

// ---------- триграмна схожість (як pg_trgm, але в пам'яті) ----------

export function trigrams(s: string): Set<string> {
  const padded = `  ${s} `;
  const set = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) set.add(padded.slice(i, i + 3));
  return set;
}

/** Коефіцієнт Дайса за триграмами: 0..1 */
export function trigramSimilarity(a: string | Set<string>, b: string | Set<string>): number {
  const ta = typeof a === 'string' ? trigrams(a) : a;
  const tb = typeof b === 'string' ? trigrams(b) : b;
  if (ta.size === 0 || tb.size === 0) return 0;
  let shared = 0;
  for (const g of ta) if (tb.has(g)) shared++;
  return (2 * shared) / (ta.size + tb.size);
}
