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
  /** Дата випуску обраного авто: «2015-06» або лише рік «2015» */
  production: string | null;
  setProduction: (p: string | null) => void;
}

const VehicleContext = createContext<VehicleState | null>(null);
const STORAGE_KEY = 'partscope.modificationId';
const prodKey = (modId: number) => `partscope.production.${modId}`;

function readProduction(modId: number | null): string | null {
  if (!modId) return null;
  try {
    const v = localStorage.getItem(prodKey(modId));
    return v && /^\d{4}(-\d{2})?$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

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
  // Дата випуску зберігається окремо для кожного авто
  const [production, setProductionState] = useState<string | null>(() => readProduction(readStored()));
  useEffect(() => setProductionState(readProduction(modId)), [modId]);
  const setProduction = useCallback(
    (p: string | null) => {
      setProductionState(p);
      if (!modId) return;
      try {
        if (p) localStorage.setItem(prodKey(modId), p);
        else localStorage.removeItem(prodKey(modId));
      } catch {
        /* приватний режим */
      }
    },
    [modId],
  );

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
        production,
        setProduction,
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
