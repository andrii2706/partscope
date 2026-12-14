import { useState } from 'react';
import { api, ApiError } from '../../../api';
import { TrashIcon } from '../../../components/icons';
import { IconButton, Input } from '../../../components/ui';
import { formatMoney, parseAmountInput } from '../../../lib/estimates';
import { parseQtyInput } from '../../../lib/orders';
import { useToast } from '../../../lib/toast';
import type { OrderDetail, OrderLine } from '../../../types';

const lineTitle = (line: OrderLine) => (line.brand && line.number ? `${line.brand} ${line.number}` : line.name);

/** Скільки є на складі зараз — щоб до підтвердження було видно, чи вистачить */
function StockNote({ line, editable }: { line: OrderLine; editable: boolean }) {
  if (line.available === null) return <span className="text-warn">○ Немає на складі — видаліть рядок</span>;
  const short = editable && line.available < line.qty;
  return (
    <span className={short ? 'text-warn' : undefined}>
      {short ? '● ' : ''}доступно {line.available} шт{line.location ? ` · ${line.location}` : ''}
    </span>
  );
}

/** Поле, що зберігається при виході з нього (Enter теж) */
function BlurField({
  initial,
  parse,
  label,
  onSave,
  className,
}: {
  initial: number;
  parse: (text: string) => number | null;
  label: string;
  onSave: (value: number) => Promise<void>;
  className: string;
}) {
  const [text, setText] = useState(String(initial));
  const save = async () => {
    const value = parse(text);
    if (value === null || value === initial) return setText(String(initial));
    await onSave(value);
  };
  return (
    <Input
      aria-label={label}
      inputMode="decimal"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => void save()}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className={`max-sm:h-11 text-right tabular-nums ${className}`}
    />
  );
}

function EditableLine({ orderId, line, onChanged }: { orderId: number; line: OrderLine; onChanged: (detail: OrderDetail) => void }) {
  const toast = useToast();
  const run = async (action: () => Promise<OrderDetail>) => {
    try {
      onChanged(await action());
    } catch (e) {
      toast((e as ApiError).message, 'error');
    }
  };
  const save = (values: { qty: number; priceUah: number }) => run(() => api.station.orders.updateLine(orderId, line.id, values));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <BlurField
        key={`q${line.qty}`}
        label="Кількість, шт"
        initial={line.qty}
        parse={parseQtyInput}
        onSave={(qty) => save({ qty, priceUah: line.priceUah })}
        className="w-16"
      />
      <span className="text-muted">×</span>
      <BlurField
        key={`p${line.priceUah}`}
        label="Ціна, ₴"
        initial={line.priceUah}
        parse={parseAmountInput}
        onSave={(priceUah) => save({ qty: line.qty, priceUah })}
        className="w-28"
      />
      <IconButton
        label="Видалити рядок"
        tone="danger"
        className="max-sm:size-11"
        onClick={() => void run(() => api.station.orders.removeLine(orderId, line.id))}
      >
        <TrashIcon className="size-4" />
      </IconButton>
    </div>
  );
}

export function OrderLines({ detail, onChanged }: { detail: OrderDetail; onChanged: (detail: OrderDetail) => void }) {
  const { order, lines, editable } = detail;
  if (!lines.length) return <p className="rounded-xl bg-white p-4 text-sm text-muted ring-1 ring-line">У замовленні ще немає товарів.</p>;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
      {lines.map((line) => (
        <li key={line.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 text-sm">
          <span className="min-w-0 flex-1">
            <span className="block font-medium break-words">{lineTitle(line)}</span>
            <span className="block text-xs text-muted break-words">{line.name}</span>
            <span className="block text-xs">
              <StockNote line={line} editable={editable} />
            </span>
          </span>
          {editable ? (
            <EditableLine orderId={order.id} line={line} onChanged={onChanged} />
          ) : (
            <span className="tabular-nums text-muted">
              {line.qty} × {formatMoney(line.priceUah)}
            </span>
          )}
          <span className="w-24 text-right font-semibold tabular-nums">{formatMoney(line.totalUah)}</span>
        </li>
      ))}
    </ul>
  );
}
