import { lazy, Suspense, useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../../api';
import { PlusIcon, PrintIcon, TrashIcon } from '../../../components/icons';
import { Button, ErrorNote, Field, IconButton, Input, Modal, Select, Spinner } from '../../../components/ui';
import { formatPrice, partTitle, signedQty } from '../../../lib/format';
import { useToast } from '../../../lib/toast';
import type { StockBarcode, StockItem, StockMovement, StockMovementKind } from '../../../types';
import { MOVEMENT_KINDS, MOVEMENT_LABEL, numberOrNull, StockStateBadge, TOUCH } from './stockLabels';

const LabelsModal = lazy(() => import('./labels/LabelsModal'));

const when = (iso: string) =>
  new Date(iso).toLocaleString('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' });

function LevelTiles({ item }: { item: StockItem }) {
  const tiles: Array<[string, string]> = [
    ['На складі', `${item.qtyOnHand} шт`],
    ['Резерв', `${item.qtyReserved} шт`],
    ['Доступно', `${item.available} шт`],
    ['Мінімум', item.minQty ? `${item.minQty} шт` : '—'],
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {tiles.map(([label, value]) => (
        <div key={label} className="rounded-xl bg-white p-3 ring-1 ring-line">
          <div className="text-xs text-muted">{label}</div>
          <div className="font-semibold tabular-nums">{value}</div>
        </div>
      ))}
    </div>
  );
}

