import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import type { ApiPreview, FeedAuth, FeedFormat, FeedMapping, FeedPreview, StorePreset, Supplier, SupplierApiConfig, SupplierInput } from '../types';
import { CheckIcon, LinkIcon } from './icons';
import { Badge, Button, Chip, ErrorNote, Field, Input, Note, Select, Tabs, Textarea } from './ui';

type AuthType = FeedAuth['type'];

const MAP_FIELDS: Array<[keyof FeedMapping, string, boolean]> = [
  ['number', 'Номер деталі (артикул)', true],
  ['price', 'Ціна, грн', true],
  ['brand', 'Бренд / виробник', false],
  ['quantity', 'Наявність, шт.', false],
  ['delivery', 'Термін доставки, дн.', false],
  ['name', 'Назва товару (нові деталі в каталог)', false],
];

/** Де в JSON-відповіді API потрібні поля (шлях через крапку: price.value, items.0.code) */
const API_FIELDS: Array<[keyof SupplierApiConfig['fields'], string, string, boolean]> = [
  ['number', 'Номер деталі', 'code', true],
  ['price', 'Ціна', 'price', true],
  ['brand', 'Бренд', 'brand', false],
  ['name', 'Назва', 'name', false],
  ['quantity', 'Наявність', 'stock', false],
  ['delivery', 'Термін, днів', 'delivery_days', false],
];

