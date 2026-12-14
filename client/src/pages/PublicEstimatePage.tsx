import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { PhoneIcon, PrintIcon } from '../components/icons';
import { Badge, Button, ErrorNote, Spinner, TOUCH } from '../components/ui';
import { formatPhone } from '../lib/clients';
import { formatMoney, STAGE_VIEW } from '../lib/estimates';
import type { PublicEstimate } from '../types';

type PublicLine = PublicEstimate['lines'][number];

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Kyiv' });

const partNumber = (line: PublicLine) => [line.brand, line.number].filter(Boolean).join(' ');

function StationHeader({ station }: { station: PublicEstimate['station'] }) {
  return (
    <div className="space-y-1">
      <div className="text-lg font-semibold">{station.name}</div>
      <div className="text-sm text-muted">{[station.city, station.address].filter(Boolean).join(', ')}</div>
      {station.phone && (
        <a href={`tel:${station.phone}`} className="inline-flex min-h-11 items-center gap-1 text-sm text-accent hover:underline sm:min-h-0">
          <PhoneIcon className="size-3.5" />
          {formatPhone(station.phone)}
        </a>
      )}
    </div>
  );
}

function LinesTable({ title, lines }: { title: string; lines: PublicLine[] }) {
  if (!lines.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted">
          <tr className="border-b border-line">
            <th className="py-2 pr-2 font-medium">Назва</th>
            <th className="py-2 px-2 text-right font-medium whitespace-nowrap">К-сть</th>
            <th className="py-2 px-2 text-right font-medium max-sm:hidden">Ціна</th>
            <th className="py-2 pl-2 text-right font-medium">Сума</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {lines.map((line, i) => (
            <tr key={i} className="align-top">
              <td className="py-2 pr-2">
                <span className="block break-words">{line.name}</span>
                {partNumber(line) && <span className="block text-xs text-muted">{partNumber(line)}</span>}
              </td>
              <td className="py-2 px-2 text-right tabular-nums">{String(line.qty).replace('.', ',')}</td>
              <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap max-sm:hidden">{formatMoney(line.unitPriceUah)}</td>
              <td className="py-2 pl-2 text-right tabular-nums whitespace-nowrap">{formatMoney(line.totalUah)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Totals({ totals }: { totals: PublicEstimate['totals'] }) {
  return (
    <div className="ml-auto max-w-xs space-y-1 text-sm">
      <div className="flex justify-between gap-3 text-muted">
        <span>Деталі</span>
        <span className="tabular-nums">{formatMoney(totals.partsUah)}</span>
      </div>
      <div className="flex justify-between gap-3 text-muted">
        <span>Роботи</span>
        <span className="tabular-nums">{formatMoney(totals.labourUah)}</span>
      </div>
      <div className="flex justify-between gap-3 border-t border-line pt-2 text-base font-semibold">
        <span>Разом</span>
        <span className="tabular-nums">{formatMoney(totals.totalUah)}</span>
      </div>
    </div>
  );
}

function EstimateDocument({ estimate }: { estimate: PublicEstimate }) {
  const stage = STAGE_VIEW[estimate.stage];
  const subject = [estimate.car ? [estimate.car.title, estimate.car.plate].filter(Boolean).join(' · ') : null, estimate.client?.name].filter(Boolean);
  return (
    <article className="space-y-6 rounded-xl bg-white p-5 ring-1 ring-line print:p-0 print:ring-0">
      <StationHeader station={estimate.station} />
      <div className="space-y-1 border-t border-line pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold">Кошторис: {estimate.title}</h1>
          <Badge tone={stage.tone}>
            <span aria-hidden>{stage.sign}</span> {stage.label}
          </Badge>
        </div>
        <div className="text-sm text-muted">від {dateLabel(estimate.createdAt)}</div>
        {subject.length > 0 && <div className="text-sm">{subject.join(' · ')}</div>}
      </div>
      <LinesTable title="Деталі" lines={estimate.lines.filter((l) => l.kind === 'part')} />
      <LinesTable title="Роботи" lines={estimate.lines.filter((l) => l.kind === 'labour')} />
      {estimate.lines.length === 0 && <p className="text-sm text-muted">Кошторис ще складається.</p>}
      <Totals totals={estimate.totals} />
      {estimate.notes && <p className="whitespace-pre-line rounded-lg bg-stone-50 p-3 text-sm">{estimate.notes}</p>}
    </article>
  );
}

/** Кошторис для клієнта за посиланням /e/:token — лише перегляд і друк; ?print=1 одразу відкриває друк */
export default function PublicEstimatePage() {
  const { token = '' } = useParams();
  const [params] = useSearchParams();
  const autoPrint = params.get('print') === '1';
  const [estimate, setEstimate] = useState<PublicEstimate | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.public
      .estimate(token)
      .then(setEstimate)
      .catch((e: ApiError) => setError(e.status === 404 ? 'Кошторис не знайдено. Перевірте посилання або зверніться на СТО.' : e.message));
  }, [token]);

  useEffect(() => {
    if (estimate && autoPrint) window.print();
  }, [estimate, autoPrint]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!estimate) return <Spinner />;
  return (
    <div className="space-y-4">
      <div className="no-print flex justify-end">
        <Button variant="outline" icon={<PrintIcon />} className={TOUCH} onClick={() => window.print()}>
          Друкувати
        </Button>
      </div>
      <EstimateDocument estimate={estimate} />
    </div>
  );
}
