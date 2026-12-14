/** Звук і вібрація після скану: на складі на екран дивляться не завжди */

export type ScanSignal = 'ok' | 'fail';

const TONES: Record<ScanSignal, { hz: number; ms: number }> = {
  ok: { hz: 1200, ms: 90 },
  fail: { hz: 220, ms: 320 },
};
const VIBRATION: Record<ScanSignal, number | number[]> = { ok: 40, fail: [90, 60, 90] };
const VOLUME = 0.15;

type AudioContextConstructor = typeof AudioContext;
let audio: AudioContext | null = null;

function audioContext(): AudioContext | null {
  const Ctor: AudioContextConstructor | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
  if (!Ctor) return null;
  audio ??= new Ctor();
  return audio;
}

function beep({ hz, ms }: { hz: number; ms: number }) {
  const ctx = audioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = 'square';
  oscillator.frequency.value = hz;
  gain.gain.value = VOLUME;
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start();
  oscillator.stop(ctx.currentTime + ms / 1000);
}

/** Без звуку чи вібрації (браузер не дозволив) — просто тихо */
export function signalScan(signal: ScanSignal): void {
  try {
    beep(TONES[signal]);
  } catch {
    // звук — лише підказка
  }
  navigator.vibrate?.(VIBRATION[signal]);
}
