import { useEffect, useState } from 'react';
import { TrashIcon } from '../../../components/icons';
import { IconButton, Input } from '../../../components/ui';
import { formatMoney, parseAmountInput } from '../../../lib/estimates';
import type { EstimateLine, EstimateLineInput, EstimateTotals } from '../../../types';

export interface LineActions {
  editable: boolean;
  onSave: (line: EstimateLine, input: EstimateLineInput) => void;
  onRemove: (line: EstimateLine) => void;
}

const amountText = (n: number) => String(n).replace('.', ',');

const lineInput = (line: EstimateLine, qty: number, unitPriceUah: number): EstimateLineInput => ({
  kind: line.kind,
  articleId: line.articleId,
  supplierId: line.supplierId,
  name: line.name,
  qty,
  unitPriceUah,
});

/** Поле суми: зберігаємо, коли користувач вийшов із поля, і лише якщо значення змінилося */
function AmountField({
  value,
  label,
  min,
  onCommit,
  disabled,
}: {
  value: number;
  label: string;
  min: number;
  onCommit: (v: number) => void;
  disabled: boolean;
}) {
  const [text, setText] = useState(amountText(value));
  useEffect(() => setText(amountText(value)), [value]);
  const commit = () => {
    const parsed = parseAmountInput(text);
    if (parsed === null || parsed < min) return setText(amountText(value));
    if (parsed !== value) onCommit(parsed);
  };
  return (
    <Input
      aria-label={label}
      title={label}
      inputMode="decimal"
      value={text}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      className="w-24 text-right tabular-nums max-sm:h-11"
    />
  );
}

/** Мінімальна кількість: деталь — від 0,01 (сервер приймає лише більше нуля) */
const MIN_QTY = 0.01;

function LineRow({ line, actions }: { line: EstimateLine; actions: LineActions }) {
  const isPart = line.kind === 'part';
  const source = isPart ? (line.supplierName ?? 'постачальника не обрано') : null;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
      <span className="min-w-0 flex-1 basis-56">
        <span className="block font-medium break-words">{line.name}</span>
        {source && <span className="block text-xs text-muted">{source}</span>}
      </span>
      <span className="flex items-center gap-2">
        <AmountField
          value={line.qty}
          min={MIN_QTY}
          label={isPart ? 'Кількість' : 'Нормогодини'}
          disabled={!actions.editable}
          onCommit={(qty) => actions.onSave(line, lineInput(line, qty, line.unitPriceUah))}
        />
        <span className="text-muted">×</span>
        <AmountField
          value={line.unitPriceUah}
          min={0}
          label={isPart ? 'Закупівельна ціна, ₴' : 'Ціна нормогодини, ₴'}
          disabled={!actions.editable}
          onCommit={(price) => actions.onSave(line, lineInput(line, line.qty, price))}
        />
      </span>
      <span className="w-28 text-right">
        <span className="block font-medium tabular-nums">{formatMoney(line.totalUah)}</span>
        {isPart && line.clientUnitPriceUah !== line.unitPriceUah && (
          <span className="block text-xs text-muted tabular-nums">клієнту {formatMoney(line.clientUnitPriceUah)}/шт</span>
        )}
      </span>
      {actions.editable && (
        <IconButton label="Прибрати рядок" tone="danger" className="max-sm:size-11" onClick={() => actions.onRemove(line)}>
          <TrashIcon className="size-4" />
        </IconButton>
      )}
    </li>
  );
}

export function LineGroup({ title, lines, empty, actions }: { title: string; lines: EstimateLine[]; empty: string; actions: LineActions }) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {lines.length === 0 ? (
        <p className="rounded-xl bg-white px-4 py-3 text-sm text-muted ring-1 ring-line">{empty}</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
          {lines.map((line) => (
            <LineRow key={line.id} line={line} actions={actions} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function TotalsCard({ totals, markupPct }: { totals: EstimateTotals; markupPct: number }) {
  const rows: Array<[string, number]> = [
    ['Деталі за закупівлею', totals.partsCostUah],
    [`Націнка ${markupPct} %`, totals.markupUah],
    ['Деталі для клієнта', totals.partsUah],
    ['Роботи', totals.labourUah],
  ];
  return (
    <div className="space-y-1.5 rounded-xl bg-white p-4 text-sm ring-1 ring-line">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3 text-muted">
          <span>{label}</span>
          <span className="tabular-nums">{formatMoney(value)}</span>
        </div>
      ))}
      <div className="flex justify-between gap-3 border-t border-line pt-2 text-base font-semibold">
        <span>Разом для клієнта</span>
        <span className="tabular-nums">{formatMoney(totals.totalUah)}</span>
      </div>
    </div>
  );
}
