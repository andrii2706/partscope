import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { CalendarIcon, CarIcon, TruckIcon } from '../components/icons';
import { Button, ErrorNote, Field, Input, Note } from '../components/ui';
import { useAuth } from '../lib/auth';

export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { user, ready, refresh } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ stationName: '', city: '', phone: '', name: '', email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  if (ready && user) return <Navigate to="/cabinet" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'login') await api.auth.login(form.email, form.password);
      else await api.auth.register(form);
      await refresh();
      navigate('/cabinet');
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-4xl gap-8 md:grid-cols-[1fr_1.1fr] md:items-start">
      <div className="space-y-5 md:pt-6">
        <h1 className="text-3xl font-semibold tracking-tight">Кабінет СТО</h1>
        <p className="text-muted">Усе для роботи сервісу в одному місці:</p>
        <ul className="space-y-3 text-sm">
          {[
            [<CalendarIcon className="size-5" />, 'Онлайн-запис', 'Клієнти самі обирають вільний час, ви бачите записи в календарі'],
            [<CarIcon className="size-5" />, 'База авто клієнтів', 'Історія візитів і підбір деталей саме під авто клієнта'],
            [<TruckIcon className="size-5" />, 'Ваші постачальники', 'Ціни з бази вашого постачальника прямо в пошуку'],
          ].map(([icon, title, text], i) => (
            <li key={i} className="flex gap-3 rounded-xl bg-white p-3 ring-1 ring-line">
              <span className="mt-0.5 text-accent">{icon}</span>
              <span>
                <b className="block">{title}</b>
                <span className="text-muted">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <form onSubmit={submit} className="space-y-4 rounded-xl bg-white p-6 shadow-sm ring-1 ring-line">
        <div className="flex rounded-xl bg-stone-100 p-1 text-sm">
          <Link
            to="/login"
            className={`flex-1 rounded-lg py-2 text-center font-medium transition ${mode === 'login' ? 'bg-white shadow-sm' : 'text-muted hover:text-ink'}`}
          >
            Вхід
          </Link>
          <Link
            to="/register"
            className={`flex-1 rounded-lg py-2 text-center font-medium transition ${mode === 'register' ? 'bg-white shadow-sm' : 'text-muted hover:text-ink'}`}
          >
            Реєстрація СТО
          </Link>
        </div>

        {mode === 'register' && (
          <>
            <Field label="Назва СТО">
              <Input value={form.stationName} onChange={set('stationName')} placeholder="Напр. «Гараж на Стрийській»" required autoFocus />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Місто">
                <Input value={form.city} onChange={set('city')} placeholder="Львів" />
              </Field>
              <Field label="Телефон СТО">
                <Input value={form.phone} onChange={set('phone')} placeholder="+380…" inputMode="tel" />
              </Field>
            </div>
            <Field label="Ваше ім’я">
              <Input value={form.name} onChange={set('name')} required />
            </Field>
          </>
        )}
        <Field label="Email">
          <Input type="email" value={form.email} onChange={set('email')} required autoComplete="email" autoFocus={mode === 'login'} />
        </Field>
        <Field label="Пароль" hint={mode === 'register' ? 'Щонайменше 8 символів' : undefined}>
          <Input
            type="password"
            value={form.password}
            onChange={set('password')}
            required
            minLength={mode === 'register' ? 8 : 1}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          />
        </Field>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button variant="primary" size="lg" className="w-full" loading={busy}>
          {mode === 'login' ? 'Увійти' : 'Створити кабінет СТО'}
        </Button>
        {mode === 'login' && (
          <Note>
            Демо-кабінет: <b>demo@partscope.local</b> / <b>demo12345</b>
          </Note>
        )}
      </form>
    </div>
  );
}
