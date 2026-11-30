import { family, gen, type MakeSeed, type ModTuple } from './types.js';

const HK = { style: 'hyundai', brand: 'Hyundai/Kia', priceScale: 0.85 } as const;
const GMD = { style: 'gmdaewoo', brand: 'GM Daewoo', priceScale: 0.5 } as const;

const g4kd = (hp: number, from?: number, to?: number | null): ModTuple => ['', 'G4KD', 'petrol', hp, 1998, from, to];
const g4kj = (hp: number, label = 'GDI', from?: number, to?: number | null): ModTuple => [label, 'G4KJ', 'petrol', hp, 2359, from, to];
const d4ha = (hp: number, from?: number, to?: number | null): ModTuple => ['CRDi', 'D4HA', 'diesel', hp, 1995, from, to];
const d4hb = (hp: number, from?: number, to?: number | null): ModTuple => ['CRDi', 'D4HB', 'diesel', hp, 2199, from, to];
const g4fj = (hp: number, from?: number, to?: number | null): ModTuple => ['T-GDI', 'G4FJ', 'petrol', hp, 1591, from, to];

export const KOREA_MAKES: MakeSeed[] = [
  {
    name: 'Hyundai',
    country: 'Корея',
    aliases: ['хюндай', 'хендай', 'хундай', 'хьюндай', 'хюндаі', 'хьюндай', 'хьюндаи', 'хендэ', 'hyundai', 'хюнда', 'хундай'],
    wmi: ['KMH', 'KM8', 'TMA', 'NLH', '5NP', '5NM', 'KMF'],
    oem: HK,
    models: [
      ...family(
        ['туксон', 'тусан', 'таксон', 'туссан', 'тюсон', 'tucson'],
        [
          gen(
            'Tucson',
            'JM',
            2004,
            2010,
            'HK-JM',
            ['tucson jm', 'туксон 1'],
            [
              ['', 'G4GC', 'petrol', 141, 1975],
              ['V6', 'G6BA', 'petrol', 175, 2656],
              ['CRDi', 'D4EA', 'diesel', 140, 1991],
            ],
          ),
          gen('Tucson', 'TL', 2015, 2020, 'HK-TL', ['tucson tl', 'туксон 3'], [['MPI', 'G4NA', 'petrol', 155, 1999], g4fj(177), d4ha(185)]),
          gen('Tucson', 'NX4', 2020, null, 'HK-N3', ['tucson nx4', 'туксон 4'], [g4fj(180), ['T-GDI Hybrid', 'G4FT', 'hybrid', 230, 1598]]),
        ],
      ),
      gen(
        'ix35',
        'LM',
        2009,
        2015,
        'HK-LM',
        ['ix35', 'ікс35', 'ix 35', 'tucson lm', 'туксон 2'],
        [g4kd(163), ['GDI', 'G4FD', 'petrol', 135, 1591, 2013], d4ha(136)],
      ),
      ...family(
        ['санта фе', 'santa fe', 'сантафе', 'santafe', 'санта'],
        [
          gen(
            'Santa Fe',
            'CM',
            2006,
            2012,
            'HK-CM',
            ['санта фе 2', 'santa fe 2', 'santa fe cm'],
            [
              ['', 'G4KE', 'petrol', 174, 2359, 2009],
              ['V6', 'G6EA', 'petrol', 189, 2656],
              ['CRDi', 'D4EB', 'diesel', 150, 2188],
            ],
          ),
          gen(
            'Santa Fe',
            'DM',
            2012,
            2018,
            'HK-DM',
            ['санта фе 3', 'santa fe 3', 'santa fe dm'],
            [g4kj(188), d4hb(197), ['V6', 'G6DH', 'petrol', 290, 3342]],
          ),
          gen(
            'Santa Fe',
            'TM',
            2018,
            2023,
            'HK-TM',
            ['санта фе 4', 'santa fe 4', 'santa fe tm'],
            [g4kj(185), d4hb(200), ['T-GDI', 'G4KH', 'petrol', 235, 1998]],
          ),
        ],
      ),
      ...family(
        ['елантра', 'элантра', 'elantra', 'еланта', 'avante', 'аванте'],
        [
          gen(
            'Elantra',
            'MD',
            2010,
            2016,
            'HK-MD',
            ['elantra md', 'елантра 5'],
            [
              ['', 'G4FG', 'petrol', 132, 1591],
              ['', 'G4NB', 'petrol', 150, 1797],
            ],
          ),
          gen(
            'Elantra',
            'AD',
            2015,
            2020,
            'HK-AD',
            ['elantra ad', 'елантра 6'],
            [
              ['', 'G4FG', 'petrol', 128, 1591],
              ['MPI', 'G4NH', 'petrol', 147, 1999],
            ],
          ),
        ],
      ),
      ...family(
        ['соната', 'sonata'],
        [
          gen('Sonata', 'YF', 2009, 2014, 'HK-YF', ['sonata yf', 'соната 6'], [g4kd(165), g4kj(200), ['T-GDI', 'G4KH', 'petrol', 274, 1998, 2011]]),
          gen('Sonata', 'LF', 2014, 2019, 'HK-LF', ['sonata lf', 'соната 7'], [g4kj(185), g4fj(180), ['Hybrid', 'G4NG', 'hybrid', 193, 1999]]),
        ],
      ),
      gen(
        'Accent',
        'RB',
        2010,
        2017,
        'HK-RB',
        ['акцент', 'accent', 'соляріс', 'солярис', 'solaris'],
        [
          ['', 'G4FA', 'petrol', 107, 1396],
          ['', 'G4FC', 'petrol', 123, 1591],
        ],
      ),
      gen(
        'i30',
        'FD',
        2007,
        2012,
        'HK-FD',
        ['i30', 'і30', 'ай30', 'и30'],
        [
          ['', 'G4FA', 'petrol', 109, 1396],
          ['', 'G4FC', 'petrol', 122, 1591],
          ['CRDi', 'D4FB', 'diesel', 115, 1582],
        ],
      ),
      gen(
        'Kona',
        'OS',
        2017,
        2023,
        'HK-OS',
        ['кона', 'kona', 'kona electric', 'кона електро'],
        [g4fj(177), ['=Electric 39 кВт·год', 'EM16', 'electric', 136, 0, 2018], ['=Electric 64 кВт·год', 'EM17', 'electric', 204, 0, 2018]],
      ),
      gen(
        'Ioniq',
        'AE',
        2016,
        2022,
        'HK-AE',
        ['іонік', 'ионик', 'ioniq', 'айонік'],
        [
          ['Hybrid', 'G4LE', 'hybrid', 141, 1580],
          ['=Electric', 'EM16', 'electric', 136, 0],
        ],
      ),
    ],
  },
  {
    name: 'Kia',
    country: 'Корея',
    aliases: ['кіа', 'киа', 'kia', 'кія', 'кия'],
    wmi: ['KNA', 'KND', 'KNE', 'KNM', 'U5Y', 'U6Y', '5XY', '5XX', '3KP'],
    oem: HK,
    models: [
      ...family(
        ['спортейдж', 'спортаж', 'спортедж', 'sportage', 'спортейж'],
        [
          gen(
            'Sportage',
            'SL',
            2010,
            2015,
            'HK-LM',
            ['sportage 3', 'спортейдж 3', 'sportage sl'],
            [g4kd(163), ['GDI', 'G4FD', 'petrol', 135, 1591, 2013], d4ha(136)],
          ),
          gen(
            'Sportage',
            'QL',
            2015,
            2021,
            'HK-TL',
            ['sportage 4', 'спортейдж 4', 'sportage ql'],
            [['MPI', 'G4NA', 'petrol', 155, 1999], g4fj(177), d4ha(185)],
          ),
          gen(
            'Sportage',
            'NQ5',
            2021,
            null,
            'HK-N3',
            ['sportage 5', 'спортейдж 5', 'sportage nq5'],
            [g4fj(180), ['T-GDI Hybrid', 'G4FT', 'hybrid', 230, 1598]],
          ),
        ],
      ),
      ...family(
        ['соренто', 'sorento', 'сорренто'],
        [
          gen('Sorento', 'XM', 2009, 2014, 'HK-CM', ['sorento 2', 'соренто 2', 'sorento xm'], [['', 'G4KE', 'petrol', 174, 2359], d4hb(197)]),
          gen(
            'Sorento',
            'UM',
            2014,
            2020,
            'HK-DM',
            ['sorento 3', 'соренто 3', 'sorento um'],
            [g4kj(188), d4hb(200), ['V6', 'G6DH', 'petrol', 290, 3342]],
          ),
        ],
      ),
      ...family(
        ['оптіма', 'оптима', 'optima', 'k5', 'к5'],
        [
          gen('Optima', 'TF', 2010, 2015, 'HK-YF', ['optima tf', 'оптіма 3'], [g4kd(165), g4kj(200), ['T-GDI', 'G4KH', 'petrol', 274, 1998, 2011]]),
          gen('Optima', 'JF', 2015, 2020, 'HK-LF', ['optima jf', 'оптіма 4'], [['', 'G4NA', 'petrol', 163, 1999], g4kj(185), g4fj(180)]),
        ],
      ),
      ...family(
        ['сід', 'сиид', 'ceed', 'сид', 'cee d', "cee'd"],
        [
          gen(
            'Ceed',
            'ED',
            2006,
            2012,
            'HK-FD',
            ['ceed ed', 'сід 1'],
            [
              ['', 'G4FA', 'petrol', 109, 1396],
              ['', 'G4FC', 'petrol', 122, 1591],
              ['CRDi', 'D4FB', 'diesel', 115, 1582],
            ],
          ),
          gen(
            'Ceed',
            'JD',
            2012,
            2018,
            'HK-JD',
            ['ceed jd', 'сід 2'],
            [
              ['', 'G4FA', 'petrol', 100, 1396],
              ['GDI', 'G4FD', 'petrol', 135, 1591],
              ['CRDi', 'D4FB', 'diesel', 128, 1582],
            ],
          ),
        ],
      ),
      gen(
        'Rio',
        'UB / QB',
        2011,
        2017,
        'HK-RB',
        ['ріо', 'рио', 'rio', 'кіа ріо'],
        [
          ['', 'G4FA', 'petrol', 107, 1396],
          ['', 'G4FC', 'petrol', 123, 1591],
        ],
      ),
      gen(
        'Niro',
        'DE',
        2016,
        2022,
        'HK-AE',
        ['ніро', 'ниро', 'niro', 'e niro', 'eniro', 'е ніро'],
        [
          ['Hybrid', 'G4LE', 'hybrid', 141, 1580],
          ['=e-Niro 64 кВт·год', 'EM17', 'electric', 204, 0, 2018],
        ],
      ),
    ],
  },
  {
    name: 'Daewoo',
    country: 'Корея',
    aliases: ['деу', 'део', 'дэу', 'дэо', 'daewoo', 'деву'],
    wmi: ['KLA', 'XWB'],
    oem: GMD,
    models: [
      gen(
        'Lanos',
        'T100',
        1997,
        2009,
        'GMD-T100',
        ['ланос', 'lanos', 'ланосік', 'ланосик', 'ланос т100'],
        [
          ['', 'A15SMS', 'petrol', 86, 1498],
          ['16V', 'A16DMS', 'petrol', 106, 1598],
        ],
      ),
      gen(
        'Nexia',
        'N150',
        2008,
        2016,
        'GMD-N100',
        ['нексія', 'нексия', 'nexia', 'нексюша'],
        [
          ['', 'A15SMS', 'petrol', 86, 1498],
          ['16V', 'F16D3', 'petrol', 109, 1598],
        ],
      ),
      gen('Matiz', 'M100 / M150', 1998, 2015, 'GMD-M100', ['матіз', 'матиз', 'matiz'], [['', 'F8CV', 'petrol', 51, 796]]),
      gen('Gentra', 'J200', 2013, 2016, 'GMD-J200', ['джентра', 'gentra'], [['', 'B15D2', 'petrol', 107, 1485]]),
    ],
  },
  {
    name: 'SsangYong',
    country: 'Корея',
    aliases: ['ссангйонг', 'сангйонг', 'санг йонг', 'ссанг йонг', 'ssangyong', 'ssang yong', 'санйонг', 'санг енг', 'ссанг енг'],
    wmi: ['KPT'],
    oem: { style: 'ssangyong', brand: 'SsangYong', priceScale: 0.75 },
    models: [
      gen('Rexton', 'II', 2006, 2017, 'SY-REX', ['рекстон', 'rexton'], [['Xdi', 'D27DT', 'diesel', 165, 2696]]),
      gen('Kyron', 'I', 2005, 2015, 'SY-REX', ['кайрон', 'kyron'], [['Xdi', 'D20DT', 'diesel', 141, 1998]]),
      gen('Korando', 'C', 2010, 2019, 'SY-KOR', ['корандо', 'korando'], [['e-XDi', 'D20DTR', 'diesel', 175, 1998]]),
    ],
  },
];
