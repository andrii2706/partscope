import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../../../api';
import { BoxIcon, CarIcon, LinkIcon, PlusIcon, PrintIcon, SearchIcon, TrashIcon, UserIcon } from '../../../components/icons';
import { Button, ErrorNote, Field, Input, Note, Spinner, Textarea, TOUCH } from '../../../components/ui';
import { nextStageAction, parseAmountInput, publicEstimatePath, stageMoves } from '../../../lib/estimates';
import { useToast } from '../../../lib/toast';
import type { EstimateDetail, EstimateInput, EstimateLine, EstimateLineInput, EstimateOrders, EstimateStage } from '../../../types';
import { LineGroup, TotalsCard, type LineActions } from './EstimateLines';
import { LabourModal } from './LabourModal';
import { OrderModal } from './OrderModal';
import { PartSearchModal } from './PartSearchModal';
import { StageBadge } from './StageBadge';

const MAX_MARKUP_PCT = 1000;

/** Дія над кошторисом: новий стан — на екран, помилка — у підказку; null — не вдалося */
type Run = (action: () => Promise<EstimateDetail>, okText?: string) => Promise<EstimateDetail | null>;

function useEstimate(id: number) {
  const [detail, setDetail] = useState<EstimateDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  useEffect(() => {
    setDetail(null);
    setError(null);
    api.station.estimates
      .get(id)
      .then(setDetail)
      .catch((e: ApiError) => setError(e.message));
  }, [id]);
  const run: Run = useCallback(
    async (action, okText) => {
      try {
        const updated = await action();
        setDetail(updated);
        if (okText) toast(okText);
        return updated;
      } catch (e) {
        toast((e as ApiError).message, 'error');
        return null;
      }
    },
    [toast],
  );
  return { detail, error, run };
}

function TextSetting({
  value,
  onSave,
  ...field
}: {
  value: string;
  label: string;
  placeholder: string;
  multiline?: boolean;
  disabled: boolean;
  onSave: (v: string) => void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => text.trim() !== value.trim() && onSave(text.trim());
  const common = {
    value: text,
    placeholder: field.placeholder,
    disabled: field.disabled,
    onChange: (e: { target: { value: string } }) => setText(e.target.value),
    onBlur: commit,
  };
  return (
    <Field label={field.label}>
      {field.multiline ? <Textarea {...common} maxLength={2000} /> : <Input {...common} maxLength={120} className={TOUCH} />}
    </Field>
  );
}

function MarkupSetting({ value, disabled, onSave }: { value: number; disabled: boolean; onSave: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const parsed = parseAmountInput(text);
    if (parsed === null || parsed > MAX_MARKUP_PCT) return setText(String(value));
    if (parsed !== value) onSave(parsed);
  };
  return (
    <Field label="Націнка на деталі, %" hint="Роботи — без націнки">
      <Input
        value={text}
        inputMode="decimal"
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        className={`w-28 ${TOUCH}`}
      />
    </Field>
  );
}

function Subject({ detail }: { detail: EstimateDetail }) {
  const { car, client } = detail;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
      <span className="inline-flex items-center gap-1">
        <CarIcon className="size-4" />
        {car ? [car.title, car.plate].filter(Boolean).join(' · ') : 'Без авто'}
      </span>
      {client && (
        <span className="inline-flex items-center gap-1">
          <UserIcon className="size-4" />
          {client.name}
        </span>
      )}
    </div>
  );
}

function ClientLinkActions({ token }: { token: string }) {
  const toast = useToast();
  const path = publicEstimatePath(token);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      toast('Посилання скопійовано — надішліть його клієнту');
    } catch {
      toast('Не вдалося скопіювати посилання', 'error');
    }
  };
  return (
    <>
      <Button variant="outline" icon={<LinkIcon />} className={TOUCH} onClick={() => void copy()}>
        Посилання для клієнта
      </Button>
      <Button variant="outline" icon={<PrintIcon />} className={TOUCH} onClick={() => window.open(`${path}?print=1`, '_blank', 'noopener')}>
        Друк
      </Button>
    </>
  );
}

function StageActions({ detail, run, onOrder }: { detail: EstimateDetail; run: Run; onOrder: () => void }) {
  const { estimate } = detail;
  const primary = nextStageAction(estimate.stage);
  const setStage = (stage: EstimateStage) => run(() => api.station.estimates.setStage(estimate.id, stage), 'Етап змінено');
  return (
    <div className="flex flex-wrap gap-2">
      {primary && (
        <Button variant="primary" className={TOUCH} onClick={() => (primary.kind === 'order' ? onOrder() : void setStage(primary.to))}>
          {primary.label}
        </Button>
      )}
      {stageMoves(estimate.stage).map((move) => (
        <Button key={move.to} variant="ghost" className={TOUCH} onClick={() => void setStage(move.to)}>
          {move.label}
        </Button>
      ))}
    </div>
  );
}

