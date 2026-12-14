import { useState, type ChangeEvent, type FormEvent } from 'react';
import { api, ApiError } from '../../../api';
import { Button, ErrorNote, Field, Input, Modal, Select, Textarea, Toggle, TOUCH } from '../../../components/ui';
import { CLIENT_KIND_LABEL, CLIENT_KINDS, parseDiscountInput, parseTagsInput, tagsInputText } from '../../../lib/clients';
import type { Client, ClientInput, ClientKind, StationKind } from '../../../types';

interface FormState {
  kind: ClientKind;
  name: string;
  phone: string;
  email: string;
  city: string;
  notes: string;
  tags: string;
  discountPct: string;
  smsConsent: boolean;
}

function initialState(client: Client | null): FormState {
  return {
    kind: client?.kind ?? 'private',
    name: client?.name ?? '',
    phone: client?.phone ?? '',
    email: client?.email ?? '',
    city: client?.city ?? '',
    notes: client?.notes ?? '',
    tags: tagsInputText(client?.tags ?? []),
    discountPct: client ? String(client.discountPct) : '0',
    smsConsent: client?.smsConsent ?? false,
  };
}

const orNull = (v: string) => v.trim() || null;

const DISCOUNT_HINT = 'Знижка — число від 0 до 100 %';

function toInput(f: FormState): ClientInput {
  const discountPct = parseDiscountInput(f.discountPct);
  if (discountPct === null) throw new Error(DISCOUNT_HINT);
  return {
    kind: f.kind,
    name: f.name.trim(),
    phone: orNull(f.phone),
    email: orNull(f.email),
    city: orNull(f.city),
    notes: orNull(f.notes),
    tags: parseTagsInput(f.tags),
    discountPct,
    smsConsent: f.smsConsent,
  };
}

/** Телефон уже записаний за іншим клієнтом — пропонуємо відкрити його картку */
function existingClientId(err: unknown): number | null {
  const id = err instanceof ApiError && err.status === 409 ? err.data?.existingClientId : null;
  return typeof id === 'number' ? id : null;
}

export function ClientFormModal({
  open,
  client,
  stationKind,
  onClose,
  onSaved,
  onOpenExisting,
}: {
  open: boolean;
  client: Client | null;
  stationKind: StationKind;
  onClose: () => void;
  onSaved: (client: Client) => void;
  onOpenExisting: (id: number) => void;
}) {
  const [f, setF] = useState<FormState>(() => initialState(client));
  const [error, setError] = useState<string | null>(null);
  const [duplicateOf, setDuplicateOf] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const isSupplier = stationKind === 'shop';
  const set = (k: keyof FormState) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF((p) => ({ ...p, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setDuplicateOf(null);
    setBusy(true);
    try {
      const body = toInput(f);
      onSaved(client ? await api.station.clients.update(client.id, body) : await api.station.clients.create(body));
    } catch (err) {
      setError((err as Error).message);
      setDuplicateOf(existingClientId(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={client ? 'Редагувати клієнта' : 'Новий клієнт'} wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={isSupplier ? 'Ім’я або назва' : 'Ім’я'}>
            <Input value={f.name} onChange={set('name')} required maxLength={120} className={TOUCH} autoFocus />
          </Field>
          <Field label="Телефон" hint="Зберігаємо у форматі +380 67 123 45 67">
            <Input value={f.phone} onChange={set('phone')} inputMode="tel" placeholder="067 123 45 67" className={TOUCH} />
          </Field>
          <Field label="Email">
            <Input type="email" value={f.email} onChange={set('email')} className={TOUCH} />
          </Field>
          <Field label="Місто">
            <Input value={f.city} onChange={set('city')} maxLength={80} className={TOUCH} />
          </Field>
        </div>
        {isSupplier && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Тип покупця">
              <Select value={f.kind} onChange={set('kind')} className={TOUCH}>
                {CLIENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {CLIENT_KIND_LABEL[k]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Персональна знижка, %">
              <Input type="number" min={0} max={100} step="0.5" value={f.discountPct} onChange={set('discountPct')} className={TOUCH} />
            </Field>
          </div>
        )}
        <Field label="Мітки" hint="Через кому: опт, VIP, Київ">
          <Input value={f.tags} onChange={set('tags')} className={TOUCH} />
        </Field>
        {!isSupplier && (
          <div className="flex items-center justify-between gap-3 rounded-lg bg-stone-50 px-3 py-2.5">
            <span className="text-sm">
              <span className="font-medium">Згода на SMS</span>
              <span className="block text-xs text-muted">Нагадування й підтвердження записів</span>
            </span>
            <Toggle checked={f.smsConsent} onChange={(smsConsent) => setF((p) => ({ ...p, smsConsent }))} label="Згода на SMS" />
          </div>
        )}
        <Field label="Нотатки">
          <Textarea value={f.notes} onChange={set('notes')} maxLength={2000} />
        </Field>
        {error && (
          <ErrorNote>
            {error}
            {duplicateOf && (
              <button type="button" className="ml-2 inline-flex items-center font-medium underline max-sm:min-h-11" onClick={() => onOpenExisting(duplicateOf)}>
                Відкрити картку
              </button>
            )}
          </ErrorNote>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" className={TOUCH} onClick={onClose}>
            Скасувати
          </Button>
          <Button variant="primary" loading={busy} className={TOUCH}>
            {client ? 'Зберегти' : 'Додати клієнта'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
