import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../../api';
import { BoxIcon, PlusIcon, PrintIcon, SearchIcon } from '../../../components/icons';
import { Button, Card, Chip, EmptyState, ErrorNote, Input, Note, Spinner } from '../../../components/ui';
import { formatPrice, partTitle } from '../../../lib/format';
import { useToast } from '../../../lib/toast';
import type { StockFilter, StockItem } from '../../../types';
import { AddStockItemModal } from './AddStockItemModal';
import { StockImportModal } from './StockImportModal';
import { StockItemDrawer } from './StockItemDrawer';
import { FILTERS, StockStateBadge, TOUCH } from './stockLabels';

/** Генератори QR і Code 128 вантажимо лише для друку етикеток */
const LabelsModal = lazy(() => import('./labels/LabelsModal'));

const SEARCH_DEBOUNCE_MS = 250;
const STATE_PARAM = 'state';
const FILTER_VALUES = new Set<string>(FILTERS.flatMap((f) => (f.value ? [f.value] : [])));

function saveFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function QtyCell({ item }: { item: StockItem }) {
  return (
    <span className="tabular-nums">
      <span className="font-semibold">{item.available} шт</span>
      {item.qtyReserved > 0 && <span className="block text-xs text-muted">резерв {item.qtyReserved}</span>}
    </span>
  );
}

