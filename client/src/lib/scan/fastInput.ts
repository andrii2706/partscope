/**
 * Розпізнавання USB/Bluetooth-сканера, що працює як клавіатура (HID keyboard wedge):
 * він «друкує» код дуже швидко — менше 50 мс між клавішами — і завершує Enter. Людина так не набирає.
 */

export const MAX_KEY_GAP_MS = 50;
/** Найкоротший код, який приймає склад (як і на сервері) */
export const MIN_SCAN_LENGTH = 3;

export interface Keystroke {
  /** KeyboardEvent.key */
  key: string;
  /** Мітка часу в мс (event.timeStamp чи performance.now()) */
  time: number;
}

export interface BurstState {
  buffer: string;
  lastTime: number | null;
}

export const EMPTY_BURST: BurstState = { buffer: '', lastTime: null };

const followsQuickly = (state: BurstState, time: number) => state.lastTime !== null && time - state.lastTime < MAX_KEY_GAP_MS;

/** Службові клавіші (Shift, Alt…) мають довгі назви; у код ідуть лише символи */
const isCharacter = (key: string) => key.length === 1;

/** Наступна клавіша: новий стан і код, якщо щойно завершився скан */
export function feedKeystroke(state: BurstState, { key, time }: Keystroke): { state: BurstState; code: string | null } {
  if (key === 'Enter') {
    const isScan = state.buffer.length >= MIN_SCAN_LENGTH && followsQuickly(state, time);
    return { state: EMPTY_BURST, code: isScan ? state.buffer : null };
  }
  if (!isCharacter(key)) return { state, code: null };
  const buffer = followsQuickly(state, time) ? state.buffer + key : key;
  return { state: { buffer, lastTime: time }, code: null };
}
