import { useEffect, useMemo, useRef, useState } from 'react';
import type { DiagramView, Hotspot } from '../types';
import { Modal } from './ui';

type ViewerDiagram = Pick<DiagramView, 'imageUrl' | 'title'> & {
  hotspots: Hotspot[];
};

/** «2» < «10» — номери сортуємо як числа */
export function byLabel(a: { label: string }, b: { label: string }): number {
  return a.label.localeCompare(b.label, 'uk', { numeric: true });
}

const pos = (h: Hotspot) => ({ x: h.labelX ?? h.x, y: h.labelY ?? h.y });

function Canvas({
  diagram,
  hover,
  setHover,
  onSpotClick,
  editable,
  selectedIndex,
  onImageClick,
  onSelect,
  large,
}: {
  diagram: ViewerDiagram;
  hover: number | null;
  setHover: (i: number | null) => void;
  onSpotClick?: (h: Hotspot) => void;
  editable?: boolean;
  selectedIndex?: number | null;
  onImageClick?: (x: number, y: number) => void;
  onSelect?: (index: number) => void;
  large?: boolean;
}) {
  const hasTarget = diagram.hotspots.some((h) => h.highlight);
  // Вузький екран і густа схема — дрібніші номери, щоб не налазили один на одного
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const compact = !large && width > 0 && width / Math.max(diagram.hotspots.length, 1) < 30;
  // Номер, на який навели, малюємо останнім — тоді його підказку ніщо не перекриває
  const order = diagram.hotspots
    .map((_, i) => i)
    .sort((a, b) => {
      const rank = (i: number) => (i === hover ? 3 : i === selectedIndex ? 2 : diagram.hotspots[i]!.highlight ? 1 : 0);
      return rank(a) - rank(b);
    });

  return (
    <div
      ref={box}
      className={`relative select-none ${editable ? 'cursor-crosshair' : ''}`}
      onClick={(e) => {
        if (!editable || !onImageClick) return;
        const r = e.currentTarget.getBoundingClientRect();
        onImageClick(Math.round(((e.clientX - r.left) / r.width) * 1000) / 10, Math.round(((e.clientY - r.top) / r.height) * 1000) / 10);
      }}
    >
      <img src={diagram.imageUrl} alt={diagram.title} className="block h-auto w-full" draggable={false} />

      {/* Лінії-виноски від номера до деталі */}
      <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {order.map((i) => {
          const h = diagram.hotspots[i]!;
          if (h.labelX == null || h.labelY == null) return null;
          const strong = h.highlight || i === hover || i === selectedIndex;
          const dim = hasTarget && !strong;
          return (
            <g key={i} opacity={dim ? 0.45 : 1}>
              <line
                x1={h.x}
                y1={h.y}
                x2={h.labelX}
                y2={h.labelY}
                stroke="white"
                strokeWidth={strong ? 5 : 4}
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
              />
              <line
                x1={h.x}
                y1={h.y}
                x2={h.labelX}
                y2={h.labelY}
                stroke={strong ? 'var(--color-accent)' : '#57534e'}
                strokeWidth={strong ? 2 : 1.25}
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
              />
            </g>
          );
        })}
      </svg>

      {/* Точка на самій деталі */}
      {diagram.hotspots.map((h, i) =>
        h.labelX == null ? null : (
          <span
            key={`dot-${i}`}
            aria-hidden
            className={`pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white ${
              h.highlight || i === hover || i === selectedIndex ? 'bg-accent' : 'bg-stone-600'
            } ${hasTarget && !h.highlight && i !== hover ? 'opacity-50' : ''}`}
            style={{ left: `${h.x}%`, top: `${h.y}%` }}
          />
        ),
      )}

      {order.map((i) => {
        const h = diagram.hotspots[i]!;
        const p = pos(h);
        const active = h.highlight || selectedIndex === i;
        const hovered = hover === i;
        const dim = hasTarget && !active && !hovered;
        const below = p.y < 22; // біля верхнього краю підказка йде вниз
        const size = large
          ? 'size-8 text-sm'
          : compact && !active && !hovered
            ? 'size-[18px] text-[9px] ring-1'
            : 'size-6 text-[11px] sm:size-7 sm:text-xs';
        return (
          <button
            key={`${h.label}-${i}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (editable) onSelect?.(i);
              else onSpotClick?.(h);
            }}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
            className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full outline-none"
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
            aria-label={`${h.label}: ${h.partTypeName ?? 'деталь'}`}
          >
            {h.highlight && (
              <span className="absolute inset-0 rounded-full bg-accent" style={{ animation: 'ping-soft 1.4s ease-out infinite' }} aria-hidden />
            )}
            <span
              className={`relative flex ${size} items-center justify-center rounded-full font-bold tabular-nums shadow-sm ring-2 transition-all duration-150 ${
                active
                  ? 'scale-110 bg-accent text-white ring-white'
                  : hovered
                    ? 'scale-125 bg-ink text-white ring-white'
                    : dim
                      ? 'bg-white/90 text-stone-500 ring-stone-300'
                      : 'bg-white text-ink ring-stone-500'
              }`}
            >
              {h.label}
            </span>
            {hovered && (h.partTypeName || h.oemNumber) && (
              <span
                className={`pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium text-white shadow-lg ${
                  below ? 'top-full mt-2' : 'bottom-full mb-2'
                }`}
              >
                {h.partTypeName ?? 'Деталь'}
                {h.oemNumber && <span className="num ml-1.5 text-white/70">{h.oemNumber}</span>}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Список «номер — деталь» під схемою; синхронізований із наведенням на схемі */
function Legend({
  diagram,
  hover,
  setHover,
  onSpotClick,
  columns = 2,
  limit,
}: {
  diagram: ViewerDiagram;
  hover: number | null;
  setHover: (i: number | null) => void;
  onSpotClick?: (h: Hotspot) => void;
  columns?: 2 | 3;
  /** Скільки рядків показати до «Показати всі» */
  limit?: number;
}) {
  const [all, setAll] = useState(false);
  const items = useMemo(
    () => diagram.hotspots.map((h, i) => ({ h, i })).sort((a, b) => (a.h.highlight === b.h.highlight ? byLabel(a.h, b.h) : a.h.highlight ? -1 : 1)),
    [diagram.hotspots],
  );
  const shown = limit && !all ? items.slice(0, limit) : items;
  return (
    <div>
      <ul
        className={`grid grid-cols-[minmax(0,1fr)] gap-x-3 gap-y-0.5 sm:grid-cols-[repeat(2,minmax(0,1fr))] ${columns === 3 ? 'lg:grid-cols-[repeat(3,minmax(0,1fr))]' : ''}`}
      >
        {shown.map(({ h, i }) => (
          <li key={i}>
            <button
              type="button"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onClick={() => onSpotClick?.(h)}
              disabled={!onSpotClick}
              title={onSpotClick ? 'Знайти цю деталь' : undefined}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors ${
                h.highlight ? 'bg-accent-soft font-medium text-accent' : hover === i ? 'bg-stone-100' : 'hover:bg-stone-100'
              } disabled:cursor-default`}
            >
              <span
                className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
                  h.highlight ? 'bg-accent text-white' : hover === i ? 'bg-ink text-white' : 'bg-stone-200 text-ink'
                }`}
              >
                {h.label}
              </span>
              <span className="min-w-0 truncate" title={h.partTypeName ?? undefined}>
                {h.partTypeName ?? h.oemNumber ?? 'Деталь'}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {limit && items.length > limit && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="mt-1 rounded-lg px-2 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent-soft"
        >
          {all ? 'Згорнути' : `Усі деталі на схемі (${items.length})`}
        </button>
      )}
    </div>
  );
}

/**
 * Схема з позначками. Потрібна деталь підсвічена, решта приглушені;
 * наведення показує назву, натискання шукає цю деталь. Нижче — легенда.
 */
export function DiagramViewer({
  diagram,
  onSpotClick,
  editable,
  selectedIndex,
  onImageClick,
  onSelect,
  legend = !editable,
  legendLimit,
}: {
  diagram: ViewerDiagram;
  onSpotClick?: (h: Hotspot) => void;
  /** Режим редактора: клік по зображенню ставить позначку */
  editable?: boolean;
  selectedIndex?: number | null;
  onImageClick?: (x: number, y: number) => void;
  onSelect?: (index: number) => void;
  legend?: boolean;
  legendLimit?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [full, setFull] = useState(false);
  const target = diagram.hotspots.find((h) => h.highlight);
  const scroller = useRef<HTMLDivElement>(null);

  // На вузькому екрані схема ширша за вікно — одразу прокручуємо до вашої деталі
  useEffect(() => {
    if (!full || !target) return;
    const el = scroller.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollLeft = ((target.labelX ?? target.x) / 100) * el.scrollWidth - el.clientWidth / 2;
    });
  }, [full, target]);

  return (
    <div className="space-y-3">
      {target && !editable && (
        <div className="flex items-center gap-2 text-sm">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-bold text-white">
            {target.label}
          </span>
          <span>
            Ваша деталь на схемі — <b>№{target.label}</b>
            {target.partTypeName ? ` (${target.partTypeName.toLowerCase()})` : ''}
          </span>
        </div>
      )}
      <div className="relative overflow-hidden rounded-xl bg-white ring-1 ring-line">
        <Canvas
          diagram={diagram}
          hover={hover}
          setHover={setHover}
          onSpotClick={onSpotClick}
          editable={editable}
          selectedIndex={selectedIndex}
          onImageClick={onImageClick}
          onSelect={onSelect}
        />
        {!editable && (
          <button
            type="button"
            onClick={() => setFull(true)}
            className="absolute right-1.5 top-1.5 rounded-lg bg-white/95 px-2 py-1 text-[11px] font-medium shadow-sm ring-1 ring-line transition hover:bg-white hover:text-accent hover:ring-stone-300 sm:text-xs"
          >
            На весь екран
          </button>
        )}
      </div>
      {legend && <Legend diagram={diagram} hover={hover} setHover={setHover} onSpotClick={onSpotClick} limit={legendLimit} />}

      {!editable && (
        <Modal open={full} onClose={() => setFull(false)} title={diagram.title} wide>
          <div className="space-y-4">
            <p className="text-xs text-muted sm:hidden">Гортайте схему вбік. Натисніть на номер, щоб знайти деталь.</p>
            <div ref={scroller} className="overflow-auto rounded-xl bg-white ring-1 ring-line">
              <div className="min-w-[640px]">
                <Canvas
                  diagram={diagram}
                  hover={hover}
                  setHover={setHover}
                  large
                  onSpotClick={
                    onSpotClick &&
                    ((h) => {
                      setFull(false);
                      onSpotClick(h);
                    })
                  }
                />
              </div>
            </div>
            <Legend
              diagram={diagram}
              hover={hover}
              setHover={setHover}
              columns={3}
              onSpotClick={
                onSpotClick &&
                ((h) => {
                  setFull(false);
                  onSpotClick(h);
                })
              }
            />
          </div>
        </Modal>
      )}
    </div>
  );
}

export function DiagramCaption({ d }: { d: DiagramView }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
      <span className="font-medium text-ink">{d.title}</span>
      {d.generic ? <span>· загальна схема, розташування на вашому авто може відрізнятися</span> : d.modelLabel && <span>· {d.modelLabel}</span>}
      {d.source && <span>· {d.source}</span>}
    </div>
  );
}
