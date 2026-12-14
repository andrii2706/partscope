import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../../api';
import { PlusIcon, SearchIcon, UsersIcon } from '../../../components/icons';
import { Badge, Button, Card, Chip, EmptyState, ErrorNote, Input, Spinner, TOUCH } from '../../../components/ui';
import { useAuth } from '../../../lib/auth';
import { CLIENT_KIND_LABEL, formatPhone } from '../../../lib/clients';
import { useToast } from '../../../lib/toast';
import type { Client, ClientListItem, StationKind } from '../../../types';
import { ClientDrawer } from './ClientDrawer';
import { ClientFormModal } from './ClientFormModal';
import { ClientImportModal } from './ClientImportModal';

const SEARCH_DEBOUNCE_MS = 250;
/** Стільки клієнтів сервер віддає за раз (LIST_LIMIT у clientService) */
const LIST_LIMIT = 500;

const EMPTY_HINT: Record<StationKind, string> = {
  sto: 'Додайте клієнта тут або в гаражі — «Новий клієнт» у картці авто. Клієнти з’являються й тоді, коли ви створюєте авто з онлайн-запису. Можна завантажити таблицю.',
  shop: 'Додайте СТО, магазини й приватних покупців — з персональною знижкою та мітками. Можна завантажити таблицю з Excel.',
};

