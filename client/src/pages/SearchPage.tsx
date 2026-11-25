import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { ArticleDrawer } from '../components/ArticleDrawer';
import { Clarifications, Interpretation } from '../components/Interpretation';
import { Results } from '../components/Results';
import { SearchBox } from '../components/SearchBox';
import { Badge, Button, Chip, ErrorNote, Spinner } from '../components/ui';
import { useVehicle } from '../lib/vehicle';
import type { Axle, Health, PhotoResponse, SearchResponse, Side } from '../types';

const asSide = (v: string | null): Side | undefined => (v === 'left' || v === 'right' ? v : undefined);
const asAxle = (v: string | null): Axle | undefined => (v === 'front' || v === 'rear' ? v : undefined);

function Empty({ onPick }: { onPick: (q: string) => void }) {
  const [ex, setEx] = useState<{ folk: string[]; numbers: string[] } | null>(null);
  useEffect(() => {
    api
      .examples()
      .then(setEx)
      .catch(() => setEx(null));
  }, []);
  return (
    <div className="mt-10 grid gap-6 sm:grid-cols-3">
      <div className="sm:col-span-2">
        <h3 className="mb-3 text-sm font-semibold text-ink">Як кажуть у гаражі</h3>
        <div className="flex flex-wrap gap-2">
          {ex?.folk.map((q) => (
            <Chip key={q} onClick={() => onPick(q)}>
              {q}
            </Chip>
          ))}
        </div>
      </div>
      <div>
        <h3 className="mb-3 text-sm font-semibold text-ink">За номером</h3>
        <div className="flex flex-wrap gap-2">
          {ex?.numbers.map((q) => (
            <Chip key={q} onClick={() => onPick(q)}>
              <span className="num">{q}</span>
            </Chip>
          ))}
        </div>
      </div>
      <ul className="grid gap-3 text-sm text-muted sm:col-span-3 sm:grid-cols-3">
        <li className="rounded-xl bg-white p-4 ring-1 ring-line">
          <b className="block text-ink">Народні назви</b>«граната», «бендікс», «кишка», «сайлент» — пошук знає, як це зветься в каталозі.
        </li>
        <li className="rounded-xl bg-white p-4 ring-1 ring-line">
          <b className="block text-ink">Номери в будь-якому вигляді</b>З пробілами, дефісами чи кириличною «К» замість латинської, разом з аналогами.
        </li>
        <li className="rounded-xl bg-white p-4 ring-1 ring-line">
          <b className="block text-ink">Під ваше авто</b>Оберіть авто або вкажіть VIN, і в результатах лишиться тільки те, що підходить.
        </li>
      </ul>
    </div>
  );
}

