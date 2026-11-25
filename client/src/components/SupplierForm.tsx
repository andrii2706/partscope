import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import type { FeedAuth, FeedFormat, FeedMapping, FeedPreview, StorePreset, Supplier, SupplierInput } from '../types';
import { CheckIcon, LinkIcon } from './icons';
import { Badge, Button, Chip, ErrorNote, Field, Input, Note, Select, Tabs } from './ui';

type AuthType = FeedAuth['type'];

const MAP_FIELDS: Array<[keyof FeedMapping, string, boolean]> = [
  ['number', 'Номер деталі (артикул)', true],
  ['price', 'Ціна, грн', true],
  ['brand', 'Бренд / виробник', false],
  ['quantity', 'Наявність, шт.', false],
  ['delivery', 'Термін доставки, дн.', false],
  ['name', 'Назва товару (нові деталі в каталог)', false],
];

const FORMATS: Array<[FeedFormat, string]> = [
  ['csv', 'CSV'],
  ['xlsx', 'Excel (.xlsx)'],
  ['xml', 'XML / YML'],
  ['json', 'JSON / API'],
];

/**
 * Підключення постачальника: шаблон магазину (Exist.ua, DOK.ua) або будь-який інший,
 * прайс із цінами (CSV, Excel, XML, JSON-API) чи лише посилання на пошук на сайті.
 */
