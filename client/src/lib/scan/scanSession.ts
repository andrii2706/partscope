/** Сесія на сторінці «Сканування»: останні скани, лічильник і рахунок інвентаризації. Чистий reducer. */
import type { StockItem, StockScanMode } from '../../types';

export type ScannedItem = Pick<StockItem, 'id' | 'code' | 'brand' | 'number' | 'name' | 'partTypeName' | 'qtyOnHand'>;

/** ok — знайдено й проведено; unknown — код не знайдено; error — сервер відмовив (напр. недостатньо на складі) */
export type ScanStatus = 'ok' | 'unknown' | 'error';

export interface ScanEntry {
  id: number;
  code: string;
  mode: StockScanMode;
  status: ScanStatus;
  item: ScannedItem | null;
  message: string;
  at: number;
}

/** Інвентаризація: скільки штук позиції нараховано сканами (можна виправити вручну) */
export interface CountLine {
  item: ScannedItem;
  counted: number;
}

export interface ScanSession {
  recent: ScanEntry[];
  okCount: number;
  failedCount: number;
  counts: CountLine[];
}

export type ScanAction =
  | { type: 'scanned'; entry: ScanEntry }
  | { type: 'counted'; item: ScannedItem }
  | { type: 'setCount'; itemId: number; counted: number }
  | { type: 'countSaved'; itemId: number }
  | { type: 'reset' };

export const RECENT_LIMIT = 30;

export const INITIAL_SESSION: ScanSession = { recent: [], okCount: 0, failedCount: 0, counts: [] };

function addEntry(session: ScanSession, entry: ScanEntry): ScanSession {
  const ok = entry.status === 'ok';
  return {
    ...session,
    recent: [entry, ...session.recent].slice(0, RECENT_LIMIT),
    okCount: session.okCount + (ok ? 1 : 0),
    failedCount: session.failedCount + (ok ? 0 : 1),
  };
}

function countItem(counts: CountLine[], item: ScannedItem): CountLine[] {
  const existing = counts.find((c) => c.item.id === item.id);
  if (!existing) return [{ item, counted: 1 }, ...counts];
  return counts.map((c) => (c === existing ? { ...c, counted: c.counted + 1 } : c));
}

export function scanSessionReducer(session: ScanSession, action: ScanAction): ScanSession {
  switch (action.type) {
    case 'scanned':
      return addEntry(session, action.entry);
    case 'counted':
      return { ...session, counts: countItem(session.counts, action.item) };
    case 'setCount':
      return {
        ...session,
        counts: session.counts.map((c) => (c.item.id === action.itemId ? { ...c, counted: Math.max(0, action.counted) } : c)),
      };
    case 'countSaved':
      return { ...session, counts: session.counts.filter((c) => c.item.id !== action.itemId) };
    case 'reset':
      return { ...INITIAL_SESSION, counts: session.counts };
  }
}
