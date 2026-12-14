import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookingKindToggle } from '../components/BookingDetailsFields';
import { Button, Chip, ErrorNote, Field, Input, Modal, TOUCH } from '../components/ui';
import { useAuth } from '../lib/auth';
import { bookingPrefillQuery, stationSlugFrom, withRecentStation } from '../lib/bookings';
import type { BookingKind, UserCar } from '../types';

const RECENT_KEY = 'partscope.recentStations';

function recentStations(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string' && stationSlugFrom(s) === s) : [];
  } catch {
    return [];
  }
}

function rememberStation(slug: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(withRecentStation(recentStations(), slug)));
  } catch {
    // приватний режим браузера — просто не запам'ятаємо
  }
}

/** «Записатися на СТО» з «Моїх авто»: сторінка запису СТО з уже заповненим авто, іменем і типом запису */
export function BookStationModal({ car, carTitle, onClose }: { car: UserCar; carTitle: string; onClose: () => void }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [recent] = useState(recentStations);
  const [address, setAddress] = useState(recent[0] ?? '');
  const [kind, setKind] = useState<BookingKind>('maintenance');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const slug = stationSlugFrom(address);
    if (!slug) return setError('Вставте посилання на сторінку запису СТО, напр. partscope.ua/s/garazh');
    rememberStation(slug);
    const query = bookingPrefillQuery({ kind, carText: carTitle, modificationId: car.modificationId, vin: car.vin, clientName: user?.name ?? '' });
    navigate(`/s/${slug}?${query}`);
  };

  return (
    <Modal open onClose={onClose} title={`Записатися на СТО: ${carTitle}`}>
      <form onSubmit={submit} className="space-y-4">
        <BookingKindToggle value={kind} onChange={setKind} />
        <Field label="Сторінка запису СТО" hint="Посилання, яке дало СТО (partscope.ua/s/…)">
          <Input
            value={address}
            onChange={(e) => {
              setAddress(e.target.value);
              setError(null);
            }}
            placeholder="partscope.ua/s/garazh"
            autoFocus
            className={TOUCH}
          />
        </Field>
        {recent.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {recent.map((slug) => (
              <Chip key={slug} active={stationSlugFrom(address) === slug} className={TOUCH} onClick={() => setAddress(slug)}>
                {slug}
              </Chip>
            ))}
          </div>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" className={TOUCH} onClick={onClose}>
            Скасувати
          </Button>
          <Button variant="primary" className={TOUCH}>
            Обрати час
          </Button>
        </div>
      </form>
    </Modal>
  );
}
