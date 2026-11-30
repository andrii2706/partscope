import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { ArticleDrawer } from '../components/ArticleDrawer';
import { Paywall, QuotaBar } from '../components/Billing';
import { Clarifications, Interpretation } from '../components/Interpretation';
import { Results, ResultsSkeleton } from '../components/Results';
import { SearchBox } from '../components/SearchBox';
import { ActiveFilters, FilterPanel, filterLabels, SortSelect, type ActiveItem } from '../components/SearchFilters';
import { Badge, Button, Chip, EmptyState, ErrorNote, Modal } from '../components/ui';
import { AXLE_LABEL, productionRange, SIDE_LABEL } from '../lib/format';
import { rememberSearch } from '../lib/recentSearches';
import {
  activeCount,
  applyFilters,
  computeFacets,
  EMPTY_FILTERS,
  readFilters,
  readSort,
  writeFilters,
  type Filters,
  type SortKey,
} from '../lib/searchFilters';
import { useVehicle } from '../lib/vehicle';
import type { Axle, Health, PhotoResponse, QuotaStatus, SearchResponse, Side } from '../types';

const asSide = (v: string | null): Side | undefined => (v === 'left' || v === 'right' ? v : undefined);
const asAxle = (v: string | null): Axle | undefined => (v === 'front' || v === 'rear' ? v : undefined);

function Empty({ onPick }: { onPick: (q: string) => void }) {
  const [ex, setEx] = useState<{ folk: string[]; numbers: string[] } | null>(null);
  useEffect(() => {
    api
      .examples()
      .then(setEx)
      .catch(() => setEx(null));
  }, []);
  return (
    <div className="mt-10 grid gap-6 sm:grid-cols-3">
      <div className="sm:col-span-2">
        <h3 className="mb-3 text-sm font-semibold text-ink">Як кажуть у гаражі</h3>
        <div className="flex flex-wrap gap-2">
          {ex?.folk.map((q) => (
            <Chip key={q} onClick={() => onPick(q)}>
              {q}
            </Chip>
          ))}
        </div>
      </div>
      <div>
        <h3 className="mb-3 text-sm font-semibold text-ink">За номером</h3>
        <div className="flex flex-wrap gap-2">
          {ex?.numbers.map((q) => (
            <Chip key={q} onClick={() => onPick(q)}>
              <span className="num">{q}</span>
            </Chip>
          ))}
        </div>
      </div>
      <ul className="grid gap-3 text-sm text-muted sm:col-span-3 sm:grid-cols-3">
        <li className="rounded-xl bg-white p-4 ring-1 ring-line">
          <b className="block text-ink">Народні назви</b>«граната», «бендікс», «кишка», «сайлент» — пошук знає, як це зветься в каталозі.
        </li>
        <li className="rounded-xl bg-white p-4 ring-1 ring-line">
          <b className="block text-ink">Номери в будь-якому вигляді</b>З пробілами, дефісами чи кириличною «К» замість латинської, разом з аналогами.
        </li>
        <li className="rounded-xl bg-white p-4 ring-1 ring-line">
          <b className="block text-ink">Під ваше авто</b>Оберіть авто або вкажіть VIN, і в результатах лишиться тільки те, що підходить.
        </li>
      </ul>
    </div>
  );
}

function PhotoResult({ data, onOpen }: { data: PhotoResponse; onOpen: (id: number) => void }) {
  const r = data.reading;
  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-white p-4 text-sm ring-1 ring-line">
        <div className="mb-1 flex items-center gap-2">
          <Badge tone="accent">фото</Badge>
          <span className="font-medium">{r.description || 'Деталь на фото'}</span>
        </div>
        {r.numbers.length > 0 && (
          <p className="text-muted">
            Зчитані номери: <span className="num text-ink">{r.numbers.join(', ')}</span>
            {r.brand && ` · бренд ${r.brand}`}
          </p>
        )}
        {r.numbers.length > 0 && data.byNumber.length === 0 && (
          <p className="mt-1 text-warn">Зчитаних номерів немає в каталозі — показуємо за типом деталі.</p>
        )}
      </div>
      {data.byNumber.length > 0 && (
        <Results groups={[{ kind: 'byNumber', title: 'Знайдено за номером з фото', partTypeId: null, items: data.byNumber }]} onOpen={onOpen} />
      )}
      {data.byType && <Results groups={data.byType.groups} onOpen={onOpen} />}
    </div>
  );
}

