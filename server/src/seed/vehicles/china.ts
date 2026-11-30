import { gen, type MakeSeed } from './types.js';

const chery = (prefix: string) => ({ style: 'gost', brand: 'Chery', prefix, priceScale: 0.55 }) as const;

export const CHINA_MAKES: MakeSeed[] = [
  {
    name: 'Chery',
    country: 'Китай',
    aliases: ['чері', 'чери', 'chery', 'черрі', 'черри'],
    wmi: ['LVV'],
    oem: chery('A15'),
    models: [
      gen('Amulet', 'A15', 2003, 2012, 'CHERY-A15', ['амулет', 'amulet', 'амулєт'], [['', 'SQR480ED', 'petrol', 94, 1597]], { oem: chery('A15') }),
      gen(
        'Tiggo',
        'T11',
        2005,
        2014,
        'CHERY-T11',
        ['тіго', 'тиго', 'тігго', 'тигго', 'tiggo', 'тіго t11'],
        [
          ['', 'SQR481FC', 'petrol', 132, 1845],
          ['', 'SQR484F', 'petrol', 136, 1971],
        ],
        { oem: chery('T11') },
      ),
      gen(
        'Tiggo 7',
        'T15',
        2016,
        null,
        'CHERY-T15',
        ['тіго 7', 'тиго 7', 'тігго 7', 'tiggo 7', 'тигго 7'],
        [
          ['', 'SQRF4J20', 'petrol', 122, 1971],
          ['Turbo', 'SQRE4T15B', 'petrol', 147, 1498, 2019],
        ],
        { oem: chery('T15') },
      ),
      gen('Elara', 'A21', 2006, 2013, 'CHERY-A21', ['елара', 'элара', 'elara', 'фора', 'fora'], [['', 'SQR484F', 'petrol', 136, 1971]], {
        oem: chery('A21'),
      }),
    ],
  },
  {
    name: 'Geely',
    country: 'Китай',
    aliases: ['джилі', 'джили', 'geely', 'джілі'],
    wmi: ['L6T', 'Y4K'],
    oem: { style: 'numeric', brand: 'Geely', prefix: '10', priceScale: 0.55 },
    models: [
      gen('CK', 'Otaka', 2005, 2016, 'GEELY-CK', ['ck', '@ск', 'отака', 'otaka', 'ck2', 'ск2'], [['', 'MR479QA', 'petrol', 94, 1498]]),
      gen('MK', 'I', 2006, 2015, 'GEELY-MK', ['@mk', '@мк', 'мк кросс', 'mk cross'], [['', 'MR479QA', 'petrol', 94, 1498]]),
      gen('Emgrand EC7', 'I', 2009, 2016, 'GEELY-EC7', ['емгранд', 'эмгранд', 'emgrand', 'ec7', 'ес7', 'ец7'], [['', 'MR479QA', 'petrol', 98, 1498]]),
      gen(
        'Geometry C',
        'I',
        2020,
        null,
        'GEELY-GE',
        ['геометрі', 'geometry', 'геометрія с', 'geometry c'],
        [['=70 кВт·год', 'TZ200XS', 'electric', 204, 0]],
      ),
    ],
  },
  {
    name: 'BYD',
    country: 'Китай',
    aliases: ['бід', 'бяд', 'byd', 'бі ді', 'біуайді', 'бид'],
    wmi: ['LGX', 'LC0'],
    oem: { style: 'gost', brand: 'BYD', prefix: 'BYDF3', priceScale: 0.6 },
    models: [
      gen('F3', 'I', 2005, 2014, 'BYD-F3', ['f3', 'ф3', 'бід ф3'], [['', 'BYD473QB', 'petrol', 107, 1488]], {
        oem: { style: 'gost', brand: 'BYD', prefix: 'BYDF3', priceScale: 0.55 },
      }),
      gen(
        'Song Plus',
        'DM-i',
        2021,
        null,
        'BYD-SONG',
        ['сонг плюс', 'song plus', '@сонг', '@song', 'сонг плас'],
        [
          ['DM-i', 'BYD472ZQA', 'hybrid', 110, 1498],
          ['=EV', 'BYD TZ200', 'electric', 218, 0],
        ],
        { oem: { style: 'gost', brand: 'BYD', prefix: 'SC2E', priceScale: 0.8 } },
      ),
      gen(
        'Atto 3 / Yuan Plus',
        'I',
        2022,
        null,
        'BYD-E3',
        ['атто 3', 'atto 3', 'юань плюс', 'yuan plus', 'атто'],
        [['=60 кВт·год', 'BYD TZ180', 'electric', 204, 0]],
        {
          oem: { style: 'gost', brand: 'BYD', prefix: 'SA2E', priceScale: 0.8 },
        },
      ),
      gen(
        'Han',
        'EV',
        2020,
        null,
        'BYD-HAN',
        ['@хан', '@han', 'бід хан', 'byd han'],
        [
          ['=EV', 'BYD TZ220', 'electric', 222, 0],
          ['=EV AWD', 'BYD TZ220', 'electric', 517, 0, 2021],
        ],
        {
          oem: { style: 'gost', brand: 'BYD', prefix: 'EK', priceScale: 0.9 },
        },
      ),
    ],
  },
  {
    name: 'Great Wall',
    country: 'Китай',
    aliases: ['грейт вол', 'грейт волл', 'great wall', 'грейтвол', 'ховер'],
    wmi: ['LGW'],
    oem: { style: 'gost', brand: 'Great Wall', prefix: 'K00', priceScale: 0.6 },
    models: [
      gen(
        'Hover H3 / H5',
        'I',
        2005,
        2016,
        'GW-HOVER',
        ['ховер', 'hover', 'h3', 'h5', 'ховер h3', 'ховер h5', 'ховер н3', 'ховер н5'],
        [
          ['', '4G63S4M', 'petrol', 116, 1997],
          ['', '4G69S4N', 'petrol', 136, 2378],
        ],
      ),
    ],
  },
  {
    name: 'Haval',
    country: 'Китай',
    aliases: ['хавал', 'хавейл', 'haval'],
    wmi: [],
    oem: { style: 'gost', brand: 'Haval', prefix: 'H6', priceScale: 0.7 },
    models: [
      gen('H6', 'II', 2017, 2021, 'HAVAL-H6', ['h6', 'н6', 'аш6', 'хавал h6'], [['Turbo', 'GW4B15', 'petrol', 169, 1499]]),
      gen('Jolion', 'I', 2020, null, 'HAVAL-J', ['джоліон', 'джолион', 'jolion'], [['Turbo', 'GW4G15K', 'petrol', 150, 1497]], {
        oem: { style: 'gost', brand: 'Haval', prefix: 'JL', priceScale: 0.7 },
      }),
    ],
  },
  {
    name: 'MG',
    country: 'Китай',
    aliases: ['mg', 'ем джі', 'емджі', 'эмджи'],
    wmi: ['LSJ', 'SDP'],
    oem: { style: 'numeric', brand: 'MG', prefix: '10', priceScale: 0.75 },
    models: [
      gen(
        'ZS',
        'I',
        2017,
        null,
        'MG-ZS',
        ['zs', '@зс', 'зет ес', 'zs ev'],
        [
          ['', '15S4G', 'petrol', 106, 1498],
          ['=EV', 'MG TZ180', 'electric', 143, 0, 2019],
        ],
      ),
      gen(
        'MG4',
        'Electric',
        2022,
        null,
        'MG-MSP',
        ['mg4', 'мг4', 'mg 4', 'мг 4'],
        [
          ['=51 кВт·год', 'MG TZ180', 'electric', 170, 0],
          ['=64 кВт·год', 'MG TZ180', 'electric', 204, 0],
        ],
      ),
    ],
  },
];
