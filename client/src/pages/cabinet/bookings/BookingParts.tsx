import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../../api';
import { RefreshIcon, ReceiptIcon, SearchIcon, XIcon } from '../../../components/icons';
import { Badge, Button, IconButton, Select, TOUCH } from '../../../components/ui';
import { PARTS_STATUS_ORDER, PARTS_STATUS_VIEW, suggestionPosition } from '../../../lib/bookings';
import { useToast } from '../../../lib/toast';
import type { Booking, BookingSuggestion, PartsStatus } from '../../../types';
import { PartSearchModal } from '../estimates/PartSearchModal';
import { QuickPickModal } from './QuickPickModal';

function suggestionTitle(s: BookingSuggestion): string {
  const position = suggestionPosition(s.side, s.axle);
  return position ? `${s.label}, ${position}` : s.label;
}

function SuggestionRow({ s, onQuickPick, onRemove }: { s: BookingSuggestion; onQuickPick: (() => void) | null; onRemove: () => void }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stone-50 px-3 py-2 text-sm">
      <span className="min-w-0">
        <span className="block">
          {s.source === 'folk' && <span className="text-muted">Схоже на: </span>}
          <span className="font-medium">{suggestionTitle(s)}</span>
          {s.qty > 1 && <span className="text-muted"> × {s.qty}</span>}
        </span>
        <span className="block text-xs text-muted">
          {s.article ? `${s.article.brand} ${s.article.number}` : '○ деталь ще не обрано'}
          {s.source === 'manual' && ' · додано вручну'}
        </span>
      </span>
      <span className="flex items-center gap-1">
        {onQuickPick && (
          <Button size="sm" variant="outline" className={TOUCH} onClick={onQuickPick}>
            Швидкий підбір
          </Button>
        )}
        <IconButton label="Прибрати деталь" className="max-sm:size-11" onClick={onRemove}>
          <XIcon className="size-4" />
        </IconButton>
      </span>
    </li>
  );
}

function PartsStatusSelect({ booking, onChanged }: { booking: Booking; onChanged: (b: Booking) => void }) {
  const toast = useToast();
  const change = async (value: string) => {
    try {
      onChanged(await api.station.updateBooking(booking.id, { partsStatus: (value || null) as PartsStatus | null }));
    } catch (e) {
      toast((e as ApiError).message, 'error');
    }
  };
  return (
    <Select aria-label="Статус деталей" value={booking.partsStatus ?? ''} onChange={(e) => void change(e.target.value)} className={`w-auto ${TOUCH}`}>
      <option value="">Деталі: —</option>
      {PARTS_STATUS_ORDER.map((status) => (
        <option key={status} value={status}>
          {PARTS_STATUS_VIEW[status].sign} {PARTS_STATUS_VIEW[status].label}
        </option>
      ))}
    </Select>
  );
}

function EmptyHint({ booking }: { booking: Booking }) {
  if (booking.suggestionState === 'ambiguous') {
    return <p className="text-sm text-warn">● Опис неоднозначний — уточніть деталі пошуком.</p>;
  }
  if (booking.kind === 'maintenance' && !booking.modificationId) {
    return <p className="text-sm text-muted">Оберіть авто з каталогу (марка, модель, двигун) — і комплект ТО підбереться сам.</p>;
  }
  return <p className="text-sm text-muted">Деталей ще не підібрано.</p>;
}

/** Деталі до запису: автопідбір (комплект ТО чи з опису поломки), ручний підбір, кошторис */
export function BookingParts({ booking, onChanged }: { booking: Booking; onChanged: (b: Booking) => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [quickPick, setQuickPick] = useState<BookingSuggestion | null>(null);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState<'suggest' | 'estimate' | null>(null);
  const suggestions = booking.suggestions ?? [];

  const run = async (action: 'suggest' | 'estimate') => {
    setBusy(action);
    try {
      if (action === 'suggest') onChanged(await api.station.suggestParts(booking.id));
      else {
        const { estimateId, created } = await api.station.estimateFromBooking(booking.id);
        if (created) toast('Кошторис створено');
        navigate(`/cabinet/estimates/${estimateId}`);
      }
    } catch (e) {
      toast((e as ApiError).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const remove = async (s: BookingSuggestion) => {
    try {
      onChanged(await api.station.removeBookingPart(booking.id, s.id));
    } catch (e) {
      toast((e as ApiError).message, 'error');
    }
  };

  const addFound = async (articleId: number | null) => {
    if (!articleId) return false;
    try {
      onChanged(await api.station.addBookingPart(booking.id, articleId));
      toast('Деталь додано до запису');
      return true;
    } catch (e) {
      toast((e as ApiError).message, 'error');
      return false;
    }
  };

  const canQuickPick = (s: BookingSuggestion) => !!booking.modificationId && !!s.partTypeId;
  return (
    <div className="space-y-2 border-t border-line pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">Деталі</span>
        <span className="flex items-center gap-2">
          {booking.partsStatus && (
            <Badge tone={PARTS_STATUS_VIEW[booking.partsStatus].tone}>
              {PARTS_STATUS_VIEW[booking.partsStatus].sign} {PARTS_STATUS_VIEW[booking.partsStatus].label}
            </Badge>
          )}
          <PartsStatusSelect booking={booking} onChanged={onChanged} />
        </span>
      </div>
      {suggestions.length > 0 ? (
        <ul className="space-y-1.5">
          {suggestions.map((s) => (
            <SuggestionRow key={s.id} s={s} onQuickPick={canQuickPick(s) ? () => setQuickPick(s) : null} onRemove={() => void remove(s)} />
          ))}
        </ul>
      ) : (
        <EmptyHint booking={booking} />
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        <Button size="sm" variant="outline" icon={<SearchIcon />} className={TOUCH} onClick={() => setSearching(true)}>
          Підібрати деталі
        </Button>
        <Button size="sm" variant="ghost" icon={<RefreshIcon />} className={TOUCH} loading={busy === 'suggest'} onClick={() => void run('suggest')}>
          Підібрати ще раз
        </Button>
        <Button
          size="sm"
          variant="outline"
          icon={<ReceiptIcon />}
          className={TOUCH}
          loading={busy === 'estimate'}
          onClick={() => void run('estimate')}
        >
          {booking.estimateId ? 'Відкрити кошторис' : 'Створити кошторис'}
        </Button>
      </div>
      {quickPick && <QuickPickModal booking={booking} suggestion={quickPick} onClose={() => setQuickPick(null)} onChanged={onChanged} />}
      {searching && (
        <PartSearchModal
          open
          modificationId={booking.modificationId}
          onClose={() => setSearching(false)}
          onAdd={(line) => addFound(line.articleId ?? null)}
          noCarNote="Авто запису не з каталогу — сумісність деталей не перевіряється."
        />
      )}
    </div>
  );
}
