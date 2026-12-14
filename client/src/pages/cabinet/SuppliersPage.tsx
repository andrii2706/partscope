import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../api';
import { EditIcon, PlusIcon, RefreshIcon, TrashIcon, TruckIcon } from '../../components/icons';
import { SupplierForm } from '../../components/SupplierForm';
import { Badge, Button, Card, EmptyState, ErrorNote, IconButton, Modal, Note, Spinner, Toggle } from '../../components/ui';
import { useToast } from '../../lib/toast';
import type { Supplier } from '../../types';

const ago = (iso: string | null) => {
  if (!iso) return 'ще не оновлювався';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'щойно';
  if (min < 60) return `${min} хв тому`;
  if (min < 1440) return `${Math.round(min / 60)} год тому`;
  return new Date(iso).toLocaleDateString('uk-UA');
};

function SyncStatus({ s }: { s: Supplier }) {
  return (
    <div className="text-xs text-muted">
      {s.lastSyncStatus === 'error' ? (
        <span className="text-red-600">Помилка: {s.lastSyncMessage}</span>
      ) : (
        <>
          {s.offerCount.toLocaleString('uk-UA')} позицій · оновлено {ago(s.lastSyncAt)}
        </>
      )}
    </div>
  );
}

type SharedList = 'catalog' | 'marketplace';

/** Спільні постачальники (каталог платформи, склади постачальників PartScope): лише ввімкнути чи вимкнути в себе */
function SharedSuppliers({ list, onToggle }: { list: Supplier[]; onToggle: (s: Supplier, enabled: boolean) => void }) {
  return (
    <div className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
      {list.map((s) => (
        <div key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-stone-50">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`font-medium ${s.enabled ? '' : 'text-muted'}`}>{s.name}</span>
              {s.city && <span className="text-xs text-muted">{s.city}</span>}
              {s.isDemo && <Badge>демо</Badge>}
              {s.connector === 'link' && <Badge>посилання на сайт</Badge>}
            </div>
            {s.description && <div className="text-xs text-muted">{s.description}</div>}
            {s.connector === 'link' ? (
              <div className="text-xs text-muted">
                Хочете бачити тут свої ціни {s.name}? Підключіть прайс від менеджера магазину: «Підключити постачальника» → {s.name}.
              </div>
            ) : (
              <SyncStatus s={s} />
            )}
          </div>
          <Toggle checked={s.enabled} label={s.enabled ? 'Вимкнути' : 'Увімкнути'} onChange={(v) => onToggle(s, v)} />
        </div>
      ))}
    </div>
  );
}

