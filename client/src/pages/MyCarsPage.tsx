import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { CalendarIcon, CarIcon, PlusIcon, SearchIcon, TrashIcon } from '../components/icons';
import { ModificationSelect } from '../components/ModificationSelect';
import { Badge, Button, Card, EmptyState, ErrorNote, Field, IconButton, Input, Modal, Spinner, TOUCH } from '../components/ui';
import { useToast } from '../lib/toast';
import { useVehicle } from '../lib/vehicle';
import type { UserCar } from '../types';
import { BookStationModal } from './BookStationModal';

const carName = (car: UserCar) => car.title || car.catalogLabel || 'Авто';

function AddCarModal({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (car: UserCar) => void }) {
  const [modificationId, setModificationId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [vin, setVin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!modificationId) return;
    setBusy(true);
    setError(null);
    try {
      onAdded(await api.me.addCar({ modificationId, title: title.trim() || null, vin: vin.trim() || null }));
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Додати авто" wide>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Марка, модель і двигун">
          <ModificationSelect value={modificationId} onChange={(id) => setModificationId(id)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Як підписати" hint="Необов’язково: «Робоча», «Мамина»">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className={TOUCH} />
          </Field>
          <Field label="VIN" hint="Необов’язково">
            <Input value={vin} onChange={(e) => setVin(e.target.value.toUpperCase())} maxLength={17} className={`num ${TOUCH}`} />
          </Field>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" className={TOUCH} onClick={onClose}>
            Скасувати
          </Button>
          <Button variant="primary" className={TOUCH} loading={busy} disabled={!modificationId}>
            Зберегти авто
          </Button>
        </div>
      </form>
    </Modal>
  );
}

interface CarCardProps {
  car: UserCar;
  chosen: boolean;
  onSearch: () => void;
  onBook: () => void;
  onRemove: () => void;
}

function CarCard({ car, chosen, onSearch, onBook, onRemove }: CarCardProps) {
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-semibold">{carName(car)}</div>
          {car.title && car.catalogLabel && <div className="truncate text-xs text-muted">{car.catalogLabel}</div>}
          {car.vin && <div className="num text-xs text-muted">VIN {car.vin}</div>}
        </div>
        <IconButton label="Видалити авто" tone="danger" className="max-sm:size-11" onClick={onRemove}>
          <TrashIcon />
        </IconButton>
      </div>
      {chosen ? (
        <Badge tone="ok">● Обрано для пошуку</Badge>
      ) : (
        <Button variant="outline" size="sm" icon={<SearchIcon />} className={TOUCH} disabled={!car.modificationId} onClick={onSearch}>
          Шукати деталі для цього авто
        </Button>
      )}
      <Button variant="ghost" size="sm" icon={<CalendarIcon />} className={`${TOUCH} w-full sm:w-auto`} onClick={onBook}>
        Записатися на СТО
      </Button>
    </Card>
  );
}

/** «Мої авто»: свої машини списком, щоб одним натиском підставити авто в пошук */
export default function MyCarsPage() {
  const [cars, setCars] = useState<UserCar[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [booking, setBooking] = useState<UserCar | null>(null);
  const { vehicle, setModificationId } = useVehicle();
  const navigate = useNavigate();
  const toast = useToast();

  const load = useCallback(() => {
    api.me
      .cars()
      .then(setCars)
      .catch((e: ApiError) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const search = (car: UserCar) => {
    setModificationId(car.modificationId);
    navigate('/me');
  };

  const remove = async (car: UserCar) => {
    if (!confirm(`Видалити «${carName(car)}» зі своїх авто?`)) return;
    try {
      await api.me.removeCar(car.id);
      toast('Авто видалено');
      load();
    } catch (e) {
      toast((e as ApiError).message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">Оберіть авто — пошук покаже лише сумісні деталі.</p>
        <Button variant="primary" icon={<PlusIcon />} className={TOUCH} onClick={() => setAdding(true)}>
          Додати авто
        </Button>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!cars ? (
        <Spinner />
      ) : cars.length === 0 ? (
        <EmptyState icon={<CarIcon className="size-10" />} title="Поки немає авто">
          Додайте свої авто, щоб не обирати марку й двигун щоразу.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cars.map((car) => (
            <CarCard
              key={car.id}
              car={car}
              chosen={vehicle?.id === car.modificationId}
              onSearch={() => search(car)}
              onBook={() => setBooking(car)}
              onRemove={() => void remove(car)}
            />
          ))}
        </div>
      )}
      {booking && <BookStationModal car={booking} carTitle={carName(booking)} onClose={() => setBooking(null)} />}
      {adding && (
        <AddCarModal
          open
          onClose={() => setAdding(false)}
          onAdded={(car) => {
            setAdding(false);
            toast('Авто збережено й обрано для пошуку');
            setModificationId(car.modificationId);
            load();
          }}
        />
      )}
    </div>
  );
}
