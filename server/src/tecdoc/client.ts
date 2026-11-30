/**
 * Клієнт TecDoc Catalogue Web Service (Pegasus 3.0, JSON).
 *
 * Потрібен ліцензійний ключ TecAlliance (TECDOC_API_KEY) і номер провайдера (TECDOC_PROVIDER_ID).
 * Без ключа клієнт не створюється і застосунок працює як раніше.
 *
 * Відповіді розбираються «обережно»: беремо лише потрібні поля, а для полів авто
 * перевіряємо кілька можливих назв, бо їхній склад залежить від версії сервісу й ліцензії.
 */

export interface TecDocConfig {
  apiKey: string;
  providerId: number;
  country: string;
  lang: string;
  url: string;
  timeoutMs?: number;
}

export interface TecDocOemNumber {
  number: string;
  brand: string;
}

export interface TecDocArticle {
  supplierId: number | null;
  brand: string;
  number: string;
  genericName: string | null;
  oemNumbers: TecDocOemNumber[];
  /** Ідентифікатори легкових авто (linkageTargetId / kType) */
  linkageTargetIds: number[];
  /**
   * Обмеження прив'язки до авто: «з 06.2015», «до шасі № …» (критерії прив'язки).
   * Ключ — linkageTargetId; є лише для прив'язок, де TecDoc вказав обмеження.
   */
  linkageLimits: Map<number, LinkageLimit>;
  /** Критерії артикула: «Діаметр [мм]: 288», «Кількість зубців ABS: 48» */
  criteria: Array<{ name: string; value: string }>;
}

export interface TecDocVehicle {
  targetId: number;
  make: string;
  model: string;
  description: string | null;
  yearFrom: number | null;
  yearTo: number | null;
  kw: number | null;
}

export interface LinkageLimit {
  prodFrom: number | null;
  prodTo: number | null;
  note: string | null;
}

export class TecDocError extends Error {}

/** «201506», «06/2015», «2015-06», «06.2015», «2015» → 201506 / 201501 */
export function yearMonthOf(v: unknown, end = false): number | null {
  const s = str(v);
  if (!s) return null;
  let m = /^(\d{4})[-./]?(\d{2})$/.exec(s);
  if (m) return check(Number(m[1]), Number(m[2]));
  m = /^(\d{1,2})[./](\d{4})$/.exec(s);
  if (m) return check(Number(m[2]), Number(m[1]));
  m = /^(\d{4})$/.exec(s);
  if (m) return check(Number(m[1]), end ? 12 : 1);
  return null;
  function check(y: number, mo: number) {
    return y >= 1950 && y <= 2100 && mo >= 1 && mo <= 12 ? y * 100 + mo : null;
  }
}

const FROM_DATE =
  /(від|з|from|ab|since).*(рік|року|рок|year|baujahr|дат|date|випуск|production|construction)|year of construction from|baujahr ab|production from|from year/i;
const TO_DATE =
  /(до|по|to|bis|until).*(рік|року|рок|year|baujahr|дат|date|випуск|production|construction)|year of construction to|baujahr bis|production to|to year/i;

/** Критерії прив'язки → обмеження за датою випуску та примітка (номер шасі, VIN, комплектація) */
export function parseLinkageLimit(criteria: unknown): LinkageLimit | null {
  let prodFrom: number | null = null;
  let prodTo: number | null = null;
  const notes: string[] = [];
  for (const c of arr(criteria)) {
    const r = obj(c);
    const name = str(r?.criteriaDescription, r?.criteriaAbbrDescription) ?? '';
    const raw = r?.rawValue ?? r?.formattedValue;
    const shown = str(r?.formattedValue, r?.rawValue);
    if (!name || !shown) continue;
    if (TO_DATE.test(name) && yearMonthOf(raw, true)) prodTo = yearMonthOf(raw, true);
    else if (FROM_DATE.test(name) && yearMonthOf(raw)) prodFrom = yearMonthOf(raw);
    else notes.push(`${name}: ${shown}`);
  }
  if (prodFrom === null && prodTo === null && notes.length === 0) return null;
  return { prodFrom, prodTo, note: notes.length ? notes.join('; ').slice(0, 300) : null };
}

type Fetch = typeof fetch;
type Json = Record<string, unknown>;

const obj = (v: unknown): Json | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (...vs: unknown[]): string | null => {
  for (const v of vs) if ((typeof v === 'string' && v.trim()) || typeof v === 'number') return String(v).trim();
  return null;
};
const num = (...vs: unknown[]): number | null => {
  for (const v of vs) {
    const n = typeof v === 'string' ? Number(v) : v;
    if (typeof n === 'number' && Number.isFinite(n)) return n;
  }
  return null;
};

/** 201506, "2015-06", "2015-06-01", 2015 → 2015 */
export function yearOf(v: unknown): number | null {
  const s = str(v);
  if (!s) return null;
  const m = /^(\d{4})/.exec(s);
  const y = m ? Number(m[1]) : NaN;
  return y >= 1950 && y <= 2100 ? y : null;
}

