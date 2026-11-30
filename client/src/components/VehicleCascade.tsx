import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { api } from '../api';
import { matchesQuery, plural } from '../lib/fold';
import { years } from '../lib/format';
import type { Make, Model, Modification } from '../types';
import { SearchIcon } from './icons';
import { Spinner } from './ui';

type Step = 'make' | 'model' | 'mod';

/** Марки, які показуємо першими (найчастіші в Україні) */
const POPULAR = [
  'Volkswagen',
  'Toyota',
  'Skoda',
  'Renault',
  'BMW',
  'Audi',
  'Mercedes-Benz',
  'Hyundai',
  'Kia',
  'Nissan',
  'Ford',
  'Daewoo',
  'Mitsubishi',
  'Mazda',
  'Chevrolet',
  'Tesla',
];

const COUNTRY_ORDER = [
  'Німеччина',
  'Чехія',
  'Іспанія',
  'Франція',
  'Італія',
  'Румунія',
  'Швеція',
  'Велика Британія',
  'Японія',
  'Корея',
  'США',
  'Китай',
  'Україна',
];

const FUEL: Record<Modification['fuel'], string> = { petrol: 'Бензин', diesel: 'Дизель', hybrid: 'Гібрид', electric: 'Електро' };
const FUEL_ORDER: Modification['fuel'][] = ['petrol', 'diesel', 'hybrid', 'electric'];

// Марки змінюються рідко — один запит на сторінку
let makesPromise: Promise<Make[]> | null = null;
const loadMakes = () => (makesPromise ??= api.makes().catch((e) => ((makesPromise = null), Promise.reject(e))));

/** Латиниця перед кирилицею, далі за абеткою */
const byName = (a: string, b: string) => Number(/^[^a-z]/i.test(a)) - Number(/^[^a-z]/i.test(b)) || a.localeCompare(b, 'uk');

function modLabel(make: Make | null, model: Model | null, mod: Modification): string {
  return [make?.name, model?.name, model?.generation, mod.name].filter(Boolean).join(' ');
}

// ---------- поле ----------

function FieldButton({
  label,
  value,
  placeholder,
  active,
  disabled,
  onClick,
}: {
  label: string;
  value: string | null;
  placeholder: string;
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-expanded={active}
      className={`group flex min-w-0 items-center gap-2 rounded-xl px-3.5 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
        active ? 'bg-white ring-2 ring-accent' : 'bg-white ring-1 ring-line hover:ring-stone-400'
      }`}
    >
      <span className="min-w-0 flex-1">
        <span className={`block text-[11px] font-medium ${active ? 'text-accent' : 'text-muted'}`}>{label}</span>
        <span className={`block truncate text-sm ${value ? 'font-medium text-ink' : 'text-muted'}`}>{value ?? placeholder}</span>
      </span>
      <svg
        className={`size-4 shrink-0 text-muted transition ${active ? 'rotate-180 text-accent' : ''}`}
        viewBox="0 0 20 20"
        fill="currentColor"
        aria-hidden
      >
        <path d="M5.2 7.5a.75.75 0 0 1 1.06.04L10 11.6l3.74-4.06a.75.75 0 1 1 1.1 1.02l-4.3 4.66a.75.75 0 0 1-1.1 0l-4.3-4.66a.75.75 0 0 1 .06-1.06Z" />
      </svg>
    </button>
  );
}

function SearchField({
  value,
  onChange,
  placeholder,
  onKeyDown,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // На телефоні клавіатура закрила б половину списку — фокус лише там, де є миша
    if (window.matchMedia('(pointer: fine)').matches) ref.current?.focus();
  }, []);
  return (
    <label className="flex h-10 items-center gap-2 rounded-lg bg-stone-100 px-3 ring-1 ring-transparent focus-within:bg-white focus-within:ring-accent">
      <SearchIcon className="size-4 shrink-0 text-muted" />
      <input
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
      />
      {value && (
        <button type="button" onClick={() => onChange('')} className="text-xs text-muted hover:text-ink">
          Очистити
        </button>
      )}
    </label>
  );
}

