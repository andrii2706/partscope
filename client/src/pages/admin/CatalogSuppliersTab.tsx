import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../api';
import { EditIcon, PlusIcon, RefreshIcon, TrashIcon } from '../../components/icons';
import { SupplierForm } from '../../components/SupplierForm';
import { Badge, Button, IconButton, Modal, Spinner } from '../../components/ui';
import { useToast } from '../../lib/toast';
import type { Supplier } from '../../types';

/** Постачальники платформи — список, з якого СТО обирають своїх */
export function CatalogSuppliersTab({ token }: { token: string }) {
  const admin = api.admin(token);
  const [list, setList] = useState<Supplier[] | null>(null);
  const [form, setForm] = useState<{ open: boolean; s: Supplier | null }>({ open: false, s: null });
  const [syncing, setSyncing] = useState<number | null>(null);
  const toast = useToast();
  const load = useCallback(() => {
    api
      .admin(token)
      .suppliers()
      .then(setList)
      .catch(() => setList([]));
  }, [token]);
  useEffect(load, [load]);

  const sync = async (id: number) => {
    setSyncing(id);
    try {
      const r = await admin.syncSupplier(id);
      toast(`Оновлено: ${r.matched} з ${r.total} позицій${r.created ? `, нових деталей у каталозі: ${r.created}` : ''}`);
    } catch (e) {
      toast((e as ApiError).message, 'error');
    } finally {
      setSyncing(null);
      load();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">Ці постачальники доступні всім СТО (кожне може вимкнути непотрібних у своєму кабінеті).</p>
        <Button variant="primary" icon={<PlusIcon />} onClick={() => setForm({ open: true, s: null })}>
          Додати постачальника
        </Button>
      </div>
      {!list ? (
        <Spinner />
      ) : (
        <div className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
          {list.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-stone-50">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{s.name}</span>
                  {s.isDemo && <Badge>демо</Badge>}
                  {s.lastSyncStatus === 'error' && <Badge tone="danger">помилка</Badge>}
                </div>
                <div className="text-xs text-muted">
                  {s.offerCount.toLocaleString('uk-UA')} позицій
                  {s.connector === 'feed'
                    ? ` · ${s.feedUrl}`
                    : s.connector === 'link'
                      ? ' · лише посилання на сайт'
                      : s.connector === 'api'
                        ? ` · API ${s.apiConfig?.url ?? ''}`
                        : ' · згенеровані ціни'}
                </div>
                {s.lastSyncStatus === 'error' && <div className="text-xs text-red-600">{s.lastSyncMessage}</div>}
              </div>
              {s.connector !== 'demo' && (
                <div className="flex shrink-0 gap-0.5">
                  {s.connector === 'feed' && (
                    <IconButton label="Оновити ціни" tone="accent" onClick={() => sync(s.id)} disabled={syncing === s.id}>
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
                      if (!confirm(`Видалити «${s.name}» для всіх СТО?`)) return;
                      await admin.deleteSupplier(s.id);
                      load();
                    }}
                  >
                    <TrashIcon />
                  </IconButton>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <Modal open={form.open} onClose={() => setForm({ open: false, s: null })} title={form.s ? form.s.name : 'Новий постачальник платформи'} wide>
        <SupplierForm
          key={form.s?.id ?? 'new'}
          initial={form.s}
          onPreview={admin.previewFeed}
          onPreviewApi={admin.previewApi}
          onCancel={() => setForm({ open: false, s: null })}
          onSave={async (b) => {
            const r = form.s ? await admin.updateSupplier(form.s.id, b) : await admin.createSupplier(b);
            setForm({ open: false, s: null });
            if (b.connector === 'feed') await sync(r.id);
            else load();
          }}
        />
      </Modal>
    </div>
  );
}
