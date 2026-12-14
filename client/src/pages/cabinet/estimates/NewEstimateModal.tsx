import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../../api';
import { CarIcon } from '../../../components/icons';
import { Button, Field, Input, Modal, TOUCH } from '../../../components/ui';
import { useToast } from '../../../lib/toast';
import type { CarListItem } from '../../../types';

const SEARCH_DEBOUNCE_MS = 250;
const MAX_RESULTS = 6;

const carLabel = (car: CarListItem) => [car.title, car.plate, car.ownerName].filter(Boolean).join(' · ');

function useCarSearch(q: string, enabled: boolean): CarListItem[] {
  const [cars, setCars] = useState<CarListItem[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      api.station
        .cars(q.trim() || undefined)
        .then((rows) => !cancelled && setCars(rows.slice(0, MAX_RESULTS)))
        .catch(() => !cancelled && setCars([]));
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, enabled]);
  return cars;
}

/** Авто з гаража СТО: клієнт кошторису підставиться з картки авто */
function CarChooser({ car, onChange }: { car: CarListItem | null; onChange: (car: CarListItem | null) => void }) {
  const [q, setQ] = useState('');
  const results = useCarSearch(q, !car);
  if (car)
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg bg-stone-50 px-3 py-2 text-sm ring-1 ring-line">
        <span className="flex min-w-0 items-center gap-2">
          <CarIcon className="size-4 shrink-0 text-muted" />
          <span className="truncate">{carLabel(car)}</span>
        </span>
        <Button type="button" size="sm" variant="ghost" className={TOUCH} onClick={() => onChange(null)}>
          Змінити
        </Button>
      </div>
    );
  return (
    <div className="space-y-2">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Номер, VIN, модель чи власник" className={TOUCH} />
      {results.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-lg ring-1 ring-line">
          {results.map((c) => (
            <li key={c.id}>
              <button type="button" className="min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-stone-50" onClick={() => onChange(c)}>
                {carLabel(c)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function NewEstimateModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: number) => void }) {
  const [title, setTitle] = useState('');
  const [car, setCar] = useState<CarListItem | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await api.station.estimates.create({ title: title.trim() || null, carId: car?.id ?? null });
      setTitle('');
      setCar(null);
      onClose();
      onCreated(created.estimate.id);
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Новий кошторис"
      footer={
        <Button variant="primary" type="submit" form="new-estimate" loading={busy} className={`max-sm:w-full ${TOUCH}`}>
          Створити
        </Button>
      }
    >
      <form id="new-estimate" onSubmit={(e) => void submit(e)} className="space-y-4">
        <Field label="Назва" hint="Порожньо — назва авто">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Напр.: ТО-60, заміна гальм"
            maxLength={120}
            className={TOUCH}
          />
        </Field>
        <div className="space-y-1.5">
          <span className="text-sm font-medium">Авто клієнта</span>
          <CarChooser car={car} onChange={setCar} />
          <span className="block text-xs text-muted">Потрібне для комплекту ТО: деталі підберуться під модифікацію авто.</span>
        </div>
      </form>
    </Modal>
  );
}
