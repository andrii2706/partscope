/** Камера бачить той самий код у кожному кадрі — рахуємо його один раз, доки не мине пауза */
export const REPEAT_WINDOW_MS = 1500;

export interface CodeRead {
  code: string;
  time: number;
}

export function isRepeatedRead(last: CodeRead | null, next: CodeRead): boolean {
  return last !== null && last.code === next.code && next.time - last.time <= REPEAT_WINDOW_MS;
}
