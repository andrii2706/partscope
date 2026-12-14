/**
 * Суми кошторису. Рахуємо в цілих копійках: ціни й кількість мають до двох знаків після коми,
 * тож множення без двійкових дробів дає точно ту суму, яку клієнт побачить у документі.
 */
export type EstimateLineKind = 'part' | 'labour';

export interface PricedLine {
  kind: EstimateLineKind;
  qty: number;
  /** Закупівельна ціна деталі або ціна нормогодини роботи */
  unitPriceUah: number;
}

export interface EstimateTotals {
  /** Деталі за закупівельними цінами */
  partsCostUah: number;
  markupUah: number;
  /** Деталі для клієнта (з націнкою) */
  partsUah: number;
  labourUah: number;
  totalUah: number;
}

const CENTS_PER_UAH = 100;
/** Націнка у сотих частках відсотка: 12.5 % → 1250 */
const MARKUP_SCALE = 100 * 100;

const toHundredths = (value: number): number => Math.round(value * CENTS_PER_UAH);
const toUah = (cents: number): number => cents / CENTS_PER_UAH;

/** Ділення цілих з округленням половини вгору (для невід'ємних чисел) */
const divideRounded = (numerator: number, denominator: number): number => Math.floor((2 * numerator + denominator) / (2 * denominator));

function clientUnitCents(line: PricedLine, markupPct: number): number {
  const cost = toHundredths(line.unitPriceUah);
  if (line.kind === 'labour') return cost;
  return divideRounded(cost * (MARKUP_SCALE + toHundredths(markupPct)), MARKUP_SCALE);
}

const lineCents = (line: PricedLine, unitCents: number): number => divideRounded(unitCents * toHundredths(line.qty), CENTS_PER_UAH);

/** Ціна одиниці для клієнта: націнка — лише на деталі */
export const clientUnitPrice = (line: PricedLine, markupPct: number): number => toUah(clientUnitCents(line, markupPct));

export const lineTotal = (line: PricedLine, markupPct: number): number => toUah(lineCents(line, clientUnitCents(line, markupPct)));

export function estimateTotals(lines: readonly PricedLine[], markupPct: number): EstimateTotals {
  let partsCost = 0;
  let parts = 0;
  let labour = 0;
  for (const line of lines) {
    const total = lineCents(line, clientUnitCents(line, markupPct));
    if (line.kind === 'labour') {
      labour += total;
      continue;
    }
    parts += total;
    partsCost += lineCents(line, toHundredths(line.unitPriceUah));
  }
  return {
    partsCostUah: toUah(partsCost),
    markupUah: toUah(parts - partsCost),
    partsUah: toUah(parts),
    labourUah: toUah(labour),
    totalUah: toUah(parts + labour),
  };
}