const EMPTY_API: SupplierApiConfig = { adapter: 'generic-json', method: 'GET', url: '', itemsPath: '', fields: {}, priceFactor: 1, cacheMinutes: 15 };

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
  onPreviewApi,
  onSave,
  onCancel,
}: {
  initial?: Supplier | null;
  onPreview: (b: { supplierId?: number; feedUrl: string; feedFormat: FeedFormat; feedMapping: FeedMapping; auth?: FeedAuth }) => Promise<FeedPreview>;
  onPreviewApi: (b: { supplierId?: number; apiConfig: SupplierApiConfig; auth?: FeedAuth; sampleNumber: string }) => Promise<ApiPreview>;
  onSave: (b: SupplierInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [city, setCity] = useState(initial?.city ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [website, setWebsite] = useState(initial?.website ?? '');
  const [connector, setConnector] = useState<'feed' | 'link' | 'api'>(
    initial?.connector === 'link' || initial?.connector === 'api' ? initial.connector : 'feed',
  );
  const [apiCfg, setApiCfg] = useState<SupplierApiConfig>(initial?.apiConfig ?? EMPTY_API);
  const [sampleNumber, setSampleNumber] = useState('');
  const [apiPreview, setApiPreview] = useState<ApiPreview | null>(null);
  const setField = (k: keyof SupplierApiConfig['fields'], v: string) => setApiCfg((c) => ({ ...c, fields: { ...c.fields, [k]: v || undefined } }));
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

  const checkApi = async () => {
    setError(null);
    setChecking(true);
    try {
      setApiPreview(await onPreviewApi({ supplierId: initial?.id, apiConfig: cleanApi(), auth: auth(), sampleNumber }));
    } catch (err) {
      setApiPreview(null);
      setError((err as ApiError).message);
    } finally {
      setChecking(false);
    }
  };

  const cleanApi = (): SupplierApiConfig => ({
    ...apiCfg,
    url: apiCfg.url.trim(),
    body: apiCfg.method === 'POST' ? apiCfg.body || undefined : undefined,
    itemsPath: apiCfg.itemsPath?.trim() || undefined,
    fields: Object.fromEntries(Object.entries(apiCfg.fields).filter(([, v]) => v)) as SupplierApiConfig['fields'],
    priceFactor: apiCfg.priceFactor && apiCfg.priceFactor > 0 ? apiCfg.priceFactor : 1,
  });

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
        apiConfig: connector === 'api' ? cleanApi() : null,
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

  const authFields = (
    <>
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
    </>
  );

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
            ['api', 'API постачальника'],
            ['link', 'Лише посилання на сайт'],
          ]}
        />
        <p className="text-xs text-muted">
          {connector === 'feed'
            ? 'Ціни й наявність з’являться прямо в пошуку PartScope і оновлюватимуться автоматично.'
            : connector === 'api'
              ? 'Ціну й наявність питаємо в API постачальника за номером деталі — коли деталь відкривають або шукають за номером. Так знаходяться й номери, яких ще немає в каталозі.'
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
          {authFields}
          <Button type="button" variant="dark" onClick={check} loading={checking} disabled={!feedUrl} icon={<CheckIcon />}>
            Перевірити підключення
          </Button>
        </div>
      )}

      {connector === 'api' && (
        <div className="space-y-3 rounded-xl bg-stone-50 p-4 ring-1 ring-line">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <LinkIcon /> API постачальника
          </div>
          <p className="text-xs text-muted">
            Візьміть з документації API постачальника: адресу запиту пропозицій за номером і назви полів у відповіді. У адресі чи тілі запиту напишіть{' '}
            <code>{'{number}'}</code> замість номера деталі (і <code>{'{brand}'}</code> — бренду, якщо API його просить).
          </p>
          <div className="grid gap-3 sm:grid-cols-[110px_1fr]">
            <Field label="Метод">
              <Select value={apiCfg.method} onChange={(e) => setApiCfg((c) => ({ ...c, method: e.target.value as 'GET' | 'POST' }))}>
                <option value="GET">GET</option>
                <option value="POST">POST</option>
              </Select>
            </Field>
            <Field label="Адреса запиту">
              <Input
                value={apiCfg.url}
                onChange={(e) => setApiCfg((c) => ({ ...c, url: e.target.value }))}
                required
                placeholder="https://api.postachalnyk.ua/v1/search?article={number}&brand={brand}"
              />
            </Field>
          </div>
          {apiCfg.method === 'POST' && (
            <Field label="Тіло запиту (JSON)" hint='Напр. {"article": "{number}"}'>
              <Textarea
                rows={3}
                value={apiCfg.body ?? ''}
                onChange={(e) => setApiCfg((c) => ({ ...c, body: e.target.value }))}
                placeholder={'{"article": "{number}", "brand": "{brand}"}'}
                className="font-mono text-xs"
              />
            </Field>
          )}
          {authFields}
          <Field label="Шлях до списку позицій у відповіді" hint="Напр. data.items. Порожньо — знайдеться перший масив">
            <Input
              value={apiCfg.itemsPath ?? ''}
              onChange={(e) => setApiCfg((c) => ({ ...c, itemsPath: e.target.value }))}
              placeholder="data.items"
            />
          </Field>
          <div className="grid gap-2 sm:grid-cols-3">
            {API_FIELDS.map(([k, label, ph, required]) => (
              <Field key={k} label={`${label}${required ? ' *' : ''}`}>
                <Input value={apiCfg.fields[k] ?? ''} onChange={(e) => setField(k, e.target.value)} placeholder={ph} required={required} />
              </Field>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Множник ціни" hint="1 — як є; курс валюти (41.5) або націнка (1.15)">
              <Input
                inputMode="decimal"
                value={apiCfg.priceFactor ?? 1}
                onChange={(e) => setApiCfg((c) => ({ ...c, priceFactor: Number(e.target.value.replace(',', '.')) || 1 }))}
              />
            </Field>
            <Field label="Тримати відповідь у кеші, хв" hint="Щоб не питати API на кожне відкриття деталі">
              <Input
                inputMode="numeric"
                value={apiCfg.cacheMinutes ?? 15}
                onChange={(e) => setApiCfg((c) => ({ ...c, cacheMinutes: Math.max(0, Math.round(Number(e.target.value) || 0)) }))}
              />
            </Field>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Номер для перевірки">
              <Input value={sampleNumber} onChange={(e) => setSampleNumber(e.target.value)} placeholder="Напр. GDB1550" />
            </Field>
            <Button
              type="button"
              variant="dark"
              onClick={checkApi}
              loading={checking}
              disabled={!apiCfg.url || sampleNumber.trim().length < 3}
              icon={<CheckIcon />}
            >
              Перевірити API
            </Button>
          </div>
          {apiPreview && (
            <div className="space-y-2">
              <Note tone={apiPreview.lines.length > 0 ? 'ok' : 'warn'}>
                Позицій у відповіді: <b>{apiPreview.itemsFound}</b>, розпізнано з номером і ціною: <b>{apiPreview.lines.length}</b>.
                {apiPreview.itemsFound > 0 && apiPreview.lines.length === 0 && ' Перевірте назви полів номера й ціни.'}
              </Note>
              {apiPreview.lines.length > 0 && (
                <ul className="divide-y divide-line overflow-hidden rounded-lg bg-white text-xs ring-1 ring-line">
                  {apiPreview.lines.map((l, i) => (
                    <li key={i} className="flex justify-between gap-2 px-3 py-1.5">
                      <span>
                        <b>{l.brand ?? '—'}</b> <span className="num">{l.number}</span> {l.name && <span className="text-muted">· {l.name}</span>}
                      </span>
                      <span className="shrink-0">
                        {l.price} ₴ · {l.quantity} шт. · {l.deliveryDays} дн.
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <details className="text-xs">
                <summary className="cursor-pointer text-muted">Відповідь API (початок)</summary>
                <pre className="mt-1 max-h-48 overflow-auto rounded-lg bg-white p-2 ring-1 ring-line">{apiPreview.rawSample}</pre>
              </details>
            </div>
          )}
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

      {(connector === 'feed' || connector === 'api') && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Доставка за замовчуванням, днів"
            hint={connector === 'api' ? 'Якщо API не повертає термін' : 'Якщо в прайсі немає колонки з терміном'}
          >
            <Input type="number" min={0} max={60} value={delivery} onChange={(e) => setDelivery(Number(e.target.value))} />
          </Field>
          {connector === 'feed' && (
            <Field label="Оновлювати кожні, годин">
              <Input type="number" min={1} max={168} value={every} onChange={(e) => setEvery(Number(e.target.value))} />
            </Field>
          )}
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
