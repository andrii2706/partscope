import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../../api';
import { BoxIcon, ScanIcon, SearchIcon } from '../../../components/icons';
import { Card, Input, TOUCH } from '../../../components/ui';
import { formatPrice, partTitle } from '../../../lib/format';
import { signalScan } from '../../../lib/scan/feedback';
import { latinFromKeyboardLayout } from '../../../lib/scan/keyboardLayout';
import { useScannerInput } from '../../../lib/scan/useScannerInput';
import { useToast } from '../../../lib/toast';
import type { OrderDetail, StockItem } from '../../../types';

const SEARCH_DEBOUNCE_MS = 250;
const MIN_QUERY = 2;
const MAX_RESULTS = 8;

const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches;

function useStockSearch(q: string): StockItem[] {
  const [items, setItems] = useState<StockItem[]>([]);
  useEffect(() => {
    if (q.trim().length < MIN_QUERY) {
      setItems([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      api.station.stock
        .list({ q: q.trim() })
        .then((rows) => !cancelled && setItems(rows.slice(0, MAX_RESULTS)))
        .catch(() => {});
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q]);
  return items;
}

/** Скан у замовлення: кожен Enter (сканер-«клавіатура» чи вручну) — +1 шт позиції. Склад не змінюється до підтвердження */
function ScanInput({ orderId, onChanged }: { orderId: number; onChanged: (detail: OrderDetail) => void }) {
  const [code, setCode] = useState('');
  const queue = useRef(Promise.resolve());
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();

  useEffect(() => {
    if (!isTouchDevice()) input.current?.focus();
  }, []);

  const scan = (raw: string) => {
    const typed = latinFromKeyboardLayout(raw.trim());
    if (!typed) return;
    // Скани по черзі: швидкий сканер не обганяє відповіді сервера
    queue.current = queue.current.then(async () => {
      try {
        const result = await api.station.orders.scanLine(orderId, typed);
        if (!result.found) {
          signalScan('fail');
          toast(`Код ${result.code} не знайдено на складі`, 'error');
          return;
        }
        signalScan('ok');
        onChanged(result.detail);
        toast(`+1 шт · ${result.item.brand} ${result.item.number}`);
      } catch (e) {
        signalScan('fail');
        toast((e as ApiError).message, 'error');
      }
    });
  };

  useScannerInput(scan);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    scan(code);
    setCode('');
  };

  return (
    <form onSubmit={submit} className="relative">
      <ScanIcon className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted" />
      <Input
        ref={input}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="Скануйте штрихкод чи етикетку або введіть код і Enter"
        aria-label="Код товару"
        autoComplete="off"
        className="h-12 pl-10 text-base"
      />
    </form>
  );
}

function StockSearch({ onPick }: { onPick: (item: StockItem) => void }) {
  const [q, setQ] = useState('');
  const items = useStockSearch(q);
  return (
    <div className="space-y-2">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Або знайдіть на складі: номер, бренд, назва"
          className={`pl-9 ${TOUCH}`}
        />
      </div>
      {items.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(item);
                  setQ('');
                }}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-accent-soft"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {item.brand} {item.number}
                  </span>
                  <span className="block truncate text-xs text-muted">{partTitle(item)}</span>
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  <span className="block">{formatPrice(item.priceUah)}</span>
                  <span className={`block text-xs ${item.available > 0 ? 'text-muted' : 'text-warn'}`}>
                    {item.available > 0 ? `доступно ${item.available} шт` : '○ немає'}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Додати товари в нове замовлення: сканування або пошук по складу */
export function OrderLineAdder({ orderId, onChanged }: { orderId: number; onChanged: (detail: OrderDetail) => void }) {
  const toast = useToast();
  const add = async (item: StockItem) => {
    try {
      onChanged(await api.station.orders.addLine(orderId, { stockItemId: item.id, qty: 1 }));
    } catch (e) {
      toast((e as ApiError).message, 'error');
    }
  };
  return (
    <Card className="space-y-3 p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <BoxIcon className="size-4 text-muted" />
        Додати товари
      </h3>
      <ScanInput orderId={orderId} onChanged={onChanged} />
      <StockSearch onPick={(item) => void add(item)} />
    </Card>
  );
}
