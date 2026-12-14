import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../api';
import { LinkIcon, PlusIcon, TrashIcon, UserIcon } from '../../components/icons';
import { Badge, Button, ErrorNote, Field, IconButton, Input, Note, Select, Spinner, Toggle } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';
import type { StaffMember, Station } from '../../types';

const DAYS: Array<[string, string]> = [
  ['1', 'Понеділок'],
  ['2', 'Вівторок'],
  ['3', 'Середа'],
  ['4', 'Четвер'],
  ['5', 'П’ятниця'],
  ['6', 'Субота'],
  ['7', 'Неділя'],
];

export default function SettingsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [s, setS] = useState<Station | null>(null);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [newStaff, setNewStaff] = useState({
    name: '',
    email: '',
    password: '',
  });
  const owner = user?.role === 'owner';
  const isSto = user?.stationKind === 'sto';

  useEffect(() => {
    api.station
      .get()
      .then(setS)
      .catch((e: ApiError) => setError(e.message));
    api.station
      .staff()
      .then(setStaff)
      .catch(() => {});
  }, []);

  if (!s) return error ? <ErrorNote>{error}</ErrorNote> : <Spinner />;
  const set = <K extends keyof Station>(k: K, v: Station[K]) => setS((p) => (p ? { ...p, [k]: v } : p));
  const bookingUrl = `${window.location.origin}/s/${s.slug}`;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const { id: _id, slug: _slug, timezone: _tz, ...body } = s;
      setS(await api.station.update(body));
      toast('Налаштування збережено');
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
      <form onSubmit={save} className="space-y-6">
        <fieldset disabled={!owner} className="space-y-6">
          {!owner && <Note tone="warn">Змінювати налаштування може лише власник кабінету.</Note>}
          <section className="space-y-3 rounded-xl bg-white p-5 ring-1 ring-line">
            <h2 className="font-semibold">{isSto ? 'Про СТО' : 'Про постачальника'}</h2>
            <Field label="Назва">
              <Input value={s.name} onChange={(e) => set('name', e.target.value)} required />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Місто">
                <Input value={s.city ?? ''} onChange={(e) => set('city', e.target.value)} />
              </Field>
              <Field label="Телефон">
                <Input value={s.phone ?? ''} onChange={(e) => set('phone', e.target.value)} />
              </Field>
            </div>
            <Field label="Адреса">
              <Input value={s.address ?? ''} onChange={(e) => set('address', e.target.value)} />
            </Field>
          </section>

          {isSto && (
            <section className="space-y-3 rounded-xl bg-white p-5 ring-1 ring-line">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold">Онлайн-запис</h2>
                <label className="flex items-center gap-2 text-sm">
                  {s.onlineBooking ? 'Увімкнено' : 'Вимкнено'}
                  <Toggle checked={s.onlineBooking} onChange={(v) => set('onlineBooking', v)} label="Онлайн-запис" />
                </label>
              </div>
              <a
                href={bookingUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-lg bg-stone-50 px-3 py-2 text-sm text-accent ring-1 ring-line transition hover:bg-accent-soft hover:ring-stone-300"
              >
                <LinkIcon /> {bookingUrl}
              </a>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Тривалість запису">
                  <Select value={s.slotMinutes} onChange={(e) => set('slotMinutes', Number(e.target.value))}>
                    {[15, 30, 45, 60, 90, 120].map((m) => (
                      <option key={m} value={m}>
                        {m} хв
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Постів (авто одночасно)">
                  <Input type="number" min={1} max={50} value={s.bays} onChange={(e) => set('bays', Number(e.target.value))} />
                </Field>
                <Field label="Запис наперед, днів">
                  <Input type="number" min={1} max={90} value={s.bookingDaysAhead} onChange={(e) => set('bookingDaysAhead', Number(e.target.value))} />
                </Field>
              </div>
            </section>
          )}

          <section className="space-y-2 rounded-xl bg-white p-5 ring-1 ring-line">
            <h2 className="font-semibold">Робочі години</h2>
            {DAYS.map(([k, label]) => {
              const h = s.workHours[k];
              return (
                <div key={k} className="flex flex-wrap items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-stone-50">
                  <Toggle
                    checked={!!h}
                    label={h ? 'Зробити вихідним' : 'Зробити робочим'}
                    onChange={(v) =>
                      set('workHours', {
                        ...s.workHours,
                        [k]: v ? { open: '09:00', close: '18:00' } : null,
                      })
                    }
                  />
                  <span className={`w-28 text-sm ${h ? 'font-medium' : 'text-muted'}`}>{label}</span>
                  {h ? (
                    <span className="flex items-center gap-2">
                      <Input
                        type="time"
                        value={h.open}
                        onChange={(e) =>
                          set('workHours', {
                            ...s.workHours,
                            [k]: { ...h, open: e.target.value },
                          })
                        }
                        className="!h-8 w-28"
                      />
                      –
                      <Input
                        type="time"
                        value={h.close}
                        onChange={(e) =>
                          set('workHours', {
                            ...s.workHours,
                            [k]: { ...h, close: e.target.value },
                          })
                        }
                        className="!h-8 w-28"
                      />
                    </span>
                  ) : (
                    <span className="text-sm text-muted">вихідний</span>
                  )}
                </div>
              );
            })}
          </section>

          {error && <ErrorNote>{error}</ErrorNote>}
          {owner && (
            <Button variant="primary" size="lg" loading={saving}>
              Зберегти налаштування
            </Button>
          )}
        </fieldset>
      </form>

      <section className="h-fit space-y-3 rounded-xl bg-white p-5 ring-1 ring-line">
        <h2 className="font-semibold">Працівники</h2>
        <ul className="divide-y divide-line">
          {staff.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2 py-2.5">
              <span className="flex min-w-0 items-center gap-2">
                <UserIcon className="size-4 shrink-0 text-muted" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{m.name}</span>
                  <span className="block truncate text-xs text-muted">{m.email}</span>
                </span>
              </span>
              <span className="flex items-center gap-1">
                <Badge tone={m.role === 'owner' ? 'dark' : 'neutral'}>{m.role === 'owner' ? 'власник' : 'працівник'}</Badge>
                {owner && m.role !== 'owner' && (
                  <IconButton
                    label="Видалити працівника"
                    tone="danger"
                    onClick={async () => {
                      if (!confirm(`Видалити доступ для ${m.name}?`)) return;
                      await api.station.removeStaff(m.id);
                      setStaff((p) => p.filter((x) => x.id !== m.id));
                    }}
                  >
                    <TrashIcon />
                  </IconButton>
                )}
              </span>
            </li>
          ))}
        </ul>
        {owner && (
          <form
            className="space-y-2 border-t border-line pt-3"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const m = await api.station.addStaff(newStaff);
                setStaff((p) => [...p, m]);
                setNewStaff({ name: '', email: '', password: '' });
                toast('Працівника додано');
              } catch (err) {
                toast((err as ApiError).message, 'error');
              }
            }}
          >
            <div className="text-sm font-medium">Додати працівника</div>
            <Input placeholder="Ім’я" value={newStaff.name} onChange={(e) => setNewStaff({ ...newStaff, name: e.target.value })} required />
            <Input
              type="email"
              placeholder="Email"
              value={newStaff.email}
              onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
              required
            />
            <Input
              type="password"
              placeholder="Тимчасовий пароль (8+ символів)"
              value={newStaff.password}
              onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
              minLength={8}
              required
              autoComplete="new-password"
            />
            <Button variant="outline" icon={<PlusIcon />} className="w-full">
              Додати
            </Button>
          </form>
        )}
      </section>
    </div>
  );
}
