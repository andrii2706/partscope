import { describe, expect, it } from 'vitest';
import { mergedAliases } from '../seed/aliasesExtra.js';
import { CATEGORIES } from '../seed/partTypes.js';
import { foldText } from './normalize.js';
import { extractPosition } from './parseQuery.js';
import { decide, SynonymIndex } from './synonymIndex.js';

// Повний стартовий словник: тест перевіряє реальні дані, а не іграшкові
const slugById = new Map<number, string>();
const records = CATEGORIES.flatMap((c) => c.types).flatMap((t, i) => {
  const id = i + 1;
  slugById.set(id, t.slug);
  const aliases = Object.values(mergedAliases(t)).flatMap((l) => l ?? []);
  return [
    { partTypeId: id, alias: t.name },
    ...aliases.map((raw) => {
      const [alias, w] = raw.split('@');
      return { partTypeId: id, alias: alias!, weight: w ? Number(w) : 1 };
    }),
  ];
});
const index = new SynonymIndex(records);

function resolve(q: string) {
  const all = foldText(q).split(' ');
  const tokens = extractPosition(all).tokens;
  // як у SearchService: точний збіг цілої фрази зі словами позиції має пріоритет
  const full = all.length > tokens.length ? index.match(all) : [];
  const d = decide(full[0]?.score === 1 ? full : index.match(tokens));
  return {
    chosen: d.chosen ? slugById.get(d.chosen.partTypeId) : null,
    ambiguous: d.ambiguous.map((c) => slugById.get(c.partTypeId)),
  };
}

describe('словник: народні назви → тип деталі', () => {
  it.each([
    ['граната', 'cv-joint-outer'],
    ['гранату ліву', 'cv-joint-outer'],
    ['шрус', 'cv-joint-outer'],
    ['пильник шруса', 'cv-boot'],
    ['пыльник гранаты', 'cv-boot'],
    ['бендікс', 'starter-bendix'],
    ['бендикс', 'starter-bendix'],
    ['сайлентблоки', 'control-arm-bushing'],
    ['сайленблок', 'control-arm-bushing'],
    ['сайлент блок', 'control-arm-bushing'],
    ['дворники', 'wiper-blades'],
    ['кишка інтеркулера', 'intercooler-hose'],
    ['передні колодки', 'brake-pads'],
    ['тормозные колодки', 'brake-pads'],
    ['калодки', 'brake-pads'],
    ['стійка стабілізатора передня ліва', 'stabilizer-link'],
    ['шаровая', 'ball-joint'],
    ['двомас', 'dual-mass-flywheel'],
    ['лямбда', 'lambda-sensor'],
    ['ремень грм', 'timing-belt-kit'],
    ['патрубок радіатора', 'radiator-hose'],
    ['ноздрі', 'radiator-grille'],
    ['Шарнір рівних кутових швидкостей', 'cv-joint-outer'],
    ['klocki hamulcowe', 'brake-pads'],
    ['wheel bearing', 'wheel-bearing'],
  ])('«%s» → %s', (q, slug) => {
    expect(resolve(q).chosen).toBe(slug);
  });

  it.each([
    ['стійка', ['shock-absorber', 'stabilizer-link']],
    ['тяга', ['tie-rod', 'stabilizer-link']],
    ['подушка', ['engine-mount', 'gearbox-mount']],
    ['кишка', ['radiator-hose', 'intercooler-hose']],
    ['обгінна муфта', ['starter-bendix', 'alternator-pulley']],
  ])('«%s» неоднозначне → уточнення', (q, slugs) => {
    const r = resolve(q);
    expect(r.chosen).toBeNull();
    expect(r.ambiguous).toEqual(expect.arrayContaining(slugs));
  });

  it('нісенітниця не дає впевненого збігу', () => {
    expect(resolve('стукає спереду справа на поворотах').chosen).toBeNull();
  });
});

