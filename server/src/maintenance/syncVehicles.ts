import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { vehicleMakes, vehicleModels, vehicleModifications } from '../db/schema.js';
import { MAKES } from '../seed/vehicles.js';

export interface SyncStats {
  makesAdded: number;
  modelsAdded: number;
  modsAdded: number;
  updated: number;
}

/**
 * Додає в довідник авто нові марки, покоління й модифікації та оновлює назви для пошуку (аліаси, WMI, країну).
 * Нічого не видаляє і не чіпає каталог, ціни, кабінети: для бази зі справжніми даними, де повний seed не можна запускати.
 * Демо-деталі для нових марок з'являються лише після повного seed.
 */
export async function syncVehicles(db: Db): Promise<SyncStats> {
  const stats: SyncStats = { makesAdded: 0, modelsAdded: 0, modsAdded: 0, updated: 0 };
  await db.transaction(async (tx) => {
    const makes = await tx.select().from(vehicleMakes);
    for (const mk of MAKES) {
      let make = makes.find((m) => m.name === mk.name);
      if (make) {
        await tx.update(vehicleMakes).set({ aliases: mk.aliases, wmi: mk.wmi, country: mk.country }).where(eq(vehicleMakes.id, make.id));
        stats.updated++;
      } else {
        [make] = await tx.insert(vehicleMakes).values({ name: mk.name, country: mk.country, aliases: mk.aliases, wmi: mk.wmi }).returning();
        stats.makesAdded++;
      }
      const models = await tx.select().from(vehicleModels).where(eq(vehicleModels.makeId, make!.id));
      for (const md of mk.models) {
        let model = models.find((m) => m.name === md.name && m.generation === md.generation);
        if (model) {
          await tx
            .update(vehicleModels)
            .set({ aliases: md.aliases, vinCodes: md.vinCodes, yearFrom: md.from, yearTo: md.to })
            .where(eq(vehicleModels.id, model.id));
        } else {
          [model] = await tx
            .insert(vehicleModels)
            .values({
              makeId: make!.id,
              name: md.name,
              generation: md.generation,
              yearFrom: md.from,
              yearTo: md.to,
              aliases: md.aliases,
              vinCodes: md.vinCodes,
            })
            .returning();
          stats.modelsAdded++;
        }
        const mods = await tx
          .select({ name: vehicleModifications.name })
          .from(vehicleModifications)
          .where(eq(vehicleModifications.modelId, model!.id));
        const have = new Set(mods.map((m) => m.name));
        for (const m of md.mods) {
          if (have.has(m.name)) continue;
          await tx.insert(vehicleModifications).values({
            modelId: model!.id,
            name: m.name,
            engineFamily: m.engine,
            fuel: m.fuel,
            powerHp: m.hp,
            displacementCc: m.cc,
            yearFrom: m.from,
            yearTo: m.to,
          });
          have.add(m.name);
          stats.modsAdded++;
        }
      }
    }
  });
  return stats;
}
