/**
 * Сканування камерою телефону. Вбудований BarcodeDetector, де він є (Chrome на Android),
 * інакше — @zxing/browser. Модуль вантажиться лише при відкритті камери, щоб не важчав основний бандл.
 */
import { useEffect, useRef, useState } from 'react';
import { Button, Spinner } from '../../../components/ui';
import { isRepeatedRead, type CodeRead } from '../../../lib/scan/repeatGuard';

/** EAN-13, EAN-8, Code 128, Code 39, QR — назви форматів BarcodeDetector */
const NATIVE_FORMATS = ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code'];
const FRAME_INTERVAL_MS = 150;

interface NativeBarcodeDetector {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string }>>;
}
interface NativeBarcodeDetectorConstructor {
  new (options: { formats: string[] }): NativeBarcodeDetector;
  getSupportedFormats?(): Promise<string[]>;
}

type CameraStatus = { phase: 'starting' } | { phase: 'ready' } | { phase: 'failed'; message: string };

/** Зупиняє розпізнавання */
type StopReading = () => void;

async function startNativeReader(video: HTMLVideoElement, onRead: (code: string) => void): Promise<StopReading | null> {
  const Detector = (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorConstructor }).BarcodeDetector;
  if (!Detector) return null;
  const supported = (await Detector.getSupportedFormats?.()) ?? [];
  const formats = NATIVE_FORMATS.filter((f) => supported.includes(f));
  if (!formats.length) return null;
  const detector = new Detector({ formats });
  let stopped = false;
  const tick = async () => {
    if (stopped) return;
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      const [found] = await detector.detect(video).catch(() => []);
      if (found?.rawValue) onRead(found.rawValue);
    }
    setTimeout(tick, FRAME_INTERVAL_MS);
  };
  void tick();
  return () => {
    stopped = true;
  };
}

async function startZxingReader(video: HTMLVideoElement, onRead: (code: string) => void): Promise<StopReading> {
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
  const hints = new Map([
    [
      DecodeHintType.POSSIBLE_FORMATS,
      [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.QR_CODE],
    ],
  ]);
  const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: FRAME_INTERVAL_MS });
  const controls = await reader.decodeFromVideoElement(video, (result) => {
    if (result) onRead(result.getText());
  });
  return () => controls.stop();
}

function cameraError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError') return 'Немає дозволу на камеру. Дозвольте доступ у налаштуваннях браузера.';
  if (name === 'NotFoundError') return 'Камеру не знайдено.';
  return 'Не вдалося увімкнути камеру.';
}

export default function CameraScanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const latestOnCode = useRef(onCode);
  const [status, setStatus] = useState<CameraStatus>({ phase: 'starting' });

  useEffect(() => {
    latestOnCode.current = onCode;
  });

  useEffect(() => {
    const video = videoRef.current!;
    let stream: MediaStream | null = null;
    let stopReading: StopReading | null = null;
    let cancelled = false;
    let last: CodeRead | null = null;
    const onRead = (code: string) => {
      const read = { code, time: performance.now() };
      if (isRepeatedRead(last, read)) return;
      last = read;
      latestOnCode.current(code);
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (cancelled) return;
        video.srcObject = stream;
        await video.play();
        stopReading = (await startNativeReader(video, onRead)) ?? (await startZxingReader(video, onRead));
        if (cancelled) stopReading();
        else setStatus({ phase: 'ready' });
      } catch (err) {
        if (!cancelled) setStatus({ phase: 'failed', message: cameraError(err) });
      }
    })();

    return () => {
      cancelled = true;
      stopReading?.();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-xl bg-stone-900">
        <video ref={videoRef} className="aspect-[4/3] w-full object-cover" muted playsInline aria-label="Камера для сканування" />
        <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-red-500/80" aria-hidden />
        {status.phase === 'starting' && (
          <div className="absolute inset-0 flex items-center justify-center">
            <Spinner className="size-8 text-white" />
          </div>
        )}
      </div>
      {status.phase === 'failed' ? (
        <p className="text-sm text-red-700">{status.message}</p>
      ) : (
        <p className="text-sm text-muted">Наведіть камеру на штрихкод або QR — скан проведеться сам.</p>
      )}
      <Button variant="outline" className="h-11 w-full" onClick={onClose}>
        Закрити камеру
      </Button>
    </div>
  );
}
