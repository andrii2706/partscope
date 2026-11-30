import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { CalendarIcon, CarIcon, SearchIcon, TruckIcon, UserIcon } from '../components/icons';
import { Button, ErrorNote, Field, Input, Note } from '../components/ui';
import { cabinetPath, useAuth } from '../lib/auth';
import type { AccountType } from '../types';

const TYPES: Array<{ id: AccountType; title: string; text: string }> = [
  { id: 'personal', title: 'Приватна особа', text: 'Шукаю деталі для свого авто' },
  { id: 'sto', title: 'СТО', text: 'Записи клієнтів, авто, постачальники' },
  { id: 'shop', title: 'Магазин запчастин', text: 'Підбір деталей і ціни постачальників' },
];

const PERKS: Record<AccountType, Array<[ReactNode, string, string]>> = {
  personal: [
    [<SearchIcon className="size-5" />, 'Пошук за народними назвами', '«Граната ліва», «стійка стаба», номер з будь-якого каталогу'],
    [<CarIcon className="size-5" />, 'Під ваше авто', 'Лише деталі, що підходять, з урахуванням дати випуску'],
    [<UserIcon className="size-5" />, 'Особистий кабінет', 'Баланс пошуків, історія запитів і оплат'],
  ],
  sto: [
    [<CalendarIcon className="size-5" />, 'Онлайн-запис', 'Клієнти самі обирають вільний час, ви бачите записи в календарі'],
    [<CarIcon className="size-5" />, 'База авто клієнтів', 'Історія візитів і підбір деталей саме під авто клієнта'],
    [<TruckIcon className="size-5" />, 'Ваші постачальники', 'Ціни з бази вашого постачальника прямо в пошуку'],
  ],
  shop: [
    [<SearchIcon className="size-5" />, 'Швидкий підбір для покупця', 'Народні назви, номери, VIN, варіанти деталей'],
    [<TruckIcon className="size-5" />, 'Ціни ваших постачальників', 'Прайси й API постачальників в одному пошуку'],
    [<CarIcon className="size-5" />, 'Аналоги й застосовність', 'Оригінал, замінники і що підходить до авто покупця'],
  ],
};

export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { user, ready, refresh } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initialType = (['personal', 'sto', 'shop'] as const).find((t) => t === params.get('type')) ?? 'personal';
  const [type, setType] = useState<AccountType>(initialType);
  const [form, setForm] = useState({ stationName: '', city: '', phone: '', name: '', email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  // Куди повернутися після входу (напр. до пошуку, де закінчились безкоштовні запити)
  const back = params.get('back');
  const safeBack = back && back.startsWith('/') && !back.startsWith('//') ? back : null;

  if (ready && user) return <Navigate to={safeBack ?? cabinetPath(user)} replace />;

  const business = type !== 'personal';
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'login') await api.auth.login(form.email, form.password);
      else
        await api.auth.register(
          business ? { accountType: type, ...form } : { accountType: 'personal', name: form.name, email: form.email, password: form.password },
        );
      await refresh();
      if (safeBack) navigate(safeBack);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const perks = PERKS[mode === 'login' ? 'personal' : type];
  return (
    <div className="mx-auto grid max-w-4xl gap-8 md:grid-cols-[1fr_1.1fr] md:items-start">
      <div className="space-y-5 md:pt-6">
        <h1 className="text-3xl font-semibold tracking-tight">{mode === 'login' ? 'Вхід у кабінет' : 'Створити кабінет'}</h1>
        <p className="text-muted">
          {mode === 'login' ? 'Один вхід для особистого кабінету, СТО й магазину.' : 'Оберіть, хто ви, — кабінет підлаштується під вашу роботу.'}
        </p>
        <ul className="space-y-3 text-sm">
          {perks.map(([icon, title, text], i) => (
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
            to={`/login${back ? `?back=${encodeURIComponent(back)}` : ''}`}
            className={`flex-1 rounded-lg py-2 text-center font-medium transition ${mode === 'login' ? 'bg-white shadow-sm' : 'text-muted hover:text-ink'}`}
          >
            Вхід
          </Link>
          <Link
            to={`/register${back ? `?back=${encodeURIComponent(back)}` : ''}`}
            className={`flex-1 rounded-lg py-2 text-center font-medium transition ${mode === 'register' ? 'bg-white shadow-sm' : 'text-muted hover:text-ink'}`}
          >
            Реєстрація
          </Link>
        </div>

        {mode === 'register' && (
          <>
            <fieldset className="grid gap-2 sm:grid-cols-3">
              <legend className="mb-1.5 text-sm font-medium">Хто ви</legend>
              {TYPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setType(t.id)}
                  aria-pressed={type === t.id}
                  className={`rounded-xl p-3 text-left text-sm ring-1 transition ${
                    type === t.id ? 'bg-accent-soft ring-accent/40' : 'bg-white ring-line hover:ring-stone-300'
                  }`}
                >
                  <b className="block">{t.title}</b>
                  <span className="text-xs text-muted">{t.text}</span>
                </button>
              ))}
            </fieldset>
            {business && (
              <>
                <Field label={type === 'sto' ? 'Назва СТО' : 'Назва магазину'}>
                  <Input
                    value={form.stationName}
                    onChange={set('stationName')}
                    placeholder={type === 'sto' ? 'Напр. «Гараж на Стрийській»' : 'Напр. «Деталь на Городоцькій»'}
                    required
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Місто">
                    <Input value={form.city} onChange={set('city')} placeholder="Львів" />
                  </Field>
                  <Field label="Телефон">
                    <Input value={form.phone} onChange={set('phone')} placeholder="+380…" inputMode="tel" />
                  </Field>
                </div>
              </>
            )}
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
          {mode === 'login'
            ? 'Увійти'
            : type === 'personal'
              ? 'Створити особистий кабінет'
              : type === 'sto'
                ? 'Створити кабінет СТО'
                : 'Створити кабінет магазину'}
        </Button>
        {mode === 'register' && business && <p className="text-xs text-muted">Пошук у кабінеті — за місячною підпискою; перші дні безкоштовно.</p>}
        {mode === 'login' && (
          <Note>
            Демо: СТО <b>demo@partscope.local</b>, магазин <b>shop@partscope.local</b>, водій <b>driver@partscope.local</b> — пароль <b>demo12345</b>
          </Note>
        )}
      </form>
    </div>
  );
}
