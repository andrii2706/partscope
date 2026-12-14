import { useState } from 'react';
import { api, ApiError } from '../api';
import type { VinMatch } from '../types';
import { Button, ErrorNote, Input, Tabs, TOUCH } from './ui';
import { VehicleCascade } from './VehicleCascade';

export interface CatalogCar {
  modificationId: number | null;
  /** Назва модифікації: «Volkswagen Golf VII 1.4 TSI» */
  label: string | null;
  vin: string | null;
}

type Mode = 'cascade' | 'vin';

function VinLookup({ vin, onPick }: { vin: string | null; onPick: (car: CatalogCar) => void }) {
  const [text, setText] = useState(vin ?? '');
  const [match, setMatch] = useState<VinMatch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const lookup = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.vin(text);
      setMatch(result);
      if (!result.valid) setError(result.error ?? 'Перевірте VIN: 17 символів, без літер O, I, Q');
      else onPick({ modificationId: null, label: null, vin: result.vin });
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value.toUpperCase())}
          maxLength={17}
          placeholder="WVWZZZAUZHP000001"
          aria-label="VIN"
          className={`num ${TOUCH}`}
        />
        <Button type="button" variant="outline" className={TOUCH} loading={busy} disabled={text.trim().length < 11} onClick={() => void lookup()}>
          Знайти
        </Button>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {match?.valid && match.candidates.length > 0 && (
        <ul className="space-y-1.5">
          {match.candidates.map((c) => (
            <li key={c.modificationId}>
              <button
                type="button"
                onClick={() => onPick({ modificationId: c.modificationId, label: c.label, vin: match.vin })}
                className="min-h-11 w-full rounded-lg bg-white px-3 py-2 text-left text-sm ring-1 ring-line hover:bg-stone-50"
              >
                {c.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {match?.valid && match.candidates.length === 0 && (
        <p className="text-sm text-muted">Модель за VIN не визначили — оберіть марку й модель або просто напишіть авто нижче.</p>
      )}
    </div>
  );
}

/** Авто з каталогу: марка → модель → двигун, або за VIN. Потрібне, щоб СТО одразу підібрало деталі */
export function CarFromCatalog({ value, onChange }: { value: CatalogCar; onChange: (car: CatalogCar) => void }) {
  const [mode, setMode] = useState<Mode>(value.vin && !value.modificationId ? 'vin' : 'cascade');
  return (
    <div className="space-y-2">
      <Tabs<Mode>
        value={mode}
        onChange={setMode}
        items={[
          ['cascade', 'Марка й модель'],
          ['vin', 'За VIN'],
        ]}
      />
      {mode === 'cascade' ? (
        <VehicleCascade value={value.modificationId} onChange={(modificationId, label) => onChange({ ...value, modificationId, label })} />
      ) : (
        <VinLookup
          vin={value.vin}
          onPick={(car) =>
            onChange({ ...value, ...car, modificationId: car.modificationId ?? value.modificationId, label: car.label ?? value.label })
          }
        />
      )}
      {value.label && <p className="text-sm text-ok">● {value.label}</p>}
    </div>
  );
}
