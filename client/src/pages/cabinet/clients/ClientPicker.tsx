import { useEffect, useState, type KeyboardEvent } from 'react';
import { api, ApiError } from '../../../api';
import { PlusIcon, SearchIcon, UserIcon } from '../../../components/icons';
import { Button, ErrorNote, Input, TOUCH } from '../../../components/ui';
import { formatPhone } from '../../../lib/clients';
import { useToast } from '../../../lib/toast';
import type { ClientListItem } from '../../../types';

export interface PickedClient {
  id: number;
  name: string;
  phone: string | null;
}

const SEARCH_DEBOUNCE_MS = 250;
const MIN_QUERY = 2;
const MAX_RESULTS = 6;

const picked = (c: { id: number; name: string; phone: string | null }): PickedClient => ({ id: c.id, name: c.name, phone: c.phone });

/** Вибір клієнта стоїть усередині форми авто: Enter у його полях не має зберігати авто */
const onEnter =
  (action: () => void = () => {}) =>
  (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    action();
  };

function useClientSearch(q: string): ClientListItem[] {
  const [results, setResults] = useState<ClientListItem[]>([]);
  useEffect(() => {
    if (q.trim().length < MIN_QUERY) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      api.station.clients
        .list({ q: q.trim() })
        .then((rows) => !cancelled && setResults(rows.slice(0, MAX_RESULTS)))
        .catch(() => {});
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q]);
  return results;
}

/** Новий клієнт прямо з картки авто: ім'я й телефон. Такий телефон уже є — беремо наявного клієнта */
function NewClientForm({
  initial,
  onCreated,
  onCancel,
}: {
  initial: { name: string; phone: string };
  onCreated: (c: PickedClient) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [phone, setPhone] = useState(initial.phone);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = {
        name: name.trim(),
        phone: phone.trim() || null,
        email: null,
        city: null,
        notes: null,
        tags: [],
        discountPct: 0,
        smsConsent: false,
      };
      onCreated(picked(await api.station.clients.create(body)));
    } catch (err) {
      const existingId = err instanceof ApiError ? err.data?.existingClientId : null;
      if (typeof existingId !== 'number') return setError((err as Error).message);
      onCreated(picked((await api.station.clients.card(existingId)).client));
      toast('Клієнт з цим телефоном уже є в базі — обрано його');
    } finally {
      setBusy(false);
    }
  };

  const createOnEnter = onEnter(() => {
    if (name.trim() && !busy) void create();
  });

  return (
    <div className="space-y-3 rounded-xl bg-stone-50 p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={createOnEnter}
          placeholder="Ім’я"
          aria-label="Ім’я клієнта"
          className={TOUCH}
        />
        <Input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          onKeyDown={createOnEnter}
          placeholder="067 123 45 67"
          inputMode="tel"
          aria-label="Телефон клієнта"
          className={TOUCH}
        />
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" className={TOUCH} onClick={onCancel}>
          Скасувати
        </Button>
        <Button type="button" variant="outline" size="sm" className={TOUCH} loading={busy} disabled={!name.trim()} onClick={() => void create()}>
          Створити клієнта
        </Button>
      </div>
    </div>
  );
}

/** Власник авто з бази клієнтів СТО: знайти за ім'ям чи телефоном або створити нового */
export function ClientPicker({
  value,
  onChange,
  suggestion,
}: {
  value: PickedClient | null;
  onChange: (client: PickedClient | null) => void;
  /** Власник, записаний вручну до появи бази клієнтів: з ним починаємо пошук */
  suggestion?: { name: string; phone: string };
}) {
  const [q, setQ] = useState(suggestion?.phone || suggestion?.name || '');
  const [creating, setCreating] = useState(false);
  const results = useClientSearch(value ? '' : q);

  if (value)
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-line">
        <span className="flex min-w-0 items-center gap-2 text-sm">
          <UserIcon className="size-4 shrink-0 text-muted" />
          <span className="truncate font-medium">{value.name}</span>
          {value.phone && <span className="shrink-0 tabular-nums text-muted">{formatPhone(value.phone)}</span>}
        </span>
        <Button type="button" variant="ghost" size="sm" className={TOUCH} onClick={() => onChange(null)}>
          Змінити
        </Button>
      </div>
    );

  if (creating)
    return (
      <NewClientForm
        initial={{ name: suggestion?.name || (/\d/.test(q) ? '' : q), phone: suggestion?.phone || (/\d/.test(q) ? q : '') }}
        onCancel={() => setCreating(false)}
        onCreated={(client) => {
          setCreating(false);
          onChange(client);
        }}
      />
    );

  return (
    <div className="space-y-2">
      <div className="relative">
        <SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onEnter()}
          placeholder="Знайти клієнта: ім’я чи телефон"
          className={`pl-9 ${TOUCH}`}
        />
      </div>
      {results.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
          {results.map((client) => (
            <li key={client.id}>
              <button
                type="button"
                onClick={() => onChange(picked(client))}
                className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-accent-soft"
              >
                <span className="truncate font-medium">{client.name}</span>
                <span className="shrink-0 tabular-nums text-muted">{formatPhone(client.phone)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button type="button" variant="ghost" size="sm" icon={<PlusIcon />} className={TOUCH} onClick={() => setCreating(true)}>
        Новий клієнт
      </Button>
    </div>
  );
}