const SectionTitle = ({ children }: { children: ReactNode }) => (
  <p className="mb-2 mt-4 text-xs font-semibold tracking-wide text-muted uppercase">{children}</p>
);

/** Стрілки й Enter у полі пошуку: перехід по знайденому й вибір */
function useListKeys<T>(items: T[], onPick: (item: T) => void, onEscape: () => void) {
  const [active, setActive] = useState(0);
  useEffect(() => setActive(0), [items]);
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const it = items[active];
      if (it) onPick(it);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      onEscape();
    }
  };
  return { active, onKeyDown };
}

// ---------- панелі ----------

function MakePanel({ makes, selected, onPick, onClose }: { makes: Make[]; selected: Make | null; onPick: (m: Make) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState<string | null>(null);

  const found = useMemo(
    () => (query ? makes.filter((m) => matchesQuery(query, [m.name, ...(m.aliases ?? [])])).sort((a, b) => byName(a.name, b.name)) : []),
    [makes, query],
  );
  const keys = useListKeys(found, onPick, onClose);

  const popular = POPULAR.map((n) => makes.find((m) => m.name === n)).filter((m): m is Make => !!m);
  const countries = COUNTRY_ORDER.filter((c) => makes.some((m) => m.country === c));
  const list = makes.filter((m) => !country || m.country === country).sort((a, b) => byName(a.name, b.name));
  const byLetter = new Map<string, Make[]>();
  for (const m of list) {
    const letter = m.name[0]!.toUpperCase();
    byLetter.set(letter, [...(byLetter.get(letter) ?? []), m]);
  }

  const count = (m: Make) => (m.modelCount ? plural(m.modelCount, 'модель', 'моделі', 'моделей') : null);

  return (
    <div>
      <SearchField value={query} onChange={setQuery} onKeyDown={keys.onKeyDown} placeholder="Пошук марки: Toyota, тойота, ланос…" />
      {query ? (
        found.length ? (
          <ul className="mt-2 max-h-80 overflow-y-auto">
            {found.map((m, i) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => onPick(m)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${i === keys.active ? 'bg-accent-soft text-accent' : 'hover:bg-stone-100'}`}
                >
                  <span className="font-medium">{m.name}</span>
                  <span className="text-xs text-muted">{[m.country, count(m)].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-1 py-6 text-center text-sm text-muted">Такої марки поки немає в довіднику.</p>
        )
      ) : (
        <>
          <SectionTitle>Популярні</SectionTitle>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {popular.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onPick(m)}
                className={`rounded-xl px-3 py-2.5 text-left transition ${
                  selected?.id === m.id ? 'bg-accent-soft ring-2 ring-accent' : 'bg-stone-50 ring-1 ring-line hover:bg-white hover:ring-accent/50'
                }`}
              >
                <span className="block truncate text-sm font-semibold">{m.name}</span>
                <span className="block text-[11px] text-muted">{count(m)}</span>
              </button>
            ))}
          </div>

          <SectionTitle>Усі марки</SectionTitle>
          <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {[null, ...countries].map((c) => (
              <button
                key={c ?? 'all'}
                type="button"
                onClick={() => setCountry(c)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ring-1 ${
                  country === c ? 'bg-ink text-white ring-ink' : 'bg-white text-muted ring-line hover:text-ink'
                }`}
              >
                {c ?? 'Усі'}
              </button>
            ))}
          </div>
          <div className="max-h-72 overflow-y-auto pr-1">
            <div className="columns-2 gap-4 sm:columns-3">
              {[...byLetter].map(([letter, items]) => (
                <div key={letter} className="mb-2 break-inside-avoid">
                  <p className="px-2 text-xs font-bold text-accent">{letter}</p>
                  {items.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onPick(m)}
                      className={`flex w-full items-baseline justify-between gap-2 rounded-md px-2 py-1 text-left text-sm ${
                        selected?.id === m.id ? 'bg-accent-soft font-medium text-accent' : 'hover:bg-stone-100'
                      }`}
                    >
                      <span className="truncate">{m.name}</span>
                      {m.modelCount ? <span className="text-[11px] text-muted">{m.modelCount}</span> : null}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ModelPanel({
  models,
  selected,
  loading,
  onPick,
  onClose,
}: {
  models: Model[];
  selected: Model | null;
  loading: boolean;
  onPick: (m: Model) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const found = useMemo(
    () => models.filter((m) => matchesQuery(query, [m.name, m.generation, `${m.name} ${m.generation ?? ''}`, ...(m.aliases ?? [])])),
    [models, query],
  );
  const keys = useListKeys(found, onPick, onClose);

  const groups = new Map<string, Model[]>();
  for (const m of found) groups.set(m.name, [...(groups.get(m.name) ?? []), m]);
  const activeId = query ? found[keys.active]?.id : undefined;

  if (loading)
    return (
      <div className="flex justify-center py-8">
        <Spinner />
      </div>
    );
  return (
    <div>
      {models.length > 6 && (
        <SearchField value={query} onChange={setQuery} onKeyDown={keys.onKeyDown} placeholder="Пошук моделі: камрі, rav4, e90…" />
      )}
      {found.length === 0 ? (
        <p className="px-1 py-6 text-center text-sm text-muted">Нічого не знайдено.</p>
      ) : (
        <ul className="mt-2 max-h-80 divide-y divide-line overflow-y-auto">
          {[...groups]
            .sort(([a], [b]) => byName(a, b))
            .map(([name, gens]) => (
              <li key={name} className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-start">
                <span className="w-40 shrink-0 pt-1.5 text-sm font-semibold">{name}</span>
                <div className="flex flex-wrap gap-1.5">
                  {gens.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onPick(m)}
                      className={`rounded-lg px-3 py-1.5 text-left text-sm ring-1 transition ${
                        selected?.id === m.id || activeId === m.id
                          ? 'bg-accent-soft text-accent ring-accent'
                          : 'bg-white ring-line hover:bg-accent-soft hover:ring-accent/40'
                      }`}
                    >
                      <span className="font-medium">{m.generation ?? name}</span>
                      <span className="ml-1.5 text-xs text-muted">{years(m.yearFrom, m.yearTo)}</span>
                    </button>
                  ))}
                </div>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}

function ModPanel({
  mods,
  selected,
  loading,
  onPick,
}: {
  mods: Modification[];
  selected: number | null;
  loading: boolean;
  onPick: (m: Modification) => void;
}) {
  if (loading)
    return (
      <div className="flex justify-center py-8">
        <Spinner />
      </div>
    );
  return (
    <div className="max-h-96 space-y-3 overflow-y-auto">
      {FUEL_ORDER.filter((f) => mods.some((m) => m.fuel === f)).map((fuel) => (
        <div key={fuel}>
          <p className="mb-1 px-1 text-xs font-semibold tracking-wide text-muted uppercase">{FUEL[fuel]}</p>
          <ul className="overflow-hidden rounded-xl ring-1 ring-line">
            {mods
              .filter((m) => m.fuel === fuel)
              .map((m) => (
                <li key={m.id} className="border-b border-line last:border-0">
                  <button
                    type="button"
                    onClick={() => onPick(m)}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left ${selected === m.id ? 'bg-accent-soft' : 'hover:bg-accent-soft'}`}
                  >
                    <span className="text-sm font-medium">{m.name}</span>
                    <span className="text-xs text-muted">
                      {m.engineFamily && <span className="num">{m.engineFamily} · </span>}
                      {years(m.yearFrom, m.yearTo)}
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

// ---------- каскад ----------

/**
 * Вибір авто з довідника: марка → модель (покоління) → двигун.
 * Кожне поле відкриває панель з пошуком (кирилицею й латиницею), популярними марками й повним списком.
 */
export function VehicleCascade({
  value = null,
  onChange,
  initialModelId = null,
  autoOpen = false,
}: {
  /** Обрана модифікація (для редагування) */
  value?: number | null;
  onChange: (id: number | null, label: string | null) => void;
  /** Модель уже відома (з уточнення в пошуку) — одразу вибір двигуна */
  initialModelId?: number | null;
  /** Одразу відкрити список марок */
  autoOpen?: boolean;
}) {
  const [makes, setMakes] = useState<Make[]>([]);
  const [make, setMake] = useState<Make | null>(null);
  const [models, setModels] = useState<Model[]>([]);
  const [model, setModel] = useState<Model | null>(null);
  const [mods, setMods] = useState<Modification[]>([]);
  const [open, setOpen] = useState<Step | null>(null);
  const [loading, setLoading] = useState<Step | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchModels = async (mk: Make) => {
    setLoading('model');
    try {
      const list = await api.models(mk.id);
      setModels(list);
      return list;
    } finally {
      setLoading(null);
    }
  };
  const fetchMods = async (md: Model) => {
    setLoading('mod');
    try {
      const list = await api.modifications(md.id);
      setMods(list);
      return list;
    } finally {
      setLoading(null);
    }
  };

  // Старт: марки + (за потреби) уже відома модель чи модифікація
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const all = await loadMakes();
        if (!alive) return;
        setMakes(all);
        const modelId = initialModelId ?? (value ? (await api.modification(value)).modelId : null);
        if (!modelId) {
          if (autoOpen) setOpen('make');
          return;
        }
        const md = await api.model(modelId);
        const mk = all.find((m) => m.id === md.makeId) ?? null;
        if (!alive) return;
        setMake(mk);
        setModel(md);
        if (mk) void fetchModels(mk);
        await fetchMods(md);
        if (alive && !value) setOpen('mod');
      } catch (e) {
        if (alive) setError((e as Error).message);
      }
    })();
    return () => {
      alive = false;
    };
    // value потрібне лише на старті: далі каскад керує вибором сам
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialModelId]);

  const pickMake = (mk: Make) => {
    if (mk.id !== make?.id) {
      setMake(mk);
      setModel(null);
      setMods([]);
      setModels([]);
      if (value) onChange(null, null);
      void fetchModels(mk);
    }
    setOpen('model');
  };
  const pickModel = (md: Model) => {
    if (md.id !== model?.id) {
      setModel(md);
      setMods([]);
      if (value) onChange(null, null);
      void fetchMods(md);
    }
    setOpen('mod');
  };
  const pickMod = (m: Modification) => {
    setOpen(null);
    onChange(m.id, modLabel(make, model, m));
  };

  const selectedMod = mods.find((m) => m.id === value) ?? null;
  const toggle = (s: Step) => setOpen((o) => (o === s ? null : s));

  return (
    <div>
      <div className="grid gap-2 sm:grid-cols-3">
        <FieldButton label="Марка" value={make?.name ?? null} placeholder="Оберіть марку" active={open === 'make'} onClick={() => toggle('make')} />
        <FieldButton
          label="Модель"
          value={model ? [model.name, model.generation].filter(Boolean).join(' ') : null}
          placeholder="Оберіть модель"
          active={open === 'model'}
          disabled={!make}
          onClick={() => toggle('model')}
        />
        <FieldButton
          label="Двигун"
          value={selectedMod ? selectedMod.name : null}
          placeholder="Оберіть двигун"
          active={open === 'mod'}
          disabled={!model}
          onClick={() => toggle('mod')}
        />
      </div>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      {open && (
        <div className="mt-2 rounded-2xl bg-white p-3 shadow-[0_8px_30px_rgba(0,0,0,0.08)] ring-1 ring-line animate-[pop_.12s_ease-out]">
          {open === 'make' &&
            (makes.length ? (
              <MakePanel makes={makes} selected={make} onPick={pickMake} onClose={() => setOpen(null)} />
            ) : (
              <div className="flex justify-center py-8">
                <Spinner />
              </div>
            ))}
          {open === 'model' && (
            <ModelPanel models={models} selected={model} loading={loading === 'model'} onPick={pickModel} onClose={() => setOpen(null)} />
          )}
          {open === 'mod' && <ModPanel mods={mods} selected={value} loading={loading === 'mod'} onPick={pickMod} />}
        </div>
      )}
    </div>
  );
}
