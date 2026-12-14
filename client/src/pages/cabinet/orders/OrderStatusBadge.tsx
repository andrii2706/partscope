import { Badge } from '../../../components/ui';
import { ORDER_STATUS_VIEW } from '../../../lib/orders';
import type { SupplierOrderStatus } from '../../../types';

export function OrderStatusBadge({ status }: { status: SupplierOrderStatus }) {
  const view = ORDER_STATUS_VIEW[status];
  return (
    <Badge tone={view.tone}>
      <span aria-hidden>{view.sign}</span> {view.label}
    </Badge>
  );
}
