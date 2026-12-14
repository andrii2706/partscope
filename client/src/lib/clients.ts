import type { BookingStatus, ClientKind } from '../types';

export const CLIENT_KIND_LABEL: Record<ClientKind, string> = {
  sto: 'СТО',
  private: 'Приватна особа',
  shop: 'Магазин',
};

export const CLIENT_KINDS = Object.keys(CLIENT_KIND_LABEL) as ClientKind[];

/** Статус запису знаком і словом */
export const BOOKING_STATUS_VIEW: Record<BookingStatus, { sign: string; label: string; tone: 'accent' | 'ok' | 'neutral' }> = {
  new: { sign: '●', label: 'Новий', tone: 'accent' },
  confirmed: { sign: '●', label: 'Підтверджено', tone: 'ok' },
  done: { sign: '✓', label: 'Виконано', tone: 'neutral' },
  cancelled: { sign: '○', label: 'Скасовано', tone: 'neutral' },
};

const UA_PHONE = /^\+380(\d{2})(\d{3})(\d{2})(\d{2})$/;

/** «+380671234567» → «+380 67 123 45 67»; інші номери — як є */
export function formatPhone(phone: string | null): string {
  if (!phone) return '';
  const m = UA_PHONE.exec(phone);
  return m ? `+380 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : phone;
}

/** «опт, VIP, vip» → ['опт', 'VIP'] */
export function parseTagsInput(text: string): string[] {
  const byKey = new Map<string, string>();
  for (const raw of text.split(',')) {
    const tag = raw.trim().replace(/\s+/g, ' ');
    if (tag && !byKey.has(tag.toLowerCase())) byKey.set(tag.toLowerCase(), tag);
  }
  return [...byKey.values()];
}

export const tagsInputText = (tags: readonly string[]) => tags.join(', ');

const MAX_DISCOUNT_PCT = 100;

/** «5,5» → 5.5; порожньо — 0; не число або поза 0–100 % — null */
export function parseDiscountInput(text: string): number | null {
  const trimmed = text.trim().replace(',', '.');
  if (!trimmed) return 0;
  const value = Number(trimmed);
  return Number.isFinite(value) && value >= 0 && value <= MAX_DISCOUNT_PCT ? value : null;
}
