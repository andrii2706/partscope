import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useAuth } from '../lib/auth';
import type { BillingStatus, Payment, Product, QuotaStatus } from '../types';
import { Badge, Button, ErrorNote, Spinner } from './ui';

const money = (v: number) => `${v.toLocaleString('uk-UA')} ₴`;
const date = (iso: string) => new Date(iso).toLocaleDateString('uk-UA');

/** Перейти на оплату: тестова сторінка PartScope або сторінка платіжної системи */
export function useCheckout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const buy = async (productId: string) => {
    setBusy(productId);
    setError(null);
    try {
      const { url } = await api.billing.checkout(productId, location.pathname + location.search);
      if (url.startsWith('/')) navigate(url);
      else window.location.href = url;
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(null);
    }
  };
  return { buy, busy, error };
}

/** Рядок під пошуком: скільки лишилось */
export function QuotaBar({ quota }: { quota: QuotaStatus | null | undefined }) {
  const { user } = useAuth();
  if (!quota) return null;
  if (quota.mode === 'subscription') {
    if (!quota.activeUntil) return null;
    return (
      <p className="text-xs text-muted">
        {quota.trial ? 'Пробний період' : 'Підписка'} до {date(quota.activeUntil)} · пошук без обмежень
      </p>
    );
  }
  const free = quota.freeLeft ?? 0;
  const credits = quota.credits ?? 0;
  const low = free + credits <= 1;
  return (
    <p className={`text-xs ${low ? 'text-warn' : 'text-muted'}`}>
      {free > 0 && `Безкоштовних пошуків: ${free} з ${quota.freeTotal}`}
      {free > 0 && credits > 0 && ' · '}
      {credits > 0 && `На балансі: ${credits}`}
      {free === 0 && credits === 0 && 'Пошуки закінчились'}
      {' · '}
      {user?.kind === 'personal' ? (
        <Link to="/me/balance" className="text-accent hover:underline">
          Поповнити
        </Link>
      ) : !user ? (
        <Link to="/register" className="text-accent hover:underline">
          Створити кабінет
        </Link>
      ) : null}
      <span className="text-muted"> · уточнення того самого запиту безкоштовні</span>
    </p>
  );
}

