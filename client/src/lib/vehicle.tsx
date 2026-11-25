import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '../api';
import type { ModificationInfo } from '../types';

interface VehicleState {
  vehicle: ModificationInfo | null;
  setModificationId: (id: number | null) => void;
  pickerOpen: boolean;
  openPicker: (modelHint?: number) => void;
  closePicker: () => void;
  modelHint: number | null;
}

const VehicleContext = createContext<VehicleState | null>(null);
const STORAGE_KEY = 'partscope.modificationId';

function readStored(): number | null {
  try {
    const v = Number(localStorage.getItem(STORAGE_KEY));
    return Number.isInteger(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

/** Обране авто (модифікація). Зберігається між візитами, щоб не вводити його щоразу. */
export function VehicleProvider({ children }: { children: ReactNode }) {
  const [modId, setModId] = useState<number | null>(readStored);
  const [vehicle, setVehicle] = useState<ModificationInfo | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [modelHint, setModelHint] = useState<number | null>(null);

  useEffect(() => {
    if (!modId) {
      setVehicle(null);
      return;
    }
    let cancelled = false;
    api
      .modification(modId)
      .then((v) => !cancelled && setVehicle(v))
      .catch(() => !cancelled && setModId(null));
    return () => {
      cancelled = true;
    };
  }, [modId]);

  const setModificationId = useCallback((id: number | null) => {
    setModId(id);
    try {
      if (id) localStorage.setItem(STORAGE_KEY, String(id));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* приватний режим — працюємо без збереження */
    }
  }, []);

  return (
    <VehicleContext.Provider
      value={{
        vehicle,
        setModificationId,
        pickerOpen,
        modelHint,
        openPicker: (hint) => {
          setModelHint(hint ?? null);
          setPickerOpen(true);
        },
        closePicker: () => setPickerOpen(false),
      }}
    >
      {children}
    </VehicleContext.Provider>
  );
}

export function useVehicle(): VehicleState {
  const ctx = useContext(VehicleContext);
  if (!ctx) throw new Error('useVehicle поза VehicleProvider');
  return ctx;
}
