/**
 * Довідник авто для seed: марки → моделі (покоління) → модифікації.
 * platform — для кузовних/ходових деталей, engine — для двигунних (демо-каталог групує деталі саме так).
 * Повний перелік модифікацій прийде від провайдера каталогу (TecDoc тощо); тут — найпоширеніші в Україні.
 */

export type Fuel = 'petrol' | 'diesel' | 'hybrid' | 'electric';

export const COUNTRIES = [
  'Німеччина',
  'Чехія',
  'Іспанія',
  'Франція',
  'Італія',
  'Румунія',
  'Швеція',
  'Велика Британія',
  'Японія',
  'Корея',
  'США',
  'Китай',
  'Україна',
] as const;
export type Country = (typeof COUNTRIES)[number];

/** Як виглядають оригінальні номери виробника (для демо-каталогу) */
export type OemStyle =
  | 'vag'
  | 'bmw'
  | 'mercedes'
  | 'porsche'
  | 'opel'
  | 'volvo'
  | 'jlr'
  | 'fiat'
  | 'alliance' // Renault / Dacia
  | 'nissan'
  | 'psa'
  | 'toyota'
  | 'honda'
  | 'mazda'
  | 'mitsubishi'
  | 'subaru'
  | 'suzuki'
  | 'hyundai'
  | 'gmdaewoo'
  | 'ssangyong'
  | 'ford'
  | 'gm'
  | 'mopar'
  | 'tesla'
  | 'gost' // Chery, Great Wall, BYD, ЗАЗ, ВАЗ: «T11-3501080»
  | 'numeric'; // Geely, MG: лише цифри

export interface OemSpec {
  style: OemStyle;
  /** Бренд оригіналу в каталозі («Toyota» і для Lexus, «Hyundai/Kia», «GM Daewoo»…) */
  brand: string;
  /** Префікс номера: код моделі для gost («T11»), початок для numeric («10») */
  prefix?: string;
  /** Множник ціни деталей (оригінал і аналоги): Ланос дешевший за Мерседес */
  priceScale?: number;
}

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
  /**
   * Як модель пишуть у запитах. Аліас з «@» спрацьовує лише разом з маркою
   * («@3» — «мазда 3», але не просто «3»; «@leaf» — щоб «leaf spring» не став Nissan Leaf).
   */
  aliases: string[];
  vinCodes: string[];
  mods: ModificationSeed[];
  /** Інший стиль номерів, ніж у марки (ЗАЗ Forza — номери Chery, Vida — GM Daewoo) */
  oem?: OemSpec;
}

export interface MakeSeed {
  name: string;
  country: Country;
  aliases: string[];
  wmi: string[];
  oem: OemSpec;
  models: ModelSeed[];
}

/** Що важливо для підбору двигунних деталей */
export interface EngineInfo {
  timing: 'belt' | 'chain' | 'gear';
  turbo: boolean;
  /** Окремі високовольтні дроти (старі мотори з однією котушкою) */
  leads?: boolean;
}

// ---------- Короткий запис ----------

/**
 * [позначка, двигун, паливо, к.с., см³, з року?, по рік?].
 * Назва модифікації: «2.0 TDI (150 к.с.)» з об'єму й позначки; позначка з «=» — як є: «=320d» → «320d (190 к.с.)».
 */
export type ModTuple = [label: string, engine: string, fuel: Fuel, hp: number, cc: number, from?: number, to?: number | null];

function modName(label: string, fuel: Fuel, hp: number, cc: number): string {
  if (label.startsWith('=')) return `${label.slice(1)} (${hp} к.с.)`;
  if (fuel === 'electric' || cc === 0) return `${label} (${hp} к.с.)`;
  const vol = (cc / 1000).toFixed(1);
  return `${label ? `${vol} ${label}` : vol} (${hp} к.с.)`;
}

export function mod(t: ModTuple, modelFrom: number, modelTo: number | null): ModificationSeed {
  const [label, engine, fuel, hp, cc, from, to] = t;
  return {
    name: modName(label, fuel, hp, cc),
    engine,
    fuel,
    hp,
    cc,
    from: from ?? modelFrom,
    to: to === undefined ? modelTo : to,
  };
}

export interface GenOptions {
  vinCodes?: string[];
  oem?: OemSpec;
}

/** Покоління моделі */
export function gen(
  name: string,
  generation: string,
  from: number,
  to: number | null,
  platform: string,
  aliases: string[],
  mods: ModTuple[],
  opts: GenOptions = {},
): ModelSeed {
  return {
    name,
    generation,
    from,
    to,
    platform,
    aliases,
    vinCodes: opts.vinCodes ?? [],
    mods: mods.map((m) => mod(m, from, to)),
    ...(opts.oem ? { oem: opts.oem } : {}),
  };
}

/**
 * Кілька поколінь однієї моделі: загальні назви («камрі», «camry») додаються кожному поколінню,
 * тож «колодки на камрі» запитає, яке саме покоління.
 */
export function family(common: string[], gens: ModelSeed[]): ModelSeed[] {
  return gens.map((g) => ({ ...g, aliases: [...new Set([...g.aliases, ...common])] }));
}
