import { VehicleCascade } from './VehicleCascade';

/** Вибір авто з каталогу в формах (авто клієнтів СТО): марка → модель → двигун */
export function ModificationSelect({ value, onChange }: { value: number | null; onChange: (id: number | null, label: string | null) => void }) {
  return <VehicleCascade value={value} onChange={onChange} />;
}
