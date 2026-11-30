import { useState } from 'react';
import { useCart } from '../lib/cart';
import { deliveryLabel, formatPrice, partTitle, positionLabel } from '../lib/format';
import { useToast } from '../lib/toast';
import { CartIcon, CheckIcon, ChevronIcon } from './icons';
import type { ArticleCard, ResultGroup } from '../types';
import { Badge } from './ui';

function FitBadge({ fits, note }: { fits: boolean | null; note?: string | null }) {
  if (fits === true)
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-ok">
        <CheckIcon className="size-3.5" /> Підходить
        {note && (
          <span className="font-normal text-warn" title="Конструкцію змінювали протягом випуску — звірте дату випуску авто">
            · {note}
          </span>
        )}
      </span>
    );
  if (fits === false)
    return (
      <span className="text-xs text-warn" title="Немає підтвердженої застосовності до обраного авто">
        Сумісність не підтверджено
      </span>
    );
  return null;
}

function Offer({ a }: { a: ArticleCard }) {
  const o = a.bestOffer;
  if (!o) return <div className="text-right text-sm text-muted">немає в наявності</div>;
  return (
    <div className="text-right">
      <div className="text-base font-semibold tabular-nums">
        {o.offersCount > 1 && <span className="mr-1 text-xs font-normal text-muted">від</span>}
        {formatPrice(o.priceUah)}
      </div>
      <div className="text-xs text-muted">
        {deliveryLabel(o.deliveryDays)} · {o.quantity} шт.
      </div>
    </div>
  );
}

function AddToCart({ a }: { a: ArticleCard }) {
  const cart = useCart();
  const toast = useToast();
  const inCart = cart.has(a.id);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        cart.add({ articleId: a.id, label: `${a.brand} ${a.number}` });
        toast(`Додано в кошик: ${a.brand} ${a.number}`);
      }}
      disabled={!a.bestOffer}
      title={a.bestOffer ? (inCart ? 'Уже в кошику — додати ще' : 'Додати в кошик') : 'Немає в наявності'}
      className={`no-print flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors duration-150 disabled:opacity-30 ${
        inCart ? 'bg-ok-soft text-ok hover:bg-ok/15' : 'text-accent hover:bg-accent-soft'
      }`}
    >
      {inCart ? <CheckIcon /> : <CartIcon />}
    </button>
  );
}

function Row({ a, onOpen, compact }: { a: ArticleCard; onOpen: (id: number) => void; compact?: boolean }) {
  const pos = positionLabel(a.side, a.axle);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(a.id)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen(a.id))}
      title="Відкрити деталь: ціни, схема, аналоги"
      className={`group grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 text-left transition-colors duration-150 hover:bg-stone-50 sm:gap-4 ${
        compact ? 'px-4 py-2.5' : 'px-4 py-3.5'
      }`}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold">{a.brand}</span>
          <span className="num">{a.number}</span>
          {a.isOem && <Badge tone="info">Оригінал</Badge>}
          <FitBadge fits={a.fits} note={a.fitNote} />
        </div>
        {!compact && (
          <div className="mt-0.5 truncate text-sm text-muted">
            {partTitle(a)}
            {pos && <span> · {pos}</span>}
          </div>
        )}
        {!compact && a.variants?.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {a.variants.map((v) => (
              <span key={v.key} title={v.label} className="rounded-md bg-paper px-2 py-0.5 text-xs text-ink ring-1 ring-line">
                {v.text}
              </span>
            ))}
          </div>
        )}
      </div>
      <Offer a={a} />
      <AddToCart a={a} />
    </div>
  );
}

function NumberHit({ a, onOpen }: { a: ArticleCard; onOpen: (id: number) => void }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="overflow-hidden rounded-xl bg-white ring-1 ring-line">
      <Row a={a} onOpen={onOpen} />
      {a.analogs && a.analogs.length > 0 && (
        <div className="border-t border-line bg-stone-50/70">
          <button
            onClick={() => setOpen((v) => !v)}
            className="flex w-full items-center gap-2 px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-stone-100 hover:text-ink"
          >
            <ChevronIcon className={`size-3.5 transition-transform ${open ? 'rotate-90' : ''}`} />
            {a.isOem ? 'Аналоги' : 'Оригінал і аналоги'} ({a.analogs.length})
          </button>
          {open && (
            <div className="divide-y divide-line border-t border-line">
              {a.analogs.map((x) => (
                <Row key={x.id} a={x} onOpen={onOpen} compact />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Заглушка рядків, поки йде пошук */
export function ResultsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line" aria-busy="true" aria-label="Шукаємо…">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-4">
          <div className="space-y-2">
            <div className="skeleton h-4" style={{ width: `${40 + ((i * 17) % 35)}%` }} />
            <div className="skeleton h-3" style={{ width: `${55 + ((i * 11) % 30)}%` }} />
          </div>
          <div className="space-y-2">
            <div className="skeleton ml-auto h-4 w-20" />
            <div className="skeleton ml-auto h-3 w-28" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function Results({ groups, onOpen, filtered = false }: { groups: ResultGroup[]; onOpen: (id: number) => void; filtered?: boolean }) {
  const hasDemo = groups.some((g) => g.items.some((a) => a.isDemo || a.analogs?.some((x) => x.isDemo)));
  return (
    <div className="space-y-8">
      {hasDemo && (
        <p className="text-xs text-muted">Демо-каталог: номери, ціни й наявність тестові, у робочій версії їх замінять дані постачальників.</p>
      )}
      {groups.map((g, gi) => (
        <section key={`${g.partTypeId}-${gi}`}>
          <h2 className="mb-3 flex items-baseline gap-2 text-lg font-semibold">
            {g.title}
            <span className="text-sm font-normal text-muted">{g.items.length}</span>
          </h2>
          {g.items.length === 0 ? (
            <p className="rounded-xl bg-white px-4 py-6 text-center text-sm text-muted ring-1 ring-line">
              {filtered ? 'Під вибрані фільтри тут нічого немає.' : 'Для цього типу поки немає артикулів у каталозі.'}
            </p>
          ) : g.kind === 'byNumber' ? (
            <div className="space-y-3">
              {g.items.map((a) => (
                <NumberHit key={a.id} a={a} onOpen={onOpen} />
              ))}
            </div>
          ) : (
            <div className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
              {g.items.map((a) => (
                <Row key={a.id} a={a} onOpen={onOpen} />
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
