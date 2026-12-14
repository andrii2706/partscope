/**
 * Сканер-«клавіатура» натискає клавіші, а не передає літери: в українській розкладці Windows
 * код «PS-12» приходить як «ЗІ-12». Повертаємо латиницю за місцем клавіші (QWERTY).
 */

const LATIN = "qwertyuiop[]asdfghjkl;'zxcvbnm,./";
const UKRAINIAN = 'йцукенгшщзхїфівапролджєячсмитьбю.';
const LATIN_SHIFTED = 'QWERTYUIOP{}ASDFGHJKL:"ZXCVBNM<>?';
const UKRAINIAN_SHIFTED = 'ЙЦУКЕНГШЩЗХЇФІВАПРОЛДЖЄЯЧСМИТЬБЮ,';
/** Російська розкладка відрізняється кількома клавішами */
const RUSSIAN_EXTRA: Record<string, string> = { ы: 's', Ы: 'S', ъ: ']', Ъ: '}', э: "'", Э: '"', ё: '`', Ё: '~' };

const CYRILLIC = /[Ѐ-ӿ]/;

function buildKeyMap(): Map<string, string> {
  const map = new Map(Object.entries(RUSSIAN_EXTRA));
  [...UKRAINIAN].forEach((ch, i) => map.set(ch, LATIN[i]!));
  [...UKRAINIAN_SHIFTED].forEach((ch, i) => map.set(ch, LATIN_SHIFTED[i]!));
  return map;
}

const KEY_MAP = buildKeyMap();

/** Код без кирилиці не чіпаємо: там крапка — справжня крапка, а не клавіша «/» */
export function latinFromKeyboardLayout(code: string): string {
  if (!CYRILLIC.test(code)) return code;
  return [...code].map((ch) => KEY_MAP.get(ch) ?? ch).join('');
}
