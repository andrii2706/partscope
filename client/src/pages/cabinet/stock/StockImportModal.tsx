import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../../api';
import { Badge, Button, ErrorNote, Field, Input, Modal, Note } from '../../../components/ui';
import { formatPrice, partTitle } from '../../../lib/format';
import { useToast } from '../../../lib/toast';
import type { StockArticleMatch, StockFileImportOutcome, StockImportLine } from '../../../types';
import { ArticlePicker } from './ArticlePicker';
import { TOUCH } from './stockLabels';

type Resolution = { status: 'pending' } | { status: 'skipped' } | { status: 'matched'; article: StockArticleMatch };

function summary(outcome: StockFileImportOutcome): string {
  const parts = [`оновлено ${outcome.updated}`, `нових ${outcome.created}`];
  if (outcome.skipped) parts.push(`пропущено без номера чи ціни: ${outcome.skipped}`);
  return `Рядків у файлі: ${outcome.total} — ${parts.join(', ')}.`;
}

function UnmatchedRow({ line, resolution, onResolve }: { line: StockImportLine; resolution: Resolution; onResolve: (r: Resolution) => void }) {
  const [picking, setPicking] = useState(false);
  const pick = (article: StockArticleMatch) => {
    setPicking(false);
    onResolve({ status: 'matched', article });
  };

  return (
    <li className="space-y-2 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="min-w-0">
          <span className="font-medium">{line.brand ?? 'Без бренду'}</span> <span className="num">{line.number}</span>
          <span className="block text-xs text-muted">
            {[line.name, formatPrice(line.priceUah), line.quantity !== null ? `${line.quantity} шт` : null].filter(Boolean).join(' · ')}
          </span>
        </span>
        {resolution.status === 'matched' && <Badge tone="ok">● Зіставлено</Badge>}
        {resolution.status === 'skipped' && <Badge>○ Пропущено</Badge>}
      </div>
      {resolution.status === 'matched' && (
        <p className="text-xs">
          → {resolution.article.brand} <span className="num">{resolution.article.number}</span>, {partTitle(resolution.article)}
        </p>
      )}
      {picking ? (
        <ArticlePicker initialQuery={line.number} onPick={pick} autoFocus />
      ) : (
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" className={TOUCH} onClick={() => setPicking(true)}>
            {resolution.status === 'matched' ? 'Змінити' : 'Зіставити'}
          </Button>
          {resolution.status !== 'skipped' && (
            <Button type="button" size="sm" variant="ghost" className={TOUCH} onClick={() => onResolve({ status: 'skipped' })}>
              Пропустити
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

export function StockImportModal({ open, onClose, onImported }: { open: boolean; onClose: () => void; onImported: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [outcome, setOutcome] = useState<StockFileImportOutcome | null>(null);
  const [resolutions, setResolutions] = useState<Resolution[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const close = () => {
    setFile(null);
    setOutcome(null);
    setResolutions([]);
    setError(null);
    onClose();
  };

  const upload = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.station.stock.importFile(file);
      setOutcome(result);
      setResolutions(result.unmatched.map(() => ({ status: 'pending' })));
      onImported();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const matchedCount = resolutions.filter((r) => r.status === 'matched').length;

  const saveMatched = async () => {
    if (!outcome) return;
    const items = outcome.unmatched.flatMap((line, i) => {
      const r = resolutions[i]!;
      if (r.status !== 'matched') return [];
      const { priceUah, quantity, costUah, minQty, location } = line;
      return [{ articleId: r.article.id, priceUah, quantity, costUah, minQty, location }];
    });
    setBusy(true);
    setError(null);
    try {
      const saved = await api.station.stock.resolveImport(items);
      toast(`Збережено: оновлено ${saved.updated}, нових ${saved.created}`);
      onImported();
      close();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title="Імпорт залишків" wide>
      {!outcome ? (
        <form onSubmit={upload} className="space-y-4">
          <p className="text-sm text-muted">
            Excel (.xlsx) або CSV. Потрібні колонки з номером деталі й ціною; також розуміємо бренд, кількість, мінімум, собівартість і місце.
            Кількість у файлі — фактичний залишок: різниця потрапить у журнал як інвентаризація.
          </p>
          <Field label="Файл залишків">
            <Input
              type="file"
              accept=".xlsx,.csv,.txt"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className={`py-2 ${TOUCH} h-auto`}
              required
            />
          </Field>
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" className={TOUCH} onClick={close}>
              Скасувати
            </Button>
            <Button variant="primary" loading={busy} disabled={!file} className={TOUCH}>
              Завантажити
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <Note tone="ok">{summary(outcome)}</Note>
          {outcome.unmatched.length > 0 && (
            <>
              <p className="text-sm">
                <b>Не знайшли в каталозі: {outcome.unmatched.length}.</b> Зіставте кожен рядок з деталлю за номером або пропустіть.
              </p>
              <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
                {outcome.unmatched.map((line, i) => (
                  <UnmatchedRow
                    key={`${line.number}-${i}`}
                    line={line}
                    resolution={resolutions[i]!}
                    onResolve={(r) => setResolutions((all) => all.map((x, j) => (j === i ? r : x)))}
                  />
                ))}
              </ul>
            </>
          )}
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant={matchedCount ? 'ghost' : 'primary'} className={TOUCH} onClick={close}>
              Готово
            </Button>
            {matchedCount > 0 && (
              <Button variant="primary" loading={busy} className={TOUCH} onClick={saveMatched}>
                Зберегти зіставлені ({matchedCount})
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