function StockTable({ items, onOpen }: { items: StockItem[]; onOpen: (id: number) => void }) {
  return (
    <Card className="hidden overflow-hidden md:block">
      <table className="w-full text-sm">
        <thead className="bg-stone-50 text-left text-xs text-muted">
          <tr>
            <th className="px-4 py-2 font-medium">Деталь</th>
            <th className="px-4 py-2 font-medium">Місце</th>
            <th className="px-4 py-2 font-medium">Доступно</th>
            <th className="px-4 py-2 font-medium">Мін.</th>
            <th className="px-4 py-2 text-right font-medium">Ціна</th>
            <th className="px-4 py-2 font-medium">Стан</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {items.map((item) => (
            <tr key={item.id} onClick={() => onOpen(item.id)} className="cursor-pointer transition-colors hover:bg-stone-50">
              <td className="px-4 py-2.5">
                <button type="button" className="text-left" onClick={() => onOpen(item.id)}>
                  <span className="font-medium">{item.brand}</span> <span className="num">{item.number}</span>
                  <span className="block text-xs text-muted">{partTitle(item)}</span>
                </button>
              </td>
              <td className="px-4 py-2.5 text-muted">{item.location ?? '—'}</td>
              <td className="px-4 py-2.5">
                <QtyCell item={item} />
              </td>
              <td className="px-4 py-2.5 tabular-nums text-muted">{item.minQty || '—'}</td>
              <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatPrice(item.priceUah)}</td>
              <td className="px-4 py-2.5">
                <StockStateBadge state={item.state} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function StockCards({ items, onOpen }: { items: StockItem[]; onOpen: (id: number) => void }) {
  return (
    <ul className="space-y-2 md:hidden">
      {items.map((item) => (
        <li key={item.id}>
          <button type="button" onClick={() => onOpen(item.id)} className="w-full rounded-xl bg-white p-3 text-left ring-1 ring-line">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0">
                <span className="font-medium">{item.brand}</span> <span className="num">{item.number}</span>
                <span className="block truncate text-xs text-muted">{partTitle(item)}</span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{formatPrice(item.priceUah)}</span>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 text-sm">
              <StockStateBadge state={item.state} />
              <span className="text-muted">
                {item.available} шт{item.location && ` · ${item.location}`}
              </span>
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function StockPage() {
  const [params, setParams] = useSearchParams();
  const rawFilter = params.get(STATE_PARAM);
  const filter = rawFilter && FILTER_VALUES.has(rawFilter) ? (rawFilter as StockFilter) : null;
  const [q, setQ] = useState('');
  const [items, setItems] = useState<StockItem[] | null>(null);
  const [attentionCount, setAttentionCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [labelling, setLabelling] = useState(false);
  const toast = useToast();

  const load = useCallback(() => {
    api.station.stock
      .list({ q: q || undefined, state: filter ?? undefined })
      .then(setItems)
      .catch((e: ApiError) => setError(e.message));
    api.station.stock
      .low()
      .then((low) => setAttentionCount(low.length))
      .catch(() => {});
  }, [q, filter]);

  useEffect(() => {
    const timer = setTimeout(load, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [load]);

  const setFilter = (value: StockFilter | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(STATE_PARAM, value);
    else next.delete(STATE_PARAM);
    setParams(next, { replace: true });
  };

  const exportAs = async (format: 'csv' | 'xlsx') => {
    setExporting(true);
    try {
      const { blob, fileName } = await api.station.stock.exportFile(format);
      saveFile(blob, fileName);
    } catch (e) {
      toast((e as ApiError).message, 'error');
    } finally {
      setExporting(false);
    }
  };

  const emptyStock = items !== null && items.length === 0 && !q && !filter;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h2 className="text-lg font-semibold">Склад</h2>
          <p className="text-sm text-muted">Залишки й ціни звідси одразу видно в пошуку PartScope — СТО й покупцям.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className={TOUCH} onClick={() => setImporting(true)}>
            Імпорт з Excel
          </Button>
          <Button variant="outline" className={TOUCH} loading={exporting} onClick={() => exportAs('xlsx')}>
            Експорт
          </Button>
          <Button variant="ghost" className={TOUCH} disabled={exporting} onClick={() => exportAs('csv')}>
            CSV
          </Button>
          <Button variant="outline" icon={<PrintIcon />} className={TOUCH} disabled={!items?.length} onClick={() => setLabelling(true)}>
            Етикетки
          </Button>
          <Button variant="primary" icon={<PlusIcon />} className={TOUCH} onClick={() => setAdding(true)}>
            Додати товар
          </Button>
        </div>
      </div>

      {attentionCount > 0 && filter !== 'attention' && (
        <Note tone="warn">
          Потрібно дозамовити: {attentionCount}.{' '}
          <button type="button" className="font-medium underline" onClick={() => setFilter('attention')}>
            Показати
          </button>
        </Note>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-64">
          <SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Пошук: бренд, номер, назва, місце, штрихкод"
            className={`pl-9 ${TOUCH}`}
            aria-label="Пошук по складу"
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Фільтр стану">
          {FILTERS.map((f) => (
            <Chip key={f.label} active={filter === f.value} onClick={() => setFilter(f.value)} className="max-sm:min-h-11">
              {f.label}
            </Chip>
          ))}
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}
      {!items ? (
        <Spinner />
      ) : emptyStock ? (
        <EmptyState
          icon={<BoxIcon className="size-10" />}
          title="Склад порожній"
          action={
            <Button variant="outline" className={TOUCH} onClick={() => setImporting(true)}>
              Завантажити з Excel
            </Button>
          }
        >
          Завантажте залишки з Excel чи CSV або додайте товар вручну — і його побачать у пошуку.
        </EmptyState>
      ) : items.length === 0 ? (
        <EmptyState icon={<SearchIcon className="size-10" />} title="Нічого не знайдено" />
      ) : (
        <>
          <StockTable items={items} onOpen={setOpenId} />
          <StockCards items={items} onOpen={setOpenId} />
        </>
      )}

      <StockItemDrawer id={openId} onClose={() => setOpenId(null)} onChanged={load} />
      <AddStockItemModal
        open={adding}
        onClose={() => setAdding(false)}
        onCreated={(item) => {
          toast('Додано на склад');
          load();
          setOpenId(item.id);
        }}
        onOpenExisting={(id) => {
          setAdding(false);
          setOpenId(id);
        }}
      />
      {labelling && items && (
        <Suspense fallback={null}>
          <LabelsModal items={items} onClose={() => setLabelling(false)} />
        </Suspense>
      )}
      <StockImportModal open={importing} onClose={() => setImporting(false)} onImported={load} />
    </div>
  );
}
