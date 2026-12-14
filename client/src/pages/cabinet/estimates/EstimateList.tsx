import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../../api';
import { PlusIcon, ReceiptIcon, SearchIcon } from '../../../components/icons';
import { Card, Chip, EmptyState, ErrorNote, Input, Button, Spinner, TOUCH } from '../../../components/ui';
import { formatMoney, STAGE_ORDER, STAGE_VIEW } from '../../../lib/estimates';
import type { EstimateStage, EstimateSummary } from '../../../types';
import { NewEstimateModal } from './NewEstimateModal';
import { StageBadge } from './StageBadge';

const SEARCH_DEBOUNCE_MS = 250;

const updated = (iso: string) => new Date(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short', timeZone: 'Europe/Kyiv' });

const carLine = (e: EstimateSummary) => [e.carTitle, e.carPlate].filter(Boolean).join(' · ');

function useEstimates(stage: EstimateStage | null, q: string) {
  const [estimates, setEstimates] = useState<EstimateSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      api.station.estimates
        .list({ stage: stage ?? undefined, q: q.trim() || undefined })
        .then((rows) => {
          if (cancelled) return;
          setEstimates(rows);
          setError(null);
        })
        .catch((e: ApiError) => !cancelled && setError(e.message));
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [stage, q]);
  return { estimates, error };
}

function StageFilter({ active, onChange }: { active: EstimateStage | null; onChange: (stage: EstimateStage | null) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Chip active={!active} onClick={() => onChange(null)} className={TOUCH}>
        Усі
      </Chip>
      {STAGE_ORDER.map((stage) => (
        <Chip key={stage} active={active === stage} onClick={() => onChange(active === stage ? null : stage)} className={TOUCH}>
          {STAGE_VIEW[stage].sign} {STAGE_VIEW[stage].label}
        </Chip>
      ))}
    </div>
  );
}

function EstimateTable({ estimates, onOpen }: { estimates: EstimateSummary[]; onOpen: (id: number) => void }) {
  return (
    <Card className="hidden overflow-hidden md:block">
      <table className="w-full text-sm">
        <thead className="bg-stone-50 text-left text-xs text-muted">
          <tr>
            <th className="px-4 py-2 font-medium">Кошторис</th>
            <th className="px-4 py-2 font-medium">Авто й клієнт</th>
            <th className="px-4 py-2 font-medium">Етап</th>
            <th className="px-4 py-2 text-right font-medium">Сума</th>
            <th className="px-4 py-2 text-right font-medium">Змінено</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {estimates.map((e) => (
            <tr key={e.id} className="cursor-pointer transition-colors hover:bg-stone-50" onClick={() => onOpen(e.id)}>
              <td className="px-4 py-2.5 font-medium">{e.title}</td>
              <td className="px-4 py-2.5 text-muted">
                <span className="block">{carLine(e) || '—'}</span>
                {e.clientName && <span className="block text-xs">{e.clientName}</span>}
              </td>
              <td className="px-4 py-2.5">
                <StageBadge stage={e.stage} />
              </td>
              <td className="px-4 py-2.5 text-right font-medium tabular-nums whitespace-nowrap">{formatMoney(e.totalUah)}</td>
              <td className="px-4 py-2.5 text-right text-muted whitespace-nowrap">{updated(e.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function EstimateCards({ estimates, onOpen }: { estimates: EstimateSummary[]; onOpen: (id: number) => void }) {
  return (
    <ul className="space-y-2 md:hidden">
      {estimates.map((e) => (
        <li key={e.id}>
          <button type="button" onClick={() => onOpen(e.id)} className="w-full space-y-1.5 rounded-xl bg-white p-3 text-left ring-1 ring-line">
            <span className="flex items-start justify-between gap-2">
              <span className="min-w-0 truncate font-medium">{e.title}</span>
              <span className="shrink-0 font-medium tabular-nums">{formatMoney(e.totalUah)}</span>
            </span>
            <span className="block text-sm text-muted">{[carLine(e), e.clientName].filter(Boolean).join(' · ') || 'Без авто'}</span>
            <span className="flex items-center justify-between gap-2 text-xs text-muted">
              <StageBadge stage={e.stage} />
              {updated(e.updatedAt)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const isStage = (v: string | null): v is EstimateStage => !!v && (STAGE_ORDER as string[]).includes(v);

/** Список кошторисів: фільтр за етапом (у ?stage=), пошук за назвою, авто, номером чи клієнтом */
export function EstimateList() {
  const [params, setParams] = useSearchParams();
  const stageParam = params.get('stage');
  const stage = isStage(stageParam) ? stageParam : null;
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const { estimates, error } = useEstimates(stage, q);
  const navigate = useNavigate();

  const setStage = (next: EstimateStage | null) => setParams(next ? { stage: next } : {}, { replace: true });
  const open = (id: number) => navigate(String(id));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Кошториси</h2>
        <Button variant="primary" icon={<PlusIcon />} className={TOUCH} onClick={() => setCreating(true)}>
          Новий кошторис
        </Button>
      </div>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Назва, авто, номер чи клієнт" className={`pl-9 ${TOUCH}`} />
      </div>
      <StageFilter active={stage} onChange={setStage} />
      {error && <ErrorNote>{error}</ErrorNote>}
      {!estimates ? (
        !error && <Spinner />
      ) : estimates.length === 0 ? (
        <EmptyState icon={<ReceiptIcon className="size-8" />} title={stage || q ? 'Нічого не знайшли' : 'Кошторисів ще немає'}>
          Складіть кошторис з деталей і робіт, додайте комплект ТО одним натиском і надішліть клієнту посилання на погодження.
        </EmptyState>
      ) : (
        <>
          <EstimateTable estimates={estimates} onOpen={open} />
          <EstimateCards estimates={estimates} onOpen={open} />
        </>
      )}
      <NewEstimateModal open={creating} onClose={() => setCreating(false)} onCreated={open} />
    </div>
  );
}
