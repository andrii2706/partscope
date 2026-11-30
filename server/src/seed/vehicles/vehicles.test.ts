import { describe, expect, it } from 'vitest';
import { VehicleIndex, type MakeRecord, type ModelRecord } from '../../search/vehicleIndex.js';
import { foldText } from '../../search/normalize.js';
import { mergedAliases, STO_ALIASES } from '../aliasesExtra.js';
import { CATEGORIES } from '../partTypes.js';
import { COUNTRIES, ENGINES, MAKES } from '../vehicles.js';

const makes: MakeRecord[] = [];
const models: ModelRecord[] = [];
MAKES.forEach((mk, i) => {
  makes.push({ id: i + 1, name: mk.name, aliases: mk.aliases });
  mk.models.forEach((md) =>
    models.push({
      id: models.length + 1,
      makeId: i + 1,
      name: md.name,
      generation: md.generation,
      yearFrom: md.from,
      yearTo: md.to,
      aliases: md.aliases,
    }),
  );
});
const index = new VehicleIndex(makes, models);
const detect = (q: string) => {
  const h = index.detect(foldText(q).split(' '));
  return {
    make: h.makeName,
    models: h.models.map((m) => `${makes[m.makeId - 1]!.name} ${m.name} ${m.generation}`).sort(),
  };
};

describe('довідник авто', () => {
  it('марки з усіх країн, у кожної моделі є модифікації в межах років випуску', () => {
    const countries = new Set(MAKES.map((m) => m.country));
    for (const c of ['Німеччина', 'Швеція', 'Японія', 'Корея', 'США', 'Франція', 'Китай', 'Україна'] as const) expect(countries).toContain(c);
    for (const mk of MAKES) {
      expect(COUNTRIES).toContain(mk.country);
      expect(mk.models.length, mk.name).toBeGreaterThan(0);
      for (const md of mk.models) {
        expect(md.mods.length, `${mk.name} ${md.name}`).toBeGreaterThan(0);
        for (const m of md.mods) {
          expect(m.from, `${mk.name} ${md.name} ${m.name}`).toBeGreaterThanOrEqual(md.from);
          if (md.to !== null) expect(m.to ?? 9999, `${mk.name} ${md.name} ${m.name}`).toBeLessThanOrEqual(md.to);
          expect(m.hp).toBeGreaterThan(0);
          if (m.fuel !== 'electric') expect(ENGINES[m.engine], `немає опису мотора ${m.engine}`).toBeDefined();
        }
      }
    }
  });

  it('назви марок і WMI (перші символи VIN) не повторюються', () => {
    const names = MAKES.map((m) => m.name);
    expect(new Set(names).size).toBe(names.length);
    const wmi = MAKES.flatMap((m) => m.wmi);
    expect(wmi.filter((w, i) => wmi.indexOf(w) !== i)).toEqual([]);
    for (const w of wmi) expect(w).toMatch(/^[A-HJ-NPR-Z0-9]{3}$/);
  });

  it('жодна назва деталі зі словника не сприймається як авто', () => {
    const phrases = new Set<string>();
    for (const t of CATEGORIES.flatMap((c) => c.types)) {
      phrases.add(t.name);
      for (const list of Object.values(mergedAliases(t))) for (const raw of list ?? []) phrases.add(raw.split('@')[0]!);
    }
    for (const list of Object.values(STO_ALIASES)) for (const a of list) phrases.add(a);
    const hits = [...phrases].map((p) => [p, detect(p)] as const).filter(([, d]) => d.make || d.models.length);
    expect(hits.map(([p, d]) => `${p} → ${d.make ?? ''} ${d.models.join(', ')}`)).toEqual([]);
  });

  it.each([
    ['spark plug', null],
    ['leaf spring', null],
    ['дзеркало заднього виду', null],
    ['зеркало заднего вида', null],
    ['датчик паркування', null],
    ['масло 5 мл', null],
    ['шрус на рог', null],
  ])('«%s» — без авто', (q) => {
    expect(detect(q)).toEqual({ make: null, models: [] });
  });

  it.each([
    ['колодки на камрі 50', 'Toyota', ['Toyota Camry XV50 / XV55']],
    ['колодки на тойоту', 'Toyota', []],
    ['стійка стабілізатора на ланос', 'Daewoo', ['Daewoo Lanos T100']],
    ['пильовик шруса для ланоса', 'Daewoo', ['Daewoo Lanos T100']],
    ['заз ланос', 'ЗАЗ', ['ЗАЗ Lanos T150']],
    ['ремінь грм сенс', 'ЗАЗ', ['ЗАЗ Sens T100']],
    ['форза свічки', 'ЗАЗ', ['ЗАЗ Forza A13']],
    ['богдан 2110 стійка', 'Богдан', ['Богдан 2110 / 2111 седан / універсал']],
    ['сайлентблок рав 4', 'Toyota', ['Toyota RAV4 XA30', 'Toyota RAV4 XA40', 'Toyota RAV4 XA50']],
    ['шрус логан', 'Renault', ['Renault Logan I', 'Renault Logan II']],
    ['дачія логан', 'Dacia', ['Dacia Logan II']],
    ['пежо 308 колодки', 'Peugeot', ['Peugeot 308 T7', 'Peugeot 308 T9']],
    ['мазда 3 колодки', 'Mazda', ['Mazda 3 BL', 'Mazda 3 BM / BN']],
    ['мазда 6 gh', 'Mazda', ['Mazda 6 GH']],
    ['туксон 3', 'Hyundai', ['Hyundai Tucson TL']],
    ['спортейдж 4 амортизатор', 'Kia', ['Kia Sportage QL']],
    ['nissan leaf гальма', 'Nissan', ['Nissan Leaf ZE0', 'Nissan Leaf ZE1']],
    ['тесла модель 3', 'Tesla', ['Tesla Model 3 I']],
    ['лексус rx 350', 'Lexus', ['Lexus RX AL10', 'Lexus RX AL20']],
    ['w204 колодки', 'Mercedes-Benz', ['Mercedes-Benz C-Class W204']],
    ['фокус 2', 'Ford', ['Ford Focus II']],
    ['фьюжн сша', 'Ford', ['Ford Fusion США (II)']],
    ['чері тіго', 'Chery', ['Chery Tiggo T11']],
    ['джилі ск', 'Geely', ['Geely CK Otaka']],
    ['для опеля астри', 'Opel', ['Opel Astra H', 'Opel Astra J', 'Opel Astra K']],
    ['лансер 10', 'Mitsubishi', ['Mitsubishi Lancer X']],
    ['гольф 7', 'Volkswagen', ['Volkswagen Golf VII (Mk7)']],
    ['колодки сааб 9-3', 'Saab', ['Saab 9-3 II']],
    ['вольво xc40', 'Volvo', ['Volvo XC40 I']],
    ['полестар 2', 'Polestar', ['Polestar Polestar 2 I']],
    ['volvo s40', 'Volvo', ['Volvo S40 / V50 II']],
  ])('«%s» → %s', (q, make, list) => {
    expect(detect(q)).toEqual({ make, models: list });
  });
});
