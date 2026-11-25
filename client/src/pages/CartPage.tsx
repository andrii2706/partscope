import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api';
import { CartIcon, MinusIcon, PlusIcon, PrintIcon, SearchIcon, TrashIcon } from '../components/icons';
import { Badge, Button, EmptyState, ErrorNote, IconButton, Select, Spinner } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useCart } from '../lib/cart';
import { deliveryLabel, formatPrice } from '../lib/format';
import { useVehicle } from '../lib/vehicle';
import type { CartQuoteItem, Offer } from '../types';

/** Обраний постачальник або найдешевший, у кого є потрібна кількість */
function pickOffer(item: CartQuoteItem | undefined, qty: number, supplierId?: number): Offer | null {
  if (!item) return null;
  if (supplierId) return item.offers.find((o) => o.supplierId === supplierId) ?? null;
  return item.offers.find((o) => o.quantity >= qty) ?? item.offers.find((o) => o.quantity > 0) ?? item.offers[0] ?? null;
}

export default function CartPage() {
  const cart = useCart();
  const { user } = useAuth();
  const { vehicle } = useVehicle();
  const [quotes, setQuotes] = useState<Map<number, CartQuoteItem>>(new Map());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = cart.lines.map((l) => l.articleId).join(',');

  useEffect(() => {
    if (!ids) return;
    setLoading(true);
    api
      .cartQuote(ids.split(',').map(Number))
      .then((r) => setQuotes(new Map(r.items.map((i) => [i.id, i]))))
      .catch((e: ApiError) => setError(e.message))
      .finally(() => setLoading(false));
  }, [ids, user?.stationId]);

  const rows = useMemo(
    () =>
      cart.lines.map((l) => {
        const q = quotes.get(l.articleId);
        const offer = pickOffer(q, l.qty, l.supplierId);
        return { line: l, quote: q, offer, sum: offer ? offer.priceUah * l.qty : 0, short: offer ? offer.quantity < l.qty : true };
      }),
    [cart.lines, quotes],
  );
  const total = rows.reduce((s, r) => s + r.sum, 0);
  const missing = rows.filter((r) => !r.offer).length;
  const maxDelivery = Math.max(0, ...rows.filter((r) => r.offer).map((r) => r.offer!.deliveryDays));
  const bySupplier = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) if (r.offer) m.set(r.offer.supplier, (m.get(r.offer.supplier) ?? 0) + r.sum);
    return [...m];
  }, [rows]);

  if (cart.lines.length === 0) {
    return (
      <EmptyState
        icon={<CartIcon className="size-10" />}
        title="Кошик порожній"
        action={
          <Link to="/">
            <Button variant="primary" icon={<SearchIcon />}>
              Знайти деталі
            </Button>
          </Link>
        }
      >
        Додавайте деталі з пошуку кнопкою «+ У кошик» — тут буде підсумок за постачальниками й загальна сума.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Кошик деталей</h1>
          <p className="text-sm text-muted">
            {vehicle ? `Для ${vehicle.label} · ` : ''}
            {user ? `Ціни ваших постачальників (${user.stationName})` : 'Ціни постачальників платформи'}
            {loading && <Spinner className="ml-2 inline size-4" />}
          </p>
        </div>
        <div className="no-print flex gap-2">
          <Button variant="ghost" icon={<PrintIcon />} onClick={() => window.print()} title="Надрукувати або зберегти в PDF">
            Друк / PDF
          </Button>
          <Button
            variant="ghost"
            icon={<TrashIcon />}
            onClick={() => {
              if (confirm('Очистити кошик?')) cart.clear();
            }}
          >
            Очистити
          </Button>
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
          {rows.map(({ line, quote, offer, sum, short }) => (
            <div
              key={line.articleId}
              className="grid gap-3 p-4 transition-colors hover:bg-stone-50 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{quote?.brand ?? '…'}</span>
                  <span className="num">{quote?.number ?? line.label}</span>
                  {quote?.isOem && <Badge tone="info">Оригінал</Badge>}
                </div>
                <div className="truncate text-sm text-muted">{quote?.name ?? line.label}</div>
                <div className="no-print mt-2 flex flex-wrap items-center gap-2">
                  <Select
                    className="!h-8 max-w-xs !text-xs"
                    value={line.supplierId ?? ''}
                    onChange={(e) => cart.setSupplier(line.articleId, Number(e.target.value) || undefined)}
                    title="Постачальник"
                  >
                    <option value="">Найдешевший у наявності</option>
                    {quote?.offers.map((o) => (
                      <option key={o.supplierId} value={o.supplierId}>
                        {o.supplier} — {formatPrice(o.priceUah)} · {o.quantity > 0 ? `${o.quantity} шт.` : 'немає'} · {deliveryLabel(o.deliveryDays)}
                      </option>
                    ))}
                  </Select>
                  {offer && (
                    <span className={`text-xs ${short ? 'text-warn' : 'text-muted'}`}>
                      {short ? `У «${offer.supplier}» лише ${offer.quantity} шт.` : `${offer.supplier} · ${deliveryLabel(offer.deliveryDays)}`}
                    </span>
                  )}
                  {quote && !offer && <span className="text-xs text-red-600">Немає пропозицій у ваших постачальників</span>}
                </div>
              </div>
              <div className="flex items-center justify-between gap-4 sm:justify-end">
                <div className="no-print flex items-center rounded-lg ring-1 ring-line">
                  <IconButton label="Менше" onClick={() => cart.setQty(line.articleId, line.qty - 1)} disabled={line.qty <= 1}>
                    <MinusIcon />
                  </IconButton>
                  <input
                    value={line.qty}
                    onChange={(e) => cart.setQty(line.articleId, Number(e.target.value) || 1)}
                    className="w-10 bg-transparent text-center text-sm font-semibold tabular-nums outline-none"
                    inputMode="numeric"
                    aria-label="Кількість"
                  />
                  <IconButton label="Більше" onClick={() => cart.setQty(line.articleId, line.qty + 1)}>
                    <PlusIcon />
                  </IconButton>
                </div>
                <span className="hidden text-sm print:inline">× {line.qty}</span>
                <div className="w-28 text-right">
                  <div className="font-semibold tabular-nums">{offer ? formatPrice(sum) : '—'}</div>
                  {offer && line.qty > 1 && <div className="text-xs text-muted">{formatPrice(offer.priceUah)} / шт.</div>}
                </div>
                <IconButton label="Прибрати з кошика" tone="danger" className="no-print" onClick={() => cart.remove(line.articleId)}>
                  <TrashIcon />
                </IconButton>
              </div>
            </div>
          ))}
        </div>

        <aside className="h-fit space-y-4 rounded-xl bg-white p-5 ring-1 ring-line lg:sticky lg:top-24">
          <div>
            <div className="text-sm text-muted">Разом за деталі</div>
            <div className="text-3xl font-semibold tabular-nums">{formatPrice(total)}</div>
            <div className="text-xs text-muted">
              {cart.count} шт. · {rows.length} позицій
              {maxDelivery > 0 && ` · усе буде через ${maxDelivery} дн.`}
            </div>
          </div>
          {bySupplier.length > 0 && (
            <div className="space-y-1.5 border-t border-line pt-3 text-sm">
              <div className="text-sm font-semibold text-ink">За постачальниками</div>
              {bySupplier.map(([name, sum]) => (
                <div key={name} className="flex justify-between gap-3">
                  <span className="truncate">{name}</span>
                  <span className="tabular-nums">{formatPrice(sum)}</span>
                </div>
              ))}
            </div>
          )}
          {missing > 0 && <p className="text-xs text-warn">{missing} поз. без ціни — їх немає у ваших постачальників.</p>}
          {!user && (
            <p className="no-print text-xs text-muted">
              <Link to="/login" className="font-medium text-accent hover:underline">
                Увійдіть як СТО
              </Link>
              , щоб бачити ціни своїх постачальників.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
