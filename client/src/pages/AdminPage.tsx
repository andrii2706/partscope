import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { Badge, Button, ErrorNote, Spinner, Tabs } from '../components/ui';
import { CatalogSuppliersTab } from './admin/CatalogSuppliersTab';
import { DataTab } from './admin/DataTab';
import { PricingTab } from './admin/PricingTab';
import { DiagramsTab } from './admin/DiagramsTab';
import type { AdminStats, Alias, AliasKind, Miss, PartTypeListItem } from '../types';

const TOKEN_KEY = 'partscope.adminToken';
const KIND_LABEL: Record<AliasKind, string> = {
  folk: 'народна',
  sto: 'СТО',
  technical: 'технічна',
  ru: 'рос.',
  en: 'англ.',
  pl: 'пол.',
  de: 'нім.',
  typo: 'одруківка',
};

function readToken(): string {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

function PartTypeSelect({
  types,
  value,
  onChange,
  placeholder = 'Тип деталі…',
}: {
  types: PartTypeListItem[];
  value: number | null;
  onChange: (id: number | null) => void;
  placeholder?: string;
}) {
  const grouped = useMemo(() => {
    const m = new Map<string, PartTypeListItem[]>();
    for (const t of types) m.set(t.categoryName, [...(m.get(t.categoryName) ?? []), t]);
    return [...m];
  }, [types]);
  return (
    <select
      value={value ?? ''}
      onChange={(e) => onChange(Number(e.target.value) || null)}
      className="h-9 min-w-0 rounded-lg bg-white px-2 text-sm ring-1 ring-line"
    >
      <option value="">{placeholder}</option>
      {grouped.map(([cat, list]) => (
        <optgroup key={cat} label={cat}>
          {list.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function MissRow({
  miss,
  types,
  onResolve,
  onDismiss,
}: {
  miss: Miss;
  types: PartTypeListItem[];
  onResolve: (m: Miss, partTypeId: number, alias: string) => Promise<void>;
  onDismiss: (m: Miss) => Promise<void>;
}) {
  const [pt, setPt] = useState<number | null>(miss.partTypeId);
  const [alias, setAlias] = useState(miss.query);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="grid gap-3 px-4 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto] md:items-center">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">«{miss.query}»</span>
          <span className="text-xs text-muted">×{miss.count}</span>
        </div>
        <div className="mt-0.5">
          {miss.resolvedVia === 'llm' ? <Badge tone="accent">ШІ: {miss.partTypeName ?? '—'}</Badge> : <Badge tone="warn">не знайдено</Badge>}
        </div>
      </div>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        <input
          value={alias}
          onChange={(e) => setAlias(e.target.value)}
          className="h-9 min-w-0 rounded-lg bg-white px-3 text-sm ring-1 ring-line"
          title="Синонім, який буде додано (можна скоротити запит до суті)"
        />
        <PartTypeSelect types={types} value={pt} onChange={setPt} />
      </div>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="primary"
          disabled={!pt || alias.trim().length < 2 || busy}
          onClick={() => run(() => onResolve(miss, pt!, alias.trim()))}
        >
          Додати
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => onDismiss(miss))}>
          Відхилити
        </Button>
      </div>
    </li>
  );
}

function MissesTab({ token, types, onChanged }: { token: string; types: PartTypeListItem[]; onChanged: () => void }) {
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [misses, setMisses] = useState<Miss[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const admin = useMemo(() => api.admin(token), [token]);

  const load = useCallback(() => {
    admin
      .misses(filter)
      .then(setMisses)
      .catch((e: ApiError) => setError(e.message));
  }, [admin, filter]);
  useEffect(load, [load]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">
          Запити, які словник не зрозумів, або які розпізнав лише ШІ. Підтверджений запит стає синонімом, і наступного разу пошук спрацює одразу, без
          ШІ.
        </p>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as 'open' | 'all')}
          className="h-9 rounded-lg bg-white px-2 text-sm ring-1 ring-line"
        >
          <option value="open">Нерозібрані</option>
          <option value="all">Усі</option>
        </select>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!misses ? (
        <Spinner />
      ) : misses.length === 0 ? (
        <p className="rounded-xl bg-white px-4 py-8 text-center text-sm text-muted ring-1 ring-line">Усе розібрано 🎉</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
          {misses.map((m) => (
            <MissRow
              key={m.query}
              miss={m}
              types={types}
              onResolve={async (miss, partTypeId, alias) => {
                await admin.resolve({ query: miss.query, partTypeId, alias });
                load();
                onChanged();
              }}
              onDismiss={async (miss) => {
                await admin.dismiss(miss.query);
                load();
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function DictionaryTab({ token, types, onChanged }: { token: string; types: PartTypeListItem[]; onChanged: () => void }) {
  const admin = useMemo(() => api.admin(token), [token]);
  const [partTypeId, setPartTypeId] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [aliases, setAliases] = useState<Alias[] | null>(null);
  const [newAlias, setNewAlias] = useState('');
  const [kind, setKind] = useState<AliasKind>('folk');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!partTypeId && q.trim().length < 2) {
      setAliases([]);
      return;
    }
    admin
      .aliases({ partTypeId: partTypeId ?? undefined, q: q.trim() || undefined })
      .then(setAliases)
      .catch((e: ApiError) => setError(e.message));
  }, [admin, partTypeId, q]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!partTypeId) return;
    setError(null);
    try {
      await admin.addAlias({ partTypeId, alias: newAlias.trim(), kind });
      setNewAlias('');
      load();
      onChanged();
    } catch (err) {
      setError((err as ApiError).message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <PartTypeSelect types={types} value={partTypeId} onChange={setPartTypeId} placeholder="Усі типи деталей" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Пошук у словнику…"
          className="h-9 min-w-48 flex-1 rounded-lg bg-white px-3 text-sm ring-1 ring-line"
        />
      </div>

      {partTypeId && (
        <form onSubmit={add} className="flex flex-wrap gap-2 rounded-xl bg-white p-3 ring-1 ring-line">
          <input
            value={newAlias}
            onChange={(e) => setNewAlias(e.target.value)}
            placeholder="Нова назва, як кажуть клієнти"
            className="h-9 min-w-48 flex-1 rounded-lg bg-paper px-3 text-sm ring-1 ring-line"
          />
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as AliasKind)}
            className="h-9 rounded-lg bg-paper px-2 text-sm ring-1 ring-line"
          >
            {Object.entries(KIND_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <Button size="sm" variant="primary" disabled={newAlias.trim().length < 2}>
            Додати синонім
          </Button>
        </form>
      )}

      {error && <ErrorNote>{error}</ErrorNote>}

      {aliases && aliases.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
          {aliases.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <div className="min-w-0">
                <span className="font-medium">{a.alias}</span>
                {!partTypeId && <span className="text-muted"> → {a.partTypeName}</span>}
                <span className="num ml-2 text-xs text-muted">{a.normalized}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge>{KIND_LABEL[a.kind]}</Badge>
                {a.source !== 'seed' && <Badge tone="accent">{a.source === 'admin' ? 'вручну' : 'з пошуку'}</Badge>}
                <button
                  onClick={async () => {
                    await admin.deleteAlias(a.id).catch((e: ApiError) => setError(e.message));
                    load();
                    onChanged();
                  }}
                  className="rounded-md px-2 py-1 text-muted hover:bg-red-50 hover:text-red-600"
                  aria-label={`Видалити «${a.alias}»`}
                >
                  ✕
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {aliases && aliases.length === 0 && (partTypeId || q.trim().length >= 2) && <p className="text-sm text-muted">Нічого не знайдено.</p>}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-xl bg-white p-4 ring-1 ring-line">
      <div className="text-sm font-semibold text-ink">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-xs text-muted">{hint}</div>}
    </div>
  );
}

export default function AdminPage() {
  const [token, setToken] = useState(readToken);
  const [input, setInput] = useState('');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [types, setTypes] = useState<PartTypeListItem[]>([]);
  const [tab, setTab] = useState<'misses' | 'dict' | 'diagrams' | 'suppliers' | 'data' | 'pricing'>('misses');
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(() => {
    if (!token) return;
    api
      .admin(token)
      .stats()
      .then((s) => {
        setStats(s);
        setError(null);
      })
      .catch((e: ApiError) => {
        setError(e.message);
        if (e.status === 401) {
          setToken('');
          try {
            sessionStorage.removeItem(TOKEN_KEY);
          } catch {
            /* ignore */
          }
        }
      });
  }, [token]);

  useEffect(loadStats, [loadStats]);
  useEffect(() => {
    api
      .partTypes()
      .then(setTypes)
      .catch(() => setTypes([]));
  }, []);

  if (!token) {
    return (
      <form
        className="mx-auto mt-10 max-w-sm space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            sessionStorage.setItem(TOKEN_KEY, input);
          } catch {
            /* ignore */
          }
          setToken(input);
        }}
      >
        <h1 className="text-xl font-semibold">Адміністрування PartScope</h1>
        <p className="text-sm text-muted">Словник, схеми й постачальники платформи. Введіть ADMIN_TOKEN — значення з файлу server/.env.</p>
        {error && <ErrorNote>{error}</ErrorNote>}
        <input
          type="password"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="h-10 w-full rounded-lg bg-white px-3 ring-1 ring-line"
          autoFocus
        />
        <Button variant="primary" className="w-full" disabled={!input}>
          Увійти
        </Button>
      </form>
    );
  }

  const s = stats?.last7days;
  const pct = (n: number) => (s && s.total ? `${Math.round((n / s.total) * 100)}%` : '—');

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Адміністрування</h1>
        {stats && <Badge tone={stats.llmEnabled ? 'ok' : 'warn'}>{stats.llmEnabled ? 'ШІ увімкнено' : 'ШІ вимкнено'}</Badge>}
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      {s && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat label="Запитів за 7 днів" value={s.total} />
          <Stat label="За номером" value={pct(s.byNumber)} hint={`${s.byNumber}`} />
          <Stat label="Словником" value={pct(s.byDictionary)} hint={`${s.byDictionary}`} />
          <Stat label="Через ШІ" value={pct(s.byLlm)} hint="ціль — менше з часом" />
          <Stat label="Без результату" value={pct(s.misses)} hint={`синонімів: ${stats.aliasCount}`} />
        </div>
      )}

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          ['misses', 'Промахи пошуку'],
          ['dict', 'Синоніми'],
          ['diagrams', 'Схеми'],
          ['suppliers', 'Постачальники платформи'],
          ['data', 'Дані й TecDoc'],
          ['pricing', 'Тарифи й оплати'],
        ]}
      />

      {tab === 'misses' && <MissesTab token={token} types={types} onChanged={loadStats} />}
      {tab === 'dict' && <DictionaryTab token={token} types={types} onChanged={loadStats} />}
      {tab === 'diagrams' && <DiagramsTab token={token} types={types} />}
      {tab === 'suppliers' && <CatalogSuppliersTab token={token} />}
      {tab === 'data' && <DataTab token={token} />}
      {tab === 'pricing' && <PricingTab token={token} />}
    </div>
  );
}
