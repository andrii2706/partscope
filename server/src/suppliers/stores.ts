/**
 * Інтернет-магазини запчастин, які можна додати як постачальників: Exist.ua, DOK.ua.
 *
 * Публічного API в них немає, а сайти закриті від ботів, тож ціни з сайту ми НЕ знімаємо.
 * Два законні способи:
 *  1) посилання «Знайти на …» з картки деталі (працює одразу, без договору);
 *  2) персональний прайс для СТО: менеджер магазину дає посилання на прайс (CSV / XLSX / XML) —
 *     його підключають як звичайного постачальника, і ціни з'являються в пошуку.
 */
export interface StorePreset {
  key: string;
  name: string;
  website: string;
  /** Шаблон пошуку: {number} — номер деталі, {brand} — бренд */
  searchUrl: string;
  description: string;
  /** Як отримати прайс із персональними цінами */
  howToGetPrice: string;
  defaultDeliveryDays: number;
}

/**
 * Пошук іде через Google з обмеженням на сайт магазину: такий шаблон точно працює і не залежить
 * від того, як магазин змінить свої адреси. Прямий шаблон пошуку магазину адміністратор може
 * вписати сам (Адміністрування → Постачальники платформи), перевіривши його у браузері.
 */
export const STORE_PRESETS: StorePreset[] = [
  {
    key: 'exist',
    name: 'Exist.ua',
    website: 'https://exist.ua',
    searchUrl: 'https://www.google.com/search?q=site%3Aexist.ua+{number}',
    description: 'Інтернет-магазин автозапчастин, мережа магазинів по Україні',
    howToGetPrice:
      'Exist.ua дає СТО та B2B-клієнтам персональні ціни. Зверніться до свого менеджера Exist і попросіть посилання на прайс із вашими цінами (CSV, Excel або XML) — та логін/ключ до нього, якщо потрібен.',
    defaultDeliveryDays: 1,
  },
  {
    key: 'dok',
    name: 'DOK.ua',
    website: 'https://dok.ua',
    searchUrl: 'https://www.google.com/search?q=site%3Adok.ua+{number}',
    description: 'Інтернет-магазин автозапчастин і автотоварів',
    howToGetPrice:
      'Напишіть у DOK.ua (info@dok.ua, 0 800 330 707), що ви СТО, і попросіть прайс для партнерів за посиланням (CSV, Excel або XML) з умовами для СТО.',
    defaultDeliveryDays: 1,
  },
];

/** Шаблон пошуку: лише https і обов'язково з {number} */
export function validateSearchUrl(template: string): string | null {
  if (!template.includes('{number}')) return 'У шаблоні має бути {number} — туди підставиться номер деталі';
  try {
    const u = new URL(template.replaceAll('{number}', 'TEST').replaceAll('{brand}', 'TEST'));
    if (u.protocol !== 'https:') return 'Посилання має починатися з https://';
  } catch {
    return 'Некоректне посилання';
  }
  return null;
}

export function buildSearchUrl(template: string, a: { number: string; brand: string }): string | null {
  if (validateSearchUrl(template)) return null;
  return template.replaceAll('{number}', encodeURIComponent(a.number)).replaceAll('{brand}', encodeURIComponent(a.brand));
}

/** «https://www.exist.ua/uk/» → «exist.ua» — щоб не показувати два посилання на той самий магазин */
export function storeHost(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}
