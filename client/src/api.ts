import type {
  AdminStats,
  Alias,
  AliasKind,
  ArticleDetail,
  AuthUser,
  Booking,
  BookingStatus,
  CarDetail,
  CarInput,
  CarListItem,
  CartQuoteItem,
  DemoStats,
  DiagramDetail,
  DiagramListItem,
  DiagramView,
  FeedAuth,
  FeedFormat,
  FeedMapping,
  FeedPreview,
  Health,
  Hotspot,
  Make,
  Miss,
  Model,
  Modification,
  ModificationInfo,
  NotificationItem,
  NotifySettings,
  NotifyState,
  PartTypeListItem,
  PhotoResponse,
  PublicStation,
  SearchParams,
  SearchResponse,
  Slot,
  StaffMember,
  Station,
  StorePreset,
  Supplier,
  SupplierInput,
  SyncResult,
  TecDocEnrichResult,
  TecDocStatus,
  VinMatch,
} from './types';

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}, adminToken?: string): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData)) headers.set('content-type', 'application/json');
  if (adminToken) headers.set('x-admin-token', adminToken);
  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}`, { ...init, headers, credentials: 'include' });
  } catch {
    throw new ApiError(0, 'Сервер недоступний. Перевірте, що API запущено.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string } | null)?.error ?? `Помилка ${res.status}`);
  return data as T;
}

const qs = (params: Record<string, string | number | undefined>) =>
  new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => [k, String(v)]),
  ).toString();

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const api = {
  health: () => request<Health>('/health'),
  examples: () => request<{ folk: string[]; numbers: string[] }>('/examples'),
  search: (p: SearchParams) => request<SearchResponse>('/search', json('POST', p)),
  searchPhoto: (file: File, modificationId?: number) => {
    const fd = new FormData();
    fd.append('image', file);
    if (modificationId) fd.append('modificationId', String(modificationId));
    return request<PhotoResponse>('/search/photo', { method: 'POST', body: fd });
  },
  article: (id: number) => request<ArticleDetail>(`/articles/${id}`),
  articleTecdoc: (id: number) => request<TecDocEnrichResult>(`/articles/${id}/tecdoc`, { method: 'POST' }),
  diagramsForArticle: (id: number, modificationId?: number) =>
    request<{ diagrams: DiagramView[]; modelKnown: boolean }>(`/diagrams/for-article/${id}?${qs({ modificationId })}`),
  storePresets: () => request<StorePreset[]>('/stores/presets'),
  cartQuote: (articleIds: number[]) => request<{ items: CartQuoteItem[] }>('/cart/quote', json('POST', { articleIds })),
  makes: () => request<Make[]>('/vehicles/makes'),
  models: (makeId: number) => request<Model[]>(`/vehicles/models?${qs({ makeId })}`),
  modifications: (modelId: number) => request<Modification[]>(`/vehicles/modifications?${qs({ modelId })}`),
  modification: (id: number) => request<ModificationInfo>(`/vehicles/modifications/${id}`),
  vin: (vin: string) => request<VinMatch>('/vehicles/vin', json('POST', { vin })),
  partTypes: () => request<PartTypeListItem[]>('/part-types'),

  auth: {
    me: () => request<{ user: AuthUser | null }>('/auth/me'),
    login: (email: string, password: string) => request<{ ok: true }>('/auth/login', json('POST', { email, password })),
    register: (b: { stationName: string; city?: string; phone?: string; name: string; email: string; password: string }) =>
      request<{ ok: true }>('/auth/register', json('POST', b)),
    logout: () => request<{ ok: true }>('/auth/logout', { method: 'POST' }),
  },

  station: {
    get: () => request<Station>('/station'),
    update: (b: Omit<Station, 'id' | 'slug' | 'timezone'>) => request<Station>('/station', json('PUT', b)),
    staff: () => request<StaffMember[]>('/station/staff'),
    addStaff: (b: { name: string; email: string; password: string }) => request<StaffMember>('/station/staff', json('POST', b)),
    removeStaff: (id: number) => request<{ ok: true }>(`/station/staff/${id}`, { method: 'DELETE' }),
    cars: (q?: string) => request<CarListItem[]>(`/station/cars?${qs({ q })}`),
    car: (id: number) => request<CarDetail>(`/station/cars/${id}`),
    createCar: (b: CarInput) => request<CarListItem>('/station/cars', json('POST', b)),
    updateCar: (id: number, b: CarInput) => request<CarListItem>(`/station/cars/${id}`, json('PUT', b)),
    deleteCar: (id: number) => request<{ ok: true }>(`/station/cars/${id}`, { method: 'DELETE' }),
    bookings: (from: string, days: number) => request<Booking[]>(`/station/bookings?${qs({ from, days })}`),
    slots: (date: string) => request<{ date: string; slots: Slot[] }>(`/station/slots?${qs({ date })}`),
    createBooking: (b: {
      date: string;
      time: string;
      carId?: number | null;
      clientName: string;
      clientPhone: string;
      carText?: string | null;
      comment?: string | null;
      allowOverbook?: boolean;
    }) => request<Booking>('/station/bookings', json('POST', b)),
    updateBooking: (id: number, b: { status?: BookingStatus; carId?: number | null }) =>
      request<Booking>(`/station/bookings/${id}`, json('PATCH', b)),
    bookingToCar: (id: number) => request<CarListItem>(`/station/bookings/${id}/create-car`, { method: 'POST' }),
    suppliers: () => request<{ catalog: Supplier[]; own: Supplier[] }>('/station/suppliers'),
    setSupplierEnabled: (id: number, enabled: boolean) => request<{ ok: true }>(`/station/suppliers/${id}/enabled`, json('PUT', { enabled })),
    previewFeed: (b: { supplierId?: number; feedUrl: string; feedFormat: FeedFormat; feedMapping: FeedMapping; auth?: FeedAuth }) =>
      request<FeedPreview>('/station/suppliers/preview', json('POST', b)),
    createSupplier: (b: SupplierInput) => request<Supplier>('/station/suppliers', json('POST', b)),
    updateSupplier: (id: number, b: SupplierInput) => request<Supplier>(`/station/suppliers/${id}`, json('PUT', b)),
    deleteSupplier: (id: number) => request<{ ok: true }>(`/station/suppliers/${id}`, { method: 'DELETE' }),
    syncSupplier: (id: number) => request<SyncResult>(`/station/suppliers/${id}/sync`, { method: 'POST' }),
    notify: {
      get: () => request<NotifyState>('/station/notify'),
      save: (b: NotifySettings) => request<NotifyState>('/station/notify/settings', json('PUT', b)),
      telegramLink: () => request<{ mode: 'live' | 'mock'; code: string; url: string | null }>('/station/notify/telegram/link', { method: 'POST' }),
      telegramMockLink: () => request<NotifyState>('/station/notify/telegram/mock-link', { method: 'POST' }),
      telegramUnlink: () => request<NotifyState>('/station/notify/telegram', { method: 'DELETE' }),
      test: () => request<{ sent: number }>('/station/notify/test', { method: 'POST' }),
      log: (before?: number) => request<NotificationItem[]>(`/station/notify/log?${qs({ before, limit: 30 })}`),
    },
  },

  public: {
    station: (slug: string) => request<PublicStation>(`/public/stations/${encodeURIComponent(slug)}`),
    slots: (slug: string, date: string) =>
      request<{ date: string; slots: Slot[] }>(`/public/stations/${encodeURIComponent(slug)}/slots?${qs({ date })}`),
    book: (slug: string, b: { date: string; time: string; clientName: string; clientPhone: string; carText: string; comment?: string }) =>
      request<{ id: number; startAt: string; status: BookingStatus }>(`/public/stations/${encodeURIComponent(slug)}/bookings`, json('POST', b)),
  },

  admin: (token: string) => ({
    stats: () => request<AdminStats>('/admin/stats', {}, token),
    demo: () => request<DemoStats>('/admin/demo', {}, token),
    clearDemo: () => request<{ removed: DemoStats; now: DemoStats }>('/admin/demo/clear', json('POST', { confirm: 'ВИДАЛИТИ' }), token),
    tecdoc: () => request<TecDocStatus>('/admin/tecdoc', {}, token),
    misses: (filter: 'open' | 'all') => request<Miss[]>(`/admin/misses?${qs({ filter })}`, {}, token),
    resolve: (body: { query: string; partTypeId: number; alias?: string; kind?: AliasKind }) =>
      request<{ ok: true }>('/admin/misses/resolve', json('POST', body), token),
    dismiss: (query: string) => request<{ ok: true }>('/admin/misses/dismiss', json('POST', { query }), token),
    aliases: (p: { partTypeId?: number; q?: string }) => request<Alias[]>(`/admin/aliases?${qs(p)}`, {}, token),
    addAlias: (body: { partTypeId: number; alias: string; kind: AliasKind }) => request<Alias>('/admin/aliases', json('POST', body), token),
    deleteAlias: (id: number) => request<{ ok: true }>(`/admin/aliases/${id}`, { method: 'DELETE' }, token),

    diagrams: () => request<DiagramListItem[]>('/admin/diagrams', {}, token),
    diagram: (id: number) => request<DiagramDetail>(`/admin/diagrams/${id}`, {}, token),
    uploadDiagram: (b: { title: string; modelId: number | null; source?: string; image: File }) => {
      const fd = new FormData();
      fd.append('title', b.title);
      fd.append('modelId', b.modelId ? String(b.modelId) : '');
      if (b.source) fd.append('source', b.source);
      fd.append('image', b.image);
      return request<DiagramListItem>('/admin/diagrams', { method: 'POST', body: fd }, token);
    },
    saveHotspots: (id: number, hotspots: Hotspot[]) =>
      request<{ ok: true; count: number }>(
        `/admin/diagrams/${id}/hotspots`,
        json('PUT', {
          hotspots: hotspots.map((h) => ({
            label: h.label,
            x: h.x,
            y: h.y,
            partTypeId: h.partTypeId,
            oemNumber: h.oemNumber || null,
            side: h.side ?? null,
            axle: h.axle ?? null,
          })),
        }),
        token,
      ),
    deleteDiagram: (id: number) => request<{ ok: true }>(`/admin/diagrams/${id}`, { method: 'DELETE' }, token),

    suppliers: () => request<Supplier[]>('/admin/suppliers', {}, token),
    previewFeed: (b: { supplierId?: number; feedUrl: string; feedFormat: FeedFormat; feedMapping: FeedMapping; auth?: FeedAuth }) =>
      request<FeedPreview>('/admin/suppliers/preview', json('POST', b), token),
    createSupplier: (b: SupplierInput & { description?: string | null }) => request<{ id: number }>('/admin/suppliers', json('POST', b), token),
    updateSupplier: (id: number, b: SupplierInput & { description?: string | null }) =>
      request<{ id: number }>(`/admin/suppliers/${id}`, json('PUT', b), token),
    deleteSupplier: (id: number) => request<{ ok: true }>(`/admin/suppliers/${id}`, { method: 'DELETE' }, token),
    syncSupplier: (id: number) => request<SyncResult>(`/admin/suppliers/${id}/sync`, { method: 'POST' }, token),
  }),
};
