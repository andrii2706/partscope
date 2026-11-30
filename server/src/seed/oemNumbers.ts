/**
 * Демо-номери оригіналів у форматі кожного виробника: «5Q0 698 151», «04465-33450», «58101-2SA30»,
 * «A 204 420 12 20», «T11-3501080»… Номери вигадані, але виглядають так, як у справжніх каталогах:
 * пошук і нормалізація номерів перевіряються на правдоподібних даних.
 */
import type { OemSpec } from './vehicles/types.js';

const pick = <T>(xs: readonly T[], rand: () => number): T => xs[Math.floor(rand() * xs.length)]!;
const digits = (n: number, rand: () => number) => Array.from({ length: n }, () => String(Math.floor(rand() * 10))).join('');
const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
const letters = (n: number, rand: () => number) => Array.from({ length: n }, () => pick(LETTERS.split(''), rand)).join('');

/** Код групи за типом деталі, з запасним кодом за розділом каталогу */
type MainMap = Record<string, string>;
const mainOf = (map: MainMap, slug: string, category: string, fallback: string) => map[slug] ?? map[category] ?? fallback;

/** Детермінований «хеш» ключа групи → кілька символів (префікси кузова/двигуна) */
function keyCode(key: string, alphabet: string, n: number): string {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  let out = '';
  for (let i = 0; i < n; i++) {
    out += alphabet[(h >>> 0) % alphabet.length];
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  }
  return out;
}

// ---------- VAG / BMW ----------

const VAG_MAIN: MainMap = {
  brakes: '698',
  'brake-disc': '615',
  'brake-caliper': '615',
  suspension: '413',
  'control-arm': '407',
  'control-arm-bushing': '407',
  'ball-joint': '407',
  'wheel-bearing': '498',
  'wheel-hub': '407',
  'steering-knuckle': '407',
  'stabilizer-link': '411',
  'stabilizer-bushing': '411',
  steering: '423',
  transmission: '407',
  'clutch-kit': '141',
  'torque-converter': '323',
  'fuel-pump': '919',
  'ignition-leads': '998',
  'dual-mass-flywheel': '105',
  'clutch-release-bearing': '141',
  'gearbox-mount': '199',
  'engine-mount': '199',
  engine: '109',
  'water-pump': '121',
  thermostat: '121',
  'spark-plug': '905',
  'glow-plug': '963',
  'ignition-coil': '905',
  'serpentine-belt': '260',
  'belt-tensioner': '260',
  turbocharger: '145',
  'intercooler-hose': '145',
  'oil-filter': '115',
  'air-filter': '129',
  'fuel-filter': '127',
  cabin: '819',
  'ac-compressor': '820',
  cooling: '121',
  electrics: '915',
  headlight: '941',
  'tail-light': '945',
  'wiper-blades': '955',
  'wiper-motor': '955',
  'window-regulator': '837',
  mirror: '857',
  'mirror-glass': '857',
  'parking-sensor': '919',
  body: '807',
  exhaust: '253',
};

/** Префікс VAG за платформою/двигуном */
const VAG_PREFIX: Record<string, string> = {
  PQ25: '6R0',
  PQ35: '1K0',
  PQ46: '3C0',
  NMS: '561',
  MQB: '5Q0',
  MLB: '8K0',
  'MLB-EVO': '8W0',
  'VAG-C6': '4F0',
  'VAG-PL71': '7L0',
  'VAG-PL72': '7P0',
  'VW-T5': '7H0',
  MEB: '1EA',
  'EA888-G2': '06J',
  'EA888-G3': '06L',
  EA189: '03L',
  EA288: '04L',
  EA211: '04E',
  EA111: '03C',
  EA113: '06F',
  EA188: '038',
  EA855: '07K',
  EA390: '03H',
  EA896: '059',
  EA897: '059',
  EA839: '06M',
};

