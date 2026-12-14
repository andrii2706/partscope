import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api';
import { Badge, Button, Card, ErrorNote, Field, Input, Note, Spinner } from '../../components/ui';
import { useToast } from '../../lib/toast';
import type { AdminPayment, Pricing } from '../../types';

/** Тарифи (безкоштовні пошуки, пакети, підписка) і журнал оплат */
export function PricingTab({ token }: { token: string }) {
  const [p, setP] = useState<Pricing | null>(null);
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    const admin = api.admin(token);
    admin
      .pricing()
      .then(setP)
      .catch((e: ApiError) => setError(e.message));
    admin
      .payments()
      .then(setPayments)
      .catch(() => {});
  }, [token]);

  if (error && !p) return <ErrorNote>{error}</ErrorNote>;
  if (!p) return <Spinner />;

  const num = (v: string) => Math.max(0, Math.round(Number(v) || 0));
  const setPack = (i: number, patch: Partial<Pricing['packs'][number]>) =>
    setP({ ...p, packs: p.packs.map((x, j) => (j === i ? { ...x, ...patch } : x)) });

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      setP(await api.admin(token).savePricing(p));
      toast('Тарифи збережено');
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="space-y-4 p-5">
        <h2 className="font-semibold">Приватні особи та гості</h2>
        <Field label="Безкоштовних пошуків" hint="Для нового відвідувача; рахується й без входу (cookie + обмеження за IP)">
          <Input inputMode="numeric" value={p.freeSearches} onChange={(e) => setP({ ...p, freeSearches: num(e.target.value) })} />
        </Field>
        <div className="space-y-2">
          <div className="text-sm font-medium">Пакети пошуків</div>
          {p.packs.map((pack, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
              <Field label="Код">
                <Input value={pack.id} onChange={(e) => setPack(i, { id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} />
              </Field>
              <Field label="Пошуків">
                <Input inputMode="numeric" value={pack.searches} onChange={(e) => setPack(i, { searches: num(e.target.value) })} />
              </Field>
              <Field label="Ціна, ₴">
                <Input inputMode="numeric" value={pack.priceUah} onChange={(e) => setPack(i, { priceUah: num(e.target.value) })} />
              </Field>
              <Button variant="ghost" disabled={p.packs.length <= 1} onClick={() => setP({ ...p, packs: p.packs.filter((_, j) => j !== i) })}>
                ✕
              </Button>
            </div>
          ))}
          {p.packs.length < 6 && (
            <Button size="sm" onClick={() => setP({ ...p, packs: [...p.packs, { id: `pack${p.packs.length + 1}`, searches: 50, priceUah: 249 }] })}>
              Додати пакет
            </Button>
          )}
        </div>
        <Field label="Повтор запиту безкоштовний протягом, хв" hint="Уточнення (сторона, шліци, дата випуску) того самого запиту не списуються">
          <Input inputMode="numeric" value={p.repeatWindowMinutes} onChange={(e) => setP({ ...p, repeatWindowMinutes: num(e.target.value) })} />
        </Field>
        <Field label="Безкоштовних пошуків гостей з однієї IP за добу" hint="Щоб ліміт не обходили, очищаючи cookie">
          <Input inputMode="numeric" value={p.guestDailyIpLimit} onChange={(e) => setP({ ...p, guestDailyIpLimit: num(e.target.value) })} />
        </Field>
      </Card>

      <div className="space-y-4">
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">СТО й постачальники</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Підписка, ₴">
              <Input
                inputMode="numeric"
                value={p.subscription.priceUah}
                onChange={(e) => setP({ ...p, subscription: { ...p.subscription, priceUah: num(e.target.value) } })}
              />
            </Field>
            <Field label="Днів">
              <Input
                inputMode="numeric"
                value={p.subscription.days}
                onChange={(e) => setP({ ...p, subscription: { ...p.subscription, days: num(e.target.value) } })}
              />
            </Field>
          </div>
          <Field label="Пробний період нового кабінету, днів">
            <Input inputMode="numeric" value={p.trialDays} onChange={(e) => setP({ ...p, trialDays: num(e.target.value) })} />
          </Field>
        </Card>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button variant="primary" loading={busy} onClick={() => void save()}>
          Зберегти тарифи
        </Button>
        <Note>Оплата зараз тестова (PAYMENT_PROVIDER=test): гроші не списуються. Ціни — орієнтовні, змініть під себе.</Note>
      </div>

      <Card className="space-y-3 p-5 lg:col-span-2">
        <h2 className="font-semibold">Останні оплати</h2>
        {payments.length === 0 ? (
          <p className="text-sm text-muted">Оплат ще не було.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {payments.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  № {x.id} · {x.title} · <span className="text-muted">{x.owner ?? '—'}</span>
                  <span className="text-muted"> · {new Date(x.createdAt).toLocaleString('uk-UA', { dateStyle: 'short', timeStyle: 'short' })}</span>
                </span>
                <span className="flex items-center gap-2">
                  <b>{x.amountUah} ₴</b>
                  <Badge tone={x.status === 'paid' ? 'ok' : x.status === 'pending' ? 'warn' : 'neutral'}>
                    {x.status === 'paid' ? 'Оплачено' : x.status === 'pending' ? 'Очікує' : 'Скасовано'}
                  </Badge>
                  {x.provider === 'test' && <span className="text-xs text-muted">тест</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
