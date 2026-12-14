/**
 * Телефони клієнтів зберігаємо в одному записі: «+» і цифри з кодом країни (+380671234567).
 *
 * Правило (і в TypeScript, і в SQL — {@link phoneSql}; міграція 0012 переносить ним телефони з авто):
 * 1. лишаємо тільки цифри;
 * 2. 0XXXXXXXXX (10 цифр) → 380XXXXXXXXX; 80XXXXXXXXX (11 цифр) → 380XXXXXXXXX;
 * 3. номер, що починається з 380, має бути рівно 12 цифр, інакше відкидаємо;
 * 4. решта — міжнародний номер, якщо в ньому 8–15 цифр (E.164), інакше відкидаємо.
 */
const MIN_DIGITS = 8;
const MAX_DIGITS = 15;
const UA_CODE = '380';
const UA_DIGITS = 12;

function withUaCode(digits: string): string {
  if (/^0\d{9}$/.test(digits)) return `38${digits}`;
  if (/^80\d{9}$/.test(digits)) return `3${digits}`;
  return digits;
}

function isValidNumber(digits: string): boolean {
  if (digits.startsWith(UA_CODE)) return digits.length === UA_DIGITS;
  return digits.length >= MIN_DIGITS && digits.length <= MAX_DIGITS;
}

/** «067 123 45 67», «+38 (067) 123-45-67» → «+380671234567»; некоректний номер → null */
export function normalizePhone(input: string | null | undefined): string | null {
  const digits = withUaCode((input ?? '').replace(/\D/g, ''));
  return isValidNumber(digits) ? `+${digits}` : null;
}

/**
 * Український номер у форматі, який приймають SMS-шлюзи: 380XXXXXXXXX.
 * «+38 (067) 123-45-67», «067 123 45 67», «380671234567» → «380671234567». Інше → null.
 */
export function normalizeUaPhone(input: string | null | undefined): string | null {
  const phone = normalizePhone(input);
  return phone?.startsWith(`+${UA_CODE}`) ? phone.slice(1) : null;
}

/**
 * {@link normalizePhone} мовою PostgreSQL: скалярний вираз над `column` (довірений SQL, не дані користувача).
 * Той самий текст стоїть у міграції 0012 — тест перевіряє, що вони не розійшлися.
 */
export function phoneSql(column: string): string {
  return `(SELECT CASE
    WHEN d ~ '^0[0-9]{9}$' THEN '+38' || d
    WHEN d ~ '^80[0-9]{9}$' THEN '+3' || d
    WHEN d LIKE '380%' AND length(d) <> 12 THEN NULL
    WHEN length(d) BETWEEN 8 AND 15 THEN '+' || d
  END FROM (SELECT regexp_replace(coalesce(${column}, ''), '[^0-9]', '', 'g') AS d) AS phone_digits)`;
}
