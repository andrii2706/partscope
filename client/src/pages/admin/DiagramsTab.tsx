import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../api';
import { byLabel, DiagramViewer } from '../../components/DiagramViewer';
import { DiagramIcon, PlusIcon, TrashIcon } from '../../components/icons';
import { Badge, Button, Card, EmptyState, ErrorNote, Field, IconButton, Input, Modal, Note, Select, Spinner } from '../../components/ui';
import { years } from '../../lib/format';
import { useToast } from '../../lib/toast';
import type { DiagramDetail, DiagramListItem, Hotspot, Make, Model, PartTypeListItem } from '../../types';

function ModelSelect({ value, onChange }: { value: number | null; onChange: (id: number | null) => void }) {
  const [makes, setMakes] = useState<Make[]>([]);
  const [makeId, setMakeId] = useState<number | null>(null);
  const [models, setModels] = useState<Model[]>([]);
  useEffect(() => {
    api
      .makes()
      .then(setMakes)
      .catch(() => {});
  }, []);
  useEffect(() => {
    setModels([]);
    if (makeId)
      api
        .models(makeId)
        .then(setModels)
        .catch(() => {});
  }, [makeId]);
  return (
    <div className="grid grid-cols-2 gap-2">
      <Select value={makeId ?? ''} onChange={(e) => (setMakeId(Number(e.target.value) || null), onChange(null))}>
        <option value="">Марка</option>
        {makes.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </Select>
      <Select value={value ?? ''} disabled={!makeId} onChange={(e) => onChange(Number(e.target.value) || null)}>
        <option value="">Модель</option>
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name} {m.generation} ({years(m.yearFrom, m.yearTo)})
          </option>
        ))}
      </Select>
    </div>
  );
}

function UploadForm({ token, onDone }: { token: string; onDone: (id: number) => void }) {
  const [title, setTitle] = useState('');
  const [modelId, setModelId] = useState<number | null>(null);
  const [generic, setGeneric] = useState(false);
  const [source, setSource] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file || (!modelId && !generic)) return;
    setBusy(true);
    setError(null);
    try {
      const d = await api.admin(token).uploadDiagram({ title, modelId: generic ? null : modelId, source, image: file });
      onDone(d.id);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Note>
        Схеми виробника (EPC, TecDoc) — ліцензовані дані. Завантажуйте лише ті, на які у вас є право. Після завантаження натискайте на зображення, щоб
        поставити номери деталей.
      </Note>
      <div className="space-y-2">
        {!generic && (
          <Field label="Модель авто">
            <ModelSelect value={modelId} onChange={setModelId} />
          </Field>
        )}
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={generic} onChange={(e) => setGeneric(e.target.checked)} className="size-4 accent-[var(--color-accent)]" />
          Загальна схема для всіх моделей (показується, коли схеми моделі немає)
        </label>
      </div>
      <Field label="Назва схеми">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Передня підвіска" />
      </Field>
      <Field label="Джерело" hint="Звідки схема — для обліку ліцензій">
        <Input value={source} onChange={(e) => setSource(e.target.value)} placeholder="Напр. ETKA, TecDoc" />
      </Field>
      <Field label="Зображення (PNG, JPEG, WebP, до 15 МБ)">
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          required
          className="block w-full text-sm file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-ink file:px-3 file:py-2 file:text-sm file:font-medium file:text-white file:transition hover:file:bg-stone-700"
        />
      </Field>
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="flex justify-end">
        <Button variant="primary" loading={busy} disabled={!file || (!modelId && !generic)}>
          Завантажити й розмітити
        </Button>
      </div>
    </form>
  );
}

