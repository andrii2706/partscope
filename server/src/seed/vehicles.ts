/**
 * Стартовий парк авто: найпопулярніші серед імпорту VAG і BMW.
 * platform — для кузовних/ходових деталей, engine — для двигунних.
 * Повний перелік модифікацій прийде від провайдера каталогу (TecDoc тощо).
 */

export type Fuel = 'petrol' | 'diesel';

export interface ModificationSeed {
  name: string;
  engine: string;
  fuel: Fuel;
  hp: number;
  cc: number;
  from: number;
  to: number | null;
}

export interface ModelSeed {
  name: string;
  generation: string;
  from: number;
  to: number | null;
  platform: string;
  aliases: string[];
  vinCodes: string[];
  mods: ModificationSeed[];
}

export interface MakeSeed {
  name: string;
  aliases: string[];
  wmi: string[];
  /** Префікс OEM-номерів (для генерації демо-номерів) */
  oemStyle: 'vag' | 'bmw';
  models: ModelSeed[];
}

const ea888g2 = (hp: number, cc: number, from: number, to: number): ModificationSeed => ({
  name: `${(cc / 1000).toFixed(1)} TFSI (${hp} к.с.)`,
  engine: 'EA888-G2',
  fuel: 'petrol',
  hp,
  cc,
  from,
  to,
});
const tsiG3 = (label: string, hp: number, cc: number, from: number, to: number | null): ModificationSeed => ({
  name: `${(cc / 1000).toFixed(1)} ${label} (${hp} к.с.)`,
  engine: 'EA888-G3',
  fuel: 'petrol',
  hp,
  cc,
  from,
  to,
});
const tdi288 = (hp: number, from: number, to: number | null): ModificationSeed => ({
  name: `2.0 TDI (${hp} к.с.)`,
  engine: 'EA288',
  fuel: 'diesel',
  hp,
  cc: 1968,
  from,
  to,
});