export default function SuppliersPage() {
  const [data, setData] = useState<{
    catalog: Supplier[];
    marketplace: Supplier[];
    own: Supplier[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ open: boolean; s: Supplier | null }>({
    open: false,
    s: null,
  });
  const [syncing, setSyncing] = useState<number | null>(null);
  const toast = useToast();

  const load = useCallback(() => {
    api.station
      .suppliers()
      .then(setData)
      .catch((e: ApiError) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const sync = async (s: Supplier) => {
    setSyncing(s.id);
    try {
      const r = await api.station.syncSupplier(s.id);
      toast(`Оновлено: ${r.matched} з ${r.total} позицій знайдено в каталозі${r.created ? `, нових деталей додано: ${r.created}` : ''}`);
    } catch (e) {
      toast((e as ApiError).message, 'error');
    } finally {
      setSyncing(null);
      load();
    }
  };

  const toggle = (list: SharedList) => async (s: Supplier, enabled: boolean) => {
    setData((d) => d && { ...d, [list]: d[list].map((x) => (x.id === s.id ? { ...x, enabled } : x)) });
    await api.station.setSupplierEnabled(s.id, enabled).catch(() => load());
  };

  if (!data) return error ? <ErrorNote>{error}</ErrorNote> : <Spinner />;

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">Мої постачальники</h2>
            <p className="text-sm text-muted">
              Підключіть базу свого постачальника — його ціни й наявність з’являться в пошуку лише для вашого кабінету.
            </p>
          </div>
          <Button variant="primary" icon={<PlusIcon />} onClick={() => setForm({ open: true, s: null })}>
            Підключити постачальника
          </Button>
        </div>
        {data.own.length === 0 ? (
          <EmptyState
            icon={<TruckIcon className="size-10" />}
            title="Власних постачальників ще немає"
            action={
              <Button variant="outline" icon={<PlusIcon />} onClick={() => setForm({ open: true, s: null })}>
                Підключити
              </Button>
            }
          >
            Наприклад, Exist.ua чи DOK.ua з вашими цінами для СТО: попросіть у менеджера посилання на прайс (CSV, Excel або XML) і вставте його тут.
          </EmptyState>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {data.own.map((s) => (
              <Card key={s.id} className="flex items-start justify-between gap-3 p-4 transition-shadow">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{s.name}</span>
                    {s.connector === 'link' ? (
                      <Badge>лише посилання</Badge>
                    ) : (
                      <Badge tone={s.lastSyncStatus === 'error' ? 'danger' : s.lastSyncStatus === 'ok' ? 'ok' : 'neutral'}>
                        {s.lastSyncStatus === 'error' ? 'помилка' : s.lastSyncStatus === 'ok' ? 'підключено' : 'не синхронізовано'}
                      </Badge>
                    )}
                  </div>
                  <div className="truncate text-xs text-muted" title={s.feedUrl ?? s.searchUrl ?? ''}>
                    {s.connector === 'link'
                      ? 'Кнопка «Знайти на сайті» в картці деталі'
                      : s.connector === 'api'
                        ? `API · ${s.apiConfig?.url ?? ''} · ціни за номером під час пошуку`
                        : `${s.feedFormat.toUpperCase()} · ${s.feedUrl}`}
                  </div>
                  {s.connector !== 'link' && <SyncStatus s={s} />}
                </div>
                <div className="flex shrink-0 gap-0.5">
                  {s.connector === 'feed' && (
                    <IconButton label="Оновити ціни зараз" tone="accent" onClick={() => sync(s)} disabled={syncing === s.id}>
                      <RefreshIcon className={`size-4 ${syncing === s.id ? 'animate-spin' : ''}`} />
                    </IconButton>
                  )}
                  <IconButton label="Налаштування" onClick={() => setForm({ open: true, s })}>
                    <EditIcon />
                  </IconButton>
                  <IconButton
                    label="Видалити"
                    tone="danger"
                    onClick={async () => {
                      if (!confirm(`Видалити «${s.name}» і всі його ціни?`)) return;
                      await api.station.deleteSupplier(s.id);
                      toast('Постачальника видалено');
                      load();
                    }}
                  >
                    <TrashIcon />
                  </IconButton>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Постачальники платформи</h2>
          <p className="text-sm text-muted">
            Список, який пропонує PartScope. Вимкніть тих, з ким не працюєте, — їхні ціни зникнуть з вашого пошуку.
          </p>
        </div>
        <SharedSuppliers list={data.catalog} onToggle={toggle('catalog')} />
        {data.catalog.some((s) => s.isDemo) && <Note>Постачальники з позначкою «демо» мають згенеровані ціни — лише для знайомства з сервісом.</Note>}
      </section>

      {data.marketplace.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold">Склади постачальників PartScope</h2>
            <p className="text-sm text-muted">
              Постачальники, що ведуть склад у PartScope: їхні залишки й ціни видно в пошуку. Вимкніть тих, з ким не працюєте.
            </p>
          </div>
          <SharedSuppliers list={data.marketplace} onToggle={toggle('marketplace')} />
        </section>
      )}

      <Modal
        open={form.open}
        onClose={() => setForm({ open: false, s: null })}
        title={form.s ? `Постачальник: ${form.s.name}` : 'Підключити постачальника'}
        wide
      >
        <SupplierForm
          key={form.s?.id ?? 'new'}
          initial={form.s}
          onPreview={api.station.previewFeed}
          onPreviewApi={api.station.previewApi}
          onCancel={() => setForm({ open: false, s: null })}
          onSave={async (b) => {
            const saved = form.s ? await api.station.updateSupplier(form.s.id, b) : await api.station.createSupplier(b);
            setForm({ open: false, s: null });
            if (b.connector === 'api') {
              toast('Збережено: ціни з API з’являтимуться, коли деталь шукають за номером або відкривають');
              load();
              return;
            }
            if (b.connector === 'link') {
              toast('Збережено: кнопка «Знайти на сайті» з’явиться в картках деталей');
              load();
              return;
            }
            toast('Збережено. Завантажуємо ціни…');
            await sync({ ...saved, offerCount: 0, enabled: true } as Supplier);
          }}
        />
      </Modal>
    </div>
  );
}