describe('розширений словник: сленг різними мовами', () => {
  it.each([
    ['бублик', 'torque-converter'],
    ['бронепровода', 'ignition-leads'],
    ['бензонасос', 'fuel-pump'],
    ['кісточки стабілізатора', 'stabilizer-link'],
    ['косточки', 'stabilizer-link'],
    ['бобина', 'ignition-coil'],
    ['кермова рейка', 'steering-rack'],
    ['кермовий наконечник лівий', 'tie-rod-end'],
    ['склоочисники', 'wiper-blades'],
    ['улитка', 'turbocharger'],
    ['сальник колена', 'crankshaft-seal'],
    ['генка', 'alternator'],
    // англ. (UK/US)
    ['drop link', 'stabilizer-link'],
    ['drop links', 'stabilizer-link'],
    ['track rod end', 'tie-rod-end'],
    ['rack gaiter', 'steering-rack-boot'],
    ['cambelt', 'timing-belt-kit'],
    ['coil pack', 'ignition-coil'],
    ['cv gaiter', 'cv-boot'],
    ['header tank', 'expansion-tank'],
    ['throwout bearing', 'clutch-release-bearing'],
    // пол.
    ['gumy stabilizatora', 'stabilizer-bushing'],
    ['łączniki', 'stabilizer-link'],
    ['maglownica', 'steering-rack'],
    ['wysprzęglik', 'clutch-release-bearing'],
    ['dwumas', 'dual-mass-flywheel'],
    ['przepływka', 'maf-sensor'],
    ['upg', 'head-gasket'],
    ['bendiks', 'starter-bendix'],
    // нім.
    ['koppelstange', 'stabilizer-link'],
    ['pendelstütze', 'stabilizer-link'],
    ['domlager', 'strut-mount'],
    ['stabigummis', 'stabilizer-bushing'],
    ['spurstangenkopf', 'tie-rod-end'],
    ['lima', 'alternator'],
    ['zms', 'dual-mass-flywheel'],
    ['luftmassenmesser', 'maf-sensor'],
    ['bremsbeläge', 'brake-pads'],
    ['niere', 'radiator-grille'],
    // транслітерація латиницею
    ['granata', 'cv-joint-outer'],
    ['sailentblok', 'control-arm-bushing'],
  ])('«%s» → %s', (q, slug) => {
    expect(resolve(q).chosen).toBe(slug);
  });

  it.each([
    ['феродо', ['clutch-kit', 'brake-pads']],
    ['light', ['headlight', 'tail-light']],
  ])('«%s» неоднозначне → уточнення', (q, slugs) => {
    expect(resolve(q).ambiguous).toEqual(expect.arrayContaining(slugs));
  });

  it('кожна назва зі словника веде на свою деталь (або пропонує її серед варіантів)', () => {
    const misses: string[] = [];
    for (const t of CATEGORIES.flatMap((c) => c.types)) {
      for (const raw of Object.values(mergedAliases(t)).flat()) {
        // вага < 1 — свідомо «другий варіант» (напр. «граната» для внутрішнього ШРУСа)
        if (raw!.includes('@')) continue;
        const alias = raw!.split('@')[0]!;
        const r = resolve(alias);
        const ok = r.chosen === t.slug || r.ambiguous.includes(t.slug);
        if (!ok) misses.push(`${t.slug}: «${alias}» → ${r.chosen ?? (r.ambiguous.join('/') || '—')}`);
      }
    }
    expect(misses).toEqual([]);
  }, 30_000);
});

describe('як кажуть на українських СТО', () => {
  it.each([
    ['стійки стабіка', 'stabilizer-link'],
    ['втулки стабіка', 'stabilizer-bushing'],
    ['яйця', 'stabilizer-link'],
    ['краб', 'control-arm-bushing'],
    ['шаровик', 'ball-joint'],
    ['вальниця маточини', 'wheel-bearing'],
    ['ступичник', 'wheel-bearing'],
    ['внутрянка', 'cv-joint-inner'],
    ['півось', 'drive-shaft'],
    ['зчепа', 'clutch-kit'],
    ['вижимник', 'clutch-release-bearing'],
    ['накалки', 'glow-plug'],
    ['свічі', 'spark-plug'],
    ['клапанка', 'valve-cover-gasket'],
    ['повітряник', 'air-filter'],
    ['паливник', 'fuel-filter'],
    ['топливник', 'fuel-filter'],
    ['радік', 'radiator'],
    ['обгонка', 'alternator-pulley'],
    ['каталік', 'catalytic-converter'],
    ['глушняк', 'muffler'],
    ['гальма', 'brake-pads'],
    // фонетика суржику — без окремих записів у словнику
    ['сайлєнти', 'control-arm-bushing'],
    ['пильнік гранати', 'cv-boot'],
    ['шарові', 'ball-joint'],
    ['дворніки', 'wiper-blades'],
    // галицькі запозичення з польської
    ['шиба', 'windshield'],
    ['люстерко', 'mirror'],
    ['клямка', 'door-handle'],
    ['тлумік', 'muffler'],
    ['вахач', 'control-arm'],
    ['цапфа', 'steering-knuckle'],
    ['цапфа ліва', 'steering-knuckle'],
    ['поворотний кулак', 'steering-knuckle'],
    ['achsschenkel', 'steering-knuckle'],
    ['zwrotnica', 'steering-knuckle'],
  ])('«%s» → %s', (q, slug) => {
    expect(resolve(q).chosen).toBe(slug);
  });
});
