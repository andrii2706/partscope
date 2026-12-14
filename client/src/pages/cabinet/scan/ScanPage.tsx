import { lazy, Suspense, useCallback, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CameraIcon, MinusIcon, PlusIcon, ScanIcon } from '../../../components/icons';
import { Button, Card, IconButton, Input, Spinner } from '../../../components/ui';
import { useScannerInput } from '../../../lib/scan/useScannerInput';
import type { StockScanMode } from '../../../types';
import { TOUCH } from '../stock/stockLabels';
import { CountList, MODE_VIEW, ModeSelector, RecentScans, SCAN_MODES } from './ScanParts';
import { UnknownCodePanel } from './UnknownCodePanel';
import { useScanProcessor } from './useScanProcessor';

const CameraScanner = lazy(() => import('./CameraScanner'));

const MODE_PARAM = 'mode';
const MAX_UNITS_PER_SCAN = 999;
/** На телефоні не тримаємо фокус у полі: інакше постійно вилазить клавіатура */
const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches;

function useScanMode(): [StockScanMode, (mode: StockScanMode) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get(MODE_PARAM);
  const mode = SCAN_MODES.find((m) => m === raw) ?? 'receipt';
  const setMode = (next: StockScanMode) => {
    const updated = new URLSearchParams(params);
    updated.set(MODE_PARAM, next);
    setParams(updated, { replace: true });
  };
  return [mode, setMode];
}

function UnitsPerScan({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const clamp = (n: number) => Math.min(MAX_UNITS_PER_SCAN, Math.max(1, n));
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted">За один скан:</span>
      <IconButton label="Менше" className="size-11" onClick={() => onChange(clamp(value - 1))}>
        <MinusIcon />
      </IconButton>
      <Input
        value={String(value)}
        onChange={(e) => onChange(clamp(Number(e.target.value.replace(/\D/g, '')) || 1))}
        inputMode="numeric"
        className="h-11 w-16 text-center tabular-nums"
        aria-label="Штук за один скан"
      />
      <IconButton label="Більше" className="size-11" onClick={() => onChange(clamp(value + 1))}>
        <PlusIcon />
      </IconButton>
      <span className="text-muted">шт</span>
    </div>
  );
}

export default function ScanPage() {
  const [mode, setMode] = useScanMode();
  const [value, setValue] = useState('');
  const [unitsPerScan, setUnitsPerScan] = useState(1);
  const [unknownCode, setUnknownCode] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  const refocus = useCallback(() => {
    if (!isTouchDevice() && !resolving) inputRef.current?.focus();
  }, [resolving]);

  const { session, savingCounts, handleCode, saveCount, saveAllCounts, setCount, reset } = useScanProcessor({
    mode,
    unitsPerScan,
    onUnknown: setUnknownCode,
  });

  useScannerInput(handleCode, !resolving);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    handleCode(value);
    setValue('');
    refocus();
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void pageRef.current?.requestFullscreen();
  };

  const showsUnits = mode === 'receipt' || mode === 'issue';

  return (
    <div ref={pageRef} className="space-y-4 [&:fullscreen]:overflow-y-auto [&:fullscreen]:bg-paper [&:fullscreen]:p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-lg font-semibold">Сканування</h2>
          <p className="text-sm text-muted">Сканер штрихкодів працює на всій сторінці: кожен скан — одна операція. На телефоні — камера.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" icon={<CameraIcon />} className={TOUCH} onClick={() => setCameraOn((on) => !on)}>
            {cameraOn ? 'Вимкнути камеру' : 'Камера'}
          </Button>
          {document.fullscreenEnabled && (
            <Button variant="ghost" className={TOUCH} onClick={toggleFullscreen}>
              На весь екран
            </Button>
          )}
        </div>
      </div>

      <ModeSelector mode={mode} onChange={setMode} />
      <p className="text-sm text-muted">{MODE_VIEW[mode].hint}</p>

      <Card className="space-y-3 p-4">
        <form onSubmit={submit} className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <ScanIcon className="absolute left-4 top-1/2 size-6 -translate-y-1/2 text-muted" />
            <Input
              ref={inputRef}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onBlur={(e) => !e.relatedTarget && setTimeout(refocus, 0)}
              autoFocus={!isTouchDevice()}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="done"
              placeholder="Відскануйте або введіть код"
              className="num h-14 pl-12 text-xl"
              aria-label="Код товару"
            />
          </div>
          <Button variant={mode === 'count' && session.counts.length ? 'outline' : 'primary'} className="h-14 px-6">
            OK
          </Button>
        </form>
        {showsUnits && <UnitsPerScan value={unitsPerScan} onChange={setUnitsPerScan} />}
      </Card>

      {cameraOn && (
        <Card className="p-4">
          <Suspense fallback={<Spinner />}>
            <CameraScanner onCode={handleCode} onClose={() => setCameraOn(false)} />
          </Suspense>
        </Card>
      )}

      {unknownCode && (
        <UnknownCodePanel
          key={unknownCode}
          code={unknownCode}
          onBusyChange={setResolving}
          onResolved={() => {
            setUnknownCode(null);
            refocus();
          }}
        />
      )}

      {mode === 'count' && (
        <CountList lines={session.counts} saving={savingCounts} onChange={setCount} onSave={saveCount} onSaveAll={saveAllCounts} />
      )}

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">
            За сесію: <span className="tabular-nums">{session.okCount}</span>
            {session.failedCount > 0 && <span className="font-normal text-muted"> · невдалих {session.failedCount}</span>}
          </h3>
          {session.recent.length > 0 && (
            <Button variant="ghost" size="sm" className={TOUCH} onClick={reset}>
              Почати заново
            </Button>
          )}
        </div>
        <RecentScans entries={session.recent} />
      </section>
    </div>
  );
}
