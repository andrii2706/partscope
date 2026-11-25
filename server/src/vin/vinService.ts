import { and, arrayContains, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { vehicleMakes, vehicleModels, vehicleModifications } from '../db/schema.js';
import { foldText } from '../search/normalize.js';
import { decodeVinLocal, decodeVinNhtsa, type VinRemote } from './decode.js';

export interface VinMatch {
  vin: string;
  valid: boolean;
  error: string | null;
  years: number[];
  make: { id: number; name: string } | null;
  remote: VinRemote | null;
  /** Модифікації, що можуть відповідати VIN (від найімовірніших) */
  candidates: Array<{ modificationId: number; modelId: number; label: string }>;
}

const inRange = (year: number, from: number, to: number | null) => year >= from && year <= (to ?? 9999);

export async function matchVin(db: Db, raw: string, useRemote: boolean): Promise<VinMatch> {
  const local = decodeVinLocal(raw);
  const out: VinMatch = {
    vin: local.vin,
    valid: local.valid,
    error: local.error,
    years: local.years,
    make: null,
    remote: null,
    candidates: [],
  };
  if (!local.valid) return out;

  out.remote = useRemote ? await decodeVinNhtsa(local.vin) : null;

  let [make] = await db
    .select({ id: vehicleMakes.id, name: vehicleMakes.name })
    .from(vehicleMakes)
    .where(arrayContains(vehicleMakes.wmi, [local.wmi]));
  if (!make && out.remote?.make) {
    const all = await db.select({ id: vehicleMakes.id, name: vehicleMakes.name }).from(vehicleMakes);
    make = all.find((m) => foldText(m.name) === foldText(out.remote!.make!));
  }
  if (!make) return out;
  out.make = make;

  const models = await db.select().from(vehicleModels).where(eq(vehicleModels.makeId, make.id));
  const year = out.remote?.year ?? null;

  const scored = models
    .map((m) => {
      let score = 0;
      if (m.vinCodes.includes(local.vagModelCode)) score += 3;
      if (out.remote?.model) {
        const rm = foldText(out.remote.model);
        if (foldText(m.name).includes(rm) || rm.includes(foldText(m.name))) score += 2;
      }
      const yearOk = year
        ? inRange(year, m.yearFrom, m.yearTo)
        : local.years.some((y) => inRange(y, m.yearFrom, m.yearTo));
      if (yearOk) score += 1;
      else score -= 2;
      return { m, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  if (scored.length === 0) return out;

  const topScore = scored[0]!.score;
  const chosenModels = scored.filter((x) => x.score === topScore).map((x) => x.m);
  const mods = await db
    .select()
    .from(vehicleModifications)
    .where(and(inArray(vehicleModifications.modelId, chosenModels.map((m) => m.id))));

  const disp = out.remote?.displacementL ? Math.round(out.remote.displacementL * 1000) : null;
  const fuel = out.remote?.fuel?.toLowerCase().includes('diesel')
    ? 'diesel'
    : out.remote?.fuel?.toLowerCase().includes('gasoline')
      ? 'petrol'
      : null;

  out.candidates = mods
    .filter((mod) => {
      const yearOk = year
        ? inRange(year, mod.yearFrom, mod.yearTo)
        : local.years.length === 0 || local.years.some((y) => inRange(y, mod.yearFrom, mod.yearTo));
      if (!yearOk) return false;
      if (disp && mod.displacementCc && Math.abs(mod.displacementCc - disp) > 150) return false;
      if (fuel && mod.fuel !== fuel) return false;
      return true;
    })
    .map((mod) => {
      const model = chosenModels.find((m) => m.id === mod.modelId)!;
      return {
        modificationId: mod.id,
        modelId: model.id,
        label: [make!.name, model.name, model.generation, mod.name].filter(Boolean).join(' '),
      };
    });
  return out;
}
