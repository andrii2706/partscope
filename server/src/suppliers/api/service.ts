/**
 * Ціни з API постачальників «на вимогу»: коли деталь відкривають або шукають за номером,
 * питаємо API всіх доступних постачальників із connector = 'api' і оновлюємо пропозиції.
 * Відповіді кешуються (за замовчуванням 15 хв), загальний час очікування обмежений.
 */
import { background } from '../../runtime.js';
import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { suppliers } from '../../db/schema.js';
import { decryptJson } from '../../lib/crypto.js';
import { normalizeNumber } from '../../search/normalize.js';
import { applyFeedLines, type FeedAuth } from '../feed.js';
import { adapterFor, type ApiQuery } from './adapters.js';

export interface ApiRefreshResult {
  supplierId: number;
  ok: boolean;
  offers: number;
  cached: boolean;
  message?: string;
}

export class SupplierApiService {
  private cache = new Map<string, number>();
  private inflight = new Map<string, Promise<ApiRefreshResult>>();

  constructor(
    private readonly db: Db,
    private readonly opts: { fetchImpl?: typeof fetch; maxWaitMs?: number } = {},
  ) {}

  /** Оновити пропозиції за номером у всіх API-постачальників із переліку (видимі для СТО / платформи) */
  async refresh(q: ApiQuery, supplierIds: number[]): Promise<ApiRefreshResult[]> {
    const nn = normalizeNumber(q.number);
    if (nn.length < 3 || supplierIds.length === 0) return [];
    const list = await this.db
      .select()
      .from(suppliers)
      .where(and(eq(suppliers.connector, 'api'), inArray(suppliers.id, supplierIds)));
    if (list.length === 0) return [];

    const tasks = list.slice(0, 8).map((s) => this.one(s, { ...q, number: q.number.trim() }, nn));
    // Не тримаємо користувача довше за maxWaitMs: що не встигло — оновиться у фоні
    const wait = this.opts.maxWaitMs ?? 4000;
    const timeout = new Promise<null>((r) => setTimeout(() => r(null), wait));
    // Що не встигло — дописується в базу після відповіді (на Vercel функцію просимо дочекатися)
    tasks.forEach((t) => background(t, 'API постачальника'));
    const settled = await Promise.all(tasks.map((t) => Promise.race([t, timeout])));
    return settled.filter((x): x is ApiRefreshResult => x !== null);
  }

  private one(s: typeof suppliers.$inferSelect, q: ApiQuery, nn: string): Promise<ApiRefreshResult> {
    const key = `${s.id}|${nn}|${q.brand ?? ''}`;
    const ttl = (s.apiConfig?.cacheMinutes ?? 15) * 60_000;
    const at = this.cache.get(key);
    if (at && Date.now() - at < ttl) return Promise.resolve({ supplierId: s.id, ok: true, offers: 0, cached: true });
    const running = this.inflight.get(key);
    if (running) return running;
    const p = this.fetchAndApply(s, q, nn)
      .then((r) => {
        if (r.ok) this.cache.set(key, Date.now());
        return r;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  private async fetchAndApply(s: typeof suppliers.$inferSelect, q: ApiQuery, nn: string): Promise<ApiRefreshResult> {
    if (!s.apiConfig) return { supplierId: s.id, ok: false, offers: 0, cached: false, message: 'API не налаштовано' };
    try {
      const adapter = adapterFor(s.apiConfig.adapter);
      const { lines } = await adapter.query(s.apiConfig, decryptJson<FeedAuth>(s.credentialsEnc), q, s.defaultDeliveryDays, this.opts.fetchImpl);
      const result = await applyFeedLines(this.db, s.id, lines, undefined, { onlyNumbers: [nn] });
      await this.db
        .update(suppliers)
        .set({ lastSyncAt: new Date(), lastSyncStatus: 'ok', lastSyncMessage: `API: за номером ${q.number} — ${lines.length} позицій` })
        .where(eq(suppliers.id, s.id));
      return { supplierId: s.id, ok: true, offers: result.matched + result.created, cached: false };
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Помилка API постачальника';
      await this.db
        .update(suppliers)
        .set({ lastSyncAt: new Date(), lastSyncStatus: 'error', lastSyncMessage: message })
        .where(eq(suppliers.id, s.id));
      return { supplierId: s.id, ok: false, offers: 0, cached: false, message };
    }
  }
}
