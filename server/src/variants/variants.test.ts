import { describe, expect, it } from 'vitest';
import { foldText } from '../search/normalize.js';
import { ATTRS, PART_VARIANTS } from './definitions.js';
import { describeVariants, extractVariants, fromTecDocCriteria, stripVariants } from './extract.js';

describe('варіанти: розпізнавання в тексті', () => {
  it.each([
    ['вкладиші корінні 0.25', 'main-bearings', { repairSize: '0.25' }],
    ['вкладыши +0,50', 'main-bearings', { repairSize: '0.50' }],
    ['поршні STD', 'piston', { repairSize: 'std' }],
    ['кільця після капремонту', 'piston-rings', { repairSize: 'repair' }],
    ['мотор не був у капремонті, вкладиші шатунні', 'conrod-bearings', { repairSize: 'std' }],
    ['поршень 1.00 мм', 'piston', { repairSize: '1.00' }],
    ['шрус зовнішній 27/36 abs 48', 'cv-joint-outer', { splinesOuter: '27', splinesInner: '36', absTeeth: '48' }],
    ['ШРУС наружный 30х33х48', 'cv-joint-outer', { splinesOuter: '30', splinesInner: '33', absTeeth: '48' }],
    ['граната 27 шліців без abs', 'cv-joint-outer', { splinesOuter: '27', absTeeth: '0' }],
    ['шрус зовн. 33, внутр. 30, ABS 45', 'cv-joint-outer', { splinesOuter: '33', splinesInner: '30', absTeeth: '45' }],
    ['ШРУС внутренний трипоид 22 шлица', 'cv-joint-inner', { innerJointType: 'tripod', splinesInner: '22' }],
    ['пильовик шруса внутрішній 22x76x95', 'cv-boot', { cvBootPos: 'inner', bootSize: '22x76x95' }],
    ['диск гальмівний 288x25 вентильований', 'brake-disc', { discDiameter: '288', discThickness: '25', discVent: 'vented' }],
    ['колодки передні з датчиком 312 мм', 'brake-pads', { discDiameter: '312', wearSensor: 'yes' }],
    ['колодки без датчика', 'brake-pads', { wearSensor: 'no' }],
    ['ремінь генератора 6PK1050 з кондиціонером', 'serpentine-belt', { beltRibs: '6', beltLength: '1050', withAC: 'yes' }],
    ['ремінь ГРМ 137х25.4 з помпою', 'timing-belt-kit', { beltTeeth: '137', beltWidth: '25.4', withPump: 'yes' }],
    ['прокладка ГБЦ 2 насічки', 'head-gasket', { gasketNotches: '2' }],
    ['сальник колінвалу задній 85x105x8 тефлон', 'crankshaft-seal', { sealSize: '85x105x8', sealMaterial: 'ptfe' }],
    ['акумулятор 74 Ah R+ AGM', 'battery', { capacity: '74', polarity: 'R+', batteryTech: 'agm' }],
    ['акб 60аг пряма полярність', 'battery', { capacity: '60', polarity: 'L+' }],
    ['генератор 140А', 'alternator', { amperage: '140' }],
    ['бендикс 9 зубів', 'starter-bendix', { gearTeeth: '9' }],
    ['лямбда після каталізатора 4 дроти', 'lambda-sensor', { lambdaPosition: 'after', wires: '4' }],
    ['термостат 87°', 'thermostat', { openingTemp: '87' }],
    ['наконечник рульової M14x1.5', 'tie-rod-end', { thread: 'M14x1.5' }],
    ['маточина 5x112 з магнітним кільцем', 'wheel-hub', { boltCount: '5', absRing: 'magnetic' }],
    ['зчеплення для двомасового маховика 228 мм 23 шліца', 'clutch-kit', { flywheel: 'dmf', clutchDiameter: '228', splines: '23' }],
    ['фара ксенон з коректором', 'headlight', { lightType: 'xenon', corrector: 'yes' }],
    ['щітки 600+475', 'wiper-blades', { wiperLength: '600' }],
    ['свічки розжарювання 4,4 В', 'glow-plug', { glowVoltage: '4.4' }],
    ['турбіна GTB1749V', 'turbocharger', { turboCode: 'GTB1749V' }],
    ['фільтр паливний дизель з підігрівом', 'fuel-filter', { fuelKind: 'diesel', withHeater: 'yes' }],
    ['амортизатор газомасляний спорт', 'shock-absorber', { suspension: 'sport', shockType: 'gas' }],
    ['втулка стабілізатора 22 мм', 'stabilizer-bushing', { barDiameter: '22' }],
  ])('%s', (text, slug, expected) => {
    expect(extractVariants(text, slug)).toEqual(expected);
  });

  it('передній/задній з запиту', () => {
    expect(extractVariants('сальник колінвалу', 'crankshaft-seal', 'front')).toEqual({ location: 'front' });
    expect(extractVariants('глушник', 'muffler', 'rear')).toEqual({ mufflerPart: 'rear' });
  });

  it('чужі параметри не підхоплюються', () => {
    expect(extractVariants('колодки 0.25', 'brake-pads')).toEqual({});
    expect(extractVariants('шрус 1.4 tsi', 'cv-joint-outer')).toEqual({});
    expect(extractVariants('вкладиші 1.0 tdi', 'main-bearings')).toEqual({});
  });
});