const BMW_MAIN: MainMap = {
  brakes: '34',
  suspension: '31',
  steering: '32',
  transmission: '33',
  'clutch-kit': '21',
  'dual-mass-flywheel': '21',
  'clutch-release-bearing': '21',
  'gearbox-mount': '22',
  'engine-mount': '22',
  engine: '11',
  'spark-plug': '12',
  'glow-plug': '12',
  'ignition-coil': '12',
  'fuel-filter': '13',
  'air-filter': '13',
  'oil-filter': '11',
  cabin: '64',
  cooling: '17',
  electrics: '61',
  headlight: '63',
  'tail-light': '63',
  body: '51',
  exhaust: '18',
};

// ---------- Японія / Корея: 5-значні функціональні коди ----------

const TOYOTA_MAIN: MainMap = {
  brakes: '04465',
  'brake-disc': '43512',
  'brake-caliper': '47750',
  suspension: '48510',
  'control-arm': '48068',
  'stabilizer-link': '48820',
  'wheel-bearing': '90369',
  steering: '45046',
  transmission: '43470',
  'clutch-kit': '31250',
  engine: '13568',
  filters: '90915',
  'air-filter': '17801',
  'cabin-filter': '87139',
  'fuel-filter': '23390',
  'spark-plug': '90919',
  'ignition-coil': '90919',
  'water-pump': '16100',
  thermostat: '90916',
  cooling: '16400',
  electrics: '27060',
  starter: '28100',
  headlight: '81110',
  'tail-light': '81550',
  mirror: '87940',
  body: '52119',
  exhaust: '17410',
  cabin: '88310',
};

/** Renault–Nissan: спільні функціональні коди («40206» диск, «15208» масляний фільтр) */
const ALLIANCE_MAIN: MainMap = {
  brakes: 'D1060',
  'brake-disc': '40206',
  'brake-caliper': '41001',
  suspension: 'E4302',
  'control-arm': '54501',
  'stabilizer-link': '54618',
  'wheel-bearing': '40210',
  steering: 'D8520',
  transmission: '39100',
  'clutch-kit': '30100',
  engine: '13028',
  filters: '15208',
  'air-filter': '16546',
  'cabin-filter': '27277',
  'fuel-filter': '16400',
  'spark-plug': '22401',
  'ignition-coil': '22448',
  'glow-plug': '11065',
  'water-pump': '21010',
  thermostat: '21200',
  cooling: '21410',
  electrics: '23100',
  starter: '23300',
  headlight: '26010',
  'tail-light': '26555',
  mirror: '96301',
  body: '62022',
  exhaust: '20100',
  cabin: '92600',
};

const HONDA_MAIN: MainMap = {
  brakes: '45022',
  'brake-disc': '45251',
  'brake-caliper': '45018',
  suspension: '51621',
  'control-arm': '51350',
  'stabilizer-link': '51320',
  'wheel-bearing': '44300',
  steering: '53540',
  transmission: '44306',
  'clutch-kit': '22200',
  engine: '14400',
  filters: '15400',
  'air-filter': '17220',
  'cabin-filter': '80292',
  'fuel-filter': '16010',
  'spark-plug': '12290',
  'ignition-coil': '30520',
  'water-pump': '19200',
  thermostat: '19301',
  cooling: '19010',
  electrics: '31100',
  starter: '31200',
  headlight: '33100',
  'tail-light': '33500',
  mirror: '76200',
  body: '71101',
  exhaust: '18307',
  cabin: '38810',
};

/** Mazda: середня група номера «GHY0-33-28Z» */
const MAZDA_MAIN: MainMap = {
  brakes: '33',
  suspension: '34',
  steering: '32',
  transmission: '25',
  'clutch-kit': '16',
  engine: '12',
  filters: '14',
  'air-filter': '13',
  'cabin-filter': '61',
  'fuel-filter': '13',
  'spark-plug': '18',
  'ignition-coil': '18',
  'water-pump': '15',
  thermostat: '15',
  cooling: '15',
  electrics: '18',
  headlight: '51',
  'tail-light': '51',
  mirror: '69',
  body: '50',
  exhaust: '40',
  cabin: '61',
};

