import { useEffect, useState } from 'react';
import { api, ApiError } from '../../../api';
import { Badge, Button, ErrorNote, Modal, Spinner, TOUCH } from '../../../components/ui';
import { suggestionPosition } from '../../../lib/bookings';
import { formatMoney } from '../../../lib/estimates';
import { deliveryLabel } from '../../../lib/format';
import type { Booking, BookingSuggestion, PartOption } from '../../../types';

function OptionRow({ option, chosen, busy, onPick }: { option: PartOption; chosen: boolean; busy: boolean; onPick: () => void }) {
  const best = option.offers[0];
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-line">
      <span className="min-w-0">
        <span className="block font-medium">
          {option.article.brand} {option.article.number}
        </span>
        <span className="flex flex-wrap items-center gap-1 pt-0.5 text-xs text-muted">
          {option.article.isOem && <Badge>Оригінал</Badge>}
          {best ? (
            <span>
              від {formatMoney(best.priceUah)} · {best.supplier} · {deliveryLabel(best.deliveryDays)}
            </span>
          ) : (
            <span>○ немає в наявності</span>
          )}
        </span>
      </span>
      {chosen ? (
        <Badge tone="ok">● Обрано</Badge>
      ) : (
        <Button size="sm" variant="outline" className={TOUCH} disabled={busy} onClick={onPick}>
          Обрати
        </Button>
      )}
    </li>
  );
}

/** «Швидкий підбір»: деталі цього типу, що підходять до авто запису, з цінами. Пошуки не списуються */
export function QuickPickModal({
  booking,
  suggestion,
  onClose,
  onChanged,
}: {
  booking: Booking;
  suggestion: BookingSuggestion;
  onClose: () => void;
  onChanged: (booking: Booking) => void;
}) {
  const [options, setOptions] = useState<PartOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.station
      .suggestionOptions(booking.id, suggestion.id)
      .then((r) => setOptions(r.options))
      .catch((e: ApiError) => setError(e.message));
  }, [booking.id, suggestion.id]);

  const pick = async (articleId: number) => {
    setBusy(true);
    try {
      onChanged(await api.station.chooseSuggestionArticle(booking.id, suggestion.id, articleId));
      onClose();
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const position = suggestionPosition(suggestion.side, suggestion.axle);
  return (
    <Modal open onClose={onClose} title={`Швидкий підбір: ${suggestion.label}${position ? `, ${position}` : ''}`} wide>
      <div className="space-y-3">
        {error && <ErrorNote>{error}</ErrorNote>}
        {!options && !error && <Spinner />}
        {options?.length === 0 && (
          <p className="text-sm text-muted">Для цього авто в каталозі таких деталей поки немає. Спробуйте «Підібрати деталі» пошуком.</p>
        )}
        {options && options.length > 0 && (
          <ul className="space-y-2">
            {options.map((option) => (
              <OptionRow
                key={option.article.id}
                option={option}
                chosen={option.article.id === suggestion.articleId}
                busy={busy}
                onPick={() => void pick(option.article.id)}
              />
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
