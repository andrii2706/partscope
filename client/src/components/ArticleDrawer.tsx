import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useAuth } from '../lib/auth';
import { useCart } from '../lib/cart';
import { deliveryLabel, formatPrice, partTitle, positionLabel, prodRangeLabel, years } from '../lib/format';
import { useToast } from '../lib/toast';
import { useVehicle } from '../lib/vehicle';
import type { ArticleDetail, DiagramView, MyStock, OfferOrigin, TecDocVehicle } from '../types';
import { DiagramCaption, DiagramViewer } from './DiagramViewer';
import { CartIcon, CheckIcon, DiagramIcon } from './icons';
import { Badge, Button, ErrorNote, Modal, Note, Spinner } from './ui';

function DiagramSection({ articleId }: { articleId: number }) {
  const { vehicle, openPicker } = useVehicle();
  const navigate = useNavigate();
  const [data, setData] = useState<{
    diagrams: DiagramView[];
    modelKnown: boolean;
  } | null>(null);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setData(null);
    setIdx(0);
    api
      .diagramsForArticle(articleId, vehicle?.id)
      .then(setData)
      .catch(() => setData({ diagrams: [], modelKnown: !!vehicle }));
  }, [articleId, vehicle?.id]);

  if (!data) return <Spinner />;
  if (data.diagrams.length === 0) {
    return (
      <div className="flex items-start gap-3 rounded-xl bg-stone-100/80 p-4 text-sm text-muted">
        <DiagramIcon className="mt-0.5 size-5 shrink-0" />
        <div>
          {vehicle ? (
            <>Для {vehicle.label} схему з цією деталлю ще не завантажено.</>
          ) : (
            <>
              Схеми прив’язані до моделі авто.{' '}
              <button className="font-medium text-accent hover:underline" onClick={() => openPicker()}>
                Оберіть авто
              </button>
              , щоб побачити, де стоїть деталь.
            </>
          )}
        </div>
      </div>
    );
  }
  const d = data.diagrams[idx]!;
  return (
    <div className="space-y-3">
      {data.diagrams.length > 1 && (
        <div className="inline-flex flex-wrap gap-0.5 rounded-lg bg-stone-200/70 p-0.5">
          {data.diagrams.map((x, i) => (
            <button
              key={x.id}
              onClick={() => setIdx(i)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${i === idx ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
            >
              {x.title}
            </button>
          ))}
        </div>
      )}
      {d.mirrored && <Note tone="warn">На схемі протилежна сторона — ваша деталь стоїть дзеркально.</Note>}
      <DiagramViewer
        diagram={d}
        legendLimit={4}
        onSpotClick={(h) => {
          if (h.partTypeName) navigate(`/?${new URLSearchParams({ q: h.partTypeName, ...(h.partTypeId ? { pt: String(h.partTypeId) } : {}) })}`);
        }}
      />
      <DiagramCaption d={d} />
    </div>
  );
}

/** Підпис біля ціни: чий це постачальник для того, хто дивиться */
const ORIGIN_NOTE: Partial<Record<OfferOrigin, string>> = {
  own: 'ваш постачальник',
  ownStock: 'ваш склад',
  marketplace: 'склад постачальника',
};

/** Кабінет постачальника: скільки цієї деталі у нього на складі */
function MyStockNote({ stock }: { stock: MyStock | null | undefined }) {
  if (stock === undefined) return null;
  if (!stock) return <p className="text-sm text-muted">○ На вашому складі цієї деталі немає</p>;
  return (
    <p className={`flex items-center gap-1.5 text-sm font-medium ${stock.available > 0 ? 'text-ok' : 'text-red-600'}`}>
      <span aria-hidden>{stock.available > 0 ? '●' : '○'}</span>У вас на складі: {stock.available} шт
      {stock.location && <span className="font-normal text-muted"> · {stock.location}</span>}
    </p>
  );
}

/** Авто, до яких деталь підходить за TecDoc (як у каталозі TecDoc, без зіставлення з нашим довідником) */
function TecDocVehicles({ list }: { list: TecDocVehicle[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 8);
  return (
    <>
      <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white text-sm ring-1 ring-line">
        {shown.map((v) => (
          <li key={v.targetId} className="flex justify-between gap-3 px-4 py-2">
            <span>
              {v.make} {v.model}
              {v.description && <span className="text-muted"> · {v.description}</span>}
              {v.kw && <span className="text-muted"> · {Math.round(v.kw * 1.36)} к.с.</span>}
            </span>
            <span className="shrink-0 text-right text-muted">
              {v.yearFrom ? years(v.yearFrom, v.yearTo) : ''}
              {prodRangeLabel(v.prodFrom, v.prodTo) && <span className="block text-xs text-warn">випуск {prodRangeLabel(v.prodFrom, v.prodTo)}</span>}
              {v.note && <span className="block text-xs">{v.note}</span>}
            </span>
          </li>
        ))}
      </ul>
      {list.length > shown.length && (
        <button className="mt-2 text-sm text-accent hover:underline" onClick={() => setAll(true)}>
          Показати всі ({list.length})
        </button>
      )}
    </>
  );
}

export function ArticleDrawer({ id, onClose, onOpen }: { id: number | null; onClose: () => void; onOpen: (id: number) => void }) {
  const { vehicle } = useVehicle();
  const { user } = useAuth();
  const cart = useCart();
  const toast = useToast();
  const [data, setData] = useState<ArticleDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [tecdocBusy, setTecdocBusy] = useState(false);
  const [tecdocNote, setTecdocNote] = useState<string | null>(null);
  /** Одна спроба TecDoc на деталь за відкриття сторінки */
  const tecdocTried = useRef(new Set<number>());

  useEffect(() => {
    if (!id) return;
    setData(null);
    setError(null);
    setTecdocNote(null);
    api
      .article(id)
      .then(setData)
      .catch((e: ApiError) => setError(e.message));
  }, [id, user?.stationId]);

  // Якщо TecDoc підключено і даних ще немає (або застаріли) — підтягуємо аналоги й авто у фоні
  useEffect(() => {
    if (!data || !data.tecdoc.enabled || !data.tecdoc.stale || tecdocTried.current.has(data.id)) return;
    const articleId = data.id;
    tecdocTried.current.add(articleId);
    setTecdocBusy(true);
    api
      .articleTecdoc(articleId)
      .then(async (r) => {
        if (r.status === 'error' || r.status === 'skipped') setTecdocNote(r.message);
        if (r.changed || r.status !== 'skipped') {
          const fresh = await api.article(articleId);
          setData((cur) => (cur?.id === articleId ? fresh : cur));
        }
      })
      .catch((e: ApiError) => setTecdocNote(e.message))
      .finally(() => setTecdocBusy(false));
  }, [data]);

  const fitsCurrent = vehicle && data ? data.fitments.some((f) => f.modificationId === vehicle.id) : null;
  const pos = data ? positionLabel(data.side, data.axle) : null;
  const inCart = data ? cart.has(data.id) : false;

  const addToCart = (supplierId?: number) => {
    if (!data) return;
    cart.add({
      articleId: data.id,
      label: `${data.brand} ${data.number}`,
      supplierId,
    });
    toast(`Додано в кошик: ${data.brand} ${data.number}`);
  };

  return (
    <Modal
      open={id !== null}
      onClose={onClose}
      side
      title={data ? <span className="num">{`${data.brand} ${data.number}`}</span> : 'Деталь'}
      footer={
        data && (
          <Button variant="primary" icon={inCart ? <CheckIcon /> : <CartIcon />} onClick={() => addToCart()}>
            {inCart ? 'Ще одну в кошик' : 'У кошик'}
          </Button>
        )
      }
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      {!data && !error && (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      )}
      {data && (
        <div className="space-y-7">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-semibold">{partTitle(data)}</h3>
              {data.isOem && <Badge tone="info">Оригінал</Badge>}
            </div>
            {pos && <p className="text-sm text-muted">{pos}</p>}
            {data.variants?.length > 0 && (
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                {data.variants.map((v) => (
                  <div key={v.key} className="contents">
                    <dt className="text-muted">{v.label}</dt>
                    <dd>{v.valueText}</dd>
                  </div>
                ))}
              </dl>
            )}
            {fitsCurrent === true && (
              <p className="flex items-center gap-1.5 text-sm text-ok">
                <CheckIcon className="size-4 shrink-0" /> Підходить до {vehicle!.label}
              </p>
            )}
            {fitsCurrent === false && <p className="text-sm text-warn">Сумісність із {vehicle!.label} не підтверджено</p>}
            {user?.stationKind === 'shop' && <MyStockNote stock={data.myStock} />}
          </div>

          <section>
            <h4 className="mb-2 text-sm font-semibold text-ink">Ціни постачальників</h4>
            {data.offers.length === 0 ? (
              <Note tone={data.storeLinks.length ? 'info' : 'warn'}>
                Немає цін {user ? 'у ваших постачальників' : 'у постачальників PartScope'}
                {data.storeLinks.length ? ' — перевірте в магазинах нижче.' : '.'}
              </Note>
            ) : (
              <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
                {data.offers.map((o) => (
                  <li
                    key={o.supplierId}
                    className="group flex items-center justify-between gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-stone-50"
                  >
                    <span className="min-w-0">
                      <span className="font-medium">{o.supplier}</span>
                      {o.origin && ORIGIN_NOTE[o.origin] && <span className="ml-2 text-xs text-muted">{ORIGIN_NOTE[o.origin]}</span>}
                      <span className={`block text-xs ${o.quantity > 0 ? 'text-muted' : 'text-red-600'}`}>
                        {o.quantity > 0 ? `${o.quantity} шт. · ${deliveryLabel(o.deliveryDays)}` : 'немає в наявності'}
                      </span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="font-semibold tabular-nums">{formatPrice(o.priceUah)}</span>
                      <Button size="sm" variant="outline" icon={<CartIcon />} onClick={() => addToCart(o.supplierId)} disabled={o.quantity === 0}>
                        <span className="hidden sm:inline">Взяти</span>
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {data.storeLinks.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted">Знайти в магазині:</span>
                {data.storeLinks.map((l) => (
                  <a
                    key={l.supplierId}
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 font-medium text-accent ring-1 ring-line transition-colors hover:bg-stone-50 hover:ring-stone-300"
                  >
                    {l.name} <span aria-hidden>↗</span>
                  </a>
                ))}
              </div>
            )}
          </section>

          <section>
            <h4 className="mb-2 text-sm font-semibold text-ink">Де стоїть</h4>
            <DiagramSection articleId={data.id} />
          </section>

          {tecdocBusy && (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Spinner /> Підтягуємо аналоги й застосовність з TecDoc…
            </p>
          )}
          {tecdocNote && <Note tone="warn">TecDoc: {tecdocNote}</Note>}

          <section>
            <h4 className="mb-2 text-sm font-semibold text-ink">Крос-номери ({data.analogs.length})</h4>
            {data.analogs.length === 0 && !tecdocBusy && (
              <p className="text-sm text-muted">
                Аналогів поки немає.{' '}
                {data.tecdoc.enabled ? 'У TecDoc для цього номера їх не знайшлося.' : 'Вони з’являться після підключення TecDoc.'}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {data.analogs.map((a) => (
                <button
                  key={a.id}
                  onClick={() => onOpen(a.id)}
                  className="rounded-lg bg-white px-3 py-1.5 text-sm ring-1 ring-line transition-all hover:ring-stone-300"
                  title="Відкрити аналог"
                >
                  <span className="font-medium">{a.brand}</span> <span className="num">{a.number}</span>
                </button>
              ))}
            </div>
          </section>

          <section>
            <h4 className="mb-2 text-sm font-semibold text-ink">Застосовність ({data.fitments.length})</h4>
            {data.fitments.length === 0 && !tecdocBusy && (
              <p className="text-sm text-muted">
                {data.tecdoc.enabled && data.tecdoc.linkages.length
                  ? 'У нашому довіднику авто збігів немає — дивіться список TecDoc нижче.'
                  : 'Немає даних, до яких авто підходить ця деталь. Перевірте за номером у постачальника.'}
              </p>
            )}
            <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white text-sm ring-1 ring-line">
              {data.fitments.map((f) => (
                <li
                  key={f.modificationId}
                  className={`flex justify-between gap-3 px-4 py-2 transition-colors hover:bg-stone-50 ${vehicle?.id === f.modificationId ? 'bg-ok-soft' : ''}`}
                >
                  <span>
                    {f.make} {f.model} {f.generation} · {f.modification}
                    {f.source === 'tecdoc' && (
                      <span className="ml-2 align-middle">
                        <Badge>TecDoc</Badge>
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-right text-muted">
                    {years(f.yearFrom, f.yearTo)}
                    {prodRangeLabel(f.prodFrom, f.prodTo) && (
                      <span className="block text-xs text-warn" title={f.note ?? 'Конструкцію змінювали протягом випуску'}>
                        випуск {prodRangeLabel(f.prodFrom, f.prodTo)}
                      </span>
                    )}
                    {f.note && !prodRangeLabel(f.prodFrom, f.prodTo) && <span className="block text-xs">{f.note}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {data.tecdoc.enabled && data.tecdoc.linkages.length > 0 && (
            <section>
              <h4 className="mb-1 text-sm font-semibold text-ink">Застосовність за TecDoc ({data.tecdoc.linkages.length})</h4>
              <p className="mb-2 text-xs text-muted">
                Як у каталозі TecDoc{data.tecdoc.fetchedAt ? `, оновлено ${new Date(data.tecdoc.fetchedAt).toLocaleDateString('uk-UA')}` : ''}. Перед
                замовленням звіряйте за VIN.
              </p>
              <TecDocVehicles list={data.tecdoc.linkages} />
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}
