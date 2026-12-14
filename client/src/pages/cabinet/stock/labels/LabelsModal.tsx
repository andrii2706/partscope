/**
 * Друк власних етикеток: QR чи Code 128 з внутрішнім кодом позиції, на аркуші A4 або термопринтері 58 × 40 мм.
 * Друкуємо через браузер: окремий шар у <body>, решту сторінки ховає @media print.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { PrintIcon } from '../../../../components/icons';
import { Button, ErrorNote, Modal, Tabs } from '../../../../components/ui';
import { formatPrice, partTitle } from '../../../../lib/format';
import {
  expandLabels,
  LABEL_LAYOUTS,
  MAX_LABELS,
  pageRule,
  type LabelCopies,
  type LabelLayout,
  type LabelLayoutId,
  type LabelSymbology,
} from '../../../../lib/scan/labelSheet';
import type { StockItem } from '../../../../types';
import { TOUCH } from '../stockLabels';
import { labelSymbols } from './labelSymbols';

const PRINT_ROOT = 'label-print-root';

function printCss(layout: LabelLayout): string {
  return `${pageRule(layout)}
@media screen { .${PRINT_ROOT} { display: none; } }
@media print {
  body > *:not(.${PRINT_ROOT}) { display: none !important; }
  .${PRINT_ROOT} { display: block; }
}`;
}

function Label({ item, svg, layout, symbology }: { item: StockItem; svg: string; layout: LabelLayout; symbology: LabelSymbology }) {
  const isQr = symbology === 'qr';
  return (
    <div
      className={`flex overflow-hidden bg-white p-[2mm] text-black ${isQr ? 'flex-row items-center gap-[2mm]' : 'flex-col'} ${layout.columns === 1 ? 'break-after-page' : ''}`}
      style={{ width: `${layout.widthMm}mm`, height: `${layout.heightMm}mm` }}
    >
      {/* SVG згенерований бібліотекою з нашого цифрового коду — безпечно вставляти як розмітку */}
      <div
        className={`label-symbol shrink-0 ${isQr ? 'aspect-square h-full' : 'order-last mt-auto h-[11mm] w-full'}`}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <div className="min-w-0 flex-1 text-[8pt] leading-tight">
        <div className="truncate font-bold">
          {item.brand} {item.number}
        </div>
        <div className="line-clamp-2">{partTitle(item)}</div>
        <div className="mt-[1mm] font-bold">{formatPrice(item.priceUah)}</div>
        {item.location && <div className="truncate">{item.location}</div>}
        <div className="font-mono text-[7pt]">{item.code}</div>
      </div>
    </div>
  );
}

function PrintSheet({
  labels,
  svgs,
  layout,
  symbology,
}: {
  labels: StockItem[];
  svgs: Map<string, string>;
  layout: LabelLayout;
  symbology: LabelSymbology;
}) {
  return createPortal(
    <div className={PRINT_ROOT}>
      <style>{printCss(layout)}</style>
      <div className="grid" style={{ gridTemplateColumns: `repeat(${layout.columns}, ${layout.widthMm}mm)` }}>
        {labels.map((item, i) => (
          <Label key={`${item.id}-${i}`} item={item} svg={svgs.get(item.code) ?? ''} layout={layout} symbology={symbology} />
        ))}
      </div>
    </div>,
    document.body,
  );
}

