import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../../../api';
import { PhoneIcon, PrintIcon } from '../../../components/icons';
import { Button, Card, ErrorNote, Field, Note, Spinner, Textarea, TOUCH } from '../../../components/ui';
import { formatPhone } from '../../../lib/clients';
import { formatMoney } from '../../../lib/estimates';
import { orderActions, orderNumber, type OrderAction } from '../../../lib/orders';
import { useToast } from '../../../lib/toast';
import type { OrderDetail } from '../../../types';
import { OrderLineAdder } from './OrderLineAdder';
import { OrderLines } from './OrderLines';
import { OrderStatusBadge } from './OrderStatusBadge';

const COMMENT_MAX = 500;

const when = (iso: string) =>
  new Date(iso).toLocaleString('uk-UA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' });

export const deliveryNotePath = (orderId: number) => `/print/orders/${orderId}`;

function Buyer({ detail }: { detail: OrderDetail }) {
  const { client, buyerStation } = detail;
  const party = client ?? buyerStation;
  return (
    <Card className="space-y-1 p-4 text-sm">
      <div className="text-xs text-muted">Покупець</div>
      <div className="font-medium">{party?.name ?? 'Роздрібний покупець'}</div>
      {party?.phone && (
        <a href={`tel:${party.phone}`} className="inline-flex min-h-11 items-center gap-1 text-accent hover:underline sm:min-h-0">
          <PhoneIcon className="size-3.5" />
          {formatPhone(party.phone)}
        </a>
      )}
      {client && client.discountPct > 0 && <div className="text-muted">Знижка клієнта: {client.discountPct} %</div>}
      {buyerStation && <div className="text-muted">● СТО в PartScope{detail.order.estimateId ? ' · замовлення з кошторису' : ''}</div>}
    </Card>
  );
}

function Comment({ detail, onChanged }: { detail: OrderDetail; onChanged: (detail: OrderDetail) => void }) {
  const [text, setText] = useState(detail.order.comment ?? '');
  const toast = useToast();
  const save = async () => {
    if (text.trim() === (detail.order.comment ?? '')) return;
    try {
      onChanged(await api.station.orders.update(detail.order.id, { comment: text.trim() || null }));
    } catch (e) {
      toast((e as ApiError).message, 'error');
    }
  };
  return (
    <Field label="Коментар">
      <Textarea value={text} maxLength={COMMENT_MAX} onChange={(e) => setText(e.target.value)} onBlur={() => void save()} />
    </Field>
  );
}

/** Одна головна дія за статусом; решта — другорядні; накладна — окремою вкладкою для друку */
function Actions({ detail, onChanged }: { detail: OrderDetail; onChanged: (detail: OrderDetail) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();
  const { primary, secondary } = orderActions(detail.order.status);

  const move = async (action: OrderAction) => {
    if (action.danger && !confirm(`${action.label}? Резерв товару буде знято.`)) return;
    setBusy(action.to);
    try {
      onChanged(await api.station.orders.setStatus(detail.order.id, action.to));
      toast(`Статус: ${action.label.toLowerCase()}`);
    } catch (e) {
      toast((e as ApiError).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const canPrint = detail.order.status !== 'cancelled' && detail.lines.length > 0;
  return (
    <div className="flex flex-wrap gap-2">
      {primary && (
        <Button
          variant="primary"
          className={`max-sm:w-full ${TOUCH}`}
          loading={busy === primary.to}
          disabled={!detail.lines.length}
          onClick={() => void move(primary)}
        >
          {primary.label}
        </Button>
      )}
      {secondary.map((action) => (
        <Button
          key={action.to}
          variant={action.danger ? 'danger' : 'outline'}
          className={`max-sm:flex-1 ${TOUCH}`}
          loading={busy === action.to}
          disabled={!action.danger && !detail.lines.length}
          onClick={() => void move(action)}
        >
          {action.label}
        </Button>
      ))}
      {canPrint && (
        <a
          href={deliveryNotePath(detail.order.id)}
          target="_blank"
          rel="noreferrer"
          className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-white px-4 text-sm font-medium ring-1 ring-line hover:bg-stone-50 max-sm:flex-1 ${TOUCH}`}
        >
          <PrintIcon />
          Видаткова накладна
        </a>
      )}
    </div>
  );
}

const STATUS_HINT: Partial<Record<OrderDetail['order']['status'], string>> = {
  new: 'Після підтвердження товар зарезервується: у пошуку його стане менше, а рядки більше не змінюватимуться.',
  confirmed: 'Товар зарезервовано. Під час видачі він спишеться зі складу продажем.',
  picked: 'Товар зібрано й зарезервовано. Видайте його покупцю — склад зменшиться.',
};

/** Картка замовлення постачальника: покупець, рядки, дії за статусом */
export function OrderCard() {
  const { id = '' } = useParams();
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDetail(null);
    api.station.orders
      .get(Number(id))
      .then(setDetail)
      .catch((e: ApiError) => setError(e.status === 404 ? 'Замовлення не знайдено' : e.message));
  }, [id]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!detail) return <Spinner />;
  const { order } = detail;
  const hint = STATUS_HINT[order.status];
  return (
    <div className="space-y-4">
      <Link to=".." className="inline-flex min-h-11 items-center text-sm text-muted hover:text-ink sm:min-h-0">
        ← Усі замовлення
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Замовлення {orderNumber(order.id)}</h2>
        <OrderStatusBadge status={order.status} />
      </div>
      <p className="text-sm text-muted">Створено {when(order.createdAt)}</p>
      <Buyer detail={detail} />
      {detail.editable && <OrderLineAdder orderId={order.id} onChanged={setDetail} />}
      <OrderLines detail={detail} onChanged={setDetail} />
      <div className="flex justify-between rounded-xl bg-white px-4 py-3 text-base font-semibold ring-1 ring-line">
        <span>Разом</span>
        <span className="tabular-nums">{formatMoney(detail.totalUah)}</span>
      </div>
      {hint && <Note>{hint}</Note>}
      <Actions detail={detail} onChanged={setDetail} />
      <Comment key={order.id} detail={detail} onChanged={setDetail} />
    </div>
  );
}