/** embedded — усередині кабінету (без великого заголовка головної) */
export default function SearchPage({ embedded = false }: { embedded?: boolean } = {}) {
  const [params, setParams] = useSearchParams();
  const { vehicle, openPicker, production: carProduction, setProduction } = useVehicle();
  const q = params.get('q') ?? '';
  const side = asSide(params.get('side'));
  const axle = asAxle(params.get('axle'));
  const partTypeId = Number(params.get('pt')) || undefined;
  // Відповіді на уточнення варіанта: ?v.repairSize=0.25&v.absTeeth=?
  const attrsKey = [...params.entries()]
    .filter(([k]) => k.startsWith('v.'))
    .map(([k, v]) => `${k.slice(2)}=${v}`)
    .sort()
    .join('&');
  // Дата випуску: збережена для авто + відповідь на питання в цьому пошуку (?pd=201506-299912 або ?pd=?)
  const pd = params.get('pd');
  const productionUnknown = pd === '?';
  const production = useMemo(() => {
    const car = productionRange(carProduction);
    const m = pd ? /^(\d{6})-(\d{6})$/.exec(pd) : null;
    const asked = m ? { from: Number(m[1]), to: Number(m[2]) } : null;
    if (!car) return asked;
    if (!asked) return car;
    const r = { from: Math.max(car.from, asked.from), to: Math.min(car.to, asked.to) };
    return r.from <= r.to ? r : car;
  }, [carProduction, pd]);
  const attrs = useMemo(() => {
    const out: Record<string, string> = {};
    for (const pair of attrsKey ? attrsKey.split('&') : []) {
      const i = pair.indexOf('=');
      out[pair.slice(0, i)] = pair.slice(i + 1);
    }
    return out;
  }, [attrsKey]);

  const [res, setRes] = useState<SearchResponse | null>(null);
  const [photo, setPhoto] = useState<PhotoResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Пошуки закінчились (HTTP 402): показуємо, як продовжити
  const [paywall, setPaywall] = useState<{ quota: QuotaStatus; message: string } | null>(null);
  const [quota, setQuota] = useState<QuotaStatus | null>(null);
  const onError = (e: ApiError) => {
    const q = e.status === 402 && e.data?.code === 'quota' ? (e.data.quota as QuotaStatus) : null;
    if (q) {
      setPaywall({ quota: q, message: e.message });
      setQuota(q);
    } else setError(e.message);
  };
  const [openId, setOpenId] = useState<number | null>(null);
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  useEffect(() => {
    if (!q) {
      setRes(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPaywall(null);
    setPhoto(null);
    api
      .search({
        q,
        side,
        axle,
        partTypeId,
        modificationId: vehicle?.id,
        attrs: Object.keys(attrs).length ? attrs : undefined,
        production: vehicle && production ? production : undefined,
        productionUnknown: vehicle && productionUnknown ? true : undefined,
        limit: 100,
      })
      .then((r) => {
        if (cancelled) return;
        setRes(r);
        if (r.quota) setQuota(r.quota);
      })
      .catch((e: ApiError) => {
        if (cancelled) return;
        setRes(null);
        onError(e);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [q, side, axle, partTypeId, vehicle?.id, attrs, production, productionUnknown]);

  const update = useCallback(
    (patch: Record<string, string | undefined>) => {
      const next = new URLSearchParams(params);
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      setParams(next);
    },
    [params, setParams],
  );

  // Новий запит — з чистого аркуша: без фільтрів і уточнень попереднього
  const newSearch = (text: string) => {
    rememberSearch(text);
    setParams(new URLSearchParams({ q: text }));
  };

  // ---------- фільтри ----------
  const filtersKey = [...params.entries()]
    .filter(([k]) => k.startsWith('f.'))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filters = useMemo(() => readFilters(params), [filtersKey]);
  const sort = readSort(params);
  const setFilters = (f: Filters) => setParams(writeFilters(params, f), { replace: true });
  const setSort = (v: SortKey) => {
    const next = new URLSearchParams(params);
    if (v === 'relevance') next.delete('sort');
    else next.set('sort', v);
    setParams(next, { replace: true });
  };
  const groups = useMemo(() => (res ? applyFilters(res.groups, filters, sort) : []), [res, filters, sort]);
  const facets = useMemo(() => (res ? computeFacets(res.groups, filters) : null), [res, filters]);
  const nFilters = activeCount(filters);
  const [sheetOpen, setSheetOpen] = useState(false);

  /** Скинути все, що звужує результати (запит лишається) */
  const clearAll = () => {
    const next = new URLSearchParams({ q });
    if (sort !== 'relevance') next.set('sort', sort);
    setParams(next);
  };

  const onPhoto = async (file: File) => {
    setLoading(true);
    setError(null);
    setRes(null);
    setParams(new URLSearchParams());
    setPaywall(null);
    try {
      const r = await api.searchPhoto(file, vehicle?.id);
      setPhoto(r);
      if (r.quota) setQuota(r.quota);
    } catch (e) {
      onError(e as ApiError);
    } finally {
      setLoading(false);
    }
  };

  const hintModel = res && !vehicle && res.interpretation.vehicle?.models.length === 1 ? res.interpretation.vehicle.models[0]! : null;
  // У запиті лише марка або кілька поколінь моделі: деталі вже відфільтровано під них
  const hintMake = res && !vehicle && !hintModel && res.interpretation.vehicle?.makeName ? res.interpretation.vehicle : null;
  const hasQuery = Boolean(q) || photo !== null;

  // Усе, що зараз звужує результати: уточнення запиту (сторона, вісь, тип, варіант, дата випуску) і фільтри
  const activeItems: ActiveItem[] = res
    ? [
        ...(partTypeId
          ? [
              {
                key: 'pt',
                label: res.interpretation.partTypes.find((t) => t.id === partTypeId)?.name ?? 'Тип деталі',
                onRemove: () => update({ pt: undefined }),
              },
            ]
          : []),
        ...(axle ? [{ key: 'axle', label: AXLE_LABEL[axle], onRemove: () => update({ axle: undefined }) }] : []),
        ...(side ? [{ key: 'side', label: SIDE_LABEL[side], onRemove: () => update({ side: undefined }) }] : []),
        ...res.interpretation.variants
          .filter((v) => attrs[v.key] !== undefined)
          .map((v) => ({
            key: `v.${v.key}`,
            label: v.value === '?' ? `${v.label}: не знаю` : v.valueLabel,
            onRemove: () => update({ [`v.${v.key}`]: undefined }),
          })),
        ...(vehicle && (pd || carProduction)
          ? [
              {
                key: 'pd',
                label: productionUnknown ? 'дата випуску: не знаю' : (res.interpretation.production?.label ?? 'дата випуску'),
                onRemove: () => (pd ? update({ pd: undefined }) : setProduction(null)),
              },
            ]
          : []),
        ...filterLabels(filters, (id) => res.groups.find((g) => g.partTypeId === id)?.title ?? 'Тип').map((x) => ({
          key: `f.${x.key}`,
          label: x.label,
          onRemove: () => setFilters({ ...filters, ...x.patch }),
        })),
      ]
    : [];
  const showFilters = !!facets && facets.total > 0;
  const nothingAfterFilters = !!facets && facets.total > 0 && facets.shown === 0 && !groups.some((g) => g.kind === 'byNumber' && g.items.length > 0);
  const filterPanel = facets && (
    <FilterPanel
      facets={facets}
      filters={filters}
      onChange={setFilters}
      vehicleChosen={!!vehicle}
      position={{ side, axle, onSide: (v) => update({ side: v }), onAxle: (v) => update({ axle: v }) }}
    />
  );

  return (
    <div>
      <div className={hasQuery || embedded ? '' : 'mx-auto mt-8 max-w-3xl text-center'}>
        {!hasQuery && !embedded && (
          <>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Назвіть деталь так, як звикли</h1>
            <p className="mx-auto mt-3 max-w-xl text-muted">
              Народна назва, технічна назва чи номер з будь-якого каталогу. Ми знайдемо оригінал, аналоги й те, що підходить до вашого авто.
            </p>
            <div className="mt-8" />
          </>
        )}
        <SearchBox
          initial={q}
          loading={loading}
          photoEnabled={!!health?.photo}
          onSearch={newSearch}
          onPhoto={onPhoto}
          large={!hasQuery && !embedded}
        />
        <div className={`mt-2 ${hasQuery || embedded ? '' : 'text-center'}`}>
          <QuotaBar quota={quota} />
        </div>
      </div>

      {paywall && (
        <div className="mt-6">
          <Paywall quota={paywall.quota} message={paywall.message} />
        </div>
      )}

      {!hasQuery && <Empty onPick={newSearch} />}

      {error && (
        <div className="mt-6">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      {loading && !res && !photo && (
        <div className="mt-6">
          <ResultsSkeleton />
        </div>
      )}

      {photo && (
        <div className="mt-6">
          <PhotoResult data={photo} onOpen={setOpenId} />
        </div>
      )}

      {res && q && (
        <div className={`mt-6 ${showFilters ? 'lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start lg:gap-8' : ''}`}>
          {showFilters && (
            <aside className="hidden lg:block" aria-label="Фільтри">
              <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto rounded-xl bg-white p-4 ring-1 ring-line">{filterPanel}</div>
            </aside>
          )}
          <div className={`min-w-0 space-y-5 transition ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
            <Interpretation res={res} />

            {hintModel && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-accent-soft px-4 py-3 text-sm ring-1 ring-accent/20">
                <span>
                  Схоже, у вас <b>{hintModel.label}</b>. Оберіть двигун, щоб бачити лише сумісні деталі.
                </span>
                <Button size="sm" variant="primary" onClick={() => openPicker(hintModel.id)}>
                  Обрати модифікацію
                </Button>
              </div>
            )}

            {!vehicle && !hintModel && res.groups.some((g) => g.kind === 'byPartType' && g.items.length > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white px-4 py-3 text-sm ring-1 ring-line">
                <span className="text-muted">
                  {hintMake && hintMake.models.length > 1 ? (
                    'Показано деталі для всіх варіантів авто з питання вище. Оберіть своє, щоб лишились тільки сумісні.'
                  ) : hintMake ? (
                    <>
                      Показано деталі для всіх моделей <b className="text-ink">{hintMake.makeName}</b>. Оберіть своє авто, щоб лишились тільки
                      сумісні.
                    </>
                  ) : (
                    'Показано деталі для всіх авто. Оберіть своє, щоб лишились тільки сумісні.'
                  )}
                </span>
                <Button size="sm" onClick={() => openPicker()}>
                  Обрати авто або VIN
                </Button>
              </div>
            )}

            <Clarifications
              items={res.clarifications}
              current={{ side, axle, partTypeId }}
              onPartType={(id) => update({ pt: String(id) })}
              onSide={(s) => update({ side: s })}
              onAxle={(a) => update({ axle: a })}
              onVariant={(key, value) => update({ [`v.${key}`]: value })}
              onProductionRange={(from, to) => update({ pd: `${from}-${to}` })}
              onProductionRemember={(p) => {
                setProduction(p);
                update({ pd: undefined });
              }}
              onProductionUnknown={() => update({ pd: '?' })}
            />

            {showFilters && (
              <div className="sticky top-16 z-10 -mx-1 flex flex-wrap items-center justify-between gap-2 bg-paper/90 px-1 py-2 backdrop-blur lg:static lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
                <p className="text-sm text-muted" aria-live="polite">
                  {facets!.shown === facets!.total ? (
                    <>
                      Знайдено <b className="text-ink tabular-nums">{facets!.total}</b>
                    </>
                  ) : (
                    <>
                      Показано <b className="text-ink tabular-nums">{facets!.shown}</b> з <span className="tabular-nums">{facets!.total}</span>
                    </>
                  )}
                </p>
                <div className="flex items-center gap-2">
                  <Button size="sm" className="lg:hidden" onClick={() => setSheetOpen(true)}>
                    Фільтри{nFilters > 0 && <span className="ml-1 rounded-full bg-accent px-1.5 text-xs text-white tabular-nums">{nFilters}</span>}
                  </Button>
                  <SortSelect value={sort} onChange={setSort} />
                </div>
              </div>
            )}

            <ActiveFilters items={activeItems} onClearAll={clearAll} />

            {res.message && <p className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn ring-1 ring-warn/20">{res.message}</p>}

            {res.total === 0 && res.resolvedVia === 'none' && !health?.llm && (
              <p className="text-sm text-muted">
                Порада: увімкніть Claude на сервері (ANTHROPIC_API_KEY), щоб розпізнавати описи на кшталт «стукає спереду справа».
              </p>
            )}

            {nothingAfterFilters ? (
              <EmptyState
                title="Під вибрані фільтри нічого не підходить"
                action={
                  <Button variant="primary" onClick={() => setFilters(EMPTY_FILTERS)}>
                    Скинути фільтри
                  </Button>
                }
              >
                Приберіть частину фільтрів вище або розширте ціну чи термін доставки.
              </EmptyState>
            ) : (
              <Results groups={groups} onOpen={setOpenId} filtered={nFilters > 0} />
            )}
          </div>
        </div>
      )}

      <Modal
        open={sheetOpen && showFilters}
        onClose={() => setSheetOpen(false)}
        title={`Фільтри${nFilters ? ` · ${nFilters}` : ''}`}
        sheet
        footer={
          <>
            <Button onClick={() => setFilters(EMPTY_FILTERS)} disabled={nFilters === 0}>
              Скинути
            </Button>
            <Button variant="primary" className="flex-1" onClick={() => setSheetOpen(false)}>
              Показати {facets?.shown ?? 0}
            </Button>
          </>
        }
      >
        {filterPanel}
      </Modal>

      <ArticleDrawer id={openId} onClose={() => setOpenId(null)} onOpen={setOpenId} />
    </div>
  );
}
