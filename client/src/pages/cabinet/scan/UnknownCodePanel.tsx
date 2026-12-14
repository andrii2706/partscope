import { useState } from 'react';
import { api, ApiError } from '../../../api';
import { LinkIcon, PlusIcon } from '../../../components/icons';
import { Button, Modal, Note } from '../../../components/ui';
import { useToast } from '../../../lib/toast';
import type { StockArticleMatch, StockItem } from '../../../types';
import { AddStockItemModal } from '../stock/AddStockItemModal';
import { ArticlePicker } from '../stock/ArticlePicker';
import { TOUCH } from '../stock/stockLabels';

type Step = { kind: 'idle' } | { kind: 'bind' } | { kind: 'create'; article: StockArticleMatch | null };

/**
 * Невідомий код: прив’язати його як штрихкод до товару, що вже є на складі (пошук за номером деталі),
 * або створити новий товар із цим кодом.
 */
export function UnknownCodePanel({
  code,
  onResolved,
  onBusyChange,
}: {
  code: string;
  onResolved: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [step, setStepState] = useState<Step>({ kind: 'idle' });
  const toast = useToast();

  const setStep = (next: Step) => {
    setStepState(next);
    onBusyChange(next.kind !== 'idle');
  };

  const bindTo = async (itemId: number, title: string) => {
    try {
      await api.station.stock.addBarcode(itemId, code);
      toast(`Код прив’язано: ${title}`);
      setStep({ kind: 'idle' });
      onResolved();
    } catch (err) {
      toast((err as ApiError).message, 'error');
    }
  };

  const pick = (article: StockArticleMatch) => {
    const title = `${article.brand} ${article.number}`;
    if (article.stockItemId) void bindTo(article.stockItemId, title);
    else setStep({ kind: 'create', article });
  };

  const created = (item: StockItem) => void bindTo(item.id, `${item.brand} ${item.number}`);

  return (
    <Note tone="warn">
      <div className="space-y-3">
        <p>
          <span aria-hidden>○</span> Код <span className="num font-semibold">{code}</span> не знайдено на складі.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" icon={<LinkIcon />} className={TOUCH} onClick={() => setStep({ kind: 'bind' })}>
            Прив’язати до товару
          </Button>
          <Button variant="outline" icon={<PlusIcon />} className={TOUCH} onClick={() => setStep({ kind: 'create', article: null })}>
            Створити товар
          </Button>
        </div>
      </div>

      <Modal open={step.kind === 'bind'} onClose={() => setStep({ kind: 'idle' })} title="Прив’язати код до товару" wide>
        <div className="space-y-3">
          <p className="text-sm text-muted">
            Знайдіть деталь за номером — код <span className="num">{code}</span> стане її штрихкодом. Якщо деталі ще немає на складі, ми запропонуємо
            її додати.
          </p>
          <ArticlePicker onPick={pick} autoFocus />
        </div>
      </Modal>

      {step.kind === 'create' && (
        <AddStockItemModal
          key={step.article?.id ?? 'new'}
          open
          initialArticle={step.article}
          hint={`Після збереження код ${code} прив’яжемо до цього товару.`}
          onClose={() => setStep({ kind: 'idle' })}
          onCreated={created}
          onOpenExisting={(itemId) => void bindTo(itemId, 'наявний товар')}
        />
      )}
    </Note>
  );
}