export function parseArticles(body: unknown): TecDocArticle[] {
  const root = obj(body);
  return arr(root?.articles).flatMap((raw) => {
    const a = obj(raw);
    const number = str(a?.articleNumber);
    const brand = str(a?.mfrName, obj(a?.mfr)?.mfrName);
    if (!a || !number || !brand) return [];
    const generic = arr(a.genericArticles).map(obj)[0];
    const oemNumbers = arr(a.oemNumbers).flatMap((o) => {
      const r = obj(o);
      const n = str(r?.articleNumber, r?.oemNumber);
      const b = str(r?.mfrName, r?.brandName);
      return n && b ? [{ number: n, brand: b }] : [];
    });
    const linkageTargetIds = [
      ...new Set(
        arr(a.linkages).flatMap((l) => {
          const r = obj(l);
          // P — легкові; якщо тип не вказано, беремо (фільтр однаково застосовується при запиті авто)
          const type = str(r?.linkageTargetType);
          const id = num(r?.linkageTargetId);
          return id && (!type || type === 'P' || type === 'V') ? [id] : [];
        }),
      ),
    ];
    const linkageLimits = new Map<number, LinkageLimit>();
    for (const l of arr(a.linkages)) {
      const r = obj(l);
      const id = num(r?.linkageTargetId);
      const limit = parseLinkageLimit(r?.linkageCriteria ?? r?.criteria);
      if (id && limit) linkageLimits.set(id, limit);
    }
    const criteria = arr(a.articleCriteria).flatMap((c) => {
      const r = obj(c);
      const name = str(r?.criteriaDescription, r?.criteriaAbbrDescription);
      const value = str(r?.formattedValue, r?.rawValue);
      const unit = str(r?.criteriaUnitDescription);
      return name && value ? [{ name: unit ? `${name} [${unit}]` : name, value }] : [];
    });
    return [
      {
        supplierId: num(a.dataSupplierId),
        brand,
        number,
        genericName: str(generic?.genericArticleDescription, generic?.assemblyGroupName),
        oemNumbers,
        linkageTargetIds,
        linkageLimits,
        criteria,
      },
    ];
  });
}

export function parseVehicles(body: unknown): TecDocVehicle[] {
  const root = obj(body);
  const list = arr(root?.linkageTargets ?? root?.vehicles ?? obj(root?.data)?.array);
  return list.flatMap((raw) => {
    const v = obj(raw);
    const targetId = num(v?.linkageTargetId, v?.carId, v?.kType);
    const make = str(v?.mfrName, v?.manuName, v?.manufacturerName);
    const model = str(v?.vehicleModelSeriesName, v?.modelSeriesName, v?.modelName);
    if (!v || !targetId || !make || !model) return [];
    return [
      {
        targetId,
        make,
        model,
        description: str(v.description, v.typeName, v.carName),
        yearFrom: yearOf(v.beginYearMonth ?? v.yearOfConstrFrom ?? v.constructionIntervalStart),
        yearTo: yearOf(v.endYearMonth ?? v.yearOfConstrTo ?? v.constructionIntervalEnd),
        kw: num(v.kiloWattsFrom, v.powerKwFrom, v.kw),
      },
    ];
  });
}

export class TecDocClient {
  private readonly endpoint: string;

  constructor(
    private readonly cfg: TecDocConfig,
    private readonly fetchImpl: Fetch = fetch,
  ) {
    const u = new URL(cfg.url);
    if (u.protocol !== 'https:') throw new TecDocError('TECDOC_URL має бути https');
    u.searchParams.set('api_key', cfg.apiKey);
    this.endpoint = u.toString();
  }

  private async call(op: string, params: Json): Promise<Json> {
    let res: Response;
    try {
      res = await this.fetchImpl(this.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ [op]: { provider: this.cfg.providerId, lang: this.cfg.lang, ...params } }),
        signal: AbortSignal.timeout(this.cfg.timeoutMs ?? 10_000),
      });
    } catch (e) {
      const timeout = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
      throw new TecDocError(timeout ? 'TecDoc не відповів вчасно' : "Немає з'єднання з TecDoc");
    }
    if (res.status === 401 || res.status === 403) throw new TecDocError('TecDoc не прийняв ключ (перевірте TECDOC_API_KEY і TECDOC_PROVIDER_ID)');
    if (!res.ok) throw new TecDocError(`TecDoc відповів помилкою ${res.status}`);
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new TecDocError('TecDoc повернув не JSON');
    }
    const b = obj(body) ?? {};
    // Сервіс повертає помилки з HTTP 200: { status: 4xx, statusText: "..." }
    const status = num(b.status);
    if (status && status >= 400) throw new TecDocError(`TecDoc: ${str(b.statusText) ?? 'помилка'} (${status})`);
    return b;
  }

  /**
   * Пошук артикулів. by: 'article' — за номером виробника деталі (searchType 0),
   * 'oe' — за оригінальним номером (searchType 1): повертає аналоги неоригінальних брендів.
   */
  async findArticles(number: string, opts: { by?: 'article' | 'oe'; linkages?: boolean } = {}): Promise<TecDocArticle[]> {
    const body = await this.call('getArticles', {
      articleCountry: this.cfg.country,
      searchQuery: number,
      searchType: opts.by === 'oe' ? 1 : 0,
      includeGenericArticles: true,
      includeOEMNumbers: true,
      includeArticleCriteria: true,
      includeLinkageCriteria: true,
      includeLinkages: opts.linkages ?? true,
      linkagesPerPage: 100,
      perPage: 25,
      page: 1,
    });
    return parseArticles(body);
  }

  async vehicles(ids: number[]): Promise<TecDocVehicle[]> {
    const out: TecDocVehicle[] = [];
    for (let i = 0; i < ids.length; i += 25) {
      const body = await this.call('getLinkageTargets', {
        linkageTargetCountry: this.cfg.country,
        linkageTargetType: 'P',
        linkageTargetIds: ids.slice(i, i + 25).map((id) => ({ type: 'P', id })),
        perPage: 100,
        page: 1,
      });
      out.push(...parseVehicles(body));
    }
    return out;
  }

  /** Перевірка ключа для адмінки */
  async ping(): Promise<void> {
    await this.call('getArticles', { articleCountry: this.cfg.country, searchQuery: '0', searchType: 0, perPage: 1, page: 1 });
  }
}
