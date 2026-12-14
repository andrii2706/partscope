import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { CarIcon, EditIcon, PhoneIcon, PlusIcon, SearchIcon, TrashIcon } from '../../components/icons';
import { ModificationSelect } from '../../components/ModificationSelect';
import { Badge, Button, Card, EmptyState, ErrorNote, Field, IconButton, Input, Modal, Spinner, Textarea } from '../../components/ui';
import { formatPhone } from '../../lib/clients';
import { useToast } from '../../lib/toast';
import { useVehicle } from '../../lib/vehicle';
import type { BookingStatus, CarDetail, CarInput, CarListItem } from '../../types';
import { ClientPicker, type PickedClient } from './clients/ClientPicker';

const STATUS_LABEL: Record<BookingStatus, string> = {
  new: 'новий',
  confirmed: 'підтверджено',
  done: 'виконано',
  cancelled: 'скасовано',
};
const dt = (iso: string) =>
  new Date(iso).toLocaleString('uk-UA', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Kyiv',
  });

function pickedOwner(car: CarDetail | null | undefined): PickedClient | null {
  return car?.clientId ? { id: car.clientId, name: car.ownerName ?? 'Клієнт', phone: car.ownerPhone } : null;
}

function manualOwnerOf(car: CarDetail | null | undefined): { name: string; phone: string } | null {
  if (!car?.ownerName && !car?.ownerPhone) return null;
  return { name: car.ownerName ?? '', phone: car.ownerPhone ?? '' };
}

function CarForm({ initial, onSaved, onCancel }: { initial?: CarDetail | null; onSaved: () => void; onCancel: () => void }) {
  const [f, setF] = useState<CarInput>({
    title: initial?.title ?? '',
    plate: initial?.plate ?? '',
    vin: initial?.vin ?? '',
    modificationId: initial?.modificationId ?? null,
    year: initial?.year ?? null,
    mileageKm: initial?.mileageKm ?? null,
    notes: initial?.notes ?? '',
  });
  const [client, setClient] = useState<PickedClient | null>(() => pickedOwner(initial));
  // Власник, записаний вручну до появи бази клієнтів, — поки не оберуть клієнта
  const [manualOwner, setManualOwner] = useState(() => (initial?.clientId ? null : manualOwnerOf(initial)));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof CarInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const num = (v: unknown) => (v === '' || v === null || v === undefined ? null : Number(v));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const body: CarInput = {
      ...f,
      year: num(f.year),
      mileageKm: num(f.mileageKm),
      clientId: client?.id ?? null,
      ownerName: client?.name ?? manualOwner?.name ?? null,
      ownerPhone: client?.phone ?? manualOwner?.phone ?? null,
    };
    try {
      if (initial) await api.station.updateCar(initial.id, body);
      else await api.station.createCar(body);
      onSaved();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Модель з каталогу" hint="Тоді пошук деталей одразу покаже лише сумісні">
        <ModificationSelect
          value={f.modificationId ?? null}
          onChange={(id, label) =>
            setF((p) => ({
              ...p,
              modificationId: id,
              title: p.title || label || '',
            }))
          }
        />
      </Field>
      <Field label="Як підписати авто">
        <Input value={f.title} onChange={set('title')} required placeholder="Audi A4 B9 2.0 TFSI, сірий" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Держномер">
          <Input value={f.plate ?? ''} onChange={set('plate')} placeholder="BC 1234 AB" />
        </Field>
        <Field label="VIN" className="sm:col-span-2">
          <Input value={f.vin ?? ''} onChange={set('vin')} maxLength={17} className="num uppercase" />
        </Field>
        <Field label="Рік">
          <Input type="number" value={f.year ?? ''} onChange={set('year')} min={1950} max={2100} />
        </Field>
      </div>
      <div className="space-y-1.5">
        <span className="text-sm font-medium">Клієнт</span>
        {manualOwner && !client && (
          <p className="text-xs text-muted">
            Записано вручну: {[manualOwner.name, manualOwner.phone].filter(Boolean).join(', ')}. Оберіть клієнта з бази або створіть нового.
          </p>
        )}
        <ClientPicker
          value={client}
          suggestion={manualOwner ?? undefined}
          onChange={(next) => {
            setClient(next);
            if (next) setManualOwner(null);
          }}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Пробіг, км">
          <Input type="number" value={f.mileageKm ?? ''} onChange={set('mileageKm')} min={0} />
        </Field>
      </div>
      <Field label="Нотатки">
        <Textarea value={f.notes ?? ''} onChange={set('notes')} placeholder="Особливості, що міняли, що радили клієнту…" />
      </Field>
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Скасувати
        </Button>
        <Button variant="primary" loading={busy}>
          {initial ? 'Зберегти' : 'Додати авто'}
        </Button>
      </div>
    </form>
  );
}

