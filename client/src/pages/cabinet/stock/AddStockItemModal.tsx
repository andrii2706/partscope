import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../../api';
import { Button, ErrorNote, Field, Input, Modal, Note } from '../../../components/ui';
import { partTitle } from '../../../lib/format';
import type { StockArticleMatch, StockItem } from '../../../types';
import { ArticlePicker } from './ArticlePicker';
import { numberOrNull, TOUCH } from './stockLabels';

interface Draft {
  priceUah: string;
  qtyOnHand: string;
  minQty: string;
  costUah: string;
  location: string;
}

const EMPTY_DRAFT: Draft = { priceUah: '', qtyOnHand: '', minQty: '', costUah: '', location: '' };

export function AddStockItemModal({
  open,
  onClose,
  onCreated,
  onOpenExisting,
  initialArticle = null,
  hint,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (item: StockItem) => void;
  onOpenExisting: (itemId: number) => void;
  /** Деталь уже обрано (напр. зі сторінки сканування); щоб змінити — перемонтуйте модалку через key */
  initialArticle?: StockArticleMatch | null;
  /** Підказка над формою, напр. «Код 123 прив’яжемо до нового товару» */
  hint?: string;
}) {
  const [article, setArticle] = useState<StockArticleMatch | null>(initialArticle);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft((d) => ({ ...d, [key]: e.target.value }));

  const close = () => {
    setArticle(null);
    setDraft(EMPTY_DRAFT);
    setError(null);
    onClose();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!article) return;
    setBusy(true);
    setError(null);
    try {
      const item = await api.station.stock.create({
        articleId: article.id,
        priceUah: numberOrNull(draft.priceUah) ?? 0,
        qtyOnHand: numberOrNull(draft.qtyOnHand) ?? 0,
        minQty: numberOrNull(draft.minQty) ?? 0,
        costUah: numberOrNull(draft.costUah),
        location: draft.location.trim() || null,
      });
      close();
      onCreated(item);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const existingId = article?.stockItemId ?? null;

  return (
    <Modal open={open} onClose={close} title="Новий товар на складі" wide>
      {!article ? (
        <div className="space-y-3">
          {hint && <Note>{hint}</Note>}
          <p className="text-sm text-muted">Знайдіть деталь у каталозі за номером — тоді її побачать у пошуку СТО й покупці.</p>
          <ArticlePicker onPick={setArticle} autoFocus />
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {hint && <Note>{hint}</Note>}
          <div className="flex items-start justify-between gap-3 rounded-xl bg-stone-100/80 p-3 text-sm">
            <span>
              <span className="font-semibold">{article.brand}</span> <span className="num">{article.number}</span>
              <span className="block text-muted">{partTitle(article)}</span>
            </span>
            <Button type="button" variant="ghost" size="sm" className={TOUCH} onClick={() => setArticle(null)}>
              Інша деталь
            </Button>
          </div>
          {existingId ? (
            <Note>
              Ця деталь уже є на складі.{' '}
              <button type="button" className="font-medium underline" onClick={() => onOpenExisting(existingId)}>
                Відкрити позицію
              </button>
            </Note>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Ціна продажу, ₴">
                  <Input value={draft.priceUah} onChange={set('priceUah')} inputMode="decimal" required className={TOUCH} />
                </Field>
                <Field label="Кількість, шт" hint="Проведемо як надходження">
                  <Input value={draft.qtyOnHand} onChange={set('qtyOnHand')} inputMode="numeric" className={TOUCH} />
                </Field>
                <Field label="Мінімум, шт" hint="Нижче — «Закінчується»">
                  <Input value={draft.minQty} onChange={set('minQty')} inputMode="numeric" className={TOUCH} />
                </Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Собівартість, ₴">
                  <Input value={draft.costUah} onChange={set('costUah')} inputMode="decimal" className={TOUCH} />
                </Field>
                <Field label="Місце на складі">
                  <Input value={draft.location} onChange={set('location')} placeholder="Стелаж A, комірка 3" className={TOUCH} />
                </Field>
              </div>
              {error && <ErrorNote>{error}</ErrorNote>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" className={TOUCH} onClick={close}>
                  Скасувати
                </Button>
                <Button variant="primary" loading={busy} className={TOUCH}>
                  Додати на склад
                </Button>
              </div>
            </>
          )}
        </form>
      )}
    </Modal>
  );
}