const MITSUBISHI_MAIN: MainMap = {
  brakes: '4605',
  'brake-disc': '4615',
  suspension: '4060',
  'control-arm': '4013',
  'stabilizer-link': '4056',
  'wheel-bearing': '3780',
  steering: '4422',
  transmission: '3815',
  'clutch-kit': '2300',
  engine: '1145',
  filters: '1230',
  'air-filter': '1500',
  'cabin-filter': '7803',
  'fuel-filter': '1770',
  'spark-plug': '1822',
  'ignition-coil': '1832',
  'water-pump': '1300',
  thermostat: '1305',
  cooling: '1350',
  electrics: '1800',
  starter: '1810',
  headlight: '8301',
  'tail-light': '8330',
  mirror: '7632',
  body: '6400',
  exhaust: '1570',
  cabin: '7813',
};

const SUBARU_MAIN: MainMap = {
  brakes: '26296',
  'brake-disc': '26300',
  suspension: '20310',
  'control-arm': '20202',
  'stabilizer-link': '20420',
  'wheel-bearing': '28016',
  steering: '34160',
  transmission: '28321',
  'clutch-kit': '30100',
  engine: '13028',
  filters: '15208',
  'air-filter': '16546',
  'cabin-filter': '72880',
  'fuel-filter': '42072',
  'spark-plug': '22401',
  'ignition-coil': '22433',
  'water-pump': '21110',
  thermostat: '21210',
  cooling: '45111',
  electrics: '23700',
  starter: '23300',
  headlight: '84001',
  'tail-light': '84201',
  mirror: '91036',
  body: '57707',
  exhaust: '44300',
  cabin: '73111',
};

const SUZUKI_MAIN: MainMap = {
  brakes: '55810',
  'brake-disc': '55311',
  suspension: '41601',
  'control-arm': '45201',
  'stabilizer-link': '42420',
  'wheel-bearing': '09262',
  steering: '48810',
  transmission: '44101',
  'clutch-kit': '22400',
  engine: '12761',
  filters: '16510',
  'air-filter': '13780',
  'cabin-filter': '95860',
  'fuel-filter': '15410',
  'spark-plug': '09482',
  'ignition-coil': '33400',
  'water-pump': '17400',
  thermostat: '17670',
  cooling: '17700',
  electrics: '31400',
  starter: '31100',
  headlight: '35120',
  'tail-light': '35650',
  mirror: '84702',
  body: '71711',
  exhaust: '14300',
  cabin: '95200',
};

const HYUNDAI_MAIN: MainMap = {
  brakes: '58101',
  'brake-disc': '51712',
  'brake-caliper': '58130',
  suspension: '54651',
  'control-arm': '54500',
  'stabilizer-link': '54830',
  'wheel-bearing': '51720',
  steering: '56820',
  transmission: '49500',
  'clutch-kit': '41300',
  engine: '24321',
  filters: '26300',
  'air-filter': '28113',
  'cabin-filter': '97133',
  'fuel-filter': '31922',
  'spark-plug': '18855',
  'ignition-coil': '27301',
  'water-pump': '25100',
  thermostat: '25500',
  cooling: '25310',
  electrics: '37300',
  starter: '36100',
  headlight: '92101',
  'tail-light': '92401',
  mirror: '87610',
  body: '86511',
  exhaust: '28610',
  cabin: '97701',
};

// ---------- Mercedes, Ford, PSA та ін. ----------

