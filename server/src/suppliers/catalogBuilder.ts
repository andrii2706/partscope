/**
 * Каталог із прайсів: рядок прайсу, якого ще немає в каталозі, стає новою деталлю.
 * Тип деталі, сторону й вісь визначаємо з назви в прайсі тим самим словником, що й пошук:
 * «Колодки гальмівні передні TRW» → «Колодки гальмівні дискові», передня вісь.
 * Що не розпізнали — у тип «Інші запчастини» (такі деталі знаходяться за номером).
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { categories, partTypes } from '../db/schema.js';
import { normalizeText } from '../search/normalize.js';

export const OTHER_TYPE_SLUG = 'other';

export interface Classification {
  partTypeId: number;
  side: 'left' | 'right' | null;
  axle: 'front' | 'rear' | null;
  /** false — потрапило в «Інші запчастини» */
  recognized: boolean;
  /** Параметри варіанта з назви: ремонтний розмір, шліци, ABS… */
  attrs?: Record<string, string>;
}

export interface CatalogBuilder {
  classify(name: string): Classification;
  /** Після створення нових деталей: оновити індекси пошуку (бренди тощо) */
  onCreated(count: number): void | Promise<void>;
  /** Тип «Інші запчастини»: такі деталі пробуємо розпізнати знову при кожній синхронізації */
  otherTypeId?: number;
  /** Параметри варіанта з назви для деталі відомого типу (заповнюємо, якщо їх ще немає) */
  variants?(partTypeId: number, name: string): Record<string, string>;
}

/** Бренди виробників авто: їхні номери — оригінальні (OEM) */
const OEM_BRANDS = new Set(
  [
    'vag', 'vw', 'volkswagen', 'audi', 'skoda', 'seat', 'cupra', 'porsche', 'bmw', 'mini', 'mercedes', 'mercedes-benz', 'mb', 'opel',
    'vauxhall', 'ford', 'renault', 'dacia', 'nissan', 'infiniti', 'peugeot', 'citroen', 'ds', 'psa', 'fiat', 'alfa', 'lancia', 'jeep',
    'toyota', 'lexus', 'honda', 'mazda', 'mitsubishi', 'subaru', 'suzuki', 'hyundai', 'kia', 'mobis', 'chevrolet', 'gm', 'volvo',
    'land', 'jaguar', 'tesla', 'lada', 'chery', 'geely', 'mopar', 'dodge', 'chrysler', 'cadillac', 'lincoln', 'acura', 'daewoo',
    'ssangyong', 'byd', 'great', 'haval', 'mg', 'заз', 'ваз', 'motorcraft', 'acdelco',
  ].map((b) => normalizeText(b)),
);

export function isOemBrand(brand: string): boolean {
  const first = normalizeText(brand).split(' ')[0] ?? '';
  return OEM_BRANDS.has(first) || OEM_BRANDS.has(normalizeText(brand));
}

/** Тип «Інші запчастини» — створюємо, якщо його ще немає (бази, які оновлюються без seed) */
export async function ensureOtherPartType(db: Db): Promise<number> {
  const [existing] = await db.select({ id: partTypes.id }).from(partTypes).where(eq(partTypes.slug, OTHER_TYPE_SLUG));
  if (existing) return existing.id;
  const [cat] = await db
    .insert(categories)
    .values({ slug: 'other', name: 'Інше', sortOrder: 999 })
    .onConflictDoUpdate({ target: categories.slug, set: { name: 'Інше' } })
    .returning({ id: categories.id });
  const [t] = await db
    .insert(partTypes)
    .values({ slug: OTHER_TYPE_SLUG, name: 'Інші запчастини', nameEn: 'Other parts', categoryId: cat!.id })
    .returning({ id: partTypes.id });
  return t!.id;
}

let builder: CatalogBuilder | null = null;

/** Підключається при старті сервера (index.ts): там є словник пошуку */
export function setCatalogBuilder(b: CatalogBuilder | null): void {
  builder = b;
}

export function getCatalogBuilder(): CatalogBuilder | null {
  return builder;
}
