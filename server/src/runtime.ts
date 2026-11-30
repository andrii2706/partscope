/** Де працює сервер: звичайний процес (npm start, Docker) чи функція Vercel */
import { waitUntil } from '@vercel/functions';

export const onVercel = !!process.env.VERCEL;

/**
 * Робота після відповіді (сповіщення, кеш цін). На Vercel функцію заморожують одразу після відповіді,
 * тож просимо платформу дочекатися; у звичайному процесі — просто не губимо помилку.
 */
export function background(task: Promise<unknown>, label: string): void {
  const safe = task.catch((err: unknown) => console.error(`${label}:`, err instanceof Error ? err.message : err));
  if (onVercel) waitUntil(safe);
}