const MB_MAIN: MainMap = {
  brakes: '420',
  'brake-disc': '421',
  suspension: '323',
  'control-arm': '330',
  'stabilizer-link': '320',
  'wheel-bearing': '981',
  steering: '460',
  transmission: '360',
  'clutch-kit': '250',
  engine: '050',
  filters: '180',
  'air-filter': '094',
  'cabin-filter': '830',
  'fuel-filter': '090',
  'spark-plug': '159',
  'glow-plug': '159',
  'ignition-coil': '150',
  'water-pump': '200',
  thermostat: '200',
  cooling: '500',
  electrics: '154',
  starter: '151',
  headlight: '820',
  'tail-light': '820',
  mirror: '810',
  body: '880',
  exhaust: '490',
  cabin: '830',
};

const FORD_MAIN: MainMap = {
  brakes: '2001',
  'brake-disc': '1125',
  'brake-caliper': '2B120',
  suspension: '18124',
  'control-arm': '3078',
  'stabilizer-link': '3B438',
  'wheel-bearing': '1215',
  steering: '3A130',
  transmission: '3B436',
  'clutch-kit': '7L596',
  engine: '6K254',
  filters: '6714',
  'air-filter': '9601',
  'cabin-filter': '18D543',
  'fuel-filter': '9155',
  'spark-plug': '12405',
  'ignition-coil': '12A366',
  'water-pump': '8501',
  thermostat: '8575',
  cooling: '8005',
  electrics: '10300',
  starter: '11000',
  headlight: '13008',
  'tail-light': '13404',
  mirror: '17682',
  body: '17757',
  exhaust: '5230',
  cabin: '19703',
};

/** Китайські марки, ЗАЗ і ВАЗ: коди груп QC/T (3501 — передні гальма, 1012 — масляний фільтр…) */
const GOST_MAIN: MainMap = {
  brakes: '3501',
  'brake-disc': '3501',
  suspension: '2905',
  'control-arm': '2909',
  'stabilizer-link': '2906',
  'wheel-bearing': '3001',
  steering: '3003',
  'steering-rack': '3401',
  transmission: '2203',
  'clutch-kit': '1601',
  engine: '1007',
  filters: '1012',
  'air-filter': '1109',
  'cabin-filter': '8107',
  'fuel-filter': '1117',
  'spark-plug': '3707',
  'ignition-coil': '3705',
  'ignition-leads': '3707',
  'water-pump': '1307',
  thermostat: '1306',
  cooling: '1301',
  electrics: '3701',
  starter: '3708',
  headlight: '3711',
  'tail-light': '3716',
  mirror: '8202',
  body: '8401',
  exhaust: '1201',
  cabin: '8104',
};