export const MAKES: MakeSeed[] = [
  {
    name: 'Audi',
    aliases: ['ауді', 'ауди', 'audi'],
    wmi: ['WAU', 'WA1', 'WUA', 'TRU'],
    oemStyle: 'vag',
    models: [
      {
        name: 'A4',
        generation: 'B8 (8K)',
        from: 2007,
        to: 2015,
        platform: 'MLB',
        aliases: ['a4 b8', 'а4 б8', 'а4 в8', 'a4 в8', 'b8', 'б8', 'а4', 'a4', 'а 4'],
        vinCodes: ['8K'],
        mods: [
          ea888g2(160, 1798, 2008, 2015),
          ea888g2(211, 1984, 2008, 2015),
          { name: '2.0 TDI (143 к.с.)', engine: 'EA189', fuel: 'diesel', hp: 143, cc: 1968, from: 2008, to: 2015 },
        ],
      },
      {
        name: 'A4',
        generation: 'B9 (8W)',
        from: 2015,
        to: 2024,
        platform: 'MLB-EVO',
        aliases: ['a4 b9', 'а4 б9', 'а4 в9', 'a4 в9', 'b9', 'б9', 'а4', 'a4', 'а 4'],
        vinCodes: ['8W'],
        mods: [tsiG3('TFSI', 190, 1984, 2015, 2024), tsiG3('TFSI', 252, 1984, 2016, 2024), tdi288(150, 2015, 2024)],
      },
      {
        name: 'A6',
        generation: 'C7 (4G)',
        from: 2011,
        to: 2018,
        platform: 'MLB',
        aliases: ['a6 c7', 'а6 с7', 'c7', 'с7', 'а6', 'a6'],
        vinCodes: ['4G'],
        mods: [
          ea888g2(180, 1984, 2011, 2018),
          { name: '3.0 TDI (218 к.с.)', engine: 'EA897', fuel: 'diesel', hp: 218, cc: 2967, from: 2014, to: 2018 },
        ],
      },
    ],
  },
  {
    name: 'Volkswagen',
    aliases: ['vw', 'фольксваген', 'фольц', 'фольк', 'фольцваген', 'volkswagen', 'вв'],
    wmi: ['WVW', 'WVG', 'WV1', 'WV2', '3VW', '1VW'],
    oemStyle: 'vag',
    models: [
      {
        name: 'Golf',
        generation: 'VI (Mk6)',
        from: 2008,
        to: 2013,
        platform: 'PQ35',
        aliases: ['гольф 6', 'golf 6', 'golf vi', 'mk6', 'гольф', 'golf'],
        vinCodes: ['1K', '5K'],
        mods: [
          { name: '1.4 TSI (122 к.с.)', engine: 'EA111', fuel: 'petrol', hp: 122, cc: 1390, from: 2008, to: 2013 },
          { name: '1.6 TDI (105 к.с.)', engine: 'EA189', fuel: 'diesel', hp: 105, cc: 1598, from: 2009, to: 2013 },
          { name: '2.0 TDI (140 к.с.)', engine: 'EA189', fuel: 'diesel', hp: 140, cc: 1968, from: 2008, to: 2013 },
        ],
      },
      {
        name: 'Golf',
        generation: 'VII (Mk7)',
        from: 2012,
        to: 2020,
        platform: 'MQB',
        aliases: ['гольф 7', 'golf 7', 'golf vii', 'mk7', 'гольф', 'golf'],
        vinCodes: ['AU', '5G'],
        mods: [
          { name: '1.4 TSI (125 к.с.)', engine: 'EA211', fuel: 'petrol', hp: 125, cc: 1395, from: 2012, to: 2020 },
          tsiG3('TSI', 170, 1798, 2013, 2020),
          tdi288(150, 2012, 2020),
        ],
      },
      {
        name: 'Passat',
        generation: 'B8',
        from: 2014,
        to: 2023,
        platform: 'MQB',
        aliases: ['пассат б8', 'пасат б8', 'passat b8', 'пассат b8', 'b8 пассат', 'пассат', 'пасат', 'passat'],
        vinCodes: ['3C', '3G'],
        mods: [tsiG3('TSI', 180, 1798, 2014, 2019), tsiG3('TSI', 220, 1984, 2014, 2023), tdi288(150, 2014, 2023)],
      },
      {
        name: 'Tiguan',
        generation: 'II',
        from: 2016,
        to: 2024,
        platform: 'MQB',
        aliases: ['тігуан 2', 'тигуан 2', 'tiguan 2', 'тігуан', 'тигуан', 'tiguan'],
        vinCodes: ['5N', 'AD'],
        mods: [tsiG3('TSI', 180, 1984, 2016, 2024), tdi288(150, 2016, 2024)],
      },
    ],
  },
  {
    name: 'Skoda',
    aliases: ['шкода', 'skoda', 'škoda'],
    wmi: ['TMB'],
    oemStyle: 'vag',
    models: [
      {
        name: 'Octavia',
        generation: 'A5',
        from: 2004,
        to: 2013,
        platform: 'PQ35',
        aliases: ['октавія а5', 'октавия а5', 'octavia a5', 'а5', 'a5', 'октавія', 'октавия', 'octavia', 'октавка'],
        vinCodes: ['1Z'],
        mods: [
          { name: '1.6 MPI (102 к.с.)', engine: 'EA111', fuel: 'petrol', hp: 102, cc: 1595, from: 2004, to: 2013 },
          ea888g2(160, 1798, 2008, 2013),
          { name: '1.9 TDI (105 к.с.)', engine: 'EA189', fuel: 'diesel', hp: 105, cc: 1896, from: 2004, to: 2010 },
        ],
      },
      {
        name: 'Octavia',
        generation: 'A7',
        from: 2013,
        to: 2020,
        platform: 'MQB',
        aliases: ['октавія а7', 'октавия а7', 'octavia a7', 'а7', 'a7', 'октавія', 'октавия', 'octavia', 'октавка'],
        vinCodes: ['5E', 'NE'],
        mods: [
          { name: '1.4 TSI (150 к.с.)', engine: 'EA211', fuel: 'petrol', hp: 150, cc: 1395, from: 2013, to: 2020 },
          tsiG3('TSI', 180, 1798, 2013, 2020),
          tdi288(150, 2013, 2020),
        ],
      },
      {
        name: 'Superb',
        generation: 'III',
        from: 2015,
        to: 2023,
        platform: 'MQB',
        aliases: ['суперб 3', 'superb 3', 'суперб', 'superb'],
        vinCodes: ['3V'],
        mods: [tsiG3('TSI', 220, 1984, 2015, 2023), tdi288(150, 2015, 2023)],
      },
    ],
  },
  {
    name: 'BMW',
    aliases: ['бмв', 'беха', 'бєха', 'бумер', 'bmw'],
    wmi: ['WBA', 'WBS', 'WBY', 'WBX', '5UX', '4US'],
    oemStyle: 'bmw',
    models: [
      {
        name: '3 Series',
        generation: 'F30',
        from: 2011,
        to: 2019,
        platform: 'BMW-F3X',
        aliases: ['f30', 'ф30', '3 серія', '3 серия', 'трійка', 'тройка', '3 series'],
        vinCodes: [],
        mods: [
          { name: '320i (184 к.с.)', engine: 'N20', fuel: 'petrol', hp: 184, cc: 1997, from: 2012, to: 2015 },
          { name: '328i (245 к.с.)', engine: 'N20', fuel: 'petrol', hp: 245, cc: 1997, from: 2012, to: 2015 },
          { name: '330i (252 к.с.)', engine: 'B48', fuel: 'petrol', hp: 252, cc: 1998, from: 2015, to: 2019 },
          { name: '320d (184 к.с.)', engine: 'N47', fuel: 'diesel', hp: 184, cc: 1995, from: 2012, to: 2015 },
          { name: '320d (190 к.с.)', engine: 'B47', fuel: 'diesel', hp: 190, cc: 1995, from: 2015, to: 2019 },
        ],
      },
      {
        name: '3 Series Gran Turismo',
        generation: 'F34',
        from: 2013,
        to: 2020,
        platform: 'BMW-F3X',
        aliases: ['f34', 'ф34', '3 gt', '3gt', 'гран турізмо', 'gran turismo', 'гт', 'gt'],
        vinCodes: [],
        mods: [
          { name: '328i GT (245 к.с.)', engine: 'N20', fuel: 'petrol', hp: 245, cc: 1997, from: 2013, to: 2016 },
          { name: '330i GT (252 к.с.)', engine: 'B48', fuel: 'petrol', hp: 252, cc: 1998, from: 2016, to: 2020 },
          { name: '320d GT (190 к.с.)', engine: 'B47', fuel: 'diesel', hp: 190, cc: 1995, from: 2016, to: 2020 },
        ],
      },
      {
        name: '5 Series',
        generation: 'F10',
        from: 2010,
        to: 2017,
        platform: 'BMW-F1X',
        aliases: ['f10', 'ф10', '5 серія', '5 серия', 'пятірка', 'пятерка', '5 series'],
        vinCodes: [],
        mods: [
          { name: '528i (245 к.с.)', engine: 'N20', fuel: 'petrol', hp: 245, cc: 1997, from: 2011, to: 2016 },
          { name: '535i (306 к.с.)', engine: 'N55', fuel: 'petrol', hp: 306, cc: 2979, from: 2010, to: 2016 },
          { name: '520d (184 к.с.)', engine: 'N47', fuel: 'diesel', hp: 184, cc: 1995, from: 2010, to: 2014 },
          { name: '530d (258 к.с.)', engine: 'N57', fuel: 'diesel', hp: 258, cc: 2993, from: 2010, to: 2016 },
        ],
      },
      {
        name: 'X5',
        generation: 'F15',
        from: 2013,
        to: 2018,
        platform: 'BMW-F15',
        aliases: ['x5 f15', 'х5 ф15', 'f15', 'ф15', 'x5', 'х5', 'ікс5', 'икс5'],
        vinCodes: [],
        mods: [
          { name: 'xDrive35i (306 к.с.)', engine: 'N55', fuel: 'petrol', hp: 306, cc: 2979, from: 2013, to: 2018 },
          { name: 'xDrive30d (258 к.с.)', engine: 'N57', fuel: 'diesel', hp: 258, cc: 2993, from: 2013, to: 2018 },
        ],
      },
    ],
  },
];