function ItemChecklist({ items, selected, onToggle }: { items: StockItem[]; selected: Set<number>; onToggle: (id: number) => void }) {
  return (
    <ul className="max-h-64 divide-y divide-line overflow-y-auto rounded-xl ring-1 ring-line">
      {items.map((item) => (
        <li key={item.id}>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2 text-sm hover:bg-stone-50">
            <input type="checkbox" className="size-5 accent-accent" checked={selected.has(item.id)} onChange={() => onToggle(item.id)} />
            <span className="min-w-0 flex-1">
              <span className="font-medium">{item.brand}</span> <span className="num">{item.number}</span>
              <span className="block truncate text-xs text-muted">{partTitle(item)}</span>
            </span>
            <span className="shrink-0 text-xs tabular-nums text-muted">{item.qtyOnHand} шт</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

/** SVG першої етикетки для попереднього перегляду */
function usePreviewSymbol(code: string | null, symbology: LabelSymbology): string | null {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    if (!code) return;
    let live = true;
    labelSymbols([code], symbology)
      .then((svgs) => live && setSvg(svgs.get(code) ?? null))
      .catch(() => live && setSvg(null));
    return () => {
      live = false;
    };
  }, [code, symbology]);
  return code ? svg : null;
}

interface PrintJob {
  labels: StockItem[];
  svgs: Map<string, string>;
}

export default function LabelsModal({ items, onClose }: { items: StockItem[]; onClose: () => void }) {
  const [selected, setSelected] = useState(() => new Set(items.map((i) => i.id)));
  const [symbology, setSymbology] = useState<LabelSymbology>('qr');
  const [layoutId, setLayoutId] = useState<LabelLayoutId>('a4');
  const [copies, setCopies] = useState<LabelCopies>('one');
  const [job, setJob] = useState<PrintJob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const layout = LABEL_LAYOUTS[layoutId];
  const labels = expandLabels(
    items.filter((i) => selected.has(i.id)),
    copies,
  );

  const preview = usePreviewSymbol(labels[0]?.code ?? null, symbology);

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const print = async () => {
    setBusy(true);
    setError(null);
    try {
      setJob({
        labels,
        svgs: await labelSymbols(
          labels.map((l) => l.code),
          symbology,
        ),
      });
    } catch {
      setError('Не вдалося підготувати етикетки');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!job) return;
    const done = () => setJob(null);
    window.addEventListener('afterprint', done, { once: true });
    const frame = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('afterprint', done);
    };
  }, [job]);

  return (
    <Modal
      open
      onClose={onClose}
      title="Етикетки"
      wide
      footer={
        <>
          <Button variant="ghost" className={TOUCH} onClick={onClose}>
            Закрити
          </Button>
          <Button variant="primary" icon={<PrintIcon />} className={TOUCH} loading={busy} disabled={!labels.length} onClick={print}>
            Друкувати {labels.length} шт
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-muted">
          На етикетці — внутрішній код позиції. Сканування на сторінці «Сканування» знайде товар за ним, навіть без заводського штрихкоду.
        </p>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <div className="space-y-1.5">
            <div className="text-sm font-medium">Код</div>
            <Tabs
              value={symbology}
              onChange={setSymbology}
              items={[
                ['qr', 'QR'],
                ['code128', 'Code 128'],
              ]}
            />
          </div>
          <div className="space-y-1.5">
            <div className="text-sm font-medium">Папір</div>
            <Tabs value={layoutId} onChange={setLayoutId} items={Object.values(LABEL_LAYOUTS).map((l) => [l.id, l.title])} />
          </div>
          <div className="space-y-1.5">
            <div className="text-sm font-medium">Скільки</div>
            <Tabs
              value={copies}
              onChange={setCopies}
              items={[
                ['one', 'По одній'],
                ['perUnit', 'На кожну штуку'],
              ]}
            />
          </div>
        </div>
        {labels[0] && preview && (
          <div className="space-y-1.5">
            <div className="text-sm font-medium">Вигляд етикетки</div>
            <div className="inline-block rounded-sm ring-1 ring-line">
              <Label item={labels[0]} svg={preview} layout={layout} symbology={symbology} />
            </div>
          </div>
        )}
        {items.length > 1 && <ItemChecklist items={items} selected={selected} onToggle={toggle} />}
        {labels.length >= MAX_LABELS && <p className="text-sm text-warn">За раз друкуємо не більше {MAX_LABELS} етикеток.</p>}
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
      {job && <PrintSheet labels={job.labels} svgs={job.svgs} layout={layout} symbology={symbology} />}
    </Modal>
  );
}
