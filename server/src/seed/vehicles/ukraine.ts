import { gen, type MakeSeed } from './types.js';

const GMD = { style: 'gmdaewoo', brand: 'GM Daewoo', priceScale: 0.5 } as const;

/** ЗАЗ і Богдан. Ланос, Сенс і Віда — на вузлах GM Daewoo, Forza — Chery */
export const UKRAINE_MAKES: MakeSeed[] = [
  {
    name: 'ЗАЗ',
    country: 'Україна',
    aliases: ['заз', 'zaz'],
    wmi: ['Y6D'],
    oem: { style: 'gost', brand: 'ЗАЗ', prefix: '1102', priceScale: 0.45 },
    models: [
      gen(
        'Sens',
        'T100',
        2002,
        2017,
        'GMD-T100',
        ['сенс', 'sens', 'сєнс', 'заз сенс'],
        [
          ['', 'МеМЗ-301', 'petrol', 70, 1299],
          ['', 'МеМЗ-317', 'petrol', 77, 1386, 2009],
        ],
        { oem: GMD },
      ),
      gen(
        'Lanos',
        'T150',
        2009,
        2017,
        'GMD-T100',
        ['заз ланос', '@ланос', '@lanos'],
        [
          ['', 'A15SMS', 'petrol', 86, 1498],
          ['', 'МеМЗ-317', 'petrol', 77, 1386],
        ],
        { oem: GMD },
      ),
      gen(
        'Vida',
        'T250',
        2012,
        2018,
        'GMD-T200',
        ['@віда', 'vida', 'заз віда'],
        [
          ['', 'F14D4', 'petrol', 101, 1399],
          ['', 'F15S3', 'petrol', 84, 1498],
        ],
        { oem: GMD },
      ),
      gen('Forza', 'A13', 2011, 2017, 'CHERY-A13', ['форза', 'forza', 'заз форза'], [['', 'SQR477F', 'petrol', 109, 1497]], {
        oem: { style: 'gost', brand: 'Chery', prefix: 'A13', priceScale: 0.5 },
      }),
      gen(
        'Таврія / Славута',
        '1102 / 1103',
        1987,
        2011,
        'ZAZ-1102',
        ['таврія', 'таврия', 'tavria', 'славута', 'slavuta', 'таврія нова', 'таврюха', 'таврушка'],
        [
          ['', 'МеМЗ-245', 'petrol', 51, 1091],
          ['', 'МеМЗ-2457', 'petrol', 58, 1197, 1998],
          ['', 'МеМЗ-301', 'petrol', 62, 1299, 2000],
        ],
      ),
    ],
  },
  {
    name: 'Богдан',
    country: 'Україна',
    aliases: ['богдан', 'bogdan'],
    wmi: [],
    oem: { style: 'gost', brand: 'ВАЗ', prefix: '2110', priceScale: 0.45 },
    models: [
      gen(
        '2110 / 2111',
        'седан / універсал',
        2009,
        2014,
        'VAZ-2110',
        ['богдан 2110', 'богдан 2111', 'bogdan 2110', 'bogdan 2111', '@2110', '@2111'],
        [
          ['8V', 'ВАЗ-21116', 'petrol', 87, 1596],
          ['16V', 'ВАЗ-21124', 'petrol', 89, 1599],
        ],
      ),
    ],
  },
];
