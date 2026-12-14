import { Badge, Button, Card, Input } from '../../../components/ui';
import { partTitle } from '../../../lib/format';
import type { CountLine, ScanEntry, ScanStatus } from '../../../lib/scan/scanSession';
import type { StockScanMode } from '../../../types';
import { TOUCH } from '../stock/stockLabels';

export const MODE_VIEW: Record<StockScanMode, { label: string; hint: string }> = {
  receipt: { label: 'Прихід', hint: 'Кожен скан додає товар на склад.' },
  issue: { label: 'Видача', hint: 'Кожен скан списує товар як продаж.' },
  count: { label: 'Інвентаризація', hint: 'Скануйте кожну штуку, тоді запишіть фактичний залишок.' },
  find: { label: 'Пошук', hint: 'Скан лише показує товар — залишок не змінюється.' },
};

export const SCAN_MODES = Object.keys(MODE_VIEW) as StockScanMode[];

export function ModeSelector({ mode, onChange }: { mode: StockScanMode; onChange: (mode: StockScanMode) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Режим сканування">
      {SCAN_MODES.map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={() => onChange(m)}
          className={`h-12 rounded-xl text-sm font-medium transition-colors duration-150 ${
            mode === m ? 'bg-accent-soft text-accent ring-2 ring-accent/40' : 'bg-white text-ink ring-1 ring-line hover:bg-stone-50'
          }`}
        >
          {MODE_VIEW[m].label}
        </button>
      ))}
    </div>
  );
}

const STATUS_VIEW: Record<ScanStatus, { sign: string; tone: 'ok' | 'warn' | 'danger' }> = {
  ok: { sign: '●', tone: 'ok' },
  unknown: { sign: '○', tone: 'warn' },
  error: { sign: '✕', tone: 'danger' },
};

function statusLabel(entry: ScanEntry): string {
  if (entry.status === 'unknown') return 'Не знайдено';
  if (entry.status === 'error') return 'Помилка';
  return MODE_VIEW[entry.mode].label;
}

const timeOf = (at: number) => new Date(at).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function RecentScans({ entries }: { entries: ScanEntry[] }) {
  if (!entries.length) return <p className="text-sm text-muted">Тут з’являться останні скани.</p>;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line" aria-live="polite">
      {entries.map((e) => {
        const view = STATUS_VIEW[e.status];
        return (
          <li key={e.id} className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm">
            <span className="min-w-0">
              <Badge tone={view.tone}>
                <span aria-hidden>{view.sign}</span> {statusLabel(e)}
              </Badge>{' '}
              {e.item ? (
                <>
                  <span className="font-medium">{e.item.brand}</span> <span className="num">{e.item.number}</span>
                  <span className="block truncate text-xs text-muted">{partTitle(e.item)}</span>
                </>
              ) : (
                <span className="num">{e.code}</span>
              )}
              <span className="block text-xs">{e.message}</span>
            </span>
            <span className="shrink-0 text-xs tabular-nums text-muted">{timeOf(e.at)}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function CountList({
  lines,
  saving,
  onChange,
  onSave,
  onSaveAll,
}: {
  lines: CountLine[];
  saving: boolean;
  onChange: (itemId: number, counted: number) => void;
  onSave: (line: CountLine) => void;
  onSaveAll: () => void;
}) {
  if (!lines.length) return null;
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Підрахунок: {lines.length} поз.</h3>
        <Button variant="primary" className={TOUCH} loading={saving} onClick={onSaveAll}>
          Записати всі
        </Button>
      </div>
      <ul className="divide-y divide-line">
        {lines.map((line) => (
          <li key={line.item.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 flex-1 basis-48">
              <span className="font-medium">{line.item.brand}</span> <span className="num">{line.item.number}</span>
              <span className="block text-xs text-muted">За обліком: {line.item.qtyOnHand} шт</span>
            </span>
            <label className="flex items-center gap-2">
              <span className="text-xs text-muted">Фактично</span>
              <Input
                value={String(line.counted)}
                onChange={(e) => onChange(line.item.id, Number(e.target.value.replace(/\D/g, '')) || 0)}
                inputMode="numeric"
                className="h-11 w-20 text-center tabular-nums"
                aria-label={`Фактично: ${line.item.brand} ${line.item.number}`}
              />
            </label>
            <Button variant="outline" className="h-11" disabled={saving} onClick={() => onSave(line)}>
              Записати
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
