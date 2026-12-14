import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../../api';
import { Button, ErrorNote, Field, Input, Modal, Note, TOUCH } from '../../../components/ui';
import type { ClientImportOutcome } from '../../../types';

function summary(outcome: ClientImportOutcome): string {
  return `Рядків у файлі: ${outcome.total} — нових клієнтів ${outcome.created}, оновлено ${outcome.updated}, не прийнято ${outcome.rejectedCount}.`;
}

function WithoutPhoneWarning({ count }: { count: number }) {
  if (!count) return null;
  return (
    <Note tone="warn">
      Без телефону: {count}. Таких клієнтів не впізнати при повторному імпорті — той самий файл додасть їх ще раз. Додайте телефони у файл або в
      картки клієнтів.
    </Note>
  );
}

function Rejected({ outcome }: { outcome: ClientImportOutcome }) {
  if (!outcome.rejectedCount) return null;
  const hidden = outcome.rejectedCount - outcome.rejected.length;
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Не прийнято — виправте у файлі й завантажте ще раз:</p>
      <ul className="max-h-60 divide-y divide-line overflow-y-auto rounded-xl bg-white text-sm ring-1 ring-line">
        {outcome.rejected.map((r) => (
          <li key={r.row} className="px-4 py-2">
            <span className="font-medium">Рядок {r.row}:</span> {r.reason}
          </li>
        ))}
      </ul>
      {hidden > 0 && <p className="text-xs text-muted">і ще {hidden}</p>}
    </div>
  );
}

/** Таблиця клієнтів з Excel чи CSV: телефон уже є в базі — клієнта оновлюємо, інакше додаємо */
export function ClientImportModal({ open, onClose, onImported }: { open: boolean; onClose: () => void; onImported: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [outcome, setOutcome] = useState<ClientImportOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setFile(null);
    setOutcome(null);
    setError(null);
    onClose();
  };

  const upload = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      setOutcome(await api.station.clients.importFile(file));
      onImported();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title="Імпорт клієнтів">
      {outcome ? (
        <div className="space-y-4">
          <Note tone="ok">{summary(outcome)}</Note>
          <WithoutPhoneWarning count={outcome.withoutPhone} />
          <Rejected outcome={outcome} />
          <div className="flex justify-end">
            <Button variant="primary" className={TOUCH} onClick={close}>
              Готово
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={upload} className="space-y-4">
          <p className="text-sm text-muted">
            Excel (.xlsx) або CSV з першим рядком-заголовком. Колонки впізнаємо за назвою: «Ім’я», «Телефон», «Email», «Місто», «Мітки», «Знижка»,
            «Тип», «Примітка». Клієнта з телефоном, який уже є в базі, оновимо, а не продублюємо.
          </p>
          <Field label="Файл">
            <Input type="file" accept=".xlsx,.csv,.txt" className={`${TOUCH} py-2`} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </Field>
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" className={TOUCH} onClick={close}>
              Скасувати
            </Button>
            <Button variant="primary" className={TOUCH} loading={busy} disabled={!file}>
              Завантажити
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
