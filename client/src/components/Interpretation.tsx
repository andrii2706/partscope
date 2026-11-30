import { useState } from 'react';
import { AXLE_LABEL, SIDE_LABEL } from '../lib/format';
import { useVehicle } from '../lib/vehicle';
import type { Axle, Clarification, SearchResponse, Side, VariantQuestion } from '../types';
import { Button, Chip } from './ui';

/** «Ось як ми зрозуміли ваш запит» — одним простим рядком */
export function Interpretation({ res }: { res: SearchResponse }) {
  const i = res.interpretation;
  const first = i.partTypes[0];
  const single = i.partTypes.length === 1 && first && res.resolvedVia !== 'number';
  const extras = [
    i.side && SIDE_LABEL[i.side],
    i.axle && AXLE_LABEL[i.axle],
    i.brand,
    ...i.variants.filter((v) => v.value !== '?').map((v) => v.valueLabel),
    i.production?.label,
    i.vehicle && i.vehicle.models.length === 1 ? i.vehicle.models[0]!.label : i.vehicle?.makeName,
  ].filter(Boolean);

  if (res.resolvedVia === 'none') {
    return (
      <p className="text-sm text-muted">
        Не вдалося розпізнати <span className="font-medium text-ink">«{res.query}»</span>. Спробуйте інакше назвати деталь або введіть номер.
      </p>
    );
  }
  return (
    <p className="text-sm text-muted">
      {single ? 'Шукаємо: ' : 'Ви шукали: '}
      <span className="font-medium text-ink">{single ? first!.name : `«${res.query}»`}</span>
      {extras.length > 0 && <span> · {extras.join(' · ')}</span>}
      {res.resolvedVia === 'llm' && <span className="ml-2 text-xs">(розпізнано ШІ)</span>}
    </p>
  );
}

/** Питання про варіант деталі: варіанти кнопками, «Не знаю», «Як визначити?», своє число */
function VariantAsk({ c, onAnswer }: { c: VariantQuestion; onAnswer: (key: string, value: string) => void }) {
  const [showHint, setShowHint] = useState(false);
  const [own, setOwn] = useState('');
  const n = Number(own);
  const ownOk = own !== '' && Number.isFinite(n) && (!c.range || (n >= c.range[0] && n <= c.range[1]));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm font-medium">{c.question}</span>
        {c.options.map((o) => (
          <Chip key={o.value} onClick={() => onAnswer(c.key, o.value)} title={o.count ? `У каталозі: ${o.count}` : undefined}>
            {o.label}
            {o.count ? <span className="ml-1 text-xs text-muted">{o.count}</span> : null}
          </Chip>
        ))}
        {c.allowInput && (
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (ownOk) onAnswer(c.key, String(n));
            }}
          >
            <input
              inputMode="decimal"
              value={own}
              onChange={(e) =>
                setOwn(
                  e.target.value
                    .replace(',', '.')
                    .replace(/[^\d.]/g, '')
                    .slice(0, 6),
                )
              }
              placeholder="Інше"
              aria-label={`${c.label}: своє значення`}
              className="w-20 rounded-full bg-white px-3 py-1.5 text-sm ring-1 ring-line outline-none focus:ring-accent"
            />
            {own !== '' && (
              <Button size="sm" type="submit" disabled={!ownOk}>
                OK
              </Button>
            )}
          </form>
        )}
        <Chip onClick={() => onAnswer(c.key, '?')}>Не знаю</Chip>
        <button type="button" className="text-sm text-accent hover:underline" onClick={() => setShowHint((v) => !v)} aria-expanded={showHint}>
          {showHint ? 'Сховати підказку' : 'Як визначити?'}
        </button>
      </div>
      {showHint && <p className="max-w-3xl rounded-lg bg-paper px-3 py-2 text-sm text-muted">{c.hint}</p>}
    </div>
  );
}

type ProductionQuestion = Extract<Clarification, { type: 'production' }>;

const MONTHS = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];

/**
 * «Коли випущено авто?» — деталь змінювали посеред випуску.
 * Швидкі кнопки «до 05.2015 / з 06.2015» діють для цього пошуку,
 * точну дату можна запам'ятати для авто — тоді питання більше не з'явиться.
 */