function PhotoResult({ data, onOpen }: { data: PhotoResponse; onOpen: (id: number) => void }) {
  const r = data.reading;
  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-white p-4 text-sm ring-1 ring-line">
        <div className="mb-1 flex items-center gap-2">
          <Badge tone="accent">фото</Badge>
          <span className="font-medium">{r.description || 'Деталь на фото'}</span>
        </div>
        {r.numbers.length > 0 && (
          <p className="text-muted">
            Зчитані номери: <span className="num text-ink">{r.numbers.join(', ')}</span>
            {r.brand && ` · бренд ${r.brand}`}
          </p>
        )}
        {r.numbers.length > 0 && data.byNumber.length === 0 && (
          <p className="mt-1 text-warn">Зчитаних номерів немає в каталозі — показуємо за типом деталі.</p>
        )}
      </div>
      {data.byNumber.length > 0 && (
        <Results groups={[{ kind: 'byNumber', title: 'Знайдено за номером з фото', partTypeId: null, items: data.byNumber }]} onOpen={onOpen} />
      )}
      {data.byType && <Results groups={data.byType.groups} onOpen={onOpen} />}
    </div>
  );
}

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const { vehicle, openPicker } = useVehicle();
  const q = params.get('q') ?? '';
  const side = asSide(params.get('side'));
  const axle = asAxle(params.get('axle'));
  const partTypeId = Number(params.get('pt')) || undefined;

  const [res, setRes] = useState<SearchResponse | null>(null);
  const [photo, setPhoto] = useState<PhotoResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  useEffect(() => {
    if (!q) {
      setRes(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPhoto(null);
    api
      .search({ q, side, axle, partTypeId, modificationId: vehicle?.id })
      .then((r) => !cancelled && setRes(r))
      .catch((e: ApiError) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [q, side, axle, partTypeId, vehicle?.id]);

  const update = useCallback(
    (patch: Record<string, string | undefined>) => {
      const next = new URLSearchParams(params);
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      setParams(next);
    },
    [params, setParams],
  );

  const newSearch = (text: string) => setParams(new URLSearchParams({ q: text }));

  const onPhoto = async (file: File) => {
    setLoading(true);
    setError(null);
    setRes(null);
    setParams(new URLSearchParams());
    try {
      setPhoto(await api.searchPhoto(file, vehicle?.id));
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setLoading(false);
    }
  };

  const hintModel = res && !vehicle && res.interpretation.vehicle?.models.length === 1 ? res.interpretation.vehicle.models[0]! : null;
  const hasQuery = Boolean(q) || photo !== null;

  return (
    <div>
      <div className={hasQuery ? '' : 'mx-auto mt-8 max-w-3xl text-center'}>
        {!hasQuery && (
          <>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Назвіть деталь так, як звикли</h1>
            <p className="mx-auto mt-3 max-w-xl text-muted">
              Народна назва, технічна назва чи номер з будь-якого каталогу. Ми знайдемо оригінал, аналоги й те, що підходить до вашого авто.
            </p>
            <div className="mt-8" />
          </>
        )}
        <SearchBox initial={q} loading={loading} photoEnabled={!!health?.photo} onSearch={newSearch} onPhoto={onPhoto} large={!hasQuery} />
      </div>

      {!hasQuery && <Empty onPick={newSearch} />}

      {error && (
        <div className="mt-6">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      {loading && !res && !photo && (
        <div className="flex justify-center py-16">
          <Spinner className="size-7" />
        </div>
      )}

      {photo && (
        <div className="mt-6">
          <PhotoResult data={photo} onOpen={setOpenId} />
        </div>
      )}

      {res && q && (
        <div className={`mt-6 space-y-5 transition ${loading ? 'opacity-60' : ''}`}>
          <Interpretation res={res} />

          {hintModel && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-accent-soft px-4 py-3 text-sm ring-1 ring-accent/20">
              <span>
                Схоже, у вас <b>{hintModel.label}</b>. Оберіть двигун, щоб бачити лише сумісні деталі.
              </span>
              <Button size="sm" variant="primary" onClick={() => openPicker(hintModel.id)}>
                Обрати модифікацію
              </Button>
            </div>
          )}

          {!vehicle && !hintModel && res.groups.some((g) => g.kind === 'byPartType' && g.items.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white px-4 py-3 text-sm ring-1 ring-line">
              <span className="text-muted">Показано деталі для всіх авто. Оберіть своє, щоб лишились тільки сумісні.</span>
              <Button size="sm" onClick={() => openPicker()}>
                Обрати авто або VIN
              </Button>
            </div>
          )}

          <Clarifications
            items={res.clarifications}
            current={{ side, axle, partTypeId }}
            onPartType={(id) => update({ pt: String(id) })}
            onSide={(s) => update({ side: s })}
            onAxle={(a) => update({ axle: a })}
          />

          {res.message && <p className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn ring-1 ring-warn/20">{res.message}</p>}

          {res.total === 0 && res.resolvedVia === 'none' && !health?.llm && (
            <p className="text-sm text-muted">
              Порада: увімкніть Claude на сервері (ANTHROPIC_API_KEY), щоб розпізнавати описи на кшталт «стукає спереду справа».
            </p>
          )}

          <Results groups={res.groups} onOpen={setOpenId} />
        </div>
      )}

      <ArticleDrawer id={openId} onClose={() => setOpenId(null)} onOpen={setOpenId} />
    </div>
  );
}
