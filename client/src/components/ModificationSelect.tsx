import { useEffect, useState } from 'react';
import { api } from '../api';
import { years } from '../lib/format';
import type { Make, Model, Modification } from '../types';
import { Select } from './ui';

/** Каскадний вибір авто з каталогу: марка → модель → модифікація */
export function ModificationSelect({ value, onChange }: { value: number | null; onChange: (id: number | null, label: string | null) => void }) {
  const [makes, setMakes] = useState<Make[]>([]);
  const [makeId, setMakeId] = useState<number | null>(null);
  const [models, setModels] = useState<Model[]>([]);
  const [modelId, setModelId] = useState<number | null>(null);
  const [mods, setMods] = useState<Modification[]>([]);

  useEffect(() => {
    api
      .makes()
      .then(setMakes)
      .catch(() => {});
  }, []);

  // Підтягнути поточне значення (редагування авто)
  useEffect(() => {
    if (!value || modelId) return;
    api
      .modification(value)
      .then(async (m) => {
        const mk = makes.find((x) => m.label.startsWith(x.name));
        if (mk) setMakeId(mk.id);
        setModelId(m.modelId);
      })
      .catch(() => {});
  }, [value, makes, modelId]);

  useEffect(() => {
    setModels([]);
    if (makeId)
      api
        .models(makeId)
        .then(setModels)
        .catch(() => {});
  }, [makeId]);

  useEffect(() => {
    setMods([]);
    if (modelId)
      api
        .modifications(modelId)
        .then(setMods)
        .catch(() => {});
  }, [modelId]);

  return (
    <div className="grid gap-2 sm:grid-cols-3">
      <Select
        value={makeId ?? ''}
        onChange={(e) => {
          setMakeId(Number(e.target.value) || null);
          setModelId(null);
          onChange(null, null);
        }}
      >
        <option value="">Марка</option>
        {makes.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </Select>
      <Select
        value={modelId ?? ''}
        disabled={!makeId}
        onChange={(e) => {
          setModelId(Number(e.target.value) || null);
          onChange(null, null);
        }}
      >
        <option value="">Модель</option>
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name} {m.generation} ({years(m.yearFrom, m.yearTo)})
          </option>
        ))}
      </Select>
      <Select
        value={value ?? ''}
        disabled={!modelId}
        onChange={(e) => {
          const id = Number(e.target.value) || null;
          const mod = mods.find((m) => m.id === id);
          const make = makes.find((m) => m.id === makeId);
          const model = models.find((m) => m.id === modelId);
          onChange(id, mod ? [make?.name, model?.name, model?.generation, mod.name].filter(Boolean).join(' ') : null);
        }}
      >
        <option value="">Двигун</option>
        {mods.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name} · {years(m.yearFrom, m.yearTo)}
          </option>
        ))}
      </Select>
    </div>
  );
}
