import { useEffect, useRef } from 'react';
import { EMPTY_BURST, feedKeystroke } from './fastInput';

/**
 * Скани сканера-«клавіатури», коли фокус не в полі вводу: слухаємо всю сторінку.
 * У полях вводу (зокрема в головному полі сканування) не втручаємось — там Enter обробляє сама форма.
 */
function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

export function useScannerInput(onScan: (code: string) => void, enabled = true): void {
  const latest = useRef(onScan);
  useEffect(() => {
    latest.current = onScan;
  });

  useEffect(() => {
    if (!enabled) return;
    let burst = EMPTY_BURST;
    const onKey = (event: KeyboardEvent) => {
      if (isEditable(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
      const result = feedKeystroke(burst, { key: event.key, time: event.timeStamp });
      burst = result.state;
      if (!result.code) return;
      event.preventDefault();
      latest.current(result.code);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
