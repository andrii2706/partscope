/**
 * Розшифровка VIN.
 * Локально: перевірка формату, WMI (виробник), модельний рік (10-й символ),
 * код моделі VAG (символи 7–8). Опційно — NHTSA vPIC (безкоштовно, точно для авто з ринку США,
 * а саме такі здебільшого ввозять з аукціонів).
 */

const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;

/** 10-й символ VIN → рік. Цикл повторюється кожні 30 років. */
const YEAR_CODES = 'ABCDEFGHJKLMNPRSTVWXY123456789';

export interface VinLocal {
  vin: string;
  valid: boolean;
  error: string | null;
  wmi: string;
  /** Можливі модельні роки (через 30-річний цикл їх два) */
  years: number[];
  /** Позиції 7–8 (для VAG — код платформи/моделі) */
  vagModelCode: string;
  checkDigitOk: boolean | null;
}

const TRANSLIT: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
  J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

function checkDigit(vin: string): string {
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const ch = vin[i]!;
    const v = /[0-9]/.test(ch) ? Number(ch) : (TRANSLIT[ch] ?? 0);
    sum += v * WEIGHTS[i]!;
  }
  const r = sum % 11;
  return r === 10 ? 'X' : String(r);
}

export function cleanVin(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/[АВЕКМНОРСТХ]/g, (c) => ({ А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Х: 'X' })[c] ?? c);
}

export function decodeVinLocal(raw: string, now = new Date()): VinLocal {
  const vin = cleanVin(raw);
  const base: VinLocal = { vin, valid: false, error: null, wmi: '', years: [], vagModelCode: '', checkDigitOk: null };
  if (vin.length !== 17) return { ...base, error: 'VIN має містити 17 символів' };
  if (/[IOQ]/.test(vin)) return { ...base, error: 'VIN не може містити літери I, O, Q' };
  if (!VIN_RE.test(vin)) return { ...base, error: 'VIN містить недопустимі символи' };

  const idx = YEAR_CODES.indexOf(vin[9]!);
  const maxYear = now.getFullYear() + 1;
  const years: number[] = [];
  if (idx >= 0) {
    for (let y = 1980 + idx; y <= maxYear; y += 30) years.push(y);
  }
  // Контрольна цифра обов'язкова лише для Північної Америки (WMI на 1–5)
  const northAmerica = /^[1-5]/.test(vin);
  const checkDigitOk = northAmerica ? checkDigit(vin) === vin[8] : null;

  return {
    vin,
    valid: true,
    error: null,
    wmi: vin.slice(0, 3),
    years: years.reverse(),
    vagModelCode: vin.slice(6, 8),
    checkDigitOk,
  };
}

export interface VinRemote {
  make: string | null;
  model: string | null;
  year: number | null;
  displacementL: number | null;
  fuel: string | null;
}

/** NHTSA vPIC. Мережеві помилки не ламають пошук — повертаємо null. */
export async function decodeVinNhtsa(vin: string, timeoutMs = 4000): Promise<VinRemote | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(
      `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(vin)}?format=json`,
      { signal: controller.signal },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { Results?: Array<Record<string, string>> };
    const r = json.Results?.[0];
    if (!r) return null;
    const num = (v: string | undefined) => (v && Number.isFinite(Number(v)) ? Number(v) : null);
    return {
      make: r.Make || null,
      model: r.Model || null,
      year: num(r.ModelYear),
      displacementL: num(r.DisplacementL),
      fuel: r.FuelTypePrimary || null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
