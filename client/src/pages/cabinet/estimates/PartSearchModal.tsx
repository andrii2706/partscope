import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../../api';
import { SearchIcon } from '../../../components/icons';
import { Badge, Button, ErrorNote, Input, Modal, Spinner, TOUCH } from '../../../components/ui';
import { formatMoney, partLineName } from '../../../lib/estimates';
import { deliveryLabel } from '../../../lib/format';
import type { ArticleCard, ArticleDetail, EstimateLineInput, Offer } from '../../../types';

const RESULT_LIMIT = 20;

/** Усі групи результатів пошуку одним списком, без повторів */
function flattenResults(groups: Array<{ items: ArticleCard[] }>): ArticleCard[] {
  const byId = new Map<number, ArticleCard>();
  for (const article of groups.flatMap((g) => g.items)) if (!byId.has(article.id)) byId.set(article.id, article);
  return [...byId.values()];
}

const partLine = (article: ArticleDetail, offer: Offer | null): EstimateLineInput => ({
  kind: 'part',
  articleId: article.id,
  supplierId: offer?.supplierId ?? null,
  name: partLineName(article),
  qty: 1,
  unitPriceUah: offer?.priceUah ?? 0,
});

function OfferPicker({ article, onPick, busy }: { article: ArticleDetail; onPick: (offer: Offer | null) => void; busy: boolean }) {
  const inStock = article.offers.filter((o) => o.quantity > 0);
  return (
    <div className="space-y-2 rounded-xl bg-stone-50 p-3">
      {inStock.length === 0 && <p className="text-sm text-muted">○ Немає в наявності у ваших постачальників</p>}
      <ul className="space-y-1.5">
        {inStock.map((o) => (
          <li key={o.supplierId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-line">
            <span className="min-w-0">
              <span className="block font-medium">{formatMoney(o.priceUah)}</span>
              <span className="block text-xs text-muted">
                {o.supplier} · {o.quantity} шт · {deliveryLabel(o.deliveryDays)}
              </span>
            </span>
            <Button size="sm" variant="outline" className={TOUCH} disabled={busy} onClick={() => onPick(o)}>
              Додати
            </Button>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="ghost" className={TOUCH} disabled={busy} onClick={() => onPick(null)}>
        Додати без постачальника
      </Button>
    </div>
  );
}

/**
 * Деталь у кошторис: звичайний пошук PartScope (народні назви, номери) з урахуванням авто кошторису.
 * Пошук рахується як і в розділі «Пошук»; ціни — від постачальників кабінету.
 */
export function PartSearchModal({
  open,
  modificationId,
  onClose,
  onAdd,
  noCarNote = 'Авто кошторису не прив’язане до каталогу — сумісність деталей не перевіряється.',
}: {
  open: boolean;
  modificationId: number | null;
  onClose: () => void;
  onAdd: (line: EstimateLineInput) => Promise<boolean>;
  /** Що показати, коли авто не з каталогу */
  noCarNote?: string;
}) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<ArticleCard[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<ArticleDetail | null>(null);
  const [adding, setAdding] = useState(false);

  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    setSearching(true);
    setError(null);
    setOpened(null);
    try {
      const res = await api.search({ q: q.trim(), modificationId: modificationId ?? undefined, limit: RESULT_LIMIT });
      setResults(flattenResults(res.groups));
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setSearching(false);
    }
  };

  const openArticle = async (id: number) => {
    if (opened?.id === id) return setOpened(null);
    try {
      setOpened(await api.article(id));
    } catch (err) {
      setError((err as ApiError).message);
    }
  };

  const pick = async (offer: Offer | null) => {
    if (!opened) return;
    setAdding(true);
    try {
      if (await onAdd(partLine(opened, offer))) setOpened(null);
    } finally {
      setAdding(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Додати деталь" wide>
      <div className="space-y-4">
        <form onSubmit={(e) => void search(e)} className="flex gap-2">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Назва чи номер: колодки передні, W 712/95"
            autoFocus
            className={TOUCH}
          />
          <Button type="submit" variant="outline" icon={<SearchIcon />} loading={searching} className={TOUCH}>
            Знайти
          </Button>
        </form>
        {!modificationId && <p className="text-xs text-muted">{noCarNote}</p>}
        {error && <ErrorNote>{error}</ErrorNote>}
        {searching && <Spinner />}
        {results && !searching && results.length === 0 && (
          <p className="text-sm text-muted">Нічого не знайшли. Спробуйте інакше назвати деталь чи введіть номер.</p>
        )}
        {results && !searching && (
          <ul className="space-y-2">
            {results.map((a) => (
              <li key={a.id} className="space-y-2">
                <button
                  type="button"
                  onClick={() => void openArticle(a.id)}
                  className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl bg-white px-3 py-2 text-left text-sm ring-1 ring-line hover:bg-stone-50"
                >
                  <span className="min-w-0">
                    <span className="block font-medium">{partLineName(a)}</span>
                    <span className="flex flex-wrap gap-1 pt-0.5">
                      {a.isOem && <Badge>Оригінал</Badge>}
                      {a.fits === true && <Badge tone="ok">● Підходить</Badge>}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    {a.bestOffer ? (
                      <span className="font-medium tabular-nums">від {formatMoney(a.bestOffer.priceUah)}</span>
                    ) : (
                      <span className="text-muted">○ немає цін</span>
                    )}
                  </span>
                </button>
                {opened?.id === a.id && <OfferPicker article={opened} busy={adding} onPick={(o) => void pick(o)} />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
