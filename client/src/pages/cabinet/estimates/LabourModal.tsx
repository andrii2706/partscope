import { useState, type FormEvent } from 'react';
import { Button, ErrorNote, Field, Input, Modal, TOUCH } from '../../../components/ui';
import { parseAmountInput } from '../../../lib/estimates';
import type { EstimateLineInput } from '../../../types';

/** Робота: назва, нормогодини й ціна нормогодини (без націнки) */
export function LabourModal({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (line: EstimateLineInput) => Promise<boolean> }) {
  const [name, setName] = useState('');
  const [hours, setHours] = useState('1');
  const [price, setPrice] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const qty = parseAmountInput(hours);
    const unitPriceUah = parseAmountInput(price);
    if (!name.trim()) return setError('Вкажіть, яку роботу виконуємо');
    if (!qty) return setError('Нормогодини — число більше 0, напр. 1,5');
    if (unitPriceUah === null) return setError('Ціна нормогодини — число, напр. 800');
    setBusy(true);
    setError(null);
    try {
      if (!(await onAdd({ kind: 'labour', name: name.trim(), qty, unitPriceUah }))) return;
      setName('');
      setHours('1');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Додати роботу"
      footer={
        <Button variant="primary" type="submit" form="labour-line" loading={busy} className={`max-sm:w-full ${TOUCH}`}>
          Додати
        </Button>
      }
    >
      <form id="labour-line" onSubmit={(e) => void submit(e)} className="space-y-4">
        <Field label="Робота">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Напр.: заміна оливи й фільтрів"
            maxLength={200}
            autoFocus
            className={TOUCH}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Нормогодини">
            <Input value={hours} onChange={(e) => setHours(e.target.value)} inputMode="decimal" className={TOUCH} />
          </Field>
          <Field label="Ціна нормогодини, ₴">
            <Input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="800" className={TOUCH} />
          </Field>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
      </form>
    </Modal>
  );
}
