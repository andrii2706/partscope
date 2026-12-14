import { describe, expect, it } from 'vitest';
import {
  appendHint,
  withRecentStation,
  bookingDate,
  bookingTime,
  parseMileage,
  BOOKING_KIND_VIEW,
  bookingPrefillQuery,
  PARTS_STATUS_VIEW,
  readBookingPrefill,
  stationSlugFrom,
  suggestionPosition,
  weekOf,
} from './bookings';

describe('статуси й типи запису — знак і слово', () => {
  it('у кожного статусу деталей є знак і назва', () => {
    for (const view of Object.values(PARTS_STATUS_VIEW)) {
      expect(view.sign).toBeTruthy();
      expect(view.label).toBeTruthy();
    }
  });

  it('тип запису — «ТО» чи «Поломка»', () => {
    expect(BOOKING_KIND_VIEW.maintenance.badge).toBe('ТО');
    expect(BOOKING_KIND_VIEW.repair.badge).toBe('Поломка');
  });
});

describe('appendHint — підказка в опис поломки', () => {
  it('порожній опис — лише підказка', () => {
    expect(appendHint('  ', 'стукає спереду справа')).toBe('стукає спереду справа');
  });

  it('до наявного опису — через кому', () => {
    expect(appendHint('граната стукає', 'скрипить при гальмуванні')).toBe('граната стукає, скрипить при гальмуванні');
  });

  it('та сама підказка вдруге не додається', () => {
    expect(appendHint('стукає спереду справа', 'стукає спереду справа')).toBe('стукає спереду справа');
  });
});

describe('suggestionPosition', () => {
  it.each([
    [null, null, ''],
    ['left', null, 'зліва'],
    ['right', 'front', 'спереду справа'],
  ] as const)('%s / %s → «%s»', (side, axle, label) => {
    expect(suggestionPosition(side, axle)).toBe(label);
  });
});

describe('weekOf — тиждень з понеділка', () => {
  it('середа → тиждень пн–нд', () => {
    expect(weekOf('2026-12-16')).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
  });

  it('неділя належить до тижня, що почався в понеділок', () => {
    expect(weekOf('2026-12-20')[0]).toBe('2026-12-14');
  });

  it('тиждень через межу місяців', () => {
    expect(weekOf('2026-12-31')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  });
});

describe('stationSlugFrom — адреса сторінки СТО', () => {
  it.each([
    ['garazh', 'garazh'],
    ['https://partscope.ua/s/garazh', 'garazh'],
    ['partscope.ua/s/avto-lviv?kind=repair', 'avto-lviv'],
    ['  /s/garazh/  ', 'garazh'],
  ])('«%s» → %s', (input, slug) => {
    expect(stationSlugFrom(input)).toBe(slug);
  });

  it.each(['', 'https://example.com/cars', 'гараж мій'])('«%s» — не адреса СТО', (input) => {
    expect(stationSlugFrom(input)).toBeNull();
  });
});

describe('запис на СТО з «Моїх авто»: параметри адреси', () => {
  it('туди й назад — ті самі дані', () => {
    const prefill = { kind: 'repair' as const, carText: 'Golf 7 1.4 TSI', modificationId: 42, vin: 'WVWZZZAUZHP000001', clientName: 'Олена' };
    expect(readBookingPrefill(new URLSearchParams(bookingPrefillQuery(prefill)))).toEqual(prefill);
  });

  it('порожні поля в адресу не потрапляють', () => {
    expect(bookingPrefillQuery({ kind: 'maintenance', carText: 'Golf', modificationId: null, vin: null, clientName: '' })).toBe(
      'kind=maintenance&car=Golf',
    );
  });

  it('сміття в адресі ігнорується', () => {
    expect(readBookingPrefill(new URLSearchParams('kind=tuning&mod=abc&vin=1'))).toEqual({
      kind: null,
      carText: '',
      modificationId: null,
      vin: null,
      clientName: '',
    });
  });
});

describe('parseMileage — пробіг з поля вводу', () => {
  it.each([
    ['182000', 182000],
    ['182 000 км', 182000],
    ['  ', null],
    ['багато', null],
  ])('«%s» → %s', (input, km) => {
    expect(parseMileage(input)).toBe(km);
  });
});

describe('час і дата запису — за Києвом', () => {
  it('UTC-час запису показуємо київським', () => {
    expect(bookingTime('2026-12-15T07:00:00Z')).toBe('09:00');
  });

  it('пізній вечір за UTC — уже наступний день у Києві', () => {
    expect(bookingDate('2026-12-15T22:30:00Z')).toBe('2026-12-16');
  });
});

describe('withRecentStation — останні СТО, куди записувались', () => {
  it('нове СТО — першим', () => {
    expect(withRecentStation(['a', 'b'], 'c')).toEqual(['c', 'a', 'b']);
  });

  it('уже відоме СТО піднімається нагору без повтору', () => {
    expect(withRecentStation(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c']);
  });

  it('зберігаємо не більше п’яти', () => {
    expect(withRecentStation(['a', 'b', 'c', 'd', 'e'], 'f')).toEqual(['f', 'a', 'b', 'c', 'd']);
  });
});
