import { useCallback, useReducer, useRef, useState } from 'react';
import { api, ApiError } from '../../../api';
import { signalScan } from '../../../lib/scan/feedback';
import { latinFromKeyboardLayout } from '../../../lib/scan/keyboardLayout';
import { countSavedMessage, scanResultMessage } from '../../../lib/scan/scanMessages';
import { INITIAL_SESSION, scanSessionReducer, type CountLine, type ScanEntry } from '../../../lib/scan/scanSession';
import type { StockScanMode } from '../../../types';

type NewEntry = Omit<ScanEntry, 'id' | 'at'>;

const usesUnits = (mode: StockScanMode) => mode === 'receipt' || mode === 'issue';

/**
 * Обробка сканів: запит до складу, запис у сесію, звук і вібрація.
 * В інвентаризації скан лише рахує штуки; залишок записується окремо (saveCount).
 */
export function useScanProcessor({
  mode,
  unitsPerScan,
  onUnknown,
}: {
  mode: StockScanMode;
  unitsPerScan: number;
  onUnknown: (code: string | null) => void;
}) {
  const [session, dispatch] = useReducer(scanSessionReducer, INITIAL_SESSION);
  const [savingCounts, setSavingCounts] = useState(false);
  const queue = useRef(Promise.resolve());
  const nextEntryId = useRef(1);

  const record = useCallback((entry: NewEntry) => {
    dispatch({ type: 'scanned', entry: { ...entry, id: nextEntryId.current++, at: Date.now() } });
    signalScan(entry.status === 'ok' ? 'ok' : 'fail');
  }, []);

  const processScan = useCallback(
    async (code: string) => {
      try {
        const result = await api.station.stock.scan({
          code,
          mode: mode === 'count' ? 'find' : mode,
          qty: usesUnits(mode) ? unitsPerScan : undefined,
        });
        if (!result.found) {
          onUnknown(code);
          record({ code, mode, status: 'unknown', item: null, message: 'Прив’яжіть код до товару або створіть товар' });
          return;
        }
        onUnknown(null);
        if (mode === 'count') dispatch({ type: 'counted', item: result.item });
        record({ code, mode, status: 'ok', item: result.item, message: scanResultMessage(mode, result) });
      } catch (err) {
        record({ code, mode, status: 'error', item: null, message: (err as ApiError).message });
      }
    },
    [mode, unitsPerScan, onUnknown, record],
  );

  /** Скани йдуть по черзі: швидкий сканер не обганяє відповіді сервера */
  const handleCode = useCallback(
    (raw: string) => {
      const code = latinFromKeyboardLayout(raw.trim());
      if (!code) return;
      queue.current = queue.current.then(() => processScan(code));
    },
    [processScan],
  );

  const saveCount = useCallback(
    async (line: CountLine) => {
      const { item } = line;
      try {
        const result = await api.station.stock.scan({ code: item.code, mode: 'count', qty: line.counted });
        if (!result.found || !result.movement) throw new ApiError(404, 'Позицію складу не знайдено');
        dispatch({ type: 'countSaved', itemId: item.id });
        record({ code: item.code, mode: 'count', status: 'ok', item: result.item, message: countSavedMessage(result.movement) });
      } catch (err) {
        record({ code: item.code, mode: 'count', status: 'error', item, message: (err as ApiError).message });
      }
    },
    [record],
  );

  const saveAllCounts = async () => {
    setSavingCounts(true);
    for (const line of session.counts) await saveCount(line);
    setSavingCounts(false);
  };

  return {
    session,
    savingCounts,
    handleCode,
    saveCount,
    saveAllCounts,
    setCount: (itemId: number, counted: number) => dispatch({ type: 'setCount', itemId, counted }),
    reset: () => dispatch({ type: 'reset' }),
  };
}
