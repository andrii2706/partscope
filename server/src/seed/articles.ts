/**
 * Генератор ДЕМО-артикулів.
 *
 * Номери вигадані (але у форматах, схожих на справжні: «0 986 494 123», «GDB1234»,
 * «5Q0 698 151 A», «34 11 6 858 652»), щоб показати нормалізацію, крос-номери
 * і застосовність. Усі позначені is_demo=true і замінюються даними провайдера
 * (TecDoc / дистриб'ютори) — див. README, розділ «Підключення даних».
 */
import { ATTRS, PART_VARIANTS } from '../variants/definitions.js';
import { chipLabel } from '../variants/extract.js';
import { oemNumber } from './oemNumbers.js';
import { DIESEL_ONLY, ENGINE_BOUND_TYPES, PETROL_ONLY, type CategorySeed, type PartTypeSeed } from './partTypes.js';
import type { EngineInfo, OemSpec, OemStyle } from './vehicles/types.js';

// ---------- детермінований генератор ----------

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function rng(key: string): () => number {
  let a = fnv1a(key);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fill(pattern: string, rand: () => number): string {
  return pattern.replace(/#/g, () => String(Math.floor(rand() * 10)));
}

// ---------- формати номерів ----------

const BRAND_PATTERN: Record<string, string> = {
  Ashika: '50-0#-###',
  Mando: 'MPH##',
  'Blue Print': 'ADG0####',
  CTR: 'CB####',
  '555': 'SB-####',
  'Parts-Mall': 'PBA-0##',
  NSK: '##BWD##',
  Koyo: 'DAC####',
  Aisin: 'WP#-###',
  GMB: 'GWT-##A',
  Kolbenschmidt: '40 ### 6##',
  Nüral: '87-####00-00',
  Goetze: '08-#####-00',
  NPR: '#####-###',
  Glyco: 'H####/#',
  King: 'MB####AM',
  Bosch: '0 986 4## ###',
  TRW: 'GDB####',
  ATE: '13.0460-####.2',
  Brembo: 'P 85 ###',
  Textar: '2#####01',
  Sachs: '3## ###',
  Bilstein: '22-######',
  KYB: '33####',
  Lesjöfors: '4######',
  Monroe: 'G####',
  Lemförder: '##### 01',
  'Febi Bilstein': '#####',
  Meyle: '100 ### ####',
  Moog: 'VO-LS-####',
  SKF: 'VKBA ####',
  FAG: '713 6## ###',
  SNR: 'R154.##',
  'GKN Löbro': '30####',
  LuK: '6## #### 09',
  Valeo: '8#####',
  Corteco: '80######',
  Gates: 'K01####XS',
  Contitech: 'CT ####K1',
  INA: '530 0### 10',
  Hepu: 'P###',
  Mahle: 'TI ### ##D',
  Wahler: '4###.##D',
  NGK: '9####',
  Denso: 'DCN-#####',
  Beru: 'ZS###',
  Dayco: '6PK####',
  Elring: '###.###',
  'Victor Reinz': '71-#####-00',
  Garrett: '7#####-####S',
  BorgWarner: '5303 ### ####',
  Swag: '30 ## ####',
  Pierburg: '7.#####.##.0',
  Delphi: 'HRD###',
  NTK: '#####',
  Hella: '6PU ### ###-###',
  'BM Catalysts': 'BM#####H',
  Walker: '#####',
  Bosal: '###-###',
  'Mann-Filter': 'HU ### x',
  Filtron: 'OE ###/#',
  Nissens: '6####',
  NRF: '5####',
  Cargo: '1#####',
  Varta: '5## ### ###',
  Exide: 'EA###',
  Depo: '441-11##-L',
  Blic: '5402-04-####',
  Polcar: '95####',
  Klokkerholm: '9###3##',
  'View Max': 'VMMR####',
  Pilkington: '####AGNV',
  'Saint-Gobain': 'SG####',
  XYG: 'X####',
  VDO: 'A2C########',
};

/** Уточнення формату бренду для конкретного типу деталі */
const PATTERN_OVERRIDE: Record<string, Record<string, string>> = {
  TRW: {
    'brake-disc': 'DF####',
    'brake-caliper': 'BHN###',
    'control-arm': 'JTC####',
    'ball-joint': 'JBJ###',
    'stabilizer-link': 'JTS###',
    'tie-rod-end': 'JTE####',
    'tie-rod': 'JAR####',
  },
  Bosch: {
    'spark-plug': '0 242 2## ###',
    'glow-plug': '0 250 4## ###',
    'ignition-coil': '0 221 5## ###',
    'oil-filter': 'F 026 407 ###',
    'air-filter': 'F 026 400 ###',
    'cabin-filter': '1 987 435 ###',
    'fuel-filter': 'F 026 402 ###',
    'wiper-blades': '3 397 0## ###',
    'lambda-sensor': '0 258 0## ###',
    battery: '0 092 S5# ###',
  },
  'Mann-Filter': { 'air-filter': 'C #####', 'cabin-filter': 'CUK ####', 'fuel-filter': 'WK ###/#' },
  Mahle: { 'oil-filter': 'OX ### D', 'air-filter': 'LX ####', 'cabin-filter': 'LAK ###', 'fuel-filter': 'KL ###' },
  Filtron: { 'air-filter': 'AP ###/#', 'cabin-filter': 'K ####A', 'fuel-filter': 'PP ###/#' },
  SKF: { 'timing-belt-kit': 'VKMA 01###', 'timing-chain-kit': 'VKML 81###', 'water-pump': 'VKPC 81###', 'belt-tensioner': 'VKM 31###' },
  Sachs: { 'clutch-kit': '3000 970 ###', 'dual-mass-flywheel': '2294 001 ###' },
  Hella: { headlight: '1EX ### ###-###', 'tail-light': '2SD ### ###-###' },
  Valeo: { 'wiper-blades': '57####' },
  Denso: { 'spark-plug': 'IK##TT', 'ignition-coil': '673-####' },
  NGK: { 'glow-plug': 'Y-###J' },
  Beru: { 'glow-plug': 'GN###' },
};

const BRAND_SETS: Record<string, string[]> = {
  brakes: ['Bosch', 'TRW', 'ATE', 'Brembo', 'Textar'],
  'shock-absorber': ['Sachs', 'Bilstein', 'KYB', 'Monroe'],
  'strut-mount': ['Sachs', 'Febi Bilstein', 'Meyle', 'Lemförder'],
  'strut-bearing': ['SKF', 'Febi Bilstein', 'Sachs'],
  'shock-boot-kit': ['Sachs', 'Bilstein', 'Febi Bilstein'],
  'coil-spring': ['Lesjöfors', 'Sachs', 'KYB'],
  'wheel-bearing': ['SKF', 'FAG', 'SNR', 'Febi Bilstein'],
  'wheel-hub': ['SKF', 'FAG', 'Febi Bilstein'],
  'steering-knuckle': ['Febi Bilstein', 'Meyle', 'Swag'],
  suspension: ['Lemförder', 'TRW', 'Febi Bilstein', 'Meyle', 'Moog'],
  steering: ['Lemförder', 'TRW', 'Febi Bilstein', 'Meyle', 'Moog'],
  'steering-rack': ['TRW', 'Febi Bilstein'],
  'power-steering-pump': ['TRW', 'Febi Bilstein'],
  'cv-joint-outer': ['GKN Löbro', 'SKF', 'Febi Bilstein', 'Meyle'],
  'cv-joint-inner': ['GKN Löbro', 'SKF', 'Meyle'],
  'cv-boot': ['GKN Löbro', 'SKF', 'Febi Bilstein', 'Meyle'],
  'drive-shaft': ['GKN Löbro', 'SKF', 'Meyle'],
  'clutch-kit': ['LuK', 'Sachs', 'Valeo'],
  'torque-converter': ['Sachs', 'LuK', 'Valeo'],
  'ignition-leads': ['Bosch', 'Beru', 'NGK'],
  'fuel-pump': ['Bosch', 'Pierburg', 'VDO'],
  'dual-mass-flywheel': ['LuK', 'Sachs', 'Valeo'],
  'clutch-release-bearing': ['LuK', 'Sachs', 'Valeo'],
  'gearbox-mount': ['Lemförder', 'Febi Bilstein', 'Corteco', 'Meyle'],
  'engine-mount': ['Lemförder', 'Febi Bilstein', 'Corteco', 'Meyle'],
  'timing-belt-kit': ['Gates', 'Contitech', 'INA', 'SKF'],
  'timing-chain-kit': ['Febi Bilstein', 'INA', 'SKF'],
  'water-pump': ['Gates', 'SKF', 'Hepu', 'Febi Bilstein'],
  thermostat: ['Mahle', 'Wahler', 'Febi Bilstein'],
  'spark-plug': ['NGK', 'Bosch', 'Denso'],
  'glow-plug': ['Bosch', 'NGK', 'Beru'],
  'ignition-coil': ['Bosch', 'Beru', 'Denso'],
  'serpentine-belt': ['Gates', 'Contitech', 'Dayco'],
  'belt-tensioner': ['INA', 'Gates', 'SKF'],
  'valve-cover-gasket': ['Elring', 'Victor Reinz', 'Corteco'],
  'head-gasket': ['Elring', 'Victor Reinz'],
  piston: ['Kolbenschmidt', 'Mahle', 'Nüral'],
  'piston-rings': ['Goetze', 'Mahle', 'NPR'],
  'main-bearings': ['Glyco', 'King', 'Kolbenschmidt'],
  'conrod-bearings': ['Glyco', 'King', 'Kolbenschmidt'],
  'thrust-washers': ['Glyco', 'King', 'Kolbenschmidt'],
  'crankshaft-seal': ['Elring', 'Corteco', 'Victor Reinz'],
  turbocharger: ['Garrett', 'BorgWarner'],
  'intercooler-hose': ['Febi Bilstein', 'Meyle', 'Swag'],
  'egr-valve': ['Pierburg', 'Valeo'],
  injector: ['Bosch', 'Delphi'],
  'lambda-sensor': ['Bosch', 'NTK'],
  'crank-sensor': ['Bosch', 'Febi Bilstein', 'Hella'],
  'maf-sensor': ['Bosch', 'Pierburg'],
  dpf: ['BM Catalysts', 'Walker'],
  filters: ['Mann-Filter', 'Mahle', 'Bosch', 'Filtron'],
  'cabin-filter': ['Mann-Filter', 'Mahle', 'Bosch', 'Filtron'],
  'ac-condenser': ['Nissens', 'Valeo', 'Denso'],
  'ac-compressor': ['Denso', 'Valeo'],
  radiator: ['Nissens', 'Valeo', 'NRF'],
  'radiator-hose': ['Febi Bilstein', 'Meyle'],
  'expansion-tank': ['Febi Bilstein', 'Meyle', 'Swag'],
  'cooling-fan': ['Nissens', 'Valeo'],
  alternator: ['Bosch', 'Valeo', 'Denso'],
  starter: ['Bosch', 'Valeo', 'Denso'],
  'starter-bendix': ['Bosch', 'Cargo'],
  'alternator-pulley': ['INA', 'Gates'],
  battery: ['Varta', 'Bosch', 'Exide'],
  headlight: ['Hella', 'Valeo', 'Depo'],
  'tail-light': ['Hella', 'Depo'],
  'wiper-blades': ['Bosch', 'Valeo', 'Denso'],
  'wiper-motor': ['Bosch', 'Valeo'],
  'window-regulator': ['Blic', 'Febi Bilstein'],
  mirror: ['Blic', 'View Max'],
  'mirror-glass': ['Blic', 'View Max'],
  'parking-sensor': ['Hella', 'Febi Bilstein'],
  body: ['Blic', 'Polcar', 'Klokkerholm'],
  windshield: ['Pilkington', 'Saint-Gobain', 'XYG'],
  exhaust: ['BM Catalysts', 'Walker', 'Bosal'],
};

// ---------- позиції ----------

type Position = { side: 'left' | 'right' | null; axle: 'front' | 'rear' | null };
const P = (axle: Position['axle'], side: Position['side']): Position => ({ axle, side });

function positionsFor(t: PartTypeSeed): Position[] {
  if (t.side && t.axle) {
    if (['door-handle', 'window-regulator', 'brake-caliper', 'brake-hose', 'abs-sensor'].includes(t.slug))
      return [P('front', 'left'), P('front', 'right'), P('rear', 'left'), P('rear', 'right')];
    if (['control-arm', 'ball-joint'].includes(t.slug)) return [P('front', 'left'), P('front', 'right')];
    return [P('front', 'left'), P('front', 'right'), P('rear', null)];
  }
  if (t.axle) {
    if (t.slug === 'bumper') return [P('front', null), P('rear', null)];
    return [P('front', null), P('rear', null)];
  }
  if (t.side) return [P(null, 'left'), P(null, 'right')];
  return [P(null, null)];
}

const AXLE_TXT = { front: 'передня вісь', rear: 'задня вісь' } as const;
const SIDE_TXT = { left: 'ліва', right: 'права' } as const;

// ---------- вихідні структури ----------

export interface GroupDef {
  key: string;
  oem: OemSpec;
  modIds: number[];
  /** electric — лише електромобілі (для платформи: без вихлопу) */
  fuel: 'petrol' | 'diesel' | 'mixed' | 'electric';
  /** Для двигунних груп: привід ГРМ, турбіна, окремі в/в дроти */
  engine?: EngineInfo;
}

export interface GeneratedArticle {
  key: string;
  brand: string;
  number: string;
  partTypeSlug: string;
  name: string;
  side: Position['side'];
  axle: Position['axle'];
  isOem: boolean;
  price: number;
  attrs: Record<string, string>;
}

export interface GeneratedGroup {
  articles: GeneratedArticle[];
  modIds: number[];
  /** Зміна конструкції посеред випуску: early — до точки зміни, late — після */
  change?: 'early' | 'late';
}

/**
 * Деталі, які виробники часто змінюють посеред випуску моделі
 * (нова помпа, інший ШРКШ, радіатор, важіль…). У демо для них є ранній і пізній варіант.
 */
export const CHANGE_TYPES = new Set([
  'water-pump',
  'cv-joint-outer',
  'cv-joint-inner',
  'drive-shaft',
  'radiator',
  'thermostat',
  'control-arm',
  'brake-caliper',
  'alternator',
  'starter',
  'headlight',
  'engine-mount',
  'timing-belt-kit',
  'shock-absorber',
]);

/** Номер оновленої деталі: в оригіналу — літера ревізії (як у VAG «…253 A»), в аналогів — інший номер */
function revisedNumber(a: GeneratedArticle): string {
  if (a.isOem) return /[A-Z]$/.test(a.number) ? a.number.replace(/[A-Z]$/, (c) => String.fromCharCode(c.charCodeAt(0) + 1)) : `${a.number} A`;
  const m = /(\d{2})(\D*)$/.exec(a.number);
  if (!m) return `${a.number}-1`;
  const n = String((Number(m[1]) + 37) % 100).padStart(2, '0');
  return a.number.slice(0, m.index) + n + m[2];
}

/** Для типів зі змінами — додаємо пізню версію кожної групи */
function withConstructionChanges(groups: GeneratedGroup[]): GeneratedGroup[] {
  return groups.flatMap((g) => {
    const slug = g.articles[0]?.partTypeSlug;
    if (!slug || !CHANGE_TYPES.has(slug)) return [g];
    const late: GeneratedGroup = {
      modIds: g.modIds,
      change: 'late',
      articles: g.articles.map((a) => ({ ...a, key: `${a.key}|late`, number: revisedNumber(a), price: a.price * 1.06 })),
    };
    return [{ ...g, change: 'early' as const }, late];
  });
}

/** Японські й корейські авто: на ринку більше азійських брендів-аналогів (Blue Print, Ashika, CTR, 555, Mando…) */
const ASIAN_STYLES = new Set<OemStyle>(['toyota', 'nissan', 'honda', 'mazda', 'mitsubishi', 'subaru', 'suzuki', 'hyundai', 'gmdaewoo', 'ssangyong']);
const ASIAN_SETS: Record<string, string[]> = {
  brakes: ['Ashika', 'Mando', 'Blue Print'],
  'shock-absorber': ['KYB', 'Mando'],
  suspension: ['CTR', '555', 'Blue Print'],
  steering: ['CTR', '555'],
  filters: ['Blue Print', 'Parts-Mall', 'Ashika'],
  'cabin-filter': ['Blue Print', 'Parts-Mall'],
  'wheel-bearing': ['NSK', 'Koyo'],
  'timing-belt-kit': ['Aisin', 'Gates'],
  'timing-chain-kit': ['Aisin', 'Febi Bilstein'],
  'water-pump': ['Aisin', 'GMB'],
  'spark-plug': ['NGK', 'Denso'],
  'ignition-coil': ['Denso', 'Blue Print'],
};

function brandsFor(t: PartTypeSeed, category: CategorySeed, style?: OemStyle): string[] {
  const base = BRAND_SETS[t.slug] ?? BRAND_SETS[category.slug] ?? ['Febi Bilstein', 'Meyle'];
  if (!style || !ASIAN_STYLES.has(style)) return base;
  const asian = ASIAN_SETS[t.slug] ?? ASIAN_SETS[category.slug];
  return asian ? [...new Set([...asian, ...base])] : base;
}

function patternFor(brand: string, slug: string): string {
  return PATTERN_OVERRIDE[brand]?.[slug] ?? BRAND_PATTERN[brand] ?? '#######';
}

const BRAND_PRICE_FACTOR: Record<string, number> = {
  Brembo: 0.95,
  Bilstein: 1.05,
  'GKN Löbro': 0.9,
  Garrett: 0.85,
  LuK: 0.9,
  Depo: 0.45,
  Polcar: 0.4,
  Klokkerholm: 0.42,
  Blic: 0.45,
  'View Max': 0.4,
  XYG: 0.5,
  Hepu: 0.55,
  Cargo: 0.55,
  Exide: 0.8,
};

// ---------- варіанти (ремонтні розміри, шліци, ABS…) ----------

/** Типи, для яких на один мотор/платформу є кілька варіантів — кожен окремим набором артикулів */
const SPLITS: Record<string, (rand: () => number, groupKey: string) => Array<Record<string, string>>> = {
  piston: () => ['std', '0.25', '0.50'].map((v) => ({ repairSize: v })),
  'piston-rings': () => ['std', '0.25', '0.50'].map((v) => ({ repairSize: v })),
  'main-bearings': () => ['std', '0.25', '0.50', '0.75'].map((v) => ({ repairSize: v })),
  'conrod-bearings': () => ['std', '0.25', '0.50', '0.75'].map((v) => ({ repairSize: v })),
  'thrust-washers': () => ['std', '0.25'].map((v) => ({ repairSize: v })),
  'cv-joint-outer': (r) => {
    const sets = [
      { splinesOuter: '27', splinesInner: '36', absTeeth: '48' },
      { splinesOuter: '30', splinesInner: '36', absTeeth: '48' },
      { splinesOuter: '27', splinesInner: '33', absTeeth: '0' },
      { splinesOuter: '33', splinesInner: '30', absTeeth: '45' },
    ];
    const i = Math.floor(r() * sets.length);
    return [sets[i]!, sets[(i + 1) % sets.length]!];
  },
  'drive-shaft': (r) =>
    r() < 0.5
      ? [
          { absTeeth: '48', splinesOuter: '27' },
          { absTeeth: '0', splinesOuter: '27' },
        ]
      : [
          { absTeeth: '48', splinesOuter: '30' },
          { absTeeth: '48', splinesOuter: '27' },
        ],
  'clutch-kit': () => [
    { flywheel: 'dmf', clutchDiameter: '228' },
    { flywheel: 'smf', clutchDiameter: '240' },
  ],
  'head-gasket': () => ['1', '2', '3'].map((v) => ({ gasketNotches: v })),
  // параметри, про які асистент питає завжди, — в демо є обидва варіанти
  'crankshaft-seal': () => [
    { location: 'front', sealSize: '35x48x10' },
    { location: 'rear', sealSize: '85x105x8' },
  ],
  'wiper-motor': () => [{ location: 'front' }, { location: 'rear' }],
  'parking-sensor': () => [{ location: 'front' }, { location: 'rear' }],
  muffler: () => [{ mufflerPart: 'middle' }, { mufflerPart: 'rear' }],
  'radiator-hose': () => [{ hosePosition: 'upper' }, { hosePosition: 'lower' }],
  'lambda-sensor': () => [{ lambdaPosition: 'before' }, { lambdaPosition: 'after' }],
  'intercooler-hose': () => [{ hoseRoute: 'hot' }, { hoseRoute: 'cold' }],
  'cv-boot': () => [
    { cvBootPos: 'outer', bootSize: '22x76x95' },
    { cvBootPos: 'inner', bootSize: '26x80x118' },
  ],
  'cv-joint-inner': (r) =>
    r() < 0.5
      ? [
          { innerJointType: 'tripod', splinesInner: '22' },
          { innerJointType: 'tripod', splinesInner: '25' },
        ]
      : [
          { innerJointType: 'ball', splinesInner: '30' },
          { innerJointType: 'tripod', splinesInner: '22' },
        ],
  'serpentine-belt': () => [
    { withAC: 'yes', beltRibs: '6', beltLength: '1153' },
    { withAC: 'no', beltRibs: '6', beltLength: '1050' },
  ],
};

/** Пари для гальм, щоб колодки й диски однієї групи мали узгоджені діаметри */
const DISC_SETS = [
  ['280', '312'],
  ['288', '312'],
  ['256', '288'],
  ['300', '330'],
];

const DEMO_TEXT: Record<string, string[]> = {
  sealSize: ['35x48x10', '42x56x7', '85x105x8'],
  bootSize: ['22x76x95', '24x88x105', '26x80x118'],
  bearingSize: ['42x80x45', '45x84x39', '49x84x48'],
  thread: ['M12x1.5', 'M14x1.5', 'M16x1.5'],
  gearboxCode: ['09G', 'DQ250', '8HP45'],
  turboCode: ['GTB1749V', 'BV39', 'K03'],
};

function demoValue(key: string, slug: string, rand: () => number): string | null {
  const attr = ATTRS.get(key);
  if (!attr) return null;
  const pick = <T>(xs: T[]): T => xs[Math.floor(rand() * xs.length)]!;
  if (attr.kind === 'enum') {
    const opts = (attr.options ?? []).filter((o) => !o.anyExcept);
    return opts.length ? pick(opts).value : null;
  }
  if (attr.kind === 'text') return DEMO_TEXT[key] ? pick(DEMO_TEXT[key]) : null;
  const tv = PART_VARIANTS[slug]?.find((t) => t.attr === key);
  const common = tv?.common ?? attr.common;
  if (common?.length) return pick(common);
  const [min, max] = tv?.range ?? attr.range ?? [1, 100];
  const step = max - min > 200 ? 10 : max - min > 40 ? 5 : 1;
  const v = min + Math.round((rand() * (max - min) * 0.6 + (max - min) * 0.2) / step) * step;
  return attr.decimal ? String(Math.round(v * 10) / 10) : String(Math.round(v));
}

/** Набори параметрів для групи: один (звичайно) або кілька (ремонтні розміри, ШРКШ, гальма) */
function variantSets(t: PartTypeSeed, groupKey: string, axle: 'front' | 'rear' | null): Array<Record<string, string>> {
  const list = PART_VARIANTS[t.slug] ?? [];
  if (list.length === 0) return [{}];
  const rand = rng(`variants|${t.slug}|${groupKey}|${axle ?? '-'}`);
  let sets: Array<Record<string, string>> = SPLITS[t.slug]?.(rand, groupKey) ?? [{}];
  if (['brake-disc', 'brake-pads', 'brake-caliper'].includes(t.slug)) {
    const discs = DISC_SETS[Math.floor(rng(`disc|${groupKey}`)() * DISC_SETS.length)]!;
    // спереду два пакети гальм (залежно від двигуна), ззаду — один, менший
    sets = axle === 'rear' ? [{ discDiameter: String(Number(discs[0]) - 20) }] : discs.map((d) => ({ discDiameter: d }));
  }
  return sets.map((base) => {
    const out: Record<string, string> = { ...base };
    for (const tv of list) {
      if (out[tv.attr] !== undefined) continue;
      const v = demoValue(tv.attr, t.slug, rand);
      if (v !== null) out[tv.attr] = v;
    }
    return out;
  });
}

function variantSuffix(base: Record<string, string>, sets: number): string {
  if (sets < 2) return '';
  const parts = Object.entries(base).map(([k, v]) => {
    const a = ATTRS.get(k);
    return a ? chipLabel(a, v) : null;
  });
  return parts.filter(Boolean).join(', ');
}

export function generateArticles(categories: CategorySeed[], platformGroups: GroupDef[], engineGroups: GroupDef[]): GeneratedGroup[] {
  const out: GeneratedGroup[] = [];
  for (const category of categories) {
    for (const t of category.types) {
      const engineBound = category.engineBound || ENGINE_BOUND_TYPES.has(t.slug);
      let groups = engineBound ? engineGroups : platformGroups;
      if (PETROL_ONLY.has(t.slug)) groups = groups.filter((g) => g.fuel === 'petrol');
      if (DIESEL_ONLY.has(t.slug)) groups = groups.filter((g) => g.fuel === 'diesel');
      if (t.slug === 'timing-belt-kit') groups = groups.filter((g) => g.engine?.timing === 'belt');
      if (t.slug === 'timing-chain-kit') groups = groups.filter((g) => g.engine?.timing === 'chain');
      if (t.slug === 'turbocharger' || t.slug === 'intercooler-hose') groups = groups.filter((g) => !g.engine || g.engine.turbo);
      // Окремі високовольтні дроти лишились лише на старих моторах з однією котушкою
      if (t.slug === 'ignition-leads') groups = groups.filter((g) => g.engine?.leads);
      // Електромобілі: без вихлопної системи
      if (category.slug === 'exhaust') groups = groups.filter((g) => g.fuel !== 'electric');

      for (const g of groups) {
        for (const pos of positionsFor(t)) {
          const sets = variantSets(t, g.key, pos.axle);
          const splitKeys = Object.keys(
            SPLITS[t.slug]?.(rng('k'), g.key)[0] ?? (['brake-disc', 'brake-pads', 'brake-caliper'].includes(t.slug) ? { discDiameter: '' } : {}),
          );
          sets.forEach((attrs, vi) => {
            const key = `${t.slug}|${g.key}|${pos.axle ?? '-'}|${pos.side ?? '-'}${vi ? `|v${vi}` : ''}`;
            const rand = rng(key);
            const splitPart = Object.fromEntries(splitKeys.filter((k) => attrs[k] !== undefined).map((k) => [k, attrs[k]!]));
            const variantText = variantSuffix(splitPart, sets.length);
            const qualifiers = [pos.axle ? AXLE_TXT[pos.axle] : null, pos.side ? SIDE_TXT[pos.side] : null, variantText || null].filter(Boolean);
            const name = qualifiers.length ? `${t.name}, ${qualifiers.join(', ')}` : t.name;

            const articles: GeneratedArticle[] = [
              {
                key: `${key}|OEM`,
                brand: g.oem.brand,
                number: oemNumber(g.oem, g.key, t.slug, category.slug, rand),
                partTypeSlug: t.slug,
                name,
                side: pos.side,
                axle: pos.axle,
                isOem: true,
                price: t.price * (1.45 + rand() * 0.3) * (g.oem.priceScale ?? 1),
                attrs,
              },
            ];

            // 2–3 aftermarket-бренди, ротація від групи
            const brands = brandsFor(t, category, g.oem.style);
            const start = Math.floor(rand() * brands.length);
            const count = Math.min(brands.length, 2 + Math.floor(rand() * 2));
            for (let i = 0; i < count; i++) {
              const brand = brands[(start + i) % brands.length]!;
              articles.push({
                key: `${key}|${brand}`,
                brand,
                number: fill(patternFor(brand, t.slug), rand),
                partTypeSlug: t.slug,
                name,
                side: pos.side,
                axle: pos.axle,
                isOem: false,
                price: t.price * (BRAND_PRICE_FACTOR[brand] ?? 0.6 + rand() * 0.4) * (g.oem.priceScale ?? 1),
                attrs,
              });
            }
            out.push({ articles, modIds: g.modIds });
          });
        }
      }
    }
  }
  return withConstructionChanges(out);
}

/**
 * Місяць зміни конструкції для модифікації: приблизно посередині випуску
 * (рестайлінг / оновлення), детерміновано. null — випуск надто короткий.
 */
export function changeMonth(modId: number, slug: string, yearFrom: number, yearTo: number | null): number | null {
  const to = yearTo ?? 2024;
  if (to - yearFrom < 3) return null;
  const r = rng(`change|${slug}|${modId}`);
  const year = yearFrom + 2 + Math.floor(r() * (to - yearFrom - 2));
  const month = 1 + Math.floor(r() * 12);
  return year * 100 + month;
}

/** Демо-постачальники каталогу платформи (ціни згенеровані) */
export const SUPPLIERS = [
  { name: 'Склад Львів', delivery: 0, city: 'Львів', description: 'Демо-постачальник: власний склад, видача в день замовлення' },
  { name: 'Склад Київ', delivery: 1, city: 'Київ', description: 'Демо-постачальник: доставка Новою поштою наступного дня' },
  { name: 'Під замовлення (ЄС)', delivery: 5, city: 'Польща', description: 'Демо-постачальник: привезення з ЄС за 5 днів' },
];
