/**
 * Внутрішній код позиції складу для власних етикеток (QR чи Code 128).
 * Формат EAN-13 з префіксом 29 — діапазон GS1 для внутрішнього обігу, тож із заводськими кодами не перетинається.
 * Лише цифри: сканер-«клавіатура» передає їх однаково за будь-якої розкладки (латинські літери в укр. розкладці стали б кирилицею).
 */

const PREFIX = '29';
const ID_DIGITS = 10;
const INTERNAL_CODE = new RegExp(`^${PREFIX}(\\d{${ID_DIGITS}})\\d$`);

/** Контрольна цифра EAN-13: ваги 1 і 3 по черзі зліва */
function ean13CheckDigit(first12: string): number {
  const sum = [...first12].reduce((acc, digit, i) => acc + Number(digit) * (i % 2 === 0 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10;
}

export function internalItemCode(itemId: number): string {
  const body = PREFIX + String(itemId).padStart(ID_DIGITS, '0');
  return body + ean13CheckDigit(body);
}

/** id позиції з внутрішнього коду або null, якщо це не наш код */
export function parseInternalItemCode(code: string): number | null {
  const trimmed = code.trim();
  const match = INTERNAL_CODE.exec(trimmed);
  if (!match) return null;
  const itemId = Number(match[1]);
  if (itemId < 1 || internalItemCode(itemId) !== trimmed) return null;
  return itemId;
}
