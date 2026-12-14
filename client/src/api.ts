import type { OrderPeriod } from './lib/orders';
import { shrinkImage } from './lib/shrinkImage';
import type {
  AccountType,
  AdminPayment,
  AdminStats,
  Alias,
  AliasKind,
  ApiPreview,
  ArticleDetail,
  AuthUser,
  BillingStatus,
  Booking,
  BookingDetailsInput,
  BookingStatus,
  CarDetail,
  CarInput,
  CarListItem,
  CartQuoteItem,
  ClientCard,
  ClientImportOutcome,
  ClientInput,
  ClientListItem,
  Client,
  DeliveryNote,
  DemoStats,
  DiagramDetail,
  Estimate,
  EstimateDetail,
  EstimateInput,
  EstimateLineInput,
  EstimateStage,
  EstimateSummary,
  DiagramListItem,
  DiagramView,
  FeedAuth,
  FeedFormat,
  FeedMapping,
  FeedPreview,
  Health,
  Hotspot,
  MaintenanceKit,
  Make,
  Miss,
  Model,
  Modification,
  ModificationInfo,
  NotificationItem,
  OrderDetail,
  OrderInput,
  OrderScanResult,
  OrderSummary,
  NotifySettings,
  NotifyState,
  PartTypeListItem,
  Payment,
  PhotoResponse,
  PlacedOrder,
  Pricing,
  PublicEstimate,
  PublicStation,
  QuotaStatus,
  SearchParams,
  SearchResponse,
  Slot,
  StaffMember,
  Station,
  StockArticleMatch,
  StockBarcode,
  StockFileImportOutcome,
  StockFilter,
  StockImportOutcome,
  StockItem,
  StockItemFields,
  StockMovement,
  StockMovementKind,
  StockScanMode,
  StockScanResult,
  StorePreset,
  Supplier,
  SupplierApiConfig,
  SupplierInput,
  SupplierOrder,
  SupplierOrderStatus,
  SyncResult,
  TecDocEnrichResult,
  TecDocStatus,
  UserCar,
  VinMatch,
  PartOption,
  PartsStatus,
} from './types';

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Додаткові поля відповіді: { code: 'quota', quota } */
    public data: Record<string, unknown> | null = null,
  ) {
    super(message);
  }
}