export function SupplierForm({
  initial,
  onPreview,
  onSave,
  onCancel,
}: {
  initial?: Supplier | null;
  onPreview: (b: { supplierId?: number; feedUrl: string; feedFormat: FeedFormat; feedMapping: FeedMapping; auth?: FeedAuth }) => Promise<FeedPreview>;
  onSave: (b: SupplierInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [city, setCity] = useState(initial?.city ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [website, setWebsite] = useState(initial?.website ?? '');
  const [connector, setConnector] = useState<'feed' | 'link'>(initial?.connector === 'link' ? 'link' : 'feed');
  const [searchUrl, setSearchUrl] = useState(initial?.searchUrl ?? '');
  const [presets, setPresets] = useState<StorePreset[]>([]);
  const [preset, setPreset] = useState<StorePreset | null>(null);
  const [feedUrl, setFeedUrl] = useState(initial?.feedUrl ?? '');
  const [feedFormat, setFeedFormat] = useState<FeedFormat>(initial?.feedFormat ?? 'csv');
  const [mapping, setMapping] = useState<FeedMapping>(initial?.feedMapping ?? {});
  const [authType, setAuthType] = useState<AuthType | 'keep'>(initial?.hasCredentials ? 'keep' : 'none');
  const [token, setToken] = useState('');
  const [headerName, setHeaderName] = useState('X-Api-Key');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [delivery, setDelivery] = useState(initial?.defaultDeliveryDays ?? 1);
  const [every, setEvery] = useState(initial?.syncEveryHours ?? 6);
  const [preview, setPreview] = useState<FeedPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!initial)
      api
        .storePresets()
        .then(setPresets)
        .catch(() => {});
  }, [initial]);

  const choosePreset = (p: StorePreset | null) => {
    setPreset(p);
    setError(null);
    if (!p) {
      setName('');
      setWebsite('');
      setSearchUrl('');
      return;
    }
    setName(p.name);
    setWebsite(p.website);
    setSearchUrl(p.searchUrl);
    setDelivery(p.defaultDeliveryDays);
  };

  const auth = (): FeedAuth | undefined => {
    if (authType === 'keep') return undefined;
    if (authType === 'bearer') return { type: 'bearer', token };
    if (authType === 'header') return { type: 'header', headerName, token };
    if (authType === 'basic') return { type: 'basic', username, password };
    return { type: 'none' };
  };

  const check = async () => {
    setError(null);
    setChecking(true);
    try {
      const p = await onPreview({ supplierId: initial?.id, feedUrl, feedFormat, feedMapping: mapping, auth: auth() });
      setPreview(p);
      setMapping(p.guessedMapping);
    } catch (err) {
      setPreview(null);
      setError((err as ApiError).message);
    } finally {
      setChecking(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSave({
        name,
        city: city || null,
        phone: phone || null,
        website: website || null,
        connector,
        feedUrl: connector === 'feed' ? feedUrl : null,
        searchUrl: searchUrl.trim() || null,
        feedFormat,
        feedMapping: Object.fromEntries(Object.entries(mapping).filter(([, v]) => v)) as FeedMapping,
        auth: auth(),
        defaultDeliveryDays: delivery,
        syncEveryHours: every,
      });
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      {!initial && presets.length > 0 && (
        <div className="space-y-2">
          <div className="text-sm font-medium">Кого підключаємо?</div>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <Chip key={p.key} active={preset?.key === p.key} onClick={() => choosePreset(p)}>
                {p.name}
              </Chip>
            ))}
            <Chip active={!preset} onClick={() => choosePreset(null)}>
              Інший постачальник
            </Chip>
          </div>
          {preset && <Note>{preset.howToGetPrice}</Note>}
        </div>
      )}

      <div className="space-y-2">
        <div className="text-sm font-medium">Що підключаємо</div>
        <Tabs
          value={connector}
          onChange={setConnector}
          items={[
            ['feed', 'Прайс із цінами'],
            ['link', 'Лише посилання на сайт'],
          ]}
        />
        <p className="text-xs text-muted">
          {connector === 'feed'
            ? 'Ціни й наявність з’являться прямо в пошуку PartScope і оновлюватимуться автоматично.'
            : 'Цін у PartScope не буде: у картці деталі з’явиться кнопка «Знайти на сайті», що відкриє пошук цієї деталі в магазині.'}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Назва постачальника" className="sm:col-span-3">
          <Input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Напр. «Автодеталь Захід»" />
        </Field>
        <Field label="Місто">
          <Input value={city} onChange={(e) => setCity(e.target.value)} />
        </Field>
        <Field label="Телефон менеджера" className="sm:col-span-2">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
      </div>

      {connector === 'feed' && (
        <div className="space-y-3 rounded-xl bg-stone-50 p-4 ring-1 ring-line">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <LinkIcon /> Прайс постачальника
          </div>
          <p className="text-xs text-muted">Посилання на прайс (CSV, Excel, XML) або API (JSON), яке постачальник дає партнерам.</p>
          <div className="grid gap-3 sm:grid-cols-[1fr_150px]">
            <Field label="Посилання">
              <Input
                type="url"
                value={feedUrl}
                onChange={(e) => setFeedUrl(e.target.value)}
                required
                placeholder="https://b2b.postachalnyk.ua/price.csv?key=…"
              />
            </Field>
            <Field label="Формат">
              <Select value={feedFormat} onChange={(e) => setFeedFormat(e.target.value as FeedFormat)}>
                {FORMATS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {(feedFormat === 'xml' || feedFormat === 'json') && (
            <Field label="Шлях до списку позицій" hint="Необов’язково: зазвичай знаходиться сам. Напр. yml_catalog.shop.offers.offer">
              <Input
                value={mapping.itemsPath ?? ''}
                onChange={(e) => setMapping((m) => ({ ...m, itemsPath: e.target.value || undefined }))}
                placeholder="визначиться автоматично"
              />
            </Field>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Доступ">
              <Select value={authType} onChange={(e) => setAuthType(e.target.value as AuthType | 'keep')}>
                {initial?.hasCredentials && <option value="keep">Залишити збережений</option>}
                <option value="none">Без пароля (ключ у посиланні)</option>
                <option value="basic">Логін і пароль</option>
                <option value="bearer">API-токен (Bearer)</option>
                <option value="header">Ключ у заголовку</option>
              </Select>
            </Field>
            {authType === 'basic' && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Логін">
                  <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" required />
                </Field>
                <Field label="Пароль">
                  <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
                </Field>
              </div>
            )}
            {authType === 'bearer' && (
              <Field label="Токен">
                <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" required />
              </Field>
            )}
            {authType === 'header' && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Заголовок">
                  <Input value={headerName} onChange={(e) => setHeaderName(e.target.value)} required />
                </Field>
                <Field label="Ключ">
                  <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" required />
                </Field>
              </div>
            )}
          </div>
          {authType !== 'none' && authType !== 'keep' && (
            <p className="text-xs text-muted">Дані доступу зберігаються зашифрованими й більше не показуються.</p>
          )}
          <Button type="button" variant="dark" onClick={check} loading={checking} disabled={!feedUrl} icon={<CheckIcon />}>
            Перевірити підключення
          </Button>
        </div>
      )}

      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Сайт">
            <Input type="url" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://…" />
          </Field>
          <Field
            label={connector === 'link' ? 'Пошук на сайті *' : 'Пошук на сайті'}
            hint="Посилання з {number} замість номера деталі — для кнопки «Знайти на сайті»"
          >
            <Input
              value={searchUrl}
              onChange={(e) => setSearchUrl(e.target.value)}
              required={connector === 'link'}
              placeholder="https://shop.ua/search?q={number}"
            />
          </Field>
        </div>
      </div>

      {connector === 'feed' && preview && (
        <div className="space-y-3">
          <Note tone={preview.validLines > 0 ? 'ok' : 'warn'}>
            З’єднання є: у базі <b>{preview.total}</b> рядків, із них з номером і ціною — <b>{preview.validLines}</b>.
            {preview.validLines === 0 && ' Вкажіть нижче, в яких колонках номер і ціна.'}
          </Note>
          <div className="grid gap-2 sm:grid-cols-2">
            {MAP_FIELDS.map(([k, label, required]) => (
              <Field key={k} label={`${label}${required ? ' *' : ''}`}>
                <Select value={mapping[k] ?? ''} onChange={(e) => setMapping((m) => ({ ...m, [k]: e.target.value || undefined }))}>
                  <option value="">— немає —</option>
                  {preview.columns.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </Field>
            ))}
          </div>
          <div className="overflow-x-auto rounded-xl ring-1 ring-line">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-100">
                <tr>
                  {preview.columns.map((c) => (
                    <th key={c} className="whitespace-nowrap px-3 py-2 font-semibold">
                      {c}
                      {Object.entries(mapping).find(([, v]) => v === c) && (
                        <span className="ml-1">
                          <Badge tone="accent">{MAP_FIELDS.find(([k]) => mapping[k] === c)?.[1].split(' ')[0]}</Badge>
                        </span>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-white">
                {preview.sample.map((r, i) => (
                  <tr key={i} className="hover:bg-stone-50">
                    {preview.columns.map((c) => (
                      <td key={c} className="whitespace-nowrap px-3 py-1.5">
                        {String(r[c] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {connector === 'feed' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Доставка за замовчуванням, днів" hint="Якщо в прайсі немає колонки з терміном">
            <Input type="number" min={0} max={60} value={delivery} onChange={(e) => setDelivery(Number(e.target.value))} />
          </Field>
          <Field label="Оновлювати кожні, годин">
            <Input type="number" min={1} max={168} value={every} onChange={(e) => setEvery(Number(e.target.value))} />
          </Field>
        </div>
      )}

      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Скасувати
        </Button>
        <Button variant="primary" loading={saving}>
          {initial ? 'Зберегти' : 'Додати постачальника'}
        </Button>
      </div>
    </form>
  );
}