/** Пошуки закінчились: що зробити далі */
export function Paywall({ quota, message }: { quota: QuotaStatus; message: string }) {
  const location = useLocation();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [packs, setPacks] = useState<Array<{ id: string; searches: number; priceUah: number }>>([]);
  const { buy, busy, error } = useCheckout();
  const back = encodeURIComponent(location.pathname + location.search);

  useEffect(() => {
    api.billing
      .status()
      .then((s) => setProducts(s.products))
      .catch(() => setProducts([]));
    api.billing
      .pricing()
      .then((p) => setPacks(p.packs))
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-4 rounded-xl bg-white p-5 ring-1 ring-accent/30">
      <div>
        <h2 className="text-lg font-semibold">{quota.needs === 'subscribe' ? 'Потрібна підписка' : 'Пошуки закінчились'}</h2>
        <p className="mt-1 text-sm text-muted">{message}</p>
      </div>
      {quota.needs === 'register' && (
        <>
          <div className="flex flex-wrap gap-2 text-sm">
            {packs.map((p) => (
              <span key={p.id} className="rounded-lg bg-paper px-3 py-2 ring-1 ring-line">
                {p.searches} пошуків — <b>{money(p.priceUah)}</b>
              </span>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/register?type=personal&back=${back}`}>
              <Button variant="primary">Створити особистий кабінет</Button>
            </Link>
            <Link to={`/login?back=${back}`}>
              <Button>Увійти</Button>
            </Link>
          </div>
          <p className="text-xs text-muted">
            СТО чи постачальник?{' '}
            <Link to="/register?type=sto" className="text-accent hover:underline">
              Бізнес-кабінет
            </Link>{' '}
            — безліміт за підпискою.
          </p>
        </>
      )}
      {(quota.needs === 'buy' || quota.needs === 'subscribe') &&
        (products === null ? (
          <Spinner />
        ) : (
          <div className="flex flex-wrap gap-2">
            {products.map((p) => (
              <Button key={p.id} variant="primary" loading={busy === p.id} onClick={() => void buy(p.id)}>
                {p.title} — {money(p.priceUah)}
              </Button>
            ))}
          </div>
        ))}
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}

/** Баланс / підписка, купівля, історія оплат — для особистого й бізнес-кабінету */
export function BillingPanel() {
  const { user } = useAuth();
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { buy, busy, error: buyError } = useCheckout();

  useEffect(() => {
    Promise.all([api.billing.status(), api.billing.payments()])
      .then(([s, p]) => {
        setStatus(s);
        setPayments(p);
      })
      .catch((e: ApiError) => setError(e.message));
  }, []);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!status || !payments) return <Spinner />;
  const q = status.quota;
  const isOwner = user?.role === 'owner';

  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-white p-5 ring-1 ring-line">
        {q.mode === 'wallet' ? (
          <div className="flex flex-wrap gap-8">
            <div>
              <div className="text-sm text-muted">На балансі</div>
              <div className="text-3xl font-semibold">{q.credits ?? 0}</div>
              <div className="text-xs text-muted">пошуків</div>
            </div>
            <div>
              <div className="text-sm text-muted">Безкоштовні</div>
              <div className="text-3xl font-semibold">
                {q.freeLeft ?? 0} <span className="text-base font-normal text-muted">з {q.freeTotal}</span>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <div className="text-sm text-muted">Підписка на пошук</div>
            {q.activeUntil ? (
              <div className="text-2xl font-semibold">
                {q.trial ? 'Пробний період' : 'Активна'} до {date(q.activeUntil)}
              </div>
            ) : (
              <div className="text-2xl font-semibold text-warn">Не активна</div>
            )}
            <p className="mt-1 text-sm text-muted">Безліміт пошуку для всіх співробітників кабінету.</p>
          </div>
        )}
        <p className="mt-3 text-xs text-muted">Уточнення того самого запиту (сторона, шліци, дата випуску) пошук не списують.</p>
      </div>

      <div className="space-y-3">
        <h3 className="font-semibold">{q.mode === 'wallet' ? 'Купити пакет пошуків' : 'Продовжити підписку'}</h3>
        {q.mode === 'subscription' && !isOwner ? (
          <p className="text-sm text-muted">Оплатити підписку може власник кабінету.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {status.products.map((p) => (
              <div key={p.id} className="flex flex-col justify-between gap-3 rounded-xl bg-white p-4 ring-1 ring-line">
                <div>
                  <div className="font-medium">{p.title}</div>
                  <div className="text-2xl font-semibold">{money(p.priceUah)}</div>
                  {p.grant.searches && <div className="text-xs text-muted">{Math.round((p.priceUah / p.grant.searches) * 10) / 10} ₴ за пошук</div>}
                </div>
                <Button variant="primary" loading={busy === p.id} onClick={() => void buy(p.id)}>
                  Оплатити
                </Button>
              </div>
            ))}
          </div>
        )}
        {buyError && <ErrorNote>{buyError}</ErrorNote>}
      </div>

      <div className="space-y-2">
        <h3 className="font-semibold">Історія оплат</h3>
        {payments.length === 0 ? (
          <p className="text-sm text-muted">Оплат ще не було.</p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white text-sm ring-1 ring-line">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <span>
                  {p.title}
                  <span className="text-muted"> · {date(p.createdAt)}</span>
                  {p.provider === 'test' && <span className="ml-2 text-xs text-muted">(тестова)</span>}
                </span>
                <span className="flex items-center gap-3">
                  <b>{money(p.amountUah)}</b>
                  <Badge tone={p.status === 'paid' ? 'ok' : p.status === 'pending' ? 'warn' : 'neutral'}>
                    {p.status === 'paid' ? 'Оплачено' : p.status === 'pending' ? 'Очікує' : 'Скасовано'}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Історія пошуків (особистий і бізнес-кабінет) */
export function SearchHistory({ searchPath }: { searchPath: string }) {
  const [rows, setRows] = useState<Array<{ query: string; kind: string; createdAt: string }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.billing
      .history()
      .then(setRows)
      .catch((e: ApiError) => setError(e.message));
  }, []);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!rows) return <Spinner />;
  if (rows.length === 0) return <p className="text-sm text-muted">Ще не було пошуків.</p>;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white text-sm ring-1 ring-line">
      {rows.map((r, i) => (
        <li key={i} className="flex justify-between gap-3 px-4 py-2.5">
          <Link to={`${searchPath}?q=${encodeURIComponent(r.query)}`} className="truncate text-accent hover:underline">
            {r.query}
          </Link>
          <span className="shrink-0 text-muted">
            {new Date(r.createdAt).toLocaleString('uk-UA', { dateStyle: 'short', timeStyle: 'short' })}
            {r.kind === 'free' ? ' · безкоштовний' : r.kind === 'credit' ? ' · з балансу' : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}
