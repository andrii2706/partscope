import { family, gen, type MakeSeed, type ModTuple } from './types.js';

/** Концерн VW: Audi, Volkswagen, Skoda, Seat (номери VAG «5Q0 698 151») */
const VAG = { style: 'vag', brand: 'VAG' } as const;

const tfsiG2 = (hp: number, cc: number, from?: number, to?: number | null): ModTuple => ['TFSI', 'EA888-G2', 'petrol', hp, cc, from, to];
const tsiG3 = (label: string, hp: number, cc: number, from?: number, to?: number | null): ModTuple => [label, 'EA888-G3', 'petrol', hp, cc, from, to];
const tdi288 = (hp: number, from?: number, to?: number | null): ModTuple => ['TDI', 'EA288', 'diesel', hp, 1968, from, to];
const tdi189 = (hp: number, cc = 1968, from?: number, to?: number | null): ModTuple => ['TDI', 'EA189', 'diesel', hp, cc, from, to];

export const VAG_MAKES: MakeSeed[] = [
  {
    name: 'Audi',
    country: 'Німеччина',
    aliases: ['ауді', 'ауди', 'audi'],
    wmi: ['WAU', 'WA1', 'WUA', 'TRU'],
    oem: VAG,
    models: [
      ...family(
        ['а4', 'a4', 'а 4'],
        [
          gen(
            'A4',
            'B8 (8K)',
            2007,
            2015,
            'MLB',
            ['a4 b8', 'а4 б8', 'а4 в8', 'a4 в8', 'b8', 'б8'],
            [tfsiG2(160, 1798, 2008), tfsiG2(211, 1984, 2008), tdi189(143, 1968, 2008)],
            {
              vinCodes: ['8K'],
            },
          ),
          gen(
            'A4',
            'B9 (8W)',
            2015,
            2024,
            'MLB-EVO',
            ['a4 b9', 'а4 б9', 'а4 в9', 'a4 в9', 'b9', 'б9'],
            [tsiG3('TFSI', 190, 1984), tsiG3('TFSI', 252, 1984, 2016), tdi288(150)],
            {
              vinCodes: ['8W'],
            },
          ),
        ],
      ),
      ...family(
        ['а6', 'a6'],
        [
          gen(
            'A6',
            'C6 (4F)',
            2004,
            2011,
            'VAG-C6',
            ['a6 c6', 'а6 с6', 'c6', 'с6'],
            [
              ['TFSI', 'EA113', 'petrol', 170, 1984, 2005],
              ['TDI', 'EA896', 'diesel', 180, 2698, 2005],
              ['TDI', 'EA896', 'diesel', 225, 2967],
            ],
            {
              vinCodes: ['4F'],
            },
          ),
          gen('A6', 'C7 (4G)', 2011, 2018, 'MLB', ['a6 c7', 'а6 с7', 'c7', 'с7'], [tfsiG2(180, 1984), ['TDI', 'EA897', 'diesel', 218, 2967, 2014]], {
            vinCodes: ['4G'],
          }),
        ],
      ),
      ...family(
        ['а3', 'a3', 'а 3'],
        [
          gen(
            'A3',
            '8P',
            2003,
            2012,
            'PQ35',
            ['a3 8p', 'а3 8р', '8p'],
            [['TSI', 'EA111', 'petrol', 125, 1390, 2007], tfsiG2(160, 1798, 2007), tdi189(140)],
            { vinCodes: ['8P'] },
          ),
          gen(
            'A3',
            '8V',
            2012,
            2020,
            'MQB',
            ['a3 8v', 'а3 8в', '8v'],
            [['TFSI', 'EA211', 'petrol', 150, 1395], tsiG3('TFSI', 180, 1798), tdi288(150)],
            { vinCodes: ['8V'] },
          ),
        ],
      ),
      gen('Q5', '8R', 2008, 2017, 'MLB', ['q5', 'ку5'], [tfsiG2(211, 1984), tdi189(170), ['TDI', 'EA896', 'diesel', 240, 2967]], {
        vinCodes: ['8R'],
      }),
      gen(
        'Q7',
        '4L',
        2006,
        2015,
        'VAG-PL71',
        ['q7', 'ку7'],
        [
          ['TDI', 'EA896', 'diesel', 240, 2967],
          ['FSI', 'EA390', 'petrol', 280, 3597],
        ],
        { vinCodes: ['4L'] },
      ),
    ],
  },
  {
    name: 'Volkswagen',
    country: 'Німеччина',
    aliases: ['vw', 'фольксваген', 'фольц', 'фольк', 'фольцваген', 'volkswagen', 'вв'],
    wmi: ['WVW', 'WVG', 'WV1', 'WV2', '3VW', '1VW'],
    oem: VAG,
    models: [
      ...family(
        ['гольф', 'golf'],
        [
          gen(
            'Golf',
            'VI (Mk6)',
            2008,
            2013,
            'PQ35',
            ['гольф 6', 'golf 6', 'golf vi', 'mk6'],
            [['TSI', 'EA111', 'petrol', 122, 1390], tdi189(105, 1598, 2009), tdi189(140)],
            {
              vinCodes: ['1K', '5K'],
            },
          ),
          gen(
            'Golf',
            'VII (Mk7)',
            2012,
            2020,
            'MQB',
            ['гольф 7', 'golf 7', 'golf vii', 'mk7'],
            [['TSI', 'EA211', 'petrol', 125, 1395], tsiG3('TSI', 170, 1798, 2013), tdi288(150)],
            {
              vinCodes: ['AU', '5G'],
            },
          ),
        ],
      ),
      ...family(
        ['пассат', 'пасат', 'passat'],
        [
          gen(
            'Passat',
            'B6',
            2005,
            2010,
            'PQ46',
            ['пассат б6', 'пасат б6', 'passat b6', 'b6', 'б6'],
            [tfsiG2(160, 1798, 2007), ['TDI', 'EA188', 'diesel', 140, 1968]],
            { vinCodes: ['3C'] },
          ),
          gen(
            'Passat',
            'B7',
            2010,
            2015,
            'PQ46',
            ['пассат б7', 'пасат б7', 'passat b7', 'b7', 'б7'],
            [['TSI', 'EA111', 'petrol', 122, 1390], tfsiG2(160, 1798), tdi189(140)],
            {
              vinCodes: ['36'],
            },
          ),
          gen(
            'Passat',
            'NMS (США)',
            2011,
            2019,
            'NMS',
            ['пассат сша', 'пасат сша', 'passat usa', 'пассат американець', 'passat nms', 'nms'],
            [['', 'EA855', 'petrol', 170, 2480, 2011, 2014], tsiG3('TSI', 170, 1798, 2014), tdi189(140, 1968, 2012, 2015)],
            {
              vinCodes: ['A3'],
            },
          ),
          gen(
            'Passat',
            'B8',
            2014,
            2023,
            'MQB',
            ['пассат б8', 'пасат б8', 'passat b8', 'пассат b8', 'b8 пассат'],
            [tsiG3('TSI', 180, 1798, 2014, 2019), tsiG3('TSI', 220, 1984), tdi288(150)],
            {
              vinCodes: ['3C', '3G'],
            },
          ),
        ],
      ),
      gen(
        'Jetta',
        'VI',
        2010,
        2018,
        'PQ35',
        ['джетта', 'джета', 'jetta', 'джетта 6', 'jetta 6'],
        [['TSI', 'EA111', 'petrol', 122, 1390], tfsiG2(170, 1798, 2012), ['', 'EA855', 'petrol', 170, 2480, 2010, 2014], tdi189(140)],
        {
          vinCodes: ['16', 'AJ'],
        },
      ),
      gen('Polo', 'V (6R)', 2009, 2017, 'PQ25', ['поло', 'polo', 'поло 5', 'polo 5'], [['TSI', 'EA111', 'petrol', 105, 1197], tdi189(90, 1598)], {
        vinCodes: ['6R'],
      }),
      ...family(
        ['тігуан', 'тигуан', 'tiguan'],
        [
          gen(
            'Tiguan',
            'I',
            2007,
            2016,
            'PQ35',
            ['тігуан 1', 'тигуан 1', 'tiguan 1'],
            [['TSI', 'EA111', 'petrol', 150, 1390], tfsiG2(200, 1984), tdi189(140)],
            { vinCodes: ['5N'] },
          ),
          gen('Tiguan', 'II', 2016, 2024, 'MQB', ['тігуан 2', 'тигуан 2', 'tiguan 2'], [tsiG3('TSI', 180, 1984), tdi288(150)], {
            vinCodes: ['5N', 'AD'],
          }),
        ],
      ),
      gen(
        'Touareg',
        'II (7P)',
        2010,
        2018,
        'VAG-PL72',
        ['туарег', 'touareg', 'туарег 2'],
        [
          ['TDI', 'EA897', 'diesel', 245, 2967],
          ['FSI', 'EA390', 'petrol', 280, 3597],
        ],
        { vinCodes: ['7P'] },
      ),
      gen(
        'Caddy',
        'III',
        2003,
        2015,
        'PQ35',
        ['кадді', 'кадди', 'caddy', 'кедді'],
        [['TDI', 'EA188', 'diesel', 105, 1896, 2003, 2010], tdi189(102, 1598, 2010)],
        { vinCodes: ['2K'] },
      ),
      ...family(
        ['транспортер', 'transporter', 'т5', 't5', 'т6', 't6', 'мультівен', 'мультивен', 'multivan', 'каравела', 'caravelle'],
        [
          gen(
            'Transporter',
            'T5',
            2003,
            2015,
            'VW-T5',
            ['transporter t5'],
            [['TDI', 'EA188', 'diesel', 105, 1896, 2003, 2009], tdi189(140, 1968, 2009)],
            { vinCodes: ['7H', '7J'] },
          ),
          gen('Transporter', 'T6', 2015, 2022, 'VW-T5', ['transporter t6'], [tdi288(102), tdi288(150)], { vinCodes: ['SG', 'SH'] }),
        ],
      ),
      gen(
        'ID.4',
        'I',
        2020,
        null,
        'MEB',
        ['id4', 'id 4', 'ід4', 'айді 4'],
        [
          ['=Pro', 'APP310', 'electric', 204, 0],
          ['=GTX', 'APP310', 'electric', 299, 0, 2021],
        ],
      ),
    ],
  },
  {
    name: 'Skoda',
    country: 'Чехія',
    aliases: ['шкода', 'skoda', 'škoda'],
    wmi: ['TMB'],
    oem: VAG,
    models: [
      ...family(
        ['октавія', 'октавия', 'octavia', 'октавка'],
        [
          gen(
            'Octavia',
            'A5',
            2004,
            2013,
            'PQ35',
            ['октавія а5', 'октавия а5', 'octavia a5', 'а5', 'a5'],
            [['MPI', 'EA111', 'petrol', 102, 1595], tfsiG2(160, 1798, 2008), tdi189(105, 1896, 2004, 2010)],
            {
              vinCodes: ['1Z'],
            },
          ),
          gen(
            'Octavia',
            'A7',
            2013,
            2020,
            'MQB',
            ['октавія а7', 'октавия а7', 'octavia a7', 'а7', 'a7'],
            [['TSI', 'EA211', 'petrol', 150, 1395], tsiG3('TSI', 180, 1798), tdi288(150)],
            {
              vinCodes: ['5E', 'NE'],
            },
          ),
        ],
      ),
      gen('Superb', 'III', 2015, 2023, 'MQB', ['суперб 3', 'superb 3', 'суперб', 'superb'], [tsiG3('TSI', 220, 1984), tdi288(150)], {
        vinCodes: ['3V'],
      }),
      gen('Fabia', 'II', 2007, 2014, 'PQ25', ['фабія', 'фабия', 'fabia', 'фабія 2'], [['', 'EA111', 'petrol', 86, 1390], tdi189(90, 1598, 2010)], {
        vinCodes: ['5J'],
      }),
      gen(
        'Rapid',
        'I',
        2012,
        2019,
        'PQ25',
        ['рапід', 'рапид', 'rapid'],
        [['MPI', 'EA211', 'petrol', 110, 1598], ['TSI', 'EA211', 'petrol', 105, 1197], tdi189(105, 1598)],
        { vinCodes: ['NH'] },
      ),
      gen('Yeti', 'I', 2009, 2017, 'PQ35', ['єті', 'ети', 'йеті', 'yeti'], [['TSI', 'EA111', 'petrol', 105, 1197], tfsiG2(160, 1798), tdi189(140)], {
        vinCodes: ['5L'],
      }),
      gen(
        'Kodiaq',
        'I',
        2016,
        null,
        'MQB',
        ['кодіак', 'кодиак', 'kodiaq'],
        [['TSI', 'EA211', 'petrol', 150, 1395], tsiG3('TSI', 180, 1984), tdi288(150)],
        { vinCodes: ['NS'] },
      ),
    ],
  },
  {
    name: 'Seat',
    country: 'Іспанія',
    aliases: ['сеат', 'сиат', 'seat'],
    wmi: ['VSS'],
    oem: VAG,
    models: family(
      ['леон', 'leon'],
      [
        gen('Leon', 'II (1P)', 2005, 2012, 'PQ35', ['леон 2', 'leon 2'], [['TSI', 'EA111', 'petrol', 125, 1390, 2007], tdi189(140)], {
          vinCodes: ['1P'],
        }),
        gen('Leon', 'III (5F)', 2012, 2020, 'MQB', ['леон 3', 'leon 3'], [['TSI', 'EA211', 'petrol', 150, 1395], tdi288(150)], { vinCodes: ['5F'] }),
      ],
    ),
  },
];
