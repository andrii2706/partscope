import { appendHint, BOOKING_KIND_VIEW, PROBLEM_HINTS } from '../lib/bookings';
import type { BookingKind } from '../types';
import { Chip, Field, Input, Textarea, TOUCH } from './ui';

export interface BookingDetailsValue {
  kind: BookingKind;
  problem: string;
  /** Як ввели в поле: «182 000» */
  mileage: string;
}

export const EMPTY_BOOKING_DETAILS: BookingDetailsValue = { kind: 'maintenance', problem: '', mileage: '' };

const KINDS: BookingKind[] = ['maintenance', 'repair'];

export function BookingKindToggle({ value, onChange }: { value: BookingKind; onChange: (kind: BookingKind) => void }) {
  return (
    <div role="radiogroup" aria-label="Тип запису" className="grid grid-cols-2 gap-2">
      {KINDS.map((kind) => (
        <button
          key={kind}
          type="button"
          role="radio"
          aria-checked={value === kind}
          onClick={() => onChange(kind)}
          className={`min-h-11 rounded-lg px-3 py-2 text-sm font-medium ring-1 transition-colors duration-150 ${
            value === kind ? 'bg-accent-soft text-accent ring-accent/40' : 'bg-white text-ink ring-line hover:bg-stone-50'
          }`}
        >
          {value === kind ? '● ' : '○ '}
          {BOOKING_KIND_VIEW[kind].label}
        </button>
      ))}
    </div>
  );
}

/** «Планове ТО / Поломка», «Що турбує?» з підказками і пробіг — у онлайн-записі й у кабінеті */
export function BookingDetailsFields({ value, onChange }: { value: BookingDetailsValue; onChange: (value: BookingDetailsValue) => void }) {
  const set = (patch: Partial<BookingDetailsValue>) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-3">
      <BookingKindToggle value={value.kind} onChange={(kind) => set({ kind })} />
      {value.kind === 'repair' && (
        <Field label="Що турбує?" hint="Своїми словами: що, де і коли. Ми одразу підберемо ймовірні деталі.">
          <Textarea
            value={value.problem}
            onChange={(e) => set({ problem: e.target.value })}
            required
            maxLength={1000}
            placeholder="Напр. граната ліва стукає при повороті"
          />
          <div className="flex flex-wrap gap-1.5 pt-2">
            {PROBLEM_HINTS.map((hint) => (
              <Chip key={hint} className={TOUCH} onClick={() => set({ problem: appendHint(value.problem, hint) })}>
                + {hint}
              </Chip>
            ))}
          </div>
        </Field>
      )}
      <Field label="Пробіг, км" hint="Необов’язково">
        <Input
          value={value.mileage}
          onChange={(e) => set({ mileage: e.target.value })}
          inputMode="numeric"
          placeholder="182 000"
          className={`num ${TOUCH}`}
        />
      </Field>
    </div>
  );
}
