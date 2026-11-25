/**
 * Генератор ДЕМО-артикулів.
 *
 * Номери вигадані (але у форматах, схожих на справжні: «0 986 494 123», «GDB1234»,
 * «5Q0 698 151 A», «34 11 6 858 652»), щоб показати нормалізацію, крос-номери
 * і застосовність. Усі позначені is_demo=true і замінюються даними провайдера
 * (TecDoc / дистриб'ютори) — див. README, розділ «Підключення даних».
 */
import { DIESEL_ONLY, ENGINE_BOUND_TYPES, PETROL_ONLY, type CategorySeed, type PartTypeSeed } from './partTypes.js';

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

/** Головна група VAG (3 цифри посередині OEM-номера) */
const VAG_MAIN: Record<string, string> = {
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
  PQ35: '1K0',
  MQB: '5Q0',
  MLB: '8K0',
  'MLB-EVO': '8W0',
  'EA888-G2': '06J',
  'EA888-G3': '06L',
  EA189: '03L',
  EA288: '04L',
  EA211: '04E',
  EA111: '03C',
  EA897: '059',
};

/** Головна група BMW (перші 2 цифри) */
const BMW_MAIN: Record<string, string> = {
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

const BRAND_PATTERN: Record<string, string> = {
  Bosch: '0 986 4## ###',
  TRW: 'GDB####',
  ATE: '13.0460-####.2',
  Brembo: 'P 85 ###',
  Textar: '2#####01',
  Sachs: '3## ###',
  Bilstein: '22-######',
  KYB: '33####',
  'Lesjöfors': '4######',
  Monroe: 'G####',
  'Lemförder': '##### 01',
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

/** Ремінь чи ланцюг ГРМ — за двигуном */
const BELT_ENGINES = new Set(['EA211', 'EA189', 'EA288', 'EA111']);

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
  style: 'vag' | 'bmw';
  modIds: number[];
  fuel: 'petrol' | 'diesel' | 'mixed';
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
}

export interface GeneratedGroup {
  articles: GeneratedArticle[];
  modIds: number[];
}

function brandsFor(t: PartTypeSeed, category: CategorySeed): string[] {
  return BRAND_SETS[t.slug] ?? BRAND_SETS[category.slug] ?? ['Febi Bilstein', 'Meyle'];
}

function patternFor(brand: string, slug: string): string {
  return PATTERN_OVERRIDE[brand]?.[slug] ?? BRAND_PATTERN[brand] ?? '#######';
}

function oemNumber(style: 'vag' | 'bmw', groupKey: string, t: PartTypeSeed, category: CategorySeed, rand: () => number): string {
  if (style === 'vag') {
    const prefix = VAG_PREFIX[groupKey] ?? '5Q0';
    const main = VAG_MAIN[t.slug] ?? VAG_MAIN[category.slug] ?? '999';
    const suffix = rand() < 0.5 ? '' : ` ${'ABCDEFGHJ'[Math.floor(rand() * 9)]}`;
    return `${prefix} ${main} ${fill('###', rand)}${suffix}`;
  }
  const main = BMW_MAIN[t.slug] ?? BMW_MAIN[category.slug] ?? '51';
  return `${main} ${fill('## # ### ###', rand)}`;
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

export function generateArticles(
  categories: CategorySeed[],
  platformGroups: GroupDef[],
  engineGroups: GroupDef[],
): GeneratedGroup[] {
  const out: GeneratedGroup[] = [];
  for (const category of categories) {
    for (const t of category.types) {
      const engineBound = category.engineBound || ENGINE_BOUND_TYPES.has(t.slug);
      let groups = engineBound ? engineGroups : platformGroups;
      if (PETROL_ONLY.has(t.slug)) groups = groups.filter((g) => g.fuel === 'petrol');
      if (DIESEL_ONLY.has(t.slug)) groups = groups.filter((g) => g.fuel === 'diesel');
      if (t.slug === 'timing-belt-kit') groups = groups.filter((g) => BELT_ENGINES.has(g.key));
      if (t.slug === 'timing-chain-kit') groups = groups.filter((g) => !BELT_ENGINES.has(g.key));
      if (t.slug === 'turbocharger') groups = groups.filter((g) => g.key !== 'EA111');
      // Окремі високовольтні дроти лишились лише на старих моторах з однією котушкою
      if (t.slug === 'ignition-leads') groups = groups.filter((g) => g.key === 'EA111');

      for (const g of groups) {
        for (const pos of positionsFor(t)) {
          const key = `${t.slug}|${g.key}|${pos.axle ?? '-'}|${pos.side ?? '-'}`;
          const rand = rng(key);
          const qualifiers = [pos.axle ? AXLE_TXT[pos.axle] : null, pos.side ? SIDE_TXT[pos.side] : null].filter(Boolean);
          const name = qualifiers.length ? `${t.name}, ${qualifiers.join(', ')}` : t.name;

          const articles: GeneratedArticle[] = [
            {
              key: `${key}|OEM`,
              brand: g.style === 'vag' ? 'VAG' : 'BMW',
              number: oemNumber(g.style, g.key, t, category, rand),
              partTypeSlug: t.slug,
              name,
              side: pos.side,
              axle: pos.axle,
              isOem: true,
              price: t.price * (1.45 + rand() * 0.3),
            },
          ];

          // 2–3 aftermarket-бренди, ротація від групи
          const brands = brandsFor(t, category);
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
              price: t.price * (BRAND_PRICE_FACTOR[brand] ?? 0.6 + rand() * 0.4),
            });
          }
          out.push({ articles, modIds: g.modIds });
        }
      }
    }
  }
  return out;
}

/** Демо-постачальники каталогу платформи (ціни згенеровані) */
export const SUPPLIERS = [
  { name: 'Склад Львів', delivery: 0, city: 'Львів', description: 'Демо-постачальник: власний склад, видача в день замовлення' },
  { name: 'Склад Київ', delivery: 1, city: 'Київ', description: 'Демо-постачальник: доставка Новою поштою наступного дня' },
  { name: 'Під замовлення (ЄС)', delivery: 5, city: 'Польща', description: 'Демо-постачальник: привезення з ЄС за 5 днів' },
];
