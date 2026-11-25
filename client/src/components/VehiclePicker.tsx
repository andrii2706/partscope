import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { years } from '../lib/format';
import { useVehicle } from '../lib/vehicle';
import type { Make, Model, Modification, VinMatch } from '../types';
import { Button, ErrorNote, Modal, Spinner } from './ui';

const FUEL: Record<Modification['fuel'], string> = {
  petrol: 'бензин',
  diesel: 'дизель',
  hybrid: 'гібрид',
  electric: 'електро',
};

function ModList({ mods, onPick }: { mods: Modification[]; onPick: (id: number) => void }) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
      {mods.map((m) => (
        <li key={m.id}>
          <button onClick={() => onPick(m.id)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-accent-soft">
            <span className="font-medium">{m.name}</span>
            <span className="text-xs text-muted">
              {m.engineFamily} · {FUEL[m.fuel]} · {years(m.yearFrom, m.yearTo)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function VehiclePicker() {
  const { pickerOpen, closePicker, setModificationId, modelHint } = useVehicle();
  const [tab, setTab] = useState<'vin' | 'manual'>('vin');

  const [vin, setVin] = useState('');
  const [vinResult, setVinResult] = useState<VinMatch | null>(null);
  const [vinLoading, setVinLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [makes, setMakes] = useState<Make[]>([]);
  const [makeId, setMakeId] = useState<number | null>(null);
  const [models, setModels] = useState<Model[]>([]);
  const [modelId, setModelId] = useState<number | null>(null);
  const [mods, setMods] = useState<Modification[]>([]);

  useEffect(() => {
    if (!pickerOpen) return;
    setError(null);
    setVinResult(null);
    if (modelHint) {
      setTab('manual');
      setModelId(modelHint);
    }
    if (makes.length === 0)
      api
        .makes()
        .then(setMakes)
        .catch((e: ApiError) => setError(e.message));
  }, [pickerOpen, modelHint, makes.length]);

  useEffect(() => {
    setModels([]);
    if (makeId)
      api
        .models(makeId)
        .then(setModels)
        .catch((e: ApiError) => setError(e.message));
  }, [makeId]);

  useEffect(() => {
    setMods([]);
    if (modelId)
      api
        .modifications(modelId)
        .then(setMods)
        .catch((e: ApiError) => setError(e.message));
  }, [modelId]);

  const pick = (id: number) => {
    setModificationId(id);
    closePicker();
  };

  const submitVin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setVinLoading(true);
    try {
      const r = await api.vin(vin);
      setVinResult(r);
      if (r.valid && r.candidates.length === 1) pick(r.candidates[0]!.modificationId);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setVinLoading(false);
    }
  };

  return (
    <Modal open={pickerOpen} onClose={closePicker} title="Ваше авто">
      <div className="mb-4 inline-flex rounded-lg bg-stone-200/70 p-1 text-sm">
        {(['vin', 'manual'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-md px-3 py-1.5 font-medium ${tab === t ? 'bg-white shadow-sm' : 'text-muted'}`}
          >
            {t === 'vin' ? 'За VIN' : 'Марка і модель'}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      {tab === 'vin' ? (
        <div className="space-y-4">
          <form onSubmit={submitVin} className="flex gap-2">
            <input
              value={vin}
              onChange={(e) => setVin(e.target.value.toUpperCase())}
              placeholder="17 символів, напр. WVWZZZAUZFW123456"
              maxLength={20}
              className="num h-10 flex-1 rounded-lg bg-white px-3 ring-1 ring-line outline-none focus:ring-accent"
              autoFocus
            />
            <Button variant="primary" disabled={vin.trim().length < 11 || vinLoading}>
              {vinLoading ? <Spinner className="size-4 text-white" /> : 'Знайти'}
            </Button>
          </form>
          {vinResult && !vinResult.valid && <ErrorNote>{vinResult.error}</ErrorNote>}
          {vinResult?.valid && (
            <div className="space-y-2">
              <p className="text-sm text-muted">
                {vinResult.make ? `${vinResult.make.name}` : 'Виробника не знайдено в каталозі'}
                {vinResult.remote?.model && ` · ${vinResult.remote.model}`}
                {vinResult.remote?.year ? ` · ${vinResult.remote.year}` : vinResult.years[0] ? ` · модельний рік ${vinResult.years[0]}` : ''}
              </p>
              {vinResult.candidates.length > 0 ? (
                <>
                  <p className="text-sm font-medium">Оберіть модифікацію:</p>
                  <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
                    {vinResult.candidates.map((c) => (
                      <li key={c.modificationId}>
                        <button onClick={() => pick(c.modificationId)} className="w-full px-4 py-3 text-left hover:bg-accent-soft">
                          {c.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="text-sm">Модель за цим VIN не визначено — оберіть вручну.</p>
              )}
            </div>
          )}
          <p className="text-xs text-muted">Для авто з ринку США дані уточнюються через базу NHTSA. Європейські VIN розшифровуються частково.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {!modelHint && (
            <div className="grid grid-cols-2 gap-2">
              <select
                className="h-10 rounded-lg bg-white px-3 ring-1 ring-line"
                value={makeId ?? ''}
                onChange={(e) => {
                  setMakeId(Number(e.target.value) || null);
                  setModelId(null);
                }}
              >
                <option value="">Марка</option>
                {makes.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <select
                className="h-10 rounded-lg bg-white px-3 ring-1 ring-line disabled:opacity-50"
                value={modelId ?? ''}
                disabled={!makeId}
                onChange={(e) => setModelId(Number(e.target.value) || null)}
              >
                <option value="">Модель</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.generation} ({years(m.yearFrom, m.yearTo)})
                  </option>
                ))}
              </select>
            </div>
          )}
          {mods.length > 0 && <ModList mods={mods} onPick={pick} />}
        </div>
      )}
    </Modal>
  );
}
