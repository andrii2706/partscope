import type { ClientKind, StationKind } from '../db/schema.js';
import { clientKindFor, normalizeTags } from './clientRules.js';
import type { ClientLine } from './importFile.js';

export interface ClientImportPlan {
  creates: ClientLine[];
  updates: Array<{ id: number; line: ClientLine }>;
}

/** Поля клієнта, які імпорт записує */
export interface StoredClientFields {
  name: string;
  email: string | null;
  city: string | null;
  notes: string | null;
  tags: string[];
  discountPct: number;
  kind: ClientKind;
}

/** Останній рядок з тим самим телефоном перекриває попередні — як у таблиці */
function lastPerPhone(lines: readonly ClientLine[]): ClientLine[] {
  const withoutPhone: ClientLine[] = [];
  const byPhone = new Map<string, ClientLine>();
  for (const line of lines) {
    if (line.phone) byPhone.set(line.phone, line);
    else withoutPhone.push(line);
  }
  return [...byPhone.values(), ...withoutPhone];
}

/** Телефон уже є в базі кабінету — оновлюємо клієнта; інакше створюємо нового */
export function planClientImport(lines: readonly ClientLine[], existingByPhone: ReadonlyMap<string, number>): ClientImportPlan {
  const plan: ClientImportPlan = { creates: [], updates: [] };
  for (const line of lastPerPhone(lines)) {
    const id = line.phone ? existingByPhone.get(line.phone) : undefined;
    if (id) plan.updates.push({ id, line });
    else plan.creates.push(line);
  }
  return plan;
}

/** Рядок без імені має телефон (інакше toClientLines його пропускає) — ним і називаємо клієнта */
const nameOrPhone = (line: ClientLine): string => (line.name ?? line.phone)!;

export function importedClient(line: ClientLine, stationKind: StationKind): StoredClientFields {
  return {
    name: nameOrPhone(line),
    email: line.email,
    city: line.city,
    notes: line.notes,
    tags: line.tags,
    discountPct: line.discountPct ?? 0,
    kind: clientKindFor(stationKind, line.kind ?? undefined),
  };
}

/** Порожня клітинка лишає збережене значення; мітки додаються до наявних */
export function mergeImportedClient(stored: StoredClientFields, line: ClientLine, stationKind: StationKind): StoredClientFields {
  return {
    name: line.name ?? stored.name,
    email: line.email ?? stored.email,
    city: line.city ?? stored.city,
    notes: line.notes ?? stored.notes,
    tags: normalizeTags([...stored.tags, ...line.tags]),
    discountPct: line.discountPct ?? stored.discountPct,
    kind: clientKindFor(stationKind, line.kind ?? stored.kind),
  };
}
