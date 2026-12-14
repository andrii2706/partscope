import { useState } from 'react';
import { api, ApiError } from '../../../api';
import { Button, ErrorNote, Field, Modal, Textarea, TOUCH } from '../../../components/ui';
import { ClientPicker, type PickedClient } from '../clients/ClientPicker';

const COMMENT_MAX = 500;

/** Замовлення вручну: покупець прийшов чи подзвонив. Товари додаються в картці замовлення скануванням чи пошуком */
export function NewOrderModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: number) => void }) {
  const [client, setClient] = useState<PickedClient | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const { order } = await api.station.orders.create({ clientId: client?.id ?? null, comment: comment.trim() || null });
      setClient(null);
      setComment('');
      onCreated(order.id);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Нове замовлення"
      footer={
        <>
          <Button variant="ghost" className={`max-sm:flex-1 ${TOUCH}`} onClick={onClose}>
            Скасувати
          </Button>
          <Button variant="primary" className={`max-sm:flex-1 ${TOUCH}`} loading={busy} onClick={() => void create()}>
            Створити й додати товари
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Покупець" hint="Необов’язково. Знижка клієнта з бази застосується до цін.">
          <ClientPicker value={client} onChange={setClient} />
        </Field>
        <Field label="Коментар">
          <Textarea
            value={comment}
            maxLength={COMMENT_MAX}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Напр. «Подзвонив, забере ввечері»"
          />
        </Field>
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
    </Modal>
  );
}
