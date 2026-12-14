import { useEffect, useState } from 'react';
import { api, ApiError } from '../../../api';
import { SearchIcon } from '../../../components/icons';
import { Badge, Input, Spinner } from '../../../components/ui';
import { partTitle } from '../../../lib/format';
import type { StockArticleMatch } from '../../../types';
import { TOUCH } from './stockLabels';

const MIN_QUERY = 3;
const DEBOUNCE_MS = 300;

/** Пошук деталі каталогу за номером (безкоштовно, без списання пошуків) */
export function ArticlePicker({
  initialQuery = '',
  onPick,
  autoFocus,
}: {
  initialQuery?: string;
  onPick: (article: StockArticleMatch) => void;
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState(initialQuery);
  const [found, setFound] = useState<StockArticleMatch[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setError(null);
    if (q.replace(/[^0-9a-zа-яіїєґ]/gi, '').length < MIN_QUERY) {
      setFound(null);
      return;
    }
    const timer = setTimeout(() => {
      setBusy(true);
      api.station.stock
        .findArticles(q)
        .then(setFound)
        .catch((e: ApiError) => setError(e.message))
        .finally(() => setBusy(false));
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [q]);

  return (
    <div className="space-y-2">
      <div className="relative">
        <SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Номер деталі, напр. GDB1550"
          className={`num pl-9 ${TOUCH}`}
          autoFocus={autoFocus}
          aria-label="Номер деталі"
        />
      </div>
      {busy && <Spinner className="size-4" />}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {found && found.length === 0 && <p className="text-sm text-muted">У каталозі немає деталі з таким номером.</p>}
      {found && found.length > 0 && (
        <ul className="max-h-64 divide-y divide-line overflow-y-auto rounded-xl bg-white ring-1 ring-line">
          {found.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => onPick(a)}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm transition-colors hover:bg-stone-50"
              >
                <span className="min-w-0">
                  <span className="font-medium">{a.brand}</span> <span className="num">{a.number}</span>
                  <span className="block truncate text-xs text-muted">{partTitle(a)}</span>
                </span>
                {a.stockItemId && <Badge tone="info">уже на складі</Badge>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
