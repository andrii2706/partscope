import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { PrintIcon } from '../components/icons';
import { Button, ErrorNote, Spinner, TOUCH } from '../components/ui';
import { formatPhone } from '../lib/clients';
import { formatMoney } from '../lib/estimates';
import type { DeliveryNote, DeliveryNoteParty } from '../types';

const issued = (iso: string) =>
  new Date(iso).toLocaleDateString('uk-UA', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Europe/Kyiv' });

const partyLine = (p: DeliveryNoteParty & { address?: string | null }) =>
  [p.city, p.address, p.phone ? formatPhone(p.phone) : null].filter(Boolean).join(' · ');

function Party({ title, party }: { title: string; party: DeliveryNoteParty & { address?: string | null } }) {
  return (
    <div>
      <div className="text-xs text-muted">{title}</div>
      <div className="font-semibold">{party.name}</div>
      {partyLine(party) && <div className="text-sm">{partyLine(party)}</div>}
    </div>
  );
}

function NoteTable({ note }: { note: DeliveryNote }) {
  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr className="border-y border-ink text-left text-xs">
          <th className="py-1.5 pr-2 font-medium">№</th>
          <th className="py-1.5 pr-2 font-medium">Артикул</th>
          <th className="py-1.5 pr-2 font-medium">Найменування</th>
          <th className="py-1.5 pr-2 font-medium">Од.</th>
          <th className="py-1.5 pr-2 text-right font-medium">К-сть</th>
          <th className="py-1.5 pr-2 text-right font-medium">Ціна</th>
          <th className="py-1.5 text-right font-medium">Сума</th>
        </tr>
      </thead>
      <tbody>
        {note.lines.map((line) => (
          <tr key={line.n} className="border-b border-line align-top">
            <td className="py-1.5 pr-2 tabular-nums">{line.n}</td>
            <td className="py-1.5 pr-2 whitespace-nowrap">{[line.brand, line.number].filter(Boolean).join(' ') || '—'}</td>
            <td className="py-1.5 pr-2">{line.name}</td>
            <td className="py-1.5 pr-2">{line.unit}</td>
            <td className="py-1.5 pr-2 text-right tabular-nums">{line.qty}</td>
            <td className="py-1.5 pr-2 text-right tabular-nums whitespace-nowrap">{formatMoney(line.priceUah)}</td>
            <td className="py-1.5 text-right tabular-nums whitespace-nowrap">{formatMoney(line.totalUah)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="font-semibold">
          <td colSpan={4} className="py-2 pr-2 text-right">
            Разом
          </td>
          <td className="py-2 pr-2 text-right tabular-nums">{note.totalQty}</td>
          <td />
          <td className="py-2 text-right tabular-nums whitespace-nowrap">{formatMoney(note.totalUah)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

function Signatures() {
  return (
    <div className="grid grid-cols-2 gap-8 pt-6 text-sm">
      <div>
        Відвантажив: <span className="inline-block w-full border-b border-ink pt-6" />
      </div>
      <div>
        Отримав: <span className="inline-block w-full border-b border-ink pt-6" />
      </div>
    </div>
  );
}

/** Видаткова накладна до замовлення постачальника (/print/orders/:id): документ для друку, не фіскальний чек */
export default function DeliveryNotePage() {
  const { id = '' } = useParams();
  const [note, setNote] = useState<DeliveryNote | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.station.orders
      .deliveryNote(Number(id))
      .then(setNote)
      .catch((e: ApiError) => setError(e.status === 404 ? 'Замовлення не знайдено' : e.message));
  }, [id]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!note) return <Spinner />;
  return (
    <div className="space-y-4">
      <div className="no-print flex justify-end">
        <Button variant="primary" icon={<PrintIcon />} className={TOUCH} onClick={() => window.print()}>
          Друкувати
        </Button>
      </div>
      <article className="space-y-5 rounded-xl bg-white p-6 ring-1 ring-line print:p-0 print:ring-0">
        <header>
          <h1 className="text-xl font-semibold">Видаткова накладна № {note.number}</h1>
          <p className="text-sm">від {issued(note.issuedAt)}</p>
        </header>
        <div className="grid gap-4 sm:grid-cols-2">
          <Party title="Постачальник" party={note.supplier} />
          <Party title="Покупець" party={note.buyer} />
        </div>
        <div className="overflow-x-auto">
          <NoteTable note={note} />
        </div>
        {note.comment && <p className="text-sm">Примітка: {note.comment}</p>}
        <p className="text-xs text-muted">Документ не є фіскальним чеком.</p>
        <Signatures />
      </article>
    </div>
  );
}