async function send(path: string, init: RequestInit = {}, adminToken?: string): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData)) headers.set('content-type', 'application/json');
  if (adminToken) headers.set('x-admin-token', adminToken);
  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}`, { ...init, headers, credentials: 'include' });
  } catch {
    throw new ApiError(0, 'Сервер недоступний. Перевірте, що API запущено.');
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, (data as { error?: string } | null)?.error ?? `Помилка ${res.status}`, data as Record<string, unknown> | null);
  }
  return res;
}

async function request<T>(path: string, init: RequestInit = {}, adminToken?: string): Promise<T> {
  const res = await send(path, init, adminToken);
  return (await res.json().catch(() => null)) as T;
}

/** Файл з відповіді (експорт): вміст і ім'я з Content-Disposition */
async function download(path: string): Promise<{ blob: Blob; fileName: string }> {
  const res = await send(path);
  const fileName = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'export';
  return { blob: await res.blob(), fileName };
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
  searchPhoto: async (file: File, modificationId?: number) => {
    const fd = new FormData();
    fd.append('image', await shrinkImage(file));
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
  model: (id: number) => request<Model>(`/vehicles/models/${id}`),
  modifications: (modelId: number) => request<Modification[]>(`/vehicles/modifications?${qs({ modelId })}`),
  modification: (id: number) => request<ModificationInfo>(`/vehicles/modifications/${id}`),
  vin: (vin: string) => request<VinMatch>('/vehicles/vin', json('POST', { vin })),
  partTypes: () => request<PartTypeListItem[]>('/part-types'),
  maintenanceKit: (modificationId: number) => request<MaintenanceKit>(`/catalog/maintenance-kit?${qs({ modificationId })}`),

  auth: {
    me: () => request<{ user: AuthUser | null }>('/auth/me'),
    login: (email: string, password: string) => request<{ ok: true }>('/auth/login', json('POST', { email, password })),
    register: (b: { accountType: AccountType; stationName?: string; city?: string; phone?: string; name: string; email: string; password: string }) =>
      request<{ ok: true }>('/auth/register', json('POST', b)),
    logout: () => request<{ ok: true }>('/auth/logout', { method: 'POST' }),
  },

  me: {
    cars: () => request<UserCar[]>('/me/cars'),
    addCar: (b: { modificationId: number; title?: string | null; vin?: string | null }) => request<UserCar>('/me/cars', json('POST', b)),
    removeCar: (id: number) => request<{ ok: true }>(`/me/cars/${id}`, { method: 'DELETE' }),
  },

  billing: {
    status: () => request<BillingStatus>('/billing/status'),
    pricing: () =>
      request<{ freeSearches: number; packs: Pricing['packs']; subscription: Pricing['subscription']; trialDays: number; provider: string }>(
        '/billing/pricing',
      ),
    history: () => request<Array<{ query: string; kind: 'free' | 'credit' | 'subscription'; createdAt: string }>>('/billing/history'),
    payments: () => request<Payment[]>('/billing/payments'),
    payment: (id: number) => request<Payment>(`/billing/payments/${id}`),
    checkout: (product: string, returnTo?: string) =>
      request<{ paymentId: number; url: string }>('/billing/checkout', json('POST', { product, returnTo })),
    testPay: (id: number, result: 'paid' | 'cancelled') =>
      request<{ payment: Payment; quota: QuotaStatus }>(`/billing/payments/${id}/test`, json('POST', { result })),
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
    createBooking: (
      b: BookingDetailsInput & {
        date: string;
        time: string;
        carId?: number | null;
        clientName: string;
        clientPhone: string;
        carText?: string | null;
        comment?: string | null;
        allowOverbook?: boolean;
      },
    ) => request<Booking>('/station/bookings', json('POST', b)),
    updateBooking: (
      id: number,
      b: Partial<BookingDetailsInput> & { status?: BookingStatus; carId?: number | null; partsStatus?: PartsStatus | null },
    ) => request<Booking>(`/station/bookings/${id}`, json('PATCH', b)),
    bookingToCar: (id: number) => request<CarListItem>(`/station/bookings/${id}/create-car`, { method: 'POST' }),
    /** Перерахувати автопідбір деталей (безкоштовно) */
    suggestParts: (id: number) => request<Booking>(`/station/bookings/${id}/suggest`, { method: 'POST' }),
    suggestionOptions: (id: number, suggestionId: number) =>
      request<{ options: PartOption[] }>(`/station/bookings/${id}/suggestions/${suggestionId}/options`),
    chooseSuggestionArticle: (id: number, suggestionId: number, articleId: number) =>
      request<Booking>(`/station/bookings/${id}/suggestions/${suggestionId}`, json('PUT', { articleId })),
    addBookingPart: (id: number, articleId: number) => request<Booking>(`/station/bookings/${id}/suggestions`, json('POST', { articleId })),
    removeBookingPart: (id: number, suggestionId: number) =>
      request<Booking>(`/station/bookings/${id}/suggestions/${suggestionId}`, { method: 'DELETE' }),
    estimateFromBooking: (id: number) => request<{ estimateId: number; created: boolean }>(`/station/bookings/${id}/estimate`, json('POST', {})),
    suppliers: () => request<{ catalog: Supplier[]; marketplace: Supplier[]; own: Supplier[] }>('/station/suppliers'),
    setSupplierEnabled: (id: number, enabled: boolean) => request<{ ok: true }>(`/station/suppliers/${id}/enabled`, json('PUT', { enabled })),
    previewFeed: (b: { supplierId?: number; feedUrl: string; feedFormat: FeedFormat; feedMapping: FeedMapping; auth?: FeedAuth }) =>
      request<FeedPreview>('/station/suppliers/preview', json('POST', b)),
    previewApi: (b: { supplierId?: number; apiConfig: SupplierApiConfig; auth?: FeedAuth; sampleNumber: string; sampleBrand?: string }) =>
      request<ApiPreview>('/station/suppliers/api-preview', json('POST', b)),
    createSupplier: (b: SupplierInput) => request<Supplier>('/station/suppliers', json('POST', b)),
    updateSupplier: (id: number, b: SupplierInput) => request<Supplier>(`/station/suppliers/${id}`, json('PUT', b)),
    deleteSupplier: (id: number) => request<{ ok: true }>(`/station/suppliers/${id}`, { method: 'DELETE' }),
    syncSupplier: (id: number) => request<SyncResult>(`/station/suppliers/${id}/sync`, { method: 'POST' }),
    stock: {
      list: (p: { q?: string; state?: StockFilter }) => request<StockItem[]>(`/station/stock?${qs(p)}`),
      low: () => request<StockItem[]>('/station/stock/low'),
      item: (id: number) => request<{ item: StockItem; barcodes: StockBarcode[] }>(`/station/stock/${id}`),
      create: (b: StockItemFields & { articleId: number; qtyOnHand: number }) => request<StockItem>('/station/stock', json('POST', b)),
      update: (id: number, b: StockItemFields) => request<StockItem>(`/station/stock/${id}`, json('PUT', b)),
      remove: (id: number) => request<{ ok: true }>(`/station/stock/${id}`, { method: 'DELETE' }),
      movements: (id: number) => request<StockMovement[]>(`/station/stock/${id}/movements`),
      move: (id: number, b: { kind: StockMovementKind; qty: number; comment?: string | null }) =>
        request<{ movement: StockMovement; item: StockItem }>(`/station/stock/${id}/movements`, json('POST', b)),
      addBarcode: (id: number, code: string) => request<StockBarcode>(`/station/stock/${id}/barcodes`, json('POST', { code })),
      removeBarcode: (id: number, barcodeId: number) => request<{ ok: true }>(`/station/stock/${id}/barcodes/${barcodeId}`, { method: 'DELETE' }),
      scan: (b: { code: string; mode: StockScanMode; qty?: number }) => request<StockScanResult>('/station/stock/scan', json('POST', b)),
      findArticles: (q: string) => request<StockArticleMatch[]>(`/station/stock/articles?${qs({ q })}`),
      importFile: (file: File) => {
        const fd = new FormData();
        fd.append('file', file);
        return request<StockFileImportOutcome>('/station/stock/import', { method: 'POST', body: fd });
      },
      resolveImport: (
        items: Array<{
          articleId: number;
          priceUah: number;
          quantity: number | null;
          costUah: number | null;
          minQty: number | null;
          location: string | null;
        }>,
      ) => request<StockImportOutcome>('/station/stock/import/resolve', json('POST', { items })),
      exportFile: (format: 'csv' | 'xlsx') => download(`/station/stock/export?${qs({ format })}`),
    },
    clients: {
      list: (p: { q?: string; tag?: string }) => request<ClientListItem[]>(`/station/clients?${qs(p)}`),
      tags: () => request<string[]>('/station/clients/tags'),
      card: (id: number, ordersPeriod?: OrderPeriod) => request<ClientCard>(`/station/clients/${id}?${qs({ ordersPeriod })}`),
      create: (b: ClientInput) => request<Client>('/station/clients', json('POST', b)),
      update: (id: number, b: ClientInput) => request<Client>(`/station/clients/${id}`, json('PUT', b)),
      remove: (id: number) => request<{ ok: true }>(`/station/clients/${id}`, { method: 'DELETE' }),
      link: (id: number, stationId: number | null) => request<ClientCard>(`/station/clients/${id}/link`, json('PUT', { stationId })),
      importFile: (file: File) => {
        const fd = new FormData();
        fd.append('file', file);
        return request<ClientImportOutcome>('/station/clients/import', { method: 'POST', body: fd });
      },
    },
    orders: {
      list: (p: { status?: SupplierOrderStatus; q?: string }) => request<OrderSummary[]>(`/station/orders?${qs(p)}`),
      get: (id: number) => request<OrderDetail>(`/station/orders/${id}`),
      create: (b: OrderInput) => request<OrderDetail>('/station/orders', json('POST', b)),
      update: (id: number, b: OrderInput) => request<OrderDetail>(`/station/orders/${id}`, json('PUT', b)),
      setStatus: (id: number, status: SupplierOrderStatus) => request<OrderDetail>(`/station/orders/${id}/status`, json('PUT', { status })),
      addLine: (id: number, b: { stockItemId: number; qty: number }) => request<OrderDetail>(`/station/orders/${id}/lines`, json('POST', b)),
      scanLine: (id: number, code: string) => request<OrderScanResult>(`/station/orders/${id}/lines/scan`, json('POST', { code })),
      updateLine: (id: number, lineId: number, b: { qty: number; priceUah: number }) =>
        request<OrderDetail>(`/station/orders/${id}/lines/${lineId}`, json('PUT', b)),
      removeLine: (id: number, lineId: number) => request<OrderDetail>(`/station/orders/${id}/lines/${lineId}`, { method: 'DELETE' }),
      deliveryNote: (id: number) => request<DeliveryNote>(`/station/orders/${id}/delivery-note`),
    },
    estimates: {
      list: (p: { stage?: EstimateStage; q?: string }) => request<EstimateSummary[]>(`/station/estimates?${qs(p)}`),
      get: (id: number) => request<EstimateDetail>(`/station/estimates/${id}`),
      create: (b: EstimateInput) => request<EstimateDetail>('/station/estimates', json('POST', b)),
      update: (id: number, b: EstimateInput) => request<EstimateDetail>(`/station/estimates/${id}`, json('PUT', b)),
      remove: (id: number) => request<{ ok: true }>(`/station/estimates/${id}`, { method: 'DELETE' }),
      setStage: (id: number, stage: EstimateStage) => request<EstimateDetail>(`/station/estimates/${id}/stage`, json('PUT', { stage })),
      addLine: (id: number, b: EstimateLineInput) => request<EstimateDetail>(`/station/estimates/${id}/lines`, json('POST', b)),
      updateLine: (id: number, lineId: number, b: EstimateLineInput) =>
        request<EstimateDetail>(`/station/estimates/${id}/lines/${lineId}`, json('PUT', b)),
      removeLine: (id: number, lineId: number) => request<EstimateDetail>(`/station/estimates/${id}/lines/${lineId}`, { method: 'DELETE' }),
      fromKit: (id: number, modificationId?: number) =>
        request<EstimateDetail>(`/station/estimates/${id}/from-kit`, json('POST', { modificationId })),
      order: (id: number) =>
        request<{ estimate: Estimate; suppliers: SupplierOrder[]; placed: PlacedOrder[] }>(`/station/estimates/${id}/order`, json('POST', {})),
      supplierOrders: (id: number) => request<PlacedOrder[]>(`/station/estimates/${id}/orders`),
    },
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
    estimate: (token: string) => request<PublicEstimate>(`/public/estimates/${encodeURIComponent(token)}`),
    station: (slug: string) => request<PublicStation>(`/public/stations/${encodeURIComponent(slug)}`),
    slots: (slug: string, date: string) =>
      request<{ date: string; slots: Slot[] }>(`/public/stations/${encodeURIComponent(slug)}/slots?${qs({ date })}`),
    book: (
      slug: string,
      b: BookingDetailsInput & { date: string; time: string; clientName: string; clientPhone: string; carText: string; comment?: string },
    ) => request<{ id: number; startAt: string; status: BookingStatus }>(`/public/stations/${encodeURIComponent(slug)}/bookings`, json('POST', b)),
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
    uploadDiagram: async (b: { title: string; modelId: number | null; source?: string; image: File }) => {
      const fd = new FormData();
      fd.append('title', b.title);
      fd.append('modelId', b.modelId ? String(b.modelId) : '');
      if (b.source) fd.append('source', b.source);
      // Схеми потрібні чіткими: зменшуємо лише великі файли (ліміт запиту на Vercel — 4,5 МБ)
      fd.append('image', await shrinkImage(b.image, { maxSide: 3200, maxBytes: 4 * 1024 * 1024, quality: 0.92 }));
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
    previewApi: (b: { supplierId?: number; apiConfig: SupplierApiConfig; auth?: FeedAuth; sampleNumber: string; sampleBrand?: string }) =>
      request<ApiPreview>('/admin/suppliers/api-preview', json('POST', b), token),
    pricing: () => request<Pricing>('/admin/pricing', {}, token),
    savePricing: (p: Pricing) => request<Pricing>('/admin/pricing', json('PUT', p), token),
    payments: () => request<AdminPayment[]>('/admin/payments', {}, token),
    createSupplier: (b: SupplierInput & { description?: string | null }) => request<{ id: number }>('/admin/suppliers', json('POST', b), token),
    updateSupplier: (id: number, b: SupplierInput & { description?: string | null }) =>
      request<{ id: number }>(`/admin/suppliers/${id}`, json('PUT', b), token),
    deleteSupplier: (id: number) => request<{ ok: true }>(`/admin/suppliers/${id}`, { method: 'DELETE' }, token),
    syncSupplier: (id: number) => request<SyncResult>(`/admin/suppliers/${id}/sync`, { method: 'POST' }, token),
  }),
};
