import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../../api';
import { ClipboardIcon, EditIcon, LinkIcon, PhoneIcon, SearchIcon, TrashIcon } from '../../../components/icons';
import { Badge, Button, EmptyState, ErrorNote, Modal, Spinner, Tabs, TOUCH } from '../../../components/ui';
import { BOOKING_STATUS_VIEW, CLIENT_KIND_LABEL, formatPhone } from '../../../lib/clients';
import { formatMoney, STAGE_VIEW } from '../../../lib/estimates';
import { ORDER_PERIODS, orderNumber, periodOfDays, type OrderPeriod } from '../../../lib/orders';
import { useToast } from '../../../lib/toast';
import { useVehicle } from '../../../lib/vehicle';
import type { ClientBooking, ClientCar, ClientCard, ClientOrders, EstimateSummary, OrderSummary, StationKind, StationSummary } from '../../../types';
import { OrderStatusBadge } from '../orders/OrderStatusBadge';

const STATION_KIND_LABEL: Record<StationKind, string> = { sto: 'СТО', shop: 'Постачальник' };

const when = (iso: string) =>
  new Date(iso).toLocaleString('uk-UA', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Kyiv',
  });

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h4 className="mb-2 text-sm font-semibold text-ink">{title}</h4>
      {children}
    </section>
  );
}

function Facts({ items }: { items: Array<[label: string, value: ReactNode]> }) {
  return (
    <div className="grid grid-cols-2 gap-3 text-sm">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-xl bg-white p-3 ring-1 ring-line">
          <div className="text-xs text-muted">{label}</div>
          <div className="font-medium break-words">{value || '—'}</div>
        </div>
      ))}
    </div>
  );
}