function ProductionAsk({
  c,
  onRange,
  onRemember,
  onUnknown,
}: {
  c: ProductionQuestion;
  onRange: (from: number, to: number) => void;
  onRemember: (p: string) => void;
  onUnknown: () => void;
}) {
  const [showHint, setShowHint] = useState(false);
  const [exact, setExact] = useState(false);
  const firstYear = Math.floor((c.breakpoints[0] ?? 201501) / 100);
  const [year, setYear] = useState(String(firstYear));
  const [month, setMonth] = useState('');
  const y = Number(year);
  const yearOk = /^\d{4}$/.test(year) && y >= 1950 && y <= new Date().getFullYear() + 1;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm font-medium">{c.question}</span>
        {c.options.map((o) => (
          <Chip key={o.from} onClick={() => onRange(o.from, o.to)}>
            {o.label}
          </Chip>
        ))}
        <Chip active={exact} onClick={() => setExact((v) => !v)}>
          Вказати дату випуску
        </Chip>
        <Chip onClick={onUnknown}>Не знаю</Chip>
        <button type="button" className="text-sm text-accent hover:underline" onClick={() => setShowHint((v) => !v)} aria-expanded={showHint}>
          {showHint ? 'Сховати підказку' : 'Де подивитися?'}
        </button>
      </div>
      {exact && (
        <form
          className="flex flex-wrap items-center gap-2 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (yearOk) onRemember(month ? `${year}-${month}` : year);
          }}
        >
          <select
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            aria-label="Місяць випуску"
            className="rounded-full bg-white px-3 py-1.5 ring-1 ring-line outline-none focus:ring-accent"
          >
            <option value="">Місяць (якщо знаєте)</option>
            {MONTHS.map((m, i) => (
              <option key={m} value={String(i + 1).padStart(2, '0')}>
                {String(i + 1).padStart(2, '0')} · {m}
              </option>
            ))}
          </select>
          <input
            inputMode="numeric"
            value={year}
            onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
            aria-label="Рік випуску"
            className="w-20 rounded-full bg-white px-3 py-1.5 ring-1 ring-line outline-none focus:ring-accent"
          />
          <Button size="sm" variant="primary" type="submit" disabled={!yearOk}>
            Запам’ятати для авто
          </Button>
          {!month && <span className="text-xs text-muted">Без місяця асистент може перепитати, якщо зміна була в цьому році.</span>}
        </form>
      )}
      {showHint && <p className="max-w-3xl rounded-lg bg-paper px-3 py-2 text-sm text-muted">{c.hint}</p>}
    </div>
  );
}

export function Clarifications({
  items,
  current,
  onPartType,
  onSide,
  onAxle,
  onVariant,
  onProductionRange,
  onProductionRemember,
  onProductionUnknown,
}: {
  items: Clarification[];
  current: { side?: Side; axle?: Axle; partTypeId?: number };
  onPartType: (id: number) => void;
  onSide: (s: Side | undefined) => void;
  onAxle: (a: Axle | undefined) => void;
  onVariant: (key: string, value: string) => void;
  onProductionRange: (from: number, to: number) => void;
  onProductionRemember: (p: string) => void;
  onProductionUnknown: () => void;
}) {
  const { openPicker } = useVehicle();
  if (items.length === 0) return null;
  return (
    <div className="space-y-3 rounded-xl bg-white p-4 ring-1 ring-line">
      {items.map((c, idx) =>
        c.type === 'variant' ? (
          <VariantAsk key={c.key} c={c} onAnswer={onVariant} />
        ) : c.type === 'production' ? (
          <ProductionAsk key="production" c={c} onRange={onProductionRange} onRemember={onProductionRemember} onUnknown={onProductionUnknown} />
        ) : (
          <div key={idx} className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-sm font-medium">{c.question}</span>
            {c.type === 'partType' &&
              c.options.map((o) => (
                <Chip key={o.partTypeId} active={current.partTypeId === o.partTypeId} onClick={() => onPartType(o.partTypeId)}>
                  {o.label}
                </Chip>
              ))}
            {c.type === 'side' &&
              c.options.map((o) => (
                <Chip key={o.value} active={current.side === o.value} onClick={() => onSide(current.side === o.value ? undefined : o.value)}>
                  {o.label}
                </Chip>
              ))}
            {c.type === 'axle' &&
              c.options.map((o) => (
                <Chip key={o.value} active={current.axle === o.value} onClick={() => onAxle(current.axle === o.value ? undefined : o.value)}>
                  {o.label}
                </Chip>
              ))}
            {c.type === 'vehicle' &&
              c.options.map((o) => (
                <Chip key={o.modelId} onClick={() => openPicker(o.modelId)}>
                  {o.label}
                </Chip>
              ))}
          </div>
        ),
      )}
    </div>
  );
}

/** Обрані параметри варіанта (з уточнень) — з можливістю скинути */
export function ChosenVariants({ items, onReset }: { items: Array<{ key: string; text: string }>; onReset: (key: string) => void }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted">Уточнено:</span>
      {items.map((v) => (
        <button
          key={v.key}
          type="button"
          onClick={() => onReset(v.key)}
          className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-3 py-1 text-accent ring-1 ring-accent/30 hover:bg-white"
          title="Скинути"
        >
          {v.text} <span aria-hidden>×</span>
        </button>
      ))}
    </div>
  );
}