function Editor({ token, id, types, onClose }: { token: string; id: number; types: PartTypeListItem[]; onClose: () => void }) {
  const [d, setD] = useState<DiagramDetail | null>(null);
  const [spots, setSpots] = useState<Hotspot[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  /** Наступний клік по схемі ставить номер-виноску для вибраної позначки */
  const [labelMode, setLabelMode] = useState(false);
  const toast = useToast();
  const typeName = useMemo(() => new Map(types.map((t) => [t.id, t.name])), [types]);

  useEffect(() => {
    api
      .admin(token)
      .diagram(id)
      .then((x) => {
        setD(x);
        setSpots(x.hotspots);
      });
  }, [token, id]);

  const update = (i: number, patch: Partial<Hotspot>) => {
    setSpots((p) => p.map((h, j) => (j === i ? { ...h, ...patch } : h)));
    setDirty(true);
  };

  if (!d) return <Spinner />;
  const nextLabel = String(spots.reduce((m, h) => Math.max(m, Number(h.label) || 0), 0) + 1);
  const view = spots.map((h, i) => ({
    ...h,
    partTypeName: h.partTypeId ? typeName.get(h.partTypeId) : null,
    highlight: i === sel,
  }));

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <div className="space-y-2">
        <DiagramViewer
          diagram={{ ...d, hotspots: view }}
          editable
          selectedIndex={sel}
          onSelect={(i) => (setSel(i), setLabelMode(false))}
          onImageClick={(x, y) => {
            if (labelMode && sel !== null) {
              update(sel, { labelX: x, labelY: y });
              setLabelMode(false);
              return;
            }
            if (sel !== null && spots[sel] && !spots[sel]!.partTypeId) {
              // ще не налаштовану позначку просто переносимо
              update(sel, { x, y });
              return;
            }
            setSpots((p) => [
              ...p,
              {
                label: nextLabel,
                x,
                y,
                labelX: null,
                labelY: null,
                partTypeId: null,
                side: null,
                axle: null,
                oemNumber: null,
              },
            ]);
            setSel(spots.length);
            setDirty(true);
          }}
        />
        <p className={`text-xs ${labelMode ? 'font-medium text-accent' : 'text-muted'}`}>
          {labelMode
            ? `Натисніть на вільне місце схеми — туди переїде номер №${spots[sel ?? 0]?.label}, а до деталі піде лінія.`
            : 'Натисніть на деталь, щоб додати номер. Натисніть на номер, щоб вибрати й налаштувати його. Щоб номери не накладалися, виносьте їх убік.'}
        </p>
      </div>
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-semibold">{d.title}</div>
            <div className="text-xs text-muted">{d.modelLabel ?? 'Загальна (усі моделі)'}</div>
          </div>
          <Badge>{spots.length} позн.</Badge>
        </div>
        {sel !== null && spots[sel] && (
          <div className="space-y-2 rounded-xl bg-accent-soft/60 p-3 ring-1 ring-accent/30">
            <div className="flex items-center justify-between text-sm font-semibold">
              Позначка №{spots[sel]!.label}
              <IconButton
                label="Видалити позначку"
                tone="danger"
                onClick={() => {
                  setSpots((p) => p.filter((_, j) => j !== sel));
                  setSel(null);
                  setDirty(true);
                }}
              >
                <TrashIcon />
              </IconButton>
            </div>
            <div className="grid grid-cols-[70px_1fr] gap-2">
              <Input value={spots[sel]!.label} onChange={(e) => update(sel, { label: e.target.value })} title="Номер на схемі" />
              <Select value={spots[sel]!.partTypeId ?? ''} onChange={(e) => update(sel, { partTypeId: Number(e.target.value) || null })}>
                <option value="">Тип деталі…</option>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </div>
            <Input
              placeholder="OEM-номер зі схеми (необов’язково)"
              value={spots[sel]!.oemNumber ?? ''}
              onChange={(e) => update(sel, { oemNumber: e.target.value })}
              className="num"
            />
            <div className="grid grid-cols-2 gap-2">
              <Select
                value={spots[sel]!.axle ?? ''}
                onChange={(e) =>
                  update(sel, {
                    axle: (e.target.value || null) as Hotspot['axle'],
                  })
                }
              >
                <option value="">Вісь —</option>
                <option value="front">Передня</option>
                <option value="rear">Задня</option>
              </Select>
              <Select
                value={spots[sel]!.side ?? ''}
                onChange={(e) =>
                  update(sel, {
                    side: (e.target.value || null) as Hotspot['side'],
                  })
                }
              >
                <option value="">Сторона —</option>
                <option value="left">Ліва</option>
                <option value="right">Права</option>
              </Select>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant={labelMode ? 'primary' : 'outline'} onClick={() => setLabelMode((m) => !m)}>
                {labelMode ? 'Оберіть місце на схемі…' : spots[sel]!.labelX != null ? 'Перемістити номер' : 'Винести номер убік'}
              </Button>
              {spots[sel]!.labelX != null && (
                <Button size="sm" variant="ghost" onClick={() => update(sel, { labelX: null, labelY: null })}>
                  Повернути на деталь
                </Button>
              )}
            </div>
          </div>
        )}
        <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-xl bg-white text-sm ring-1 ring-line">
          {spots
            .map((h, i) => ({ h, i }))
            .sort((a, b) => byLabel(a.h, b.h))
            .map(({ h, i }) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => setSel(i)}
                  className={`flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-stone-50 ${i === sel ? 'bg-accent-soft' : ''}`}
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-white">
                    {h.label}
                  </span>
                  <span className={`truncate ${h.partTypeId ? '' : 'text-red-600'}`}>
                    {h.partTypeId ? typeName.get(h.partTypeId) : 'не вибрано тип'}
                  </span>
                </button>
              </li>
            ))}
        </ul>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>
            Закрити
          </Button>
          <Button
            variant="primary"
            className="flex-1"
            loading={saving}
            disabled={!dirty || spots.some((h) => !h.partTypeId && !h.oemNumber)}
            title={spots.some((h) => !h.partTypeId && !h.oemNumber) ? 'У кожної позначки має бути тип деталі або OEM-номер' : undefined}
            onClick={async () => {
              setSaving(true);
              try {
                const r = await api.admin(token).saveHotspots(id, spots);
                toast(`Збережено позначок: ${r.count}`);
                setDirty(false);
              } catch (e) {
                toast((e as ApiError).message, 'error');
              } finally {
                setSaving(false);
              }
            }}
          >
            Зберегти позначки
          </Button>
        </div>
      </div>
    </div>
  );
}

