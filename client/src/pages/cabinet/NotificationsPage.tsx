import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../api';
import { BellIcon, CheckIcon, LinkIcon, MessageIcon, PhoneIcon, RefreshIcon, SendIcon, XIcon } from '../../components/icons';
import { Badge, Button, Card, EmptyState, ErrorNote, Field, Input, Note, Spinner, Toggle } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';
import type { NotificationItem, NotifySettings, NotifyState, StationKind } from '../../types';

const EVENT_LABEL: Record<NotificationItem['event'], string> = {
  booking_new: 'Новий онлайн-запис',
  booking_confirmed: 'Запис підтверджено',
  booking_cancelled: 'Запис скасовано',
  test: 'Тестове',
  telegram_linked: 'Підключення Telegram',
  stock_low: 'Товар закінчується',
};

/** Тексти сторінки: СТО отримує онлайн-записи, постачальник — «товар закінчується» */
const PAGE_COPY: Record<StationKind, { title: string; intro: string; telegramHint: string; journalEmpty: string; ownerOnly: string }> = {
  sto: {
    title: 'Сповіщення про записи',
    intro: 'Щоб не пропустити клієнта, який записався онлайн, поки ви в боксі.',
    telegramHint: 'Нові онлайн-записи приходитимуть у Telegram одразу — в особистий чат або в групу працівників.',
    journalEmpty: 'Тут з’являтимуться всі сповіщення: нові записи, SMS клієнтам, тестові.',
    ownerOnly: 'Змінювати налаштування може лише власник СТО.',
  },
  shop: {
    title: 'Сповіщення складу',
    intro: 'Щоб вчасно дозамовити товар, який закінчується.',
    telegramHint: 'Коли товар опуститься нижче мінімуму, повідомлення прийде в Telegram — в особистий чат або в групу працівників.',
    journalEmpty: 'Тут з’являтимуться всі сповіщення: товар закінчується, тестові.',
    ownerOnly: 'Змінювати налаштування може лише власник кабінету.',
  },
};

function timeAgo(iso: string): string {
  const d = new Date(iso);
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 1) return 'щойно';
  if (min < 60) return `${min} хв тому`;
  const sameDay = new Date().toDateString() === d.toDateString();
  return d.toLocaleString(
    'uk-UA',
    sameDay ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' },
  );
}