function AddLineActions({ detail, run, onSearch, onLabour }: { detail: EstimateDetail; run: Run; onSearch: () => void; onLabour: () => void }) {
  const toast = useToast();
  const hasModification = !!detail.car?.modificationId;
  const addKit = async () => {
    const updated = await run(() => api.station.estimates.fromKit(detail.estimate.id));
    if (!updated) return;
    const missing = updated.missing?.length ? ` Не знайшли: ${updated.missing.join(', ')}.` : '';
    toast(`Комплект ТО: додано позицій — ${updated.added ?? 0}.${missing}`);
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" icon={<SearchIcon />} className={TOUCH} onClick={onSearch}>
        Додати деталь
      </Button>
      <Button
        variant="outline"
        icon={<BoxIcon />}
        className={TOUCH}
        disabled={!hasModification}
        title={hasModification ? 'Олива, фільтри й свічки під модифікацію авто' : 'Прив’яжіть авто кошторису до моделі з каталогу'}
        onClick={() => void addKit()}
      >
        Комплект ТО
      </Button>
      <Button variant="outline" icon={<PlusIcon />} className={TOUCH} onClick={onLabour}>
        Додати роботу
      </Button>
    </div>
  );
}

function EditorBody({ detail, run }: { detail: EstimateDetail; run: Run }) {
  const { estimate, editable } = detail;
  const [searching, setSearching] = useState(false);
  const [addingLabour, setAddingLabour] = useState(false);
  const [orders, setOrders] = useState<EstimateOrders | null>(null);
  const navigate = useNavigate();
  const toast = useToast();

  const save = (patch: EstimateInput) => run(() => api.station.estimates.update(estimate.id, patch));
  const addLine = async (line: EstimateLineInput) =>
    (await run(() => api.station.estimates.addLine(estimate.id, line), 'Додано в кошторис')) !== null;
  const lineActions: LineActions = {
    editable,
    onSave: (line: EstimateLine, input) => void run(() => api.station.estimates.updateLine(estimate.id, line.id, input)),
    onRemove: (line: EstimateLine) => void run(() => api.station.estimates.removeLine(estimate.id, line.id)),
  };
  const order = async () => {
    try {
      const result = await api.station.estimates.order(estimate.id);
      await run(() => api.station.estimates.get(estimate.id));
      setOrders({ suppliers: result.suppliers, placed: result.placed });
    } catch (e) {
      toast((e as ApiError).message, 'error');
    }
  };
  const remove = async () => {
    if (!confirm(`Видалити кошторис «${estimate.title}»?`)) return;
    try {
      await api.station.estimates.remove(estimate.id);
      toast('Кошторис видалено');
      navigate('..');
    } catch (e) {
      toast((e as ApiError).message, 'error');
    }
  };

  const parts = detail.lines.filter((l) => l.kind === 'part');
  const labour = detail.lines.filter((l) => l.kind === 'labour');

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold break-words">{estimate.title}</h2>
          <StageBadge stage={estimate.stage} />
        </div>
        <Subject detail={detail} />
        <StageActions detail={detail} run={run} onOrder={() => void order()} />
      </div>

      {!editable && <Note tone="warn">Кошторис закрито. Щоб змінити рядки, поверніть його в роботу чи в чернетку.</Note>}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-5">
          {editable && <AddLineActions detail={detail} run={run} onSearch={() => setSearching(true)} onLabour={() => setAddingLabour(true)} />}
          <LineGroup title="Деталі" lines={parts} empty="Додайте деталі з пошуку або комплект ТО." actions={lineActions} />
          <LineGroup title="Роботи" lines={labour} empty="Додайте роботи: назва, нормогодини й ціна." actions={lineActions} />
        </div>
        <aside className="space-y-4">
          <TotalsCard totals={detail.totals} markupPct={estimate.markupPct} />
          <MarkupSetting value={estimate.markupPct} disabled={!editable} onSave={(markupPct) => void save({ markupPct })} />
          <TextSetting
            label="Назва"
            placeholder="ТО-60"
            value={estimate.title}
            disabled={!editable}
            onSave={(title) => title && void save({ title })}
          />
          <TextSetting
            label="Примітка для клієнта"
            placeholder="Бачить клієнт за посиланням"
            multiline
            value={estimate.notes ?? ''}
            disabled={!editable}
            onSave={(notes) => void save({ notes: notes || null })}
          />
          <div className="flex flex-wrap gap-2">
            <ClientLinkActions token={estimate.publicToken} />
            <Button variant="danger" icon={<TrashIcon />} className={TOUCH} onClick={() => void remove()}>
              Видалити
            </Button>
          </div>
        </aside>
      </div>

      <PartSearchModal open={searching} modificationId={detail.car?.modificationId ?? null} onClose={() => setSearching(false)} onAdd={addLine} />
      <LabourModal open={addingLabour} onClose={() => setAddingLabour(false)} onAdd={addLine} />
      <OrderModal orders={orders} onClose={() => setOrders(null)} />
    </div>
  );
}

/** Редактор кошторису: деталі й роботи, націнка, етапи, посилання й друк для клієнта */
export function EstimateEditor() {
  const id = Number(useParams().id);
  const { detail, error, run } = useEstimate(id);
  return (
    <div className="space-y-4">
      <Link to=".." className="inline-flex min-h-11 items-center text-sm text-muted hover:text-ink sm:min-h-0">
        ← Усі кошториси
      </Link>
      {error ? <ErrorNote>{error}</ErrorNote> : !detail ? <Spinner /> : <EditorBody detail={detail} run={run} />}
    </div>
  );
}