export function DiagramsTab({ token, types }: { token: string; types: PartTypeListItem[] }) {
  const [list, setList] = useState<DiagramListItem[] | null>(null);
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const toast = useToast();
  const load = useCallback(() => {
    api
      .admin(token)
      .diagrams()
      .then(setList)
      .catch(() => setList([]));
  }, [token]);
  useEffect(load, [load]);

  if (editing) return <Editor token={token} id={editing} types={types} onClose={() => (setEditing(null), load())} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          Схеми виробника з позначками деталей. Показуються в картці деталі, коли користувач обрав авто цієї моделі.
        </p>
        <Button variant="primary" icon={<PlusIcon />} onClick={() => setUploading(true)}>
          Завантажити схему
        </Button>
      </div>
      {!list ? (
        <Spinner />
      ) : list.length === 0 ? (
        <EmptyState icon={<DiagramIcon className="size-10" />} title="Схем ще немає" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((d) => (
            <Card key={d.id} interactive className="overflow-hidden">
              <button type="button" onClick={() => setEditing(d.id)} className="block w-full text-left" title="Відкрити редактор позначок">
                <img src={d.imageUrl} alt="" className="h-36 w-full bg-white object-contain" />
                <div className="space-y-1 border-t border-line p-3">
                  <div className="flex items-center gap-2 font-medium">
                    {d.title} {d.isDemo && <Badge>демо</Badge>}
                  </div>
                  <div className="text-xs text-muted">
                    {d.modelLabel ?? 'Загальна'} · {d.hotspotCount} позн.
                    {d.source ? ` · ${d.source}` : ''}
                  </div>
                </div>
              </button>
              <div className="flex justify-end border-t border-line px-2 py-1">
                <IconButton
                  label="Видалити схему"
                  tone="danger"
                  onClick={async () => {
                    if (!confirm(`Видалити схему «${d.title}»?`)) return;
                    await api.admin(token).deleteDiagram(d.id);
                    toast('Схему видалено');
                    load();
                  }}
                >
                  <TrashIcon />
                </IconButton>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={uploading} onClose={() => setUploading(false)} title="Нова схема">
        <UploadForm
          token={token}
          onDone={(id) => {
            setUploading(false);
            setEditing(id);
          }}
        />
      </Modal>
    </div>
  );
}