function formatPhone(p: string): string {
  const m = /^380(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(p);
  return m ? `+380 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : p;
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div
      className={`flex items-start justify-between gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-stone-50 ${disabled ? 'pointer-events-none opacity-50' : ''}`}
    >
      <div>
        <div className="text-sm font-medium">{label}</div>
        {hint && <div className="text-xs text-muted">{hint}</div>}
      </div>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

function ModeBadge({ mode, live }: { mode: 'live' | 'mock'; live: string }) {
  return mode === 'mock' ? <Badge title="Повідомлення не надсилаються, а лише записуються в журнал">мок</Badge> : <Badge tone="ok">{live}</Badge>;
}

// ---------------- Telegram ----------------

function TelegramCard({ state, owner, onState, hint }: { state: NotifyState; owner: boolean; onState: (s: NotifyState) => void; hint: string }) {
  const tg = state.telegram;
  const [link, setLink] = useState<{
    url: string | null;
    mode: 'live' | 'mock';
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  // Чекаємо, поки в Telegram натиснуть Start
  useEffect(() => {
    if (!link || link.mode !== 'live') return;
    const t = setInterval(async () => {
      const s = await api.station.notify.get().catch(() => null);
      if (s?.telegram.linked) {
        onState(s);
        setLink(null);
        toast('Telegram підключено');
      }
    }, 3000);
    return () => clearInterval(t);
  }, [link, onState, toast]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast((e as ApiError).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <span className="flex size-8 items-center justify-center rounded-full bg-sky-50 text-sky-600">
            <SendIcon className="size-4 -translate-x-px" />
          </span>
          Telegram
        </div>
        <ModeBadge mode={tg.mode} live={tg.botUsername ? `@${tg.botUsername}` : 'бот'} />
      </div>

      {tg.linked ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-ok-soft py-2 pl-3 pr-1.5 text-sm text-ok">
            <span className="flex min-w-0 items-center gap-2">
              <CheckIcon className="size-4 shrink-0" />
              <span className="min-w-0">
                Підключено: <b>{tg.chatTitle}</b>
              </span>
            </span>
            {owner && (
              <Button size="sm" variant="ghost" onClick={() => run(async () => onState(await api.station.notify.telegramUnlink()))}>
                Відключити
              </Button>
            )}
          </div>
          <p className="text-xs text-muted">Записи приходять із кнопками «Підтвердити» / «Скасувати» — натискання одразу змінює статус у кабінеті.</p>
        </>
      ) : link ? (
        <div className="space-y-3 rounded-xl bg-stone-50 p-4 text-sm ring-1 ring-line">
          {link.mode === 'live' ? (
            <>
              <ol className="list-inside list-decimal space-y-1 text-ink">
                <li>Відкрийте бота в Telegram (з телефону чи комп’ютера).</li>
                <li>
                  Натисніть <b>Start</b>. Для групи — додайте бота в групу й надішліть туди посилання.
                </li>
              </ol>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={link.url!}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-3.5 py-2 font-medium text-white transition hover:bg-sky-600"
                >
                  <SendIcon /> Відкрити Telegram
                </a>
                <span className="flex items-center gap-2 text-xs text-muted">
                  <Spinner /> чекаю на підтвердження…
                </span>
              </div>
            </>
          ) : (
            <>
              <p className="text-ink">
                Тестовий режим: справжнього бота немає. Натисніть кнопку — це те саме, що натиснути <b>Start</b> у боті.
              </p>
              <Button
                variant="primary"
                loading={busy}
                onClick={() =>
                  run(async () => {
                    onState(await api.station.notify.telegramMockLink());
                    setLink(null);
                    toast('Telegram підключено (мок)');
                  })
                }
              >
                Імітувати натискання Start
              </Button>
            </>
          )}
          <div>
            <button type="button" onClick={() => setLink(null)} className="text-xs text-muted underline-offset-2 hover:text-ink hover:underline">
              Скасувати
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted">{hint}</p>
          <Button
            variant="dark"
            icon={<LinkIcon />}
            disabled={!owner}
            title={owner ? undefined : 'Підключає власник кабінету'}
            loading={busy}
            onClick={() => run(async () => setLink(await api.station.notify.telegramLink()))}
          >
            Підключити Telegram
          </Button>
        </>
      )}
    </Card>
  );
}

// ---------------- Налаштування ----------------

function SettingsCard({ state, owner, onState, kind }: { state: NotifyState; owner: boolean; onState: (s: NotifyState) => void; kind: StationKind }) {
  const [form, setForm] = useState<NotifySettings>(state.settings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  useEffect(() => setForm(state.settings), [state.settings]);
  const dirty = JSON.stringify(form) !== JSON.stringify(state.settings);
  const set = (p: Partial<NotifySettings>) => setForm((f) => ({ ...f, ...p }));

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <span className="flex size-8 items-center justify-center rounded-full bg-ok-soft text-ok">
            <MessageIcon className="size-4" />
          </span>
          Що надсилати
        </div>
        {kind === 'sto' && <ModeBadge mode={state.sms.mode} live="SMS: TurboSMS" />}
      </div>

      {kind === 'shop' ? (
        <div className="-mx-3">
          <ToggleRow
            label="Товар закінчується → Telegram"
            hint={state.telegram.linked ? 'Коли доступно стає менше мінімуму позиції' : 'спершу підключіть Telegram'}
            checked={form.lowStockTelegram ?? true}
            onChange={(v) => set({ lowStockTelegram: v })}
            disabled={!owner}
          />
        </div>
      ) : (
        <div className="-mx-3">
          <ToggleRow
            label="Новий запис → Telegram"
            hint={state.telegram.linked ? undefined : 'спершу підключіть Telegram'}
            checked={form.newBookingTelegram}
            onChange={(v) => set({ newBookingTelegram: v })}
            disabled={!owner}
          />
          <ToggleRow
            label="Новий запис → SMS на телефон СТО"
            checked={form.newBookingSms}
            onChange={(v) => set({ newBookingSms: v })}
            disabled={!owner}
          />
          {form.newBookingSms && (
            <div className="px-3 pb-2">
              <Field label="Телефон для SMS">
                <Input
                  type="tel"
                  value={form.smsPhone ?? ''}
                  onChange={(e) => set({ smsPhone: e.target.value })}
                  placeholder="+380 67 123 45 67"
                  disabled={!owner}
                />
              </Field>
            </div>
          )}
          <ToggleRow
            label="SMS клієнту про підтвердження чи скасування"
            hint="Клієнт одразу знає, що його записали. SMS платні за тарифом сервісу."
            checked={form.clientSms}
            onChange={(v) => set({ clientSms: v })}
            disabled={!owner}
          />
        </div>
      )}

      {error && <ErrorNote>{error}</ErrorNote>}
      {owner && (
        <div className="flex justify-end">
          <Button
            variant="primary"
            disabled={!dirty}
            loading={saving}
            onClick={async () => {
              setSaving(true);
              setError(null);
              try {
                onState(
                  await api.station.notify.save({
                    ...form,
                    smsPhone: form.smsPhone?.trim() || null,
                  }),
                );
                toast('Налаштування збережено');
              } catch (e) {
                setError((e as ApiError).message);
              } finally {
                setSaving(false);
              }
            }}
          >
            Зберегти
          </Button>
        </div>
      )}
    </Card>
  );
}

// ---------------- Журнал ----------------

function Bubble({ n, onAction }: { n: NotificationItem; onAction: (n: NotificationItem, action: 'confirm' | 'cancel') => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const isTg = n.channel === 'telegram';
  const statusLine =
    n.bookingStatus && n.bookingStatus !== 'new' && n.buttons
      ? {
          confirmed: '✅ Підтверджено',
          cancelled: '❌ Скасовано',
          done: '✔ Виконано',
        }[n.bookingStatus]
      : null;

  return (
    <div className="flex gap-3">
      <span
        className={`mt-1 flex size-8 shrink-0 items-center justify-center rounded-full ${isTg ? 'bg-sky-50 text-sky-600' : 'bg-ok-soft text-ok'}`}
        title={isTg ? 'Telegram' : 'SMS'}
      >
        {isTg ? <SendIcon className="size-4 -translate-x-px" /> : <MessageIcon className="size-4" />}
      </span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span className="font-medium text-ink">
            {isTg ? 'Telegram' : 'SMS'} → {n.audience === 'client' ? 'клієнту ' : ''}
            {isTg ? (n.recipient.startsWith('mock-') ? 'тестовий чат' : `чат ${n.recipient}`) : formatPhone(n.recipient)}
          </span>
          <span>· {EVENT_LABEL[n.event]}</span>
          <span>· {timeAgo(n.createdAt)}</span>
          {n.status === 'failed' ? (
            <Badge tone="danger">помилка</Badge>
          ) : n.provider === 'mock' ? (
            <Badge title="Не надсилалось — так виглядало б повідомлення">мок</Badge>
          ) : (
            <Badge tone="ok">надіслано</Badge>
          )}
        </div>
        <div
          className={`inline-block max-w-xl rounded-xl rounded-tl-md px-3.5 py-2.5 text-sm shadow-sm ring-1 ${isTg ? 'bg-white ring-line' : 'bg-ok-soft/70 ring-ok/20'}`}
        >
          <div className="whitespace-pre-wrap break-words">{n.text}</div>
          {statusLine && <div className="mt-2 border-t border-line pt-1.5 font-medium">{statusLine}</div>}
          {n.buttons && n.bookingStatus === 'new' && (
            <div className="mt-2.5 grid grid-cols-2 gap-1.5">
              {n.buttons.map((b) => (
                <button
                  key={b.action}
                  type="button"
                  disabled={busy !== null}
                  onClick={async () => {
                    setBusy(b.action);
                    await onAction(n, b.action);
                    setBusy(null);
                  }}
                  className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-accent ring-1 ring-line transition-colors hover:bg-stone-50 disabled:opacity-60"
                >
                  {busy === b.action ? '…' : b.text}
                </button>
              ))}
            </div>
          )}
        </div>
        {n.error && <div className="text-xs text-red-600">{n.error}</div>}
      </div>
    </div>
  );
}

function Journal({ reloadKey, emptyText }: { reloadKey: number; emptyText: string }) {
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [more, setMore] = useState(true);
  const toast = useToast();

  const load = useCallback(() => {
    api.station.notify
      .log()
      .then((x) => {
        setItems(x);
        setMore(x.length === 30);
      })
      .catch(() => setItems([]));
  }, []);
  useEffect(load, [load, reloadKey]);
  useEffect(() => {
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [load]);

  const act = async (n: NotificationItem, action: 'confirm' | 'cancel') => {
    try {
      await api.station.updateBooking(n.bookingId!, {
        status: action === 'confirm' ? 'confirmed' : 'cancelled',
      });
      toast(action === 'confirm' ? 'Запис підтверджено' : 'Запис скасовано');
      load();
    } catch (e) {
      toast((e as ApiError).message, 'error');
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Журнал повідомлень</h2>
        <Button size="sm" variant="ghost" icon={<RefreshIcon />} onClick={load}>
          Оновити
        </Button>
      </div>
      {!items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState icon={<BellIcon className="size-10" />} title="Повідомлень ще не було">
          {emptyText}
        </EmptyState>
      ) : (
        <Card className="space-y-5 p-5">
          {items.map((n) => (
            <Bubble key={n.id} n={n} onAction={act} />
          ))}
          {more && (
            <div className="flex justify-center">
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  const next = await api.station.notify.log(items.at(-1)!.id);
                  setItems([...items, ...next]);
                  setMore(next.length === 30);
                }}
              >
                Показати ще
              </Button>
            </div>
          )}
        </Card>
      )}
    </section>
  );
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const owner = user?.role === 'owner';
  const kind: StationKind = user?.stationKind ?? 'sto';
  const copy = PAGE_COPY[kind];
  const [state, setState] = useState<NotifyState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const toast = useToast();

  useEffect(() => {
    api.station.notify
      .get()
      .then(setState)
      .catch((e: ApiError) => setError(e.message));
  }, []);
  const onState = useCallback((s: NotifyState) => {
    setState(s);
    setReloadKey((k) => k + 1);
  }, []);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!state) return <Spinner />;
  const mock = state.telegram.mode === 'mock' || state.sms.mode === 'mock';
  const canTest = state.telegram.linked || !!state.settings.smsPhone;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h2 className="text-lg font-semibold">{copy.title}</h2>
          <p className="text-sm text-muted">{copy.intro}</p>
        </div>
        <Button
          variant="outline"
          icon={<PhoneIcon />}
          disabled={!canTest}
          title={canTest ? 'Надіслати тестове повідомлення на підключені канали' : 'Підключіть Telegram або вкажіть телефон для SMS'}
          loading={testing}
          onClick={async () => {
            setTesting(true);
            try {
              const r = await api.station.notify.test();
              toast(`Надіслано тестових: ${r.sent}`);
              setReloadKey((k) => k + 1);
            } catch (e) {
              toast((e as ApiError).message, 'error');
            } finally {
              setTesting(false);
            }
          }}
        >
          Надіслати тестове
        </Button>
      </div>

      {mock && (
        <Note tone="warn">
          <b>
            Тестовий режим
            {state.telegram.mode === 'mock' && state.sms.mode === 'mock' ? '' : state.telegram.mode === 'mock' ? ' для Telegram' : ' для SMS'}.
          </b>{' '}
          Повідомлення нікуди не надсилаються: у журналі нижче видно, що отримали б ви й клієнти. Справжня відправка вмикається на сервері:{' '}
          {state.telegram.mode === 'mock' && <code className="rounded bg-white/70 px-1">TELEGRAM_BOT_TOKEN</code>}
          {state.telegram.mode === 'mock' && state.sms.mode === 'mock' && ' та '}
          {state.sms.mode === 'mock' && (
            <>
              <code className="rounded bg-white/70 px-1">TURBOSMS_TOKEN</code> + <code className="rounded bg-white/70 px-1">TURBOSMS_SENDER</code>
            </>
          )}
          .
        </Note>
      )}

      {!owner && (
        <Note>
          <XIcon className="mr-1 inline size-3.5" />
          {copy.ownerOnly}
        </Note>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <TelegramCard state={state} owner={owner} onState={onState} hint={copy.telegramHint} />
        <SettingsCard state={state} owner={owner} onState={onState} kind={kind} />
      </div>

      <Journal reloadKey={reloadKey} emptyText={copy.journalEmpty} />
    </div>
  );
}
