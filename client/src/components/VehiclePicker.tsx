import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../lib/auth';
import { useVehicle } from '../lib/vehicle';
import type { UserCar, VinMatch } from '../types';
import { VehicleCascade } from './VehicleCascade';
import { Button, Chip, ErrorNote, Modal, Spinner, TOUCH } from './ui';

/** Особистий кабінет: свої авто одним натиском (розділ «Мої авто») */
function MyCarsQuickPick({ onPick }: { onPick: (modificationId: number) => void }) {
  const { user } = useAuth();
  const [cars, setCars] = useState<UserCar[]>([]);
  const personal = user?.kind === 'personal';
  useEffect(() => {
    if (personal)
      api.me
        .cars()
        .then(setCars)
        .catch(() => {});
  }, [personal]);
  const pickable = cars.filter((c) => c.modificationId);
  if (!pickable.length) return null;
  return (
    <div className="mb-4 space-y-2">
      <div className="text-sm font-medium">Мої авто</div>
      <div className="flex flex-wrap gap-2">
        {pickable.map((car) => (
          <Chip key={car.id} className={TOUCH} onClick={() => onPick(car.modificationId!)}>
            {car.title || car.catalogLabel}
          </Chip>
        ))}
      </div>
    </div>
  );
}

export function VehiclePicker() {
  const { pickerOpen, closePicker, setModificationId, modelHint } = useVehicle();
  const [tab, setTab] = useState<'vin' | 'manual'>('manual');

  const [vin, setVin] = useState('');
  const [vinResult, setVinResult] = useState<VinMatch | null>(null);
  const [vinLoading, setVinLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    setError(null);
    setVinResult(null);
    if (modelHint) setTab('manual');
  }, [pickerOpen, modelHint]);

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
    <Modal open={pickerOpen} onClose={closePicker} title="Ваше авто" wide>
      <div className="mb-4 inline-flex rounded-lg bg-stone-200/70 p-1 text-sm">
        {(['manual', 'vin'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-md px-3 py-1.5 font-medium ${tab === t ? 'bg-white shadow-sm' : 'text-muted'}`}
          >
            {t === 'vin' ? 'За VIN' : 'Марка і модель'}
          </button>
        ))}
      </div>

      <MyCarsQuickPick onPick={pick} />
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
          <p className="text-xs text-muted">
            Марку визначаємо за першими символами VIN; для авто з ринку США модель і двигун уточнюються через базу NHTSA.
          </p>
        </div>
      ) : (
        <div className="min-h-[22rem]">
          <VehicleCascade key={modelHint ?? 'new'} initialModelId={modelHint} autoOpen onChange={(id) => id && pick(id)} />
        </div>
      )}
    </Modal>
  );
}