function CarDrawer({
  id,
  onClose,
  onEdit,
  onDeleted,
}: {
  id: number | null;
  onClose: () => void;
  onEdit: (c: CarDetail) => void;
  onDeleted: () => void;
}) {
  const [car, setCar] = useState<CarDetail | null>(null);
  const { setModificationId } = useVehicle();
  const navigate = useNavigate();
  const toast = useToast();
  useEffect(() => {
    setCar(null);
    if (id)
      api.station
        .car(id)
        .then(setCar)
        .catch(() => {});
  }, [id]);

  return (
    <Modal open={id !== null} onClose={onClose} side title={car?.title ?? 'Авто'}>
      {!car ? (
        <Spinner />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 text-sm">
            {[
              ['Каталог', car.catalogLabel ?? '—'],
              ['Держномер', car.plate || '—'],
              ['VIN', car.vin || '—'],
              ['Рік / пробіг', [car.year, car.mileageKm ? `${car.mileageKm.toLocaleString('uk-UA')} км` : null].filter(Boolean).join(' · ') || '—'],
              ['Власник', car.ownerName || '—'],
              ['Телефон', formatPhone(car.ownerPhone) || '—'],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-white p-3 ring-1 ring-line">
                <div className="text-xs text-muted">{k}</div>
                <div className={`font-medium ${k === 'VIN' ? 'num' : ''}`}>{v}</div>
              </div>
            ))}
          </div>
          {car.notes && <p className="rounded-xl bg-warn-soft p-3 text-sm">{car.notes}</p>}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              icon={<SearchIcon />}
              disabled={!car.modificationId}
              title={car.modificationId ? 'Шукати деталі, сумісні з цим авто' : 'Спершу оберіть модель з каталогу'}
              onClick={() => {
                setModificationId(car.modificationId);
                navigate('/');
              }}
            >
              Підібрати деталі
            </Button>
            <Button variant="outline" icon={<EditIcon />} onClick={() => onEdit(car)}>
              Редагувати
            </Button>
            <Button
              variant="danger"
              icon={<TrashIcon />}
              onClick={async () => {
                if (!confirm(`Видалити ${car.title}? Записи лишаться без прив’язки до авто.`)) return;
                await api.station.deleteCar(car.id);
                toast('Авто видалено');
                onDeleted();
              }}
            >
              Видалити
            </Button>
          </div>
          <section>
            <h4 className="mb-2 text-sm font-semibold text-ink">Візити ({car.bookings.length})</h4>
            {car.bookings.length === 0 ? (
              <p className="text-sm text-muted">Ще не було.</p>
            ) : (
              <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
                {car.bookings.map((b) => (
                  <li key={b.id} className="px-4 py-2.5 text-sm transition-colors hover:bg-stone-50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{dt(b.startAt)}</span>
                      <Badge tone={b.status === 'done' ? 'ok' : b.status === 'cancelled' ? 'danger' : 'info'}>{STATUS_LABEL[b.status]}</Badge>
                    </div>
                    {b.comment && <div className="text-muted">{b.comment}</div>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Modal>
  );
}

export default function CarsPage() {
  const [q, setQ] = useState('');
  const [cars, setCars] = useState<CarListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ open: boolean; car: CarDetail | null }>({
    open: false,
    car: null,
  });
  const [openId, setOpenId] = useState<number | null>(null);
  const toast = useToast();

  const load = useCallback(() => {
    api.station
      .cars(q || undefined)
      .then(setCars)
      .catch((e: ApiError) => setError(e.message));
  }, [q]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1 basis-64">
          <SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Пошук: модель, номер, VIN, власник, телефон" className="pl-9" />
        </div>
        <Button variant="primary" icon={<PlusIcon />} onClick={() => setForm({ open: true, car: null })}>
          Додати авто
        </Button>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!cars ? (
        <Spinner />
      ) : cars.length === 0 ? (
        <EmptyState
          icon={<CarIcon className="size-10" />}
          title={q ? 'Нічого не знайдено' : 'Поки немає авто'}
          action={
            !q && (
              <Button variant="primary" icon={<PlusIcon />} onClick={() => setForm({ open: true, car: null })}>
                Додати перше авто
              </Button>
            )
          }
        >
          Авто з онлайн-записів можна додати в базу одним кліком у «Записах».
        </EmptyState>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cars.map((c) => (
            <Card key={c.id} interactive className="cursor-pointer p-4">
              <div
                role="button"
                tabIndex={0}
                onClick={() => setOpenId(c.id)}
                onKeyDown={(e) => e.key === 'Enter' && setOpenId(c.id)}
                className="space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{c.title}</div>
                    <div className="truncate text-xs text-muted">{c.catalogLabel ?? 'не прив’язано до каталогу'}</div>
                  </div>
                  {c.plate && (
                    <span className="num shrink-0 rounded-md bg-stone-100 px-2 py-0.5 text-xs font-semibold ring-1 ring-line">{c.plate}</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
                  {c.ownerName && <span>{c.ownerName}</span>}
                  {c.ownerPhone && (
                    <span className="inline-flex items-center gap-1">
                      <PhoneIcon className="size-3.5" />
                      {formatPhone(c.ownerPhone)}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between">
                  {c.nextBooking ? <Badge tone="info">запис {dt(c.nextBooking)}</Badge> : <span />}
                  <IconButton
                    label="Редагувати"
                    onClick={async (e) => {
                      e.stopPropagation();
                      setForm({ open: true, car: await api.station.car(c.id) });
                    }}
                  >
                    <EditIcon />
                  </IconButton>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={form.open} onClose={() => setForm({ open: false, car: null })} title={form.car ? 'Редагувати авто' : 'Нове авто'} wide>
        <CarForm
          key={form.car?.id ?? 'new'}
          initial={form.car}
          onCancel={() => setForm({ open: false, car: null })}
          onSaved={() => {
            setForm({ open: false, car: null });
            toast('Збережено');
            load();
          }}
        />
      </Modal>
      <CarDrawer
        id={openId}
        onClose={() => setOpenId(null)}
        onEdit={(car) => {
          setOpenId(null);
          setForm({ open: true, car });
        }}
        onDeleted={() => {
          setOpenId(null);
          load();
        }}
      />
    </div>
  );
}