/** Номер оригіналу для групи (платформа чи двигун) і типу деталі */
export function oemNumber(oem: OemSpec, groupKey: string, slug: string, category: string, rand: () => number): string {
  switch (oem.style) {
    case 'vag': {
      const prefix = VAG_PREFIX[groupKey] ?? '5Q0';
      const suffix = rand() < 0.5 ? '' : ` ${'ABCDEFGHJ'[Math.floor(rand() * 9)]}`;
      return `${prefix} ${mainOf(VAG_MAIN, slug, category, '999')} ${digits(3, rand)}${suffix}`;
    }
    case 'bmw':
      return `${mainOf(BMW_MAIN, slug, category, '51')} ${digits(2, rand)} ${digits(1, rand)} ${digits(3, rand)} ${digits(3, rand)}`;
    case 'mercedes': {
      const series = /(\d{3})(?!.*\d)/.exec(groupKey)?.[1] ?? keyCode(groupKey, '0123456789', 3);
      return `A ${series} ${mainOf(MB_MAIN, slug, category, '880')} ${digits(2, rand)} ${digits(2, rand)}`;
    }
    case 'porsche': {
      const series = /POR-(\w+)/.exec(groupKey)?.[1] ?? '958';
      return `${series}.${digits(3, rand)}.${digits(3, rand)}.${digits(2, rand)}`;
    }
    case 'opel':
      return `${pick(['13', '95', '55'], rand)} ${digits(3, rand)} ${digits(3, rand)}`;
    case 'gmdaewoo':
      return `96${digits(6, rand)}`;
    case 'gm':
      return `${pick(['84', '23', '13', '12'], rand)}${digits(6, rand)}`;
    case 'volvo':
      return `3${digits(7, rand)}`;
    case 'jlr':
      return oem.brand === 'Jaguar' ? `${pick(['T2H', 'C2D', 'T4A'], rand)}${digits(5, rand)}` : `LR0${digits(5, rand)}`;
    case 'fiat':
      return `${pick(['5', '7', '4', '6'], rand)}${digits(7, rand)}`;
    case 'alliance': {
      const main = mainOf(ALLIANCE_MAIN, slug, category, '62022').replace(/^D/, '4').replace(/^E/, '5');
      return rand() < 0.3 ? `77${digits(8, rand)}` : `${main}${digits(4, rand)}R`;
    }
    case 'nissan':
      return `${mainOf(ALLIANCE_MAIN, slug, category, '62022')}-${keyCode(groupKey, LETTERS, 2)}${digits(2, rand)}${pick(['A', 'B', 'C'], rand)}`;
    case 'psa':
      return rand() < 0.3 ? `${digits(4, rand)}.${letters(1, rand)}${digits(1, rand)}` : `16 ${digits(3, rand)} ${digits(3, rand)} 80`;
    case 'toyota':
      return `${mainOf(TOYOTA_MAIN, slug, category, '52119')}-${digits(5, rand)}`;
    case 'honda':
      return `${mainOf(HONDA_MAIN, slug, category, '71101')}-${keyCode(groupKey, LETTERS, 3)}-${letters(1, rand)}${digits(2, rand)}`;
    case 'mazda':
      return `${keyCode(groupKey, 'BCDGKLPSZ0123456789', 4)}-${mainOf(MAZDA_MAIN, slug, category, '50')}-${digits(3, rand)}${rand() < 0.4 ? letters(1, rand) : ''}`;
    case 'mitsubishi':
      return rand() < 0.3 ? `MN${digits(6, rand)}` : `${mainOf(MITSUBISHI_MAIN, slug, category, '6400')}A${digits(3, rand)}`;
    case 'subaru':
      return `${mainOf(SUBARU_MAIN, slug, category, '57707')}${keyCode(groupKey, LETTERS, 2)}${digits(3, rand)}`;
    case 'suzuki':
      return `${mainOf(SUZUKI_MAIN, slug, category, '71711')}-${digits(2, rand)}${keyCode(groupKey, LETTERS, 1)}${digits(2, rand)}`;
    case 'hyundai':
      return `${mainOf(HYUNDAI_MAIN, slug, category, '86511')}-${digits(1, rand)}${keyCode(groupKey, LETTERS, 2)}${digits(2, rand)}`;
    case 'ssangyong':
      return `${pick(['4', '6'], rand)}${digits(9, rand)}`;
    case 'ford': {
      const prefix = `${keyCode(groupKey, 'ABCDEG', 1)}${keyCode(`${groupKey}|y`, 'MSTV', 1)}${digits(1, rand)}${pick(['1', 'Z', 'N', 'Q'], rand)}`;
      return `${prefix}-${mainOf(FORD_MAIN, slug, category, '17757')}-${letters(2, rand)}`;
    }
    case 'mopar':
      return `68${digits(6, rand)}${pick(['AA', 'AB', 'AC', 'AD'], rand)}`;
    case 'tesla':
      return `1${digits(6, rand)}-00-${pick(['A', 'B', 'C', 'D', 'E'], rand)}`;
    case 'gost':
      return `${oem.prefix ?? keyCode(groupKey, 'ABCDEFHJKST', 1) + digits(2, rand)}-${mainOf(GOST_MAIN, slug, category, '8401')}${digits(3, rand)}`;
    case 'numeric':
      return `${oem.prefix ?? '10'}${digits(8, rand)}`;
  }
}