function Tags({ tags }: { tags: string[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {tags.map((tag) => (
        <Badge key={tag}>{tag}</Badge>
      ))}
    </span>
  );
}

/** Друга колонка: у постачальника — тип і знижка, у СТО — кількість авто */
function clientDetail(client: ClientListItem, stationKind: StationKind): string {
  if (stationKind === 'sto') return client.carCount ? `авто: ${client.carCount}` : 'без авто';
  return [CLIENT_KIND_LABEL[client.kind], client.discountPct ? `знижка ${client.discountPct} %` : null].filter(Boolean).join(' · ');
}

function ClientTable({ clients, stationKind, onOpen }: { clients: ClientListItem[]; stationKind: StationKind; onOpen: (id: number) => void }) {
  return (
    <Card className="hidden overflow-hidden md:block">
      <table className="w-full text-sm">
        <thead className="bg-stone-50 text-left text-xs text-muted">
          <tr>
            <th className="px-4 py-2 font-medium">Клієнт</th>
            <th className="px-4 py-2 font-medium">Телефон</th>
            <th className="px-4 py-2 font-medium">{stationKind === 'sto' ? 'Авто' : 'Тип і знижка'}</th>
            <th className="px-4 py-2 font-medium">Мітки</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {clients.map((client) => (
            <tr key={client.id} className="transition-colors hover:bg-stone-50">
              <td className="px-4 py-2.5">
                <button type="button" className="text-left font-medium hover:text-accent" onClick={() => onOpen(client.id)}>
                  {client.name}
                </button>
                {client.city && <span className="block text-xs text-muted">{client.city}</span>}
              </td>
              <td className="px-4 py-2.5 whitespace-nowrap tabular-nums">{formatPhone(client.phone) || '—'}</td>
              <td className="px-4 py-2.5 text-muted">{clientDetail(client, stationKind)}</td>
              <td className="px-4 py-2.5">
                <Tags tags={client.tags} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function ClientCards({ clients, stationKind, onOpen }: { clients: ClientListItem[]; stationKind: StationKind; onOpen: (id: number) => void }) {
  return (
    <ul className="space-y-2 md:hidden">
      {clients.map((client) => (
        <li key={client.id}>
          <button type="button" onClick={() => onOpen(client.id)} className="w-full space-y-1.5 rounded-xl bg-white p-3 text-left ring-1 ring-line">
            <span className="flex items-start justify-between gap-2">
              <span className="min-w-0 truncate font-medium">{client.name}</span>
              <span className="shrink-0 text-sm tabular-nums text-muted">{formatPhone(client.phone)}</span>
            </span>
            <span className="block text-sm text-muted">{[clientDetail(client, stationKind), client.city].filter(Boolean).join(' · ')}</span>
            {client.tags.length > 0 && <Tags tags={client.tags} />}
          </button>
        </li>
      ))}
    </ul>
  );
}

function TagFilter({ tags, active, onChange }: { tags: string[]; active: string | null; onChange: (tag: string | null) => void }) {
  if (!tags.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <Chip active={!active} onClick={() => onChange(null)} className={TOUCH}>
        Усі
      </Chip>
      {tags.map((tag) => (
        <Chip key={tag} active={active === tag} onClick={() => onChange(active === tag ? null : tag)} className={TOUCH}>
          {tag}
        </Chip>
      ))}
    </div>
  );
}

/** База клієнтів: у постачальника — покупці зі знижками, у СТО — власники авто */
export default function ClientsPage() {
  const { user } = useAuth();
  const stationKind: StationKind = user?.stationKind ?? 'sto';
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [clients, setClients] = useState<ClientListItem[] | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ open: boolean; client: Client | null }>({ open: false, client: null });
  const [openId, setOpenId] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [importing, setImporting] = useState(false);
  const toast = useToast();

  const load = useCallback(() => {
    api.station.clients
      .list({ q: q || undefined, tag: tag ?? undefined })
      .then(setClients)
      .catch((e: ApiError) => setError(e.message));
    api.station.clients
      .tags()
      .then(setTags)
      .catch(() => {});
  }, [q, tag]);

  useEffect(() => {
    const timer = setTimeout(load, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [load]);

  const openNew = () => setForm({ open: true, client: null });
  const closeForm = () => setForm({ open: false, client: null });
  const saved = (client: Client) => {
    closeForm();
    toast('Збережено');
    setReloadKey((k) => k + 1);
    setOpenId(client.id);
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1 basis-64">
          <SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Пошук: ім’я, телефон, email, мітка" className={`pl-9 ${TOUCH}`} />
        </div>
        <Button variant="outline" className={TOUCH} onClick={() => setImporting(true)}>
          Імпорт
        </Button>
        <Button variant="primary" icon={<PlusIcon />} className={TOUCH} onClick={openNew}>
          Додати клієнта
        </Button>
      </div>
      <TagFilter tags={tags} active={tag} onChange={setTag} />
      {error && <ErrorNote>{error}</ErrorNote>}
      {!clients ? (
        <Spinner />
      ) : clients.length === 0 ? (
        <EmptyState icon={<UsersIcon className="size-10" />} title={q || tag ? 'Нічого не знайдено' : 'Поки немає клієнтів'}>
          {!q && !tag && EMPTY_HINT[stationKind]}
        </EmptyState>
      ) : (
        <>
          <ClientTable clients={clients} stationKind={stationKind} onOpen={setOpenId} />
          <ClientCards clients={clients} stationKind={stationKind} onOpen={setOpenId} />
          {clients.length >= LIST_LIMIT && (
            <p className="text-center text-sm text-muted">Показано перші {LIST_LIMIT} клієнтів — уточніть пошук або оберіть мітку.</p>
          )}
        </>
      )}

      {form.open && (
        <ClientFormModal
          open
          client={form.client}
          stationKind={stationKind}
          onClose={closeForm}
          onSaved={saved}
          onOpenExisting={(id) => {
            closeForm();
            setOpenId(id);
          }}
        />
      )}
      <ClientDrawer
        id={openId}
        stationKind={stationKind}
        reloadKey={reloadKey}
        onClose={() => setOpenId(null)}
        onEdit={(card) => {
          setOpenId(null);
          setForm({ open: true, client: card.client });
        }}
        onDeleted={() => {
          setOpenId(null);
          load();
        }}
      />
      <ClientImportModal open={importing} onClose={() => setImporting(false)} onImported={load} />
    </div>
  );
}