function CarsSection({ cars }: { cars: ClientCar[] }) {
  const { setModificationId } = useVehicle();
  const navigate = useNavigate();
  return (
    <Section title={`Авто (${cars.length})`}>
      {cars.length === 0 ? (
        <p className="text-sm text-muted">Авто ще не додано. Додайте його в «Авто клієнтів» і оберіть цього клієнта.</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
          {cars.map((car) => (
            <li key={car.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium">{car.title}</span>
                <span className="block truncate text-xs text-muted">
                  {[car.plate, car.catalogLabel ?? 'не прив’язано до каталогу'].filter(Boolean).join(' · ')}
                </span>
              </span>
              <Button
                size="sm"
                variant="outline"
                icon={<SearchIcon />}
                className={TOUCH}
                disabled={!car.modificationId}
                title={car.modificationId ? 'Шукати деталі, сумісні з цим авто' : 'Спершу оберіть модель з каталогу в картці авто'}
                onClick={() => {
                  setModificationId(car.modificationId);
                  navigate('/cabinet/search');
                }}
              >
                Деталі
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function BookingsSection({ bookings }: { bookings: ClientBooking[] }) {
  return (
    <Section title={`Візити (${bookings.length})`}>
      {bookings.length === 0 ? (
        <p className="text-sm text-muted">Записів ще не було.</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
          {bookings.map((b) => {
            const status = BOOKING_STATUS_VIEW[b.status];
            return (
              <li key={b.id} className="px-4 py-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{when(b.startAt)}</span>
                  <Badge tone={status.tone}>
                    <span aria-hidden>{status.sign}</span> {status.label}
                  </Badge>
                </div>
                {(b.carText || b.comment) && <div className="text-muted">{[b.carText, b.comment].filter(Boolean).join(' · ')}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function EstimatesSection({ estimates }: { estimates: EstimateSummary[] }) {
  return (
    <Section title={`Кошториси (${estimates.length})`}>
      {estimates.length === 0 ? (
        <p className="text-sm text-muted">Кошторисів ще не було. Створіть його в розділі «Кошториси».</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
          {estimates.map((e) => {
            const stage = STAGE_VIEW[e.stage];
            return (
              <li key={e.id}>
                <Link to={`/cabinet/estimates/${e.id}`} className="block min-h-11 px-4 py-2.5 text-sm transition-colors hover:bg-stone-50">
                  <span className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate font-medium">{e.title}</span>
                    <span className="shrink-0 font-medium tabular-nums">{formatMoney(e.totalUah)}</span>
                  </span>
                  <span className="flex items-center justify-between gap-2 text-muted">
                    <span className="truncate">{[e.carTitle, e.carPlate].filter(Boolean).join(' · ')}</span>
                    <Badge tone={stage.tone}>
                      <span aria-hidden>{stage.sign}</span> {stage.label}
                    </Badge>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

const orderDate = (iso: string) =>
  new Date(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Kyiv' });

function OrderHistory({ items }: { items: OrderSummary[] }) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
      {items.map((order) => (
        <li key={order.id}>
          <Link
            to={`/cabinet/orders/${order.id}`}
            className="flex min-h-11 items-center justify-between gap-2 px-4 py-2.5 text-sm transition-colors hover:bg-stone-50"
          >
            <span className="min-w-0">
              <span className="block font-medium">
                {orderNumber(order.id)} · {orderDate(order.createdAt)}
              </span>
              <OrderStatusBadge status={order.status} />
            </span>
            <span className="shrink-0 font-medium tabular-nums">{formatMoney(order.totalUah)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Замовлення клієнта постачальника: кількість і сума за період (без скасованих), останнє замовлення, історія */
function OrdersSection({ clientId, initial }: { clientId: number; initial: ClientOrders }) {
  const [orders, setOrders] = useState(initial);
  const [period, setPeriod] = useState<OrderPeriod>(periodOfDays(initial.periodDays));
  const toast = useToast();

  const changePeriod = (next: OrderPeriod) => {
    setPeriod(next);
    api.station.clients
      .card(clientId, next)
      .then((card) => card.orders && setOrders(card.orders))
      .catch((e: ApiError) => toast(e.message, 'error'));
  };

  if (!orders.lastOrder)
    return (
      <Section title="Замовлення">
        <EmptyState icon={<ClipboardIcon className="size-8" />} title="Замовлень ще не було">
          Тут з’являться замовлення клієнта, сума покупок за період і останнє замовлення.
        </EmptyState>
      </Section>
    );
  return (
    <Section title="Замовлення">
      <div className="space-y-3">
        <Tabs value={period} onChange={changePeriod} items={ORDER_PERIODS.map((p): [OrderPeriod, string] => [p.value, p.label])} />
        <Facts
          items={[
            ['Замовлень за період', String(orders.count)],
            ['Сума за період', formatMoney(orders.totalUah)],
            ['Останнє замовлення', `${orderNumber(orders.lastOrder.id)} · ${orderDate(orders.lastOrder.createdAt)}`],
            ['Його сума', formatMoney(orders.lastOrder.totalUah)],
          ]}
        />
        <p className="text-xs text-muted">Скасовані замовлення в суму не входять.</p>
        <OrderHistory items={orders.items} />
      </div>
    </Section>
  );
}

function stationLine(s: StationSummary): string {
  return [STATION_KIND_LABEL[s.kind], s.name, s.city].filter(Boolean).join(' · ');
}

/** Клієнт постачальника теж працює в PartScope — прив'язуємо лише коли користувач натисне сам */
function LinkSection({ card, onChanged }: { card: ClientCard; onChanged: (card: ClientCard) => void }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const link = async (stationId: number | null) => {
    setBusy(true);
    try {
      onChanged(await api.station.clients.link(card.client.id, stationId));
      toast(stationId ? 'Клієнта прив’язано до кабінету PartScope' : 'Прив’язку знято');
    } catch (err) {
      toast((err as ApiError).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (card.linkedStation)
    return (
      <Section title="Кабінет у PartScope">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-ok-soft px-4 py-3 text-sm">
          <span>
            <span aria-hidden>● </span>
            {stationLine(card.linkedStation)}
          </span>
          <Button size="sm" variant="ghost" className={TOUCH} loading={busy} onClick={() => void link(null)}>
            Відв’язати
          </Button>
        </div>
      </Section>
    );
  const suggestions = card.linkSuggestions ?? [];
  if (!suggestions.length) return null;
  return (
    <Section title="Схоже, клієнт уже в PartScope">
      <ul className="space-y-2">
        {suggestions.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-accent-soft px-4 py-3 text-sm">
            <span>{stationLine(s)} — той самий телефон</span>
            <Button size="sm" variant="outline" icon={<LinkIcon />} className={TOUCH} loading={busy} onClick={() => void link(s.id)}>
              Прив’язати
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function ContactFacts({ card, stationKind }: { card: ClientCard; stationKind: StationKind }) {
  const { client } = card;
  const phone = client.phone ? (
    <a href={`tel:${client.phone}`} className="inline-flex items-center gap-1 text-accent hover:underline">
      <PhoneIcon className="size-3.5" />
      {formatPhone(client.phone)}
    </a>
  ) : null;
  const facts: Array<[string, ReactNode]> = [
    ['Телефон', phone],
    ['Email', client.email],
    ['Місто', client.city],
  ];
  if (stationKind === 'shop') facts.push(['Тип покупця', CLIENT_KIND_LABEL[client.kind]], ['Знижка', `${client.discountPct} %`]);
  else facts.push(['SMS', client.smsConsent ? '● Згода на SMS' : '○ Без згоди на SMS']);
  return <Facts items={facts} />;
}

/** Розділи картки за типом кабінету */
function KindSections({ card, stationKind, onChanged }: { card: ClientCard; stationKind: StationKind; onChanged: (card: ClientCard) => void }) {
  if (stationKind === 'shop')
    return (
      <>
        <LinkSection card={card} onChanged={onChanged} />
        {card.orders && <OrdersSection clientId={card.client.id} initial={card.orders} />}
      </>
    );
  return (
    <>
      <CarsSection cars={card.cars ?? []} />
      <BookingsSection bookings={card.bookings ?? []} />
      <EstimatesSection estimates={card.estimates ?? []} />
    </>
  );
}

export function ClientDrawer({
  id,
  stationKind,
  reloadKey,
  onClose,
  onEdit,
  onDeleted,
}: {
  id: number | null;
  stationKind: StationKind;
  /** Змінюється після редагування — картку треба перечитати */
  reloadKey: number;
  onClose: () => void;
  onEdit: (card: ClientCard) => void;
  onDeleted: () => void;
}) {
  const [card, setCard] = useState<ClientCard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  const load = useCallback(() => {
    setCard(null);
    setError(null);
    if (id)
      api.station.clients
        .card(id)
        .then(setCard)
        .catch((e: ApiError) => setError(e.message));
  }, [id]);
  useEffect(load, [load, reloadKey]);

  const remove = async () => {
    const keeps = stationKind === 'sto' ? ' Його авто й записи лишаться без прив’язки.' : '';
    if (!card || !confirm(`Видалити клієнта ${card.client.name}?${keeps}`)) return;
    try {
      await api.station.clients.remove(card.client.id);
      toast('Клієнта видалено');
      onDeleted();
    } catch (e) {
      toast((e as ApiError).message, 'error');
    }
  };

  return (
    <Modal open={id !== null} onClose={onClose} side title={card?.client.name ?? 'Клієнт'}>
      {error ? (
        <ErrorNote>{error}</ErrorNote>
      ) : !card ? (
        <Spinner />
      ) : (
        <div className="space-y-6">
          <ContactFacts card={card} stationKind={stationKind} />
          {card.client.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {card.client.tags.map((tag) => (
                <Badge key={tag}>{tag}</Badge>
              ))}
            </div>
          )}
          {card.client.notes && <p className="whitespace-pre-line rounded-xl bg-warn-soft p-3 text-sm">{card.client.notes}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" icon={<EditIcon />} className={TOUCH} onClick={() => onEdit(card)}>
              Редагувати
            </Button>
            <Button variant="danger" icon={<TrashIcon />} className={TOUCH} onClick={() => void remove()}>
              Видалити
            </Button>
          </div>
          <KindSections card={card} stationKind={stationKind} onChanged={setCard} />
        </div>
      )}
    </Modal>
  );
}
