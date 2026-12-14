import { PhoneIcon } from '../../../components/icons';
import { Badge, Button, Modal, Note, TOUCH } from '../../../components/ui';
import { formatPhone } from '../../../lib/clients';
import { formatMoney } from '../../../lib/estimates';
import { orderNumber, placedOrderFor } from '../../../lib/orders';
import type { EstimateOrders, PlacedOrder, SupplierOrder } from '../../../types';
import { OrderStatusBadge } from '../orders/OrderStatusBadge';

function SupplierHeader({ order }: { order: SupplierOrder }) {
  const { supplier } = order;
  if (!supplier) return <span className="font-semibold">○ Постачальника не обрано</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="font-semibold">{supplier.name}</span>
      {supplier.inApp && <Badge tone="accent">● Постачальник PartScope</Badge>}
      {supplier.phone && (
        <a href={`tel:${supplier.phone}`} className="inline-flex min-h-11 items-center gap-1 text-sm text-accent hover:underline sm:min-h-0">
          <PhoneIcon className="size-3.5" />
          {formatPhone(supplier.phone)}
        </a>
      )}
    </span>
  );
}

/** Замовлення в застосунку: постачальник бачить його в розділі «Замовлення», СТО — статус тут */
function PlacedStatus({ placed }: { placed: PlacedOrder | null }) {
  if (!placed)
    return <p className="text-sm text-muted">Замовлення в застосунку не створено: у рядках немає деталей з каталогу. Зателефонуйте постачальнику.</p>;
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      Замовлено в PartScope {orderNumber(placed.id)} на {formatMoney(placed.totalUah)}
      <OrderStatusBadge status={placed.status} />
    </p>
  );
}

function SupplierGroup({ order, placed }: { order: SupplierOrder; placed: PlacedOrder[] }) {
  return (
    <section className="space-y-2 rounded-xl bg-white p-4 ring-1 ring-line">
      <SupplierHeader order={order} />
      {order.supplier?.inApp && <PlacedStatus placed={placedOrderFor(order.supplier.id, placed)} />}
      <ul className="divide-y divide-line text-sm">
        {order.lines.map((line) => (
          <li key={line.lineId} className="flex justify-between gap-3 py-2">
            <span className="min-w-0 break-words">{line.name}</span>
            <span className="shrink-0 tabular-nums text-muted">
              {line.qty} × {formatMoney(line.unitPriceUah)}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex justify-between border-t border-line pt-2 text-sm font-semibold">
        <span>Разом за кошторисом</span>
        <span className="tabular-nums">{formatMoney(order.totalUah)}</span>
      </div>
    </section>
  );
}

/**
 * «Замовити в постачальників»: постачальникам PartScope замовлення створено в застосунку (видно статус),
 * іншим — список деталей із телефонами, щоб замовити самостійно
 */
export function OrderModal({ orders, onClose }: { orders: EstimateOrders | null; onClose: () => void }) {
  const hasInApp = orders?.suppliers.some((g) => g.supplier?.inApp) ?? false;
  return (
    <Modal
      open={orders !== null}
      onClose={onClose}
      title="Замовлення деталей"
      wide
      footer={
        <Button variant="outline" onClick={onClose} className={`max-sm:w-full ${TOUCH}`}>
          Готово
        </Button>
      }
    >
      <div className="space-y-4">
        <Note>
          Кошторис перейшов на етап «● Замовлення деталей».
          {hasInApp
            ? ' Постачальникам PartScope замовлення надіслано в застосунку — статус оновлюється тут і в записі. Іншим зателефонуйте.'
            : ' Нижче — деталі за постачальниками з закупівельними цінами: зателефонуйте їм.'}
        </Note>
        {orders?.suppliers.length === 0 && <p className="text-sm text-muted">У кошторисі ще немає деталей.</p>}
        {orders?.suppliers.map((order) => (
          <SupplierGroup key={order.supplier?.id ?? 'none'} order={order} placed={orders.placed} />
        ))}
      </div>
    </Modal>
  );
}
