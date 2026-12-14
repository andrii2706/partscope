import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../../api';
import { BookingDetailsFields, EMPTY_BOOKING_DETAILS, type BookingDetailsValue } from '../../../components/BookingDetailsFields';
import { CarFromCatalog, type CatalogCar } from '../../../components/CarFromCatalog';
import { DayStrip, SlotGrid, todayIso } from '../../../components/SlotPicker';
import { Button, ErrorNote, Field, Input, Modal, Select, Textarea, TOUCH } from '../../../components/ui';
import { parseMileage } from '../../../lib/bookings';
import type { CarListItem, Slot } from '../../../types';

const NO_CATALOG_CAR: CatalogCar = { modificationId: null, label: null, vin: null };

/** Запис у кабінеті: ті самі поля, що й в онлайн-записі (ТО чи поломка, опис, пробіг, авто з каталогу) */
export function NewBookingModal({
  open,
  onClose,
  onCreated,
  defaultDate,
  cars,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  defaultDate: string;
  cars: CarListItem[];
}) {
  const [date, setDate] = useState(defaultDate);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [carId, setCarId] = useState<number | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [carText, setCarText] = useState('');
  const [catalogCar, setCatalogCar] = useState<CatalogCar>(NO_CATALOG_CAR);
  const [details, setDetails] = useState<BookingDetailsValue>(EMPTY_BOOKING_DETAILS);
  const [comment, setComment] = useState('');
  const [overbook, setOverbook] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setDate(defaultDate);
  }, [open, defaultDate]);
  useEffect(() => {
    if (!open) return;
    setSlots(null);
    setTime(null);
    api.station
      .slots(date)
      .then((r) => setSlots(r.slots))
      .catch(() => setSlots([]));
  }, [date, open]);

  const pickCar = (id: number | null) => {
    setCarId(id);
    const c = cars.find((x) => x.id === id);
    if (c) {
      setClientName(c.ownerName ?? '');
      setClientPhone(c.ownerPhone ?? '');
      setCarText(c.title);
      setDetails((d) => ({ ...d, mileage: c.mileageKm ? String(c.mileageKm) : d.mileage }));
    }
  };

  const slot = slots?.find((s) => s.time === time);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!time) return setError('Оберіть час');
    setError(null);
    setBusy(true);
    try {
      await api.station.createBooking({
        date,
        time,
        carId,
        clientName,
        clientPhone,
        carText: carText || catalogCar.label,
        comment,
        allowOverbook: overbook,
        kind: details.kind,
        problem: details.kind === 'repair' ? details.problem : null,
        mileageKm: parseMileage(details.mileage),
        // Авто з бази вже знає свою модифікацію — сервер візьме її з картки
        modificationId: carId ? undefined : catalogCar.modificationId,
        vin: carId ? undefined : catalogCar.vin,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Новий запис" wide>
      <form onSubmit={submit} className="space-y-5">
        <div className="space-y-2">
          <div className="text-sm font-medium">Дата і час</div>
          <DayStrip from={todayIso()} days={21} value={date} onChange={setDate} />
          <SlotGrid slots={slots} value={time} onChange={setTime} showFree />
          {slot?.free === 0 && (
            <label className="flex min-h-11 items-center gap-2 text-sm text-warn">
              <input type="checkbox" checked={overbook} onChange={(e) => setOverbook(e.target.checked)} />
              Усі пости на цей час зайняті — записати понад ліміт
            </label>
          )}
        </div>
        <BookingDetailsFields value={details} onChange={setDetails} />
        <Field label="Авто з бази" hint="Або заповніть дані клієнта вручну нижче">
          <Select value={carId ?? ''} onChange={(e) => pickCar(Number(e.target.value) || null)} className={TOUCH}>
            <option value="">— нове / не з бази —</option>
            {cars.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} {c.plate ? `· ${c.plate}` : ''} {c.ownerName ? `· ${c.ownerName}` : ''}
              </option>
            ))}
          </Select>
        </Field>
        {!carId && (
          <Field label="Авто з каталогу" hint="Щоб одразу підібрати деталі">
            <CarFromCatalog value={catalogCar} onChange={setCatalogCar} />
          </Field>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Клієнт">
            <Input value={clientName} onChange={(e) => setClientName(e.target.value)} required className={TOUCH} />
          </Field>
          <Field label="Телефон">
            <Input value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} required inputMode="tel" className={TOUCH} />
          </Field>
          <Field label="Авто">
            <Input
              value={carText}
              onChange={(e) => setCarText(e.target.value)}
              placeholder={catalogCar.label ?? 'Golf 7, BC 1234 AB'}
              className={TOUCH}
            />
          </Field>
        </div>
        <Field label="Коментар">
          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Що домовились, побажання клієнта…" />
        </Field>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" className={TOUCH} onClick={onClose}>
            Скасувати
          </Button>
          <Button variant="primary" className={TOUCH} loading={busy} disabled={!time}>
            Записати {time ? `на ${time}` : ''}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
