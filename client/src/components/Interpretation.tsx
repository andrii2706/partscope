import { AXLE_LABEL, SIDE_LABEL } from '../lib/format';
import { useVehicle } from '../lib/vehicle';
import type { Axle, Clarification, SearchResponse, Side } from '../types';
import { Chip } from './ui';

/** «Ось як ми зрозуміли ваш запит» — одним простим рядком */
export function Interpretation({ res }: { res: SearchResponse }) {
  const i = res.interpretation;
  const first = i.partTypes[0];
  const single = i.partTypes.length === 1 && first && res.resolvedVia !== 'number';
  const extras = [
    i.side && SIDE_LABEL[i.side],
    i.axle && AXLE_LABEL[i.axle],
    i.brand,
    i.vehicle && i.vehicle.models.length === 1 ? i.vehicle.models[0]!.label : null,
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

export function Clarifications({
  items,
  current,
  onPartType,
  onSide,
  onAxle,
}: {
  items: Clarification[];
  current: { side?: Side; axle?: Axle; partTypeId?: number };
  onPartType: (id: number) => void;
  onSide: (s: Side | undefined) => void;
  onAxle: (a: Axle | undefined) => void;
}) {
  const { openPicker } = useVehicle();
  if (items.length === 0) return null;
  return (
    <div className="space-y-3 rounded-xl bg-white p-4 ring-1 ring-line">
      {items.map((c, idx) => (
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
      ))}
    </div>
  );
}