describe('варіанти: очищення запиту', () => {
  const protectedWords = new Set(['шрус', 'зовнішній', 'двомасовий', 'маховик', 'abs', 'датчик'].map(foldText));
  it.each([
    ['шрус зовнішній 27/36 abs 48', 'шрус зовнішній'],
    ['вкладиші 0.25', 'вкладиші'],
    ['ремінь 6pk1050', 'ремінь'],
    ['двомасовий маховик', 'двомасовий маховик'],
    ['колодки з датчиком', 'колодки'],
    ['0 986 494 525', '0 986 494 525'],
    ['hu 7020 z', 'hu 7020 z'],
    ['5q0 407 271 a', '5q0 407 271 a'],
  ])('%s → %s', (q, expected) => {
    expect(stripVariants(q, protectedWords)).toBe(expected);
  });
});

describe('варіанти: довідник', () => {
  it('кожен параметр у PART_VARIANTS описаний', () => {
    for (const [slug, list] of Object.entries(PART_VARIANTS)) for (const tv of list) expect(ATTRS.has(tv.attr), `${slug}: ${tv.attr}`).toBe(true);
  });
  it('у кожного параметра є питання й підказка', () => {
    for (const a of ATTRS.values()) {
      expect(a.question, a.key).toBeTruthy();
      expect(a.hint.length, a.key).toBeGreaterThan(20);
      if (a.kind === 'enum') expect(a.options?.length, a.key).toBeGreaterThan(1);
    }
  });
  it('чипи', () => {
    expect(describeVariants('cv-joint-outer', { splinesOuter: '27', absTeeth: '0' }).map((c) => c.text)).toEqual(['зовн. шліців 27', 'без ABS']);
    expect(describeVariants('main-bearings', { repairSize: '0.25' }).map((c) => c.text)).toEqual(['+0.25 мм']);
    expect(describeVariants('brake-disc', { discDiameter: '288' }).map((c) => c.text)).toEqual(['диск 288 мм']);
  });
  it('критерії TecDoc', () => {
    expect(
      fromTecDocCriteria('cv-joint-outer', [
        { name: 'Зовнішні шліци з боку колеса', value: '27' },
        { name: 'Number of Teeth, ABS ring', value: '48' },
      ]),
    ).toMatchObject({ splinesOuter: '27', absTeeth: '48' });
    expect(
      fromTecDocCriteria('brake-disc', [
        { name: 'Діаметр [мм]', value: '288' },
        { name: 'Тип гальмівного диска', value: 'вентильований' },
      ]),
    ).toEqual({
      discDiameter: '288',
      discVent: 'vented',
    });
  });
});
