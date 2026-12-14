/** Видаткова накладна до замовлення: документ для друку (не фіскальний чек) */
import type { OrderDetail } from './orderQueries.js';
import { OrderRuleError } from './rules.js';

export interface NoteParty {
  name: string;
  phone: string | null;
  city: string | null;
}

export interface NoteSupplier extends NoteParty {
  address: string | null;
}

export interface DeliveryNote {
  number: number;
  issuedAt: Date;
  supplier: NoteSupplier;
  buyer: NoteParty;
  lines: Array<{
    n: number;
    brand: string | null;
    number: string | null;
    name: string;
    unit: string;
    qty: number;
    priceUah: number;
    totalUah: number;
  }>;
  totalQty: number;
  totalUah: number;
  comment: string | null;
}

const UNIT = 'шт';
const RETAIL_BUYER: NoteParty = { name: 'Роздрібний покупець', phone: null, city: null };

function noteBuyer({ client, buyerStation }: OrderDetail): NoteParty {
  const party = client ?? buyerStation;
  return party ? { name: party.name, phone: party.phone, city: party.city } : RETAIL_BUYER;
}

/** Видане замовлення — датою видачі; ще не видане (накладна до збирання) — сьогоднішньою */
const issueDate = ({ order }: OrderDetail, now: Date) => (order.status === 'handed_over' ? order.updatedAt : now);

export function deliveryNote({ detail, supplier, now }: { detail: OrderDetail; supplier: NoteSupplier; now: Date }): DeliveryNote {
  if (detail.order.status === 'cancelled') throw new OrderRuleError('Скасоване замовлення не друкуємо');
  if (!detail.lines.length) throw new OrderRuleError('У замовленні немає товарів');
  return {
    number: detail.order.id,
    issuedAt: issueDate(detail, now),
    supplier,
    buyer: noteBuyer(detail),
    lines: detail.lines.map((line, i) => ({
      n: i + 1,
      brand: line.brand,
      number: line.number,
      name: line.name,
      unit: UNIT,
      qty: line.qty,
      priceUah: line.priceUah,
      totalUah: line.totalUah,
    })),
    totalQty: detail.lines.reduce((sum, line) => sum + line.qty, 0),
    totalUah: detail.totalUah,
    comment: detail.order.comment,
  };
}
