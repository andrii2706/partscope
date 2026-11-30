import { useEffect, useState, type ReactNode } from 'react';
import { formatPrice } from '../lib/format';
import { DELIVERY_OPTIONS, SORTS, type Facets, type Filters, type SortKey } from '../lib/searchFilters';
import type { Axle, Side } from '../types';

// ---------- дрібні елементи ----------

function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="border-b border-line py-4 first:pt-0 last:border-0">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Сегментований перемикач: «Усі · Оригінал · Аналоги» */
function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T | null;
  options: Array<{ value: T | null; label: string; count?: number }>;
  onChange: (v: T | null) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-stone-100 p-0.5">
      {options.map((o) => {
        const on = o.value === value;
        const off = o.count === 0 && !on;
        return (
          <button
            key={o.value ?? 'all'}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={off}
            onClick={() => onChange(o.value)}
            className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition disabled:opacity-40 ${
              on ? 'bg-white text-ink shadow-sm ring-1 ring-line' : 'text-muted hover:text-ink'
            }`}
          >
            {o.label}
            {o.count !== undefined && <span className="ml-1 font-normal text-muted tabular-nums">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

function CheckRow({
  checked,
  onChange,
  label,
  count,
  type = 'checkbox',
  name,
}: {
  checked: boolean;
  onChange: () => void;
  label: ReactNode;
  count?: number;
  type?: 'checkbox' | 'radio';
  name?: string;
}) {
  const off = count === 0 && !checked;
  return (
    <label
      className={`flex items-center gap-2.5 rounded-md px-1.5 py-1 text-sm ${off ? 'opacity-40' : 'hover:bg-stone-50'} ${off ? '' : 'cursor-pointer'}`}
    >
      <input type={type} name={name} checked={checked} disabled={off} onChange={onChange} className="size-4 shrink-0 accent-accent" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count !== undefined && <span className="text-xs text-muted tabular-nums">{count}</span>}
    </label>
  );
}

function PriceRange({
  min,
  max,
  bounds,
  onApply,
}: {
  min: number | null;
  max: number | null;
  bounds: { min: number; max: number } | null;
  onApply: (min: number | null, max: number | null) => void;
}) {
  const [lo, setLo] = useState(min?.toString() ?? '');
  const [hi, setHi] = useState(max?.toString() ?? '');
  useEffect(() => setLo(min?.toString() ?? ''), [min]);
  useEffect(() => setHi(max?.toString() ?? ''), [max]);
  const apply = () => {
    const a = lo.trim() === '' ? null : Math.max(0, Math.round(Number(lo)));
    const b = hi.trim() === '' ? null : Math.max(0, Math.round(Number(hi)));
    const [x, y] = a !== null && b !== null && a > b ? [b, a] : [a, b];
    if (x !== min || y !== max) onApply(Number.isFinite(x) ? x : null, Number.isFinite(y) ? y : null);
  };
  const input =
    'h-9 w-full min-w-0 rounded-lg bg-white px-2.5 text-sm ring-1 ring-line outline-none tabular-nums placeholder:text-stone-400 focus:ring-2 focus:ring-accent/40';
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
    >
      <input
        inputMode="numeric"
        aria-label="Ціна від"
        placeholder={bounds ? `від ${bounds.min}` : 'від'}
        value={lo}
        onChange={(e) => setLo(e.target.value.replace(/\D/g, ''))}
        onBlur={apply}
        className={input}
      />
      <span className="text-muted">–</span>
      <input
        inputMode="numeric"
        aria-label="Ціна до"
        placeholder={bounds ? `до ${bounds.max}` : 'до'}
        value={hi}
        onChange={(e) => setHi(e.target.value.replace(/\D/g, ''))}
        onBlur={apply}
        className={input}
      />
      <button type="submit" className="sr-only">
        Застосувати
      </button>
    </form>
  );
}

function BrandList({ brands, selected, onToggle }: { brands: Facets['brands']; selected: string[]; onToggle: (b: string) => void }) {
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const q = query.trim().toLocaleLowerCase('uk');
  const filtered = q ? brands.filter((b) => b.name.toLocaleLowerCase('uk').includes(q)) : brands;
  // Обрані завжди видно, навіть якщо список згорнуто
  const visible = all || q ? filtered : [...filtered.slice(0, 7), ...filtered.slice(7).filter((b) => selected.includes(b.name))];
  return (
    <div>
      {brands.length > 8 && (
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Знайти бренд"
          aria-label="Знайти бренд"
          className="mb-2 h-8 w-full rounded-lg bg-stone-100 px-2.5 text-sm outline-none placeholder:text-stone-400 focus:bg-white focus:ring-2 focus:ring-accent/40"
        />
      )}
      <div className="-mx-1.5">
        {visible.map((b) => (
          <CheckRow key={b.name} checked={selected.includes(b.name)} onChange={() => onToggle(b.name)} label={b.name} count={b.count} />
        ))}
        {visible.length === 0 && <p className="px-1.5 py-1 text-sm text-muted">Немає такого бренду</p>}
      </div>
      {!q && filtered.length > 7 && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-1 text-sm font-medium text-accent hover:underline">
          {all ? 'Згорнути' : `Усі бренди (${filtered.length})`}
        </button>
      )}
    </div>
  );
}

// ---------- панель ----------

export interface PositionProps {
  side?: Side;
  axle?: Axle;
  onSide: (s: Side | undefined) => void;
  onAxle: (a: Axle | undefined) => void;
}

export function FilterPanel({
  facets,
  filters,
  onChange,
  position,
  vehicleChosen,
}: {
  facets: Facets;
  filters: Filters;
  onChange: (f: Filters) => void;
  position: PositionProps;
  vehicleChosen: boolean;
}) {
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <div>
      {vehicleChosen && facets.hasFitInfo && (
        <Section title="Сумісність">
          <div className="-mx-1.5">
            <CheckRow
              checked={filters.fitsOnly}
              onChange={() => set({ fitsOnly: !filters.fitsOnly })}
              label="Лише підтверджені для мого авто"
              count={facets.fits}
            />
          </div>
        </Section>
      )}

      {(facets.sides || facets.axles || position.side || position.axle) && (
        <Section title="Розташування">
          <div className="space-y-2">
            {(facets.axles || position.axle) && (
              <Segmented<Axle>
                label="Вісь"
                value={position.axle ?? null}
                onChange={(v) => position.onAxle(v ?? undefined)}
                options={[
                  { value: null, label: 'Усі' },
                  { value: 'front', label: 'Передні' },
                  { value: 'rear', label: 'Задні' },
                ]}
              />
            )}
            {(facets.sides || position.side) && (
              <Segmented<Side>
                label="Сторона"
                value={position.side ?? null}
                onChange={(v) => position.onSide(v ?? undefined)}
                options={[
                  { value: null, label: 'Обидві' },
                  { value: 'left', label: 'Ліва' },
                  { value: 'right', label: 'Права' },
                ]}
              />
            )}
          </div>
        </Section>
      )}

      {facets.types.length > 1 && (
        <Section title="Тип деталі">
          <div className="-mx-1.5">
            {facets.types.map((t) => (
              <CheckRow
                key={t.id}
                checked={filters.types.includes(t.id)}
                onChange={() => set({ types: toggle(filters.types, t.id) })}
                label={t.name}
                count={t.count}
              />
            ))}
          </div>
        </Section>
      )}

      <Section title="Виробник деталі">
        <Segmented
          label="Оригінал чи аналог"
          value={filters.origin}
          onChange={(v) => set({ origin: v })}
          options={[
            { value: null, label: 'Усі' },
            { value: 'oem', label: 'Оригінал', count: facets.origin.oem },
            { value: 'analog', label: 'Аналоги', count: facets.origin.analog },
          ]}
        />
      </Section>

      <Section title="Наявність і доставка">
        <div className="-mx-1.5">
          <CheckRow checked={filters.inStock} onChange={() => set({ inStock: !filters.inStock })} label="Є в наявності" count={facets.inStock} />
          <div className="my-1.5 border-t border-dashed border-line" />
          <CheckRow
            type="radio"
            name="delivery"
            checked={filters.maxDays === null}
            onChange={() => set({ maxDays: null })}
            label="Будь-який термін"
          />
          {DELIVERY_OPTIONS.map((d) => (
            <CheckRow
              key={d.value}
              type="radio"
              name="delivery"
              checked={filters.maxDays === d.value}
              onChange={() => set({ maxDays: d.value })}
              label={d.label}
              count={facets.delivery[d.value]}
            />
          ))}
        </div>
      </Section>

      <Section
        title="Ціна, ₴"
        action={
          (filters.priceMin !== null || filters.priceMax !== null) && (
            <button type="button" onClick={() => set({ priceMin: null, priceMax: null })} className="text-xs text-muted hover:text-ink">
              Скинути
            </button>
          )
        }
      >
        <PriceRange
          min={filters.priceMin}
          max={filters.priceMax}
          bounds={facets.price}
          onApply={(priceMin, priceMax) => set({ priceMin, priceMax })}
        />
      </Section>

      {facets.brands.length > 0 && (
        <Section
          title="Бренд"
          action={
            filters.brands.length > 0 && (
              <button type="button" onClick={() => set({ brands: [] })} className="text-xs text-muted hover:text-ink">
                Скинути
              </button>
            )
          }
        >
          <BrandList brands={facets.brands} selected={filters.brands} onToggle={(b) => set({ brands: toggle(filters.brands, b) })} />
        </Section>
      )}
    </div>
  );
}

// ---------- сортування й активні фільтри ----------

export function SortSelect({ value, onChange }: { value: SortKey; onChange: (v: SortKey) => void }) {
  return (
    <label className="relative inline-flex items-center">
      <span className="sr-only">Сортування</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as SortKey)}
        className="h-9 appearance-none rounded-lg bg-white pl-3 pr-8 text-sm ring-1 ring-line outline-none hover:ring-stone-300 focus:ring-2 focus:ring-accent/40"
      >
        {SORTS.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
      <svg className="pointer-events-none absolute right-2.5 size-4 text-muted" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
        <path d="M5.2 7.5a.75.75 0 0 1 1.06.04L10 11.6l3.74-4.06a.75.75 0 1 1 1.1 1.02l-4.3 4.66a.75.75 0 0 1-1.1 0l-4.3-4.66a.75.75 0 0 1 .06-1.06Z" />
      </svg>
    </label>
  );
}

export interface ActiveItem {
  key: string;
  label: string;
  onRemove: () => void;
}

/** Що зараз звужує результати — кожне знімається окремо, або все разом */
export function ActiveFilters({ items, onClearAll }: { items: ActiveItem[]; onClearAll: () => void }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Активні фільтри">
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          onClick={it.onRemove}
          title="Прибрати"
          aria-label={`Прибрати фільтр: ${it.label}`}
          className="group inline-flex items-center gap-1.5 rounded-full bg-accent-soft py-1 pl-3 pr-2 text-sm text-accent ring-1 ring-accent/25 transition hover:bg-white"
        >
          {it.label}
          <svg className="size-3.5 opacity-60 group-hover:opacity-100" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
            <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
          </svg>
        </button>
      ))}
      {items.length > 1 && (
        <button type="button" onClick={onClearAll} className="px-1 text-sm font-medium text-muted underline-offset-2 hover:text-ink hover:underline">
          Скинути все
        </button>
      )}
    </div>
  );
}

/** Підписи активних фільтрів для чипів */
export function filterLabels(f: Filters, typeName: (id: number) => string): Array<{ key: string; label: string; patch: Partial<Filters> }> {
  const out: Array<{ key: string; label: string; patch: Partial<Filters> }> = [];
  if (f.fitsOnly) out.push({ key: 'fit', label: 'Лише для мого авто', patch: { fitsOnly: false } });
  for (const t of f.types) out.push({ key: `type-${t}`, label: typeName(t), patch: { types: f.types.filter((x) => x !== t) } });
  if (f.origin) out.push({ key: 'origin', label: f.origin === 'oem' ? 'Оригінал' : 'Аналоги', patch: { origin: null } });
  if (f.inStock) out.push({ key: 'stock', label: 'В наявності', patch: { inStock: false } });
  if (f.maxDays !== null)
    out.push({ key: 'days', label: DELIVERY_OPTIONS.find((d) => d.value === f.maxDays)?.label ?? `до ${f.maxDays} дн.`, patch: { maxDays: null } });
  if (f.priceMin !== null || f.priceMax !== null) {
    const label =
      f.priceMin !== null && f.priceMax !== null
        ? `${formatPrice(f.priceMin)} – ${formatPrice(f.priceMax)}`
        : f.priceMin !== null
          ? `від ${formatPrice(f.priceMin)}`
          : `до ${formatPrice(f.priceMax!)}`;
    out.push({ key: 'price', label, patch: { priceMin: null, priceMax: null } });
  }
  for (const b of f.brands) out.push({ key: `brand-${b}`, label: b, patch: { brands: f.brands.filter((x) => x !== b) } });
  return out;
}
