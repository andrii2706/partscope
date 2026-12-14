import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../../api';
import { ClipboardIcon, PlusIcon, SearchIcon } from '../../../components/icons';
import { Button, Card, Chip, EmptyState, ErrorNote, Input, Spinner, TOUCH } from '../../../components/ui';
import { formatMoney } from '../../../lib/estimates';
import { buyerLabel, ORDER_STATUS_ORDER, ORDER_STATUS_VIEW, orderNumber } from '../../../lib/orders';
import type { OrderSummary, SupplierOrderStatus } from '../../../types';
import { NewOrderModal } from './NewOrderModal';
import { OrderStatusBadge } from './OrderStatusBadge';

const SEARCH_DEBOUNCE_MS = 250;
const STATUS_PARAM = 'status';

const created = (iso: string) =>
  new Date(iso).toLocaleString('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' });

const isStatus = (v: string | null): v is SupplierOrderStatus => !!v && (ORDER_STATUS_ORDER as string[]).includes(v);

function useOrders(status: SupplierOrderStatus | null, q: string) {
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      api.station.orders
        .list({ status: status ?? undefined, q: q.trim() || undefined })
        .then((rows) => {
          if (cancelled) return;
          setOrders(rows);
          setError(null);
        })
        .catch((e: ApiError) => !cancelled && setError(e.message));
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [status, q]);
  return { orders, error };
}

function StatusFilter({ active, onChange }: { active: SupplierOrderStatus | null; onChange: (status: SupplierOrderStatus | null) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Chip active={!active} onClick={() => onChange(null)} className={TOUCH}>
        Усі
      </Chip>
      {ORDER_STATUS_ORDER.map((status) => (
        <Chip key={status} active={active === status} onClick={() => onChange(active === status ? null : status)} className={TOUCH}>
          {ORDER_STATUS_VIEW[status].sign} {ORDER_STATUS_VIEW[status].label}
        </Chip>
      ))}
    </div>
  );
}

const sourceLabel = (o: OrderSummary) => (o.estimateId ? 'з кошторису СТО' : 'вручну');

function OrderTable({ orders, onOpen }: { orders: OrderSummary[]; onOpen: (id: number) => void }) {
  return (
    <Card className="hidden overflow-hidden md:block">
      <table className="w-full text-sm">
        <thead className="bg-stone-50 text-left text-xs text-muted">
          <tr>
            <th className="px-4 py-2 font-medium">Замовлення</th>
            <th className="px-4 py-2 font-medium">Покупець</th>
            <th className="px-4 py-2 font-medium">Статус</th>
            <th className="px-4 py-2 text-right font-medium">Сума</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {orders.map((o) => (
            <tr key={o.id} className="cursor-pointer transition-colors hover:bg-stone-50" onClick={() => onOpen(o.id)}>
              <td className="px-4 py-2.5">
                <span className="block font-medium">{orderNumber(o.id)}</span>
                <span className="block text-xs text-muted">
                  {created(o.createdAt)} · {sourceLabel(o)}
                </span>
              </td>
              <td className="px-4 py-2.5">
                <span className="block">{buyerLabel(o)}</span>
                {o.comment && <span className="block truncate text-xs text-muted">{o.comment}</span>}
              </td>
              <td className="px-4 py-2.5">
                <OrderStatusBadge status={o.status} />
              </td>
              <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
                <span className="block font-medium">{formatMoney(o.totalUah)}</span>
                <span className="block text-xs text-muted">{o.lineCount} поз.</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function OrderCards({ orders, onOpen }: { orders: OrderSummary[]; onOpen: (id: number) => void }) {
  return (
    <ul className="space-y-2 md:hidden">
      {orders.map((o) => (
        <li key={o.id}>
          <button type="button" onClick={() => onOpen(o.id)} className="w-full space-y-1.5 rounded-xl bg-white p-3 text-left ring-1 ring-line">
            <span className="flex items-start justify-between gap-2">
              <span className="min-w-0 truncate font-medium">
                {orderNumber(o.id)} · {buyerLabel(o)}
              </span>
              <span className="shrink-0 font-medium tabular-nums">{formatMoney(o.totalUah)}</span>
            </span>
            <span className="flex items-center justify-between gap-2 text-xs text-muted">
              <OrderStatusBadge status={o.status} />
              {created(o.createdAt)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Замовлення постачальника: фільтр за статусом (у ?status=), пошук за покупцем, коментарем чи номером */
export function OrderList() {
  const [params, setParams] = useSearchParams();
  const statusParam = params.get(STATUS_PARAM);
  const status = isStatus(statusParam) ? statusParam : null;
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const { orders, error } = useOrders(status, q);
  const navigate = useNavigate();

  const setStatus = (next: SupplierOrderStatus | null) => setParams(next ? { [STATUS_PARAM]: next } : {}, { replace: true });
  const open = (id: number) => navigate(String(id));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Замовлення</h2>
        <Button variant="primary" icon={<PlusIcon />} className={TOUCH} onClick={() => setCreating(true)}>
          Нове замовлення
        </Button>
      </div>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Покупець, коментар чи № замовлення" className={`pl-9 ${TOUCH}`} />
      </div>
      <StatusFilter active={status} onChange={setStatus} />
      {error && <ErrorNote>{error}</ErrorNote>}
      {!orders ? (
        !error && <Spinner />
      ) : orders.length === 0 ? (
        <EmptyState icon={<ClipboardIcon className="size-8" />} title={status || q ? 'Нічого не знайшли' : 'Замовлень ще немає'}>
          Тут з’являться замовлення СТО з кошторисів у PartScope. Покупця, що прийшов чи подзвонив, оформіть через «Нове замовлення» — товари
          додаються скануванням.
        </EmptyState>
      ) : (
        <>
          <OrderTable orders={orders} onOpen={open} />
          <OrderCards orders={orders} onOpen={open} />
        </>
      )}
      <NewOrderModal open={creating} onClose={() => setCreating(false)} onCreated={open} />
    </div>
  );
}