function MovementForm({ item, onDone }: { item: StockItem; onDone: (item: StockItem) => void }) {
  const [kind, setKind] = useState<StockMovementKind>('sale');
  const [qty, setQty] = useState('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const isCount = kind === 'count';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.station.stock.move(item.id, { kind, qty: numberOrNull(qty) ?? 0, comment: comment.trim() || null });
      setQty('');
      setComment('');
      toast(`${MOVEMENT_LABEL[kind]}: ${signedQty(r.movement.qty)} шт`);
      onDone(r.item);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Що сталося">
          <Select value={kind} onChange={(e) => setKind(e.target.value as StockMovementKind)} className={TOUCH}>
            {MOVEMENT_KINDS.map((k) => (
              <option key={k} value={k}>
                {MOVEMENT_LABEL[k]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={isCount ? 'Фактична кількість, шт' : 'Кількість, шт'} hint={isCount ? `За обліком: ${item.qtyOnHand} шт` : undefined}>
          <Input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="numeric" required className={TOUCH} />
        </Field>
      </div>
      <Field label="Коментар">
        <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Напр. накладна № 15 або клієнт" className={TOUCH} />
      </Field>
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="flex justify-end">
        <Button variant="primary" loading={busy} className={TOUCH}>
          Провести
        </Button>
      </div>
    </form>
  );
}

function ItemFieldsForm({ item, onSaved }: { item: StockItem; onSaved: (item: StockItem) => void }) {
  const [price, setPrice] = useState(String(item.priceUah));
  const [cost, setCost] = useState(item.costUah === null ? '' : String(item.costUah));
  const [min, setMin] = useState(String(item.minQty));
  const [location, setLocation] = useState(item.location ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const saved = await api.station.stock.update(item.id, {
        priceUah: numberOrNull(price) ?? 0,
        costUah: numberOrNull(cost),
        minQty: numberOrNull(min) ?? 0,
        location: location.trim() || null,
      });
      toast('Збережено');
      onSaved(saved);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Ціна, ₴">
          <Input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" required className={TOUCH} />
        </Field>
        <Field label="Собівартість, ₴">
          <Input value={cost} onChange={(e) => setCost(e.target.value)} inputMode="decimal" className={TOUCH} />
        </Field>
        <Field label="Мінімум, шт">
          <Input value={min} onChange={(e) => setMin(e.target.value)} inputMode="numeric" className={TOUCH} />
        </Field>
        <Field label="Місце">
          <Input value={location} onChange={(e) => setLocation(e.target.value)} className={TOUCH} />
        </Field>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="flex justify-end">
        <Button variant="outline" loading={busy} className={TOUCH}>
          Зберегти
        </Button>
      </div>
    </form>
  );
}

function Barcodes({ itemId, barcodes, onChange }: { itemId: number; barcodes: StockBarcode[]; onChange: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.station.stock.addBarcode(itemId, code.trim());
      setCode('');
      onChange();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      {barcodes.length === 0 ? (
        <p className="text-sm text-muted">Штрихкодів ще немає — додайте, щоб знаходити товар сканером.</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
          {barcodes.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-1.5 text-sm">
              <span>
                <span className="num font-medium">{b.code}</span> <span className="text-xs uppercase text-muted">{b.symbology}</span>
              </span>
              <IconButton
                label="Прибрати штрихкод"
                tone="danger"
                className="max-sm:size-11"
                onClick={async () => {
                  await api.station.stock.removeBarcode(itemId, b.id);
                  onChange();
                }}
              >
                <TrashIcon className="size-4" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex gap-2">
        <Input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Штрихкод"
          className={`num ${TOUCH}`}
          aria-label="Новий штрихкод"
          required
        />
        <Button variant="outline" icon={<PlusIcon />} loading={busy} className={TOUCH}>
          Додати
        </Button>
      </form>
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}

function Journal({ movements }: { movements: StockMovement[] | null }) {
  if (!movements) return <Spinner />;
  if (movements.length === 0) return <p className="text-sm text-muted">Руху ще не було.</p>;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
      {movements.map((m) => (
        <li key={m.id} className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm">
          <span className="min-w-0">
            <span className="font-medium">{MOVEMENT_LABEL[m.kind]}</span>
            <span className="block text-xs text-muted">
              {when(m.createdAt)}
              {m.userName && ` · ${m.userName}`}
            </span>
            {m.comment && <span className="block text-xs text-muted">{m.comment}</span>}
          </span>
          <span className="shrink-0 text-right tabular-nums">
            <span className={`font-semibold ${m.qty < 0 ? 'text-red-600' : m.qty > 0 ? 'text-ok' : ''}`}>{signedQty(m.qty)}</span>
            <span className="block text-xs text-muted">залишок {m.qtyAfter}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function StockItemDrawer({ id, onClose, onChanged }: { id: number | null; onClose: () => void; onChanged: () => void }) {
  const [item, setItem] = useState<StockItem | null>(null);
  const [barcodes, setBarcodes] = useState<StockBarcode[]>([]);
  const [movements, setMovements] = useState<StockMovement[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [labelling, setLabelling] = useState(false);
  const toast = useToast();

  const load = useCallback(async (itemId: number) => {
    try {
      const [detail, journal] = await Promise.all([api.station.stock.item(itemId), api.station.stock.movements(itemId)]);
      setItem(detail.item);
      setBarcodes(detail.barcodes);
      setMovements(journal);
    } catch (err) {
      setError((err as ApiError).message);
    }
  }, []);

  useEffect(() => {
    setItem(null);
    setMovements(null);
    setError(null);
    if (id) void load(id);
  }, [id, load]);

  const refresh = (changed?: StockItem) => {
    if (changed) setItem(changed);
    if (id) void load(id);
    onChanged();
  };

  const remove = async () => {
    if (!item || !confirm(`Прибрати ${item.brand} ${item.number} зі складу разом з журналом руху?`)) return;
    await api.station.stock.remove(item.id);
    toast('Позицію прибрано зі складу');
    onChanged();
    onClose();
  };

  return (
    <Modal open={id !== null} onClose={onClose} side title={item ? <span className="num">{`${item.brand} ${item.number}`}</span> : 'Позиція складу'}>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!item && !error && <Spinner />}
      {item && (
        <div className="space-y-7">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-semibold">{partTitle(item)}</h3>
              <StockStateBadge state={item.state} />
            </div>
            <p className="text-sm text-muted">
              {formatPrice(item.priceUah)}
              {item.location && ` · ${item.location}`}
            </p>
          </div>
          <LevelTiles item={item} />
          <section>
            <h4 className="mb-2 text-sm font-semibold">Рух товару</h4>
            <MovementForm key={item.id} item={item} onDone={refresh} />
          </section>
          <section>
            <h4 className="mb-2 text-sm font-semibold">Ціна й місце</h4>
            <ItemFieldsForm key={`${item.id}-${item.updatedAt}`} item={item} onSaved={refresh} />
          </section>
          <section>
            <h4 className="mb-2 text-sm font-semibold">Штрихкоди</h4>
            <Barcodes itemId={item.id} barcodes={barcodes} onChange={() => refresh()} />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-100/80 px-3 py-2 text-sm">
              <span>
                Код для етикетки: <span className="num font-medium">{item.code}</span>
              </span>
              <Button variant="outline" size="sm" icon={<PrintIcon />} className={TOUCH} onClick={() => setLabelling(true)}>
                Етикетка
              </Button>
            </div>
            {labelling && (
              <Suspense fallback={null}>
                <LabelsModal items={[item]} onClose={() => setLabelling(false)} />
              </Suspense>
            )}
          </section>
          <section>
            <h4 className="mb-2 text-sm font-semibold">Журнал</h4>
            <Journal movements={movements} />
          </section>
          <Button variant="danger" icon={<TrashIcon />} className={TOUCH} onClick={remove}>
            Прибрати зі складу
          </Button>
        </div>
      )}
    </Modal>
  );
}
