/** Синоніми типу деталі в тому вигляді, у якому seed пише їх у part_aliases */
import { normalizeText } from '../search/normalize.js';
import { mergedAliases } from './aliasesExtra.js';
import type { AliasKind, PartTypeSeed } from './partTypes.js';

export interface SeedAlias {
  alias: string;
  normalized: string;
  kind: AliasKind;
  weight: number;
}

/** «граната@0.9» → { alias: 'граната', weight: 0.9 } */
export function parseAlias(raw: string): { alias: string; weight: number } {
  const [alias, w] = raw.split('@');
  return { alias: alias!.trim(), weight: w ? Number(w) : 1 };
}

/** Усі синоніми типу (базові, розширені, СТО-сленг); порожні після нормалізації відкинуто */
export function seedAliasesOf(type: PartTypeSeed): SeedAlias[] {
  return Object.entries(mergedAliases(type))
    .flatMap(([kind, list]) =>
      (list ?? []).map((raw) => {
        const { alias, weight } = parseAlias(raw);
        return { alias, normalized: normalizeText(alias), kind: kind as AliasKind, weight };
      }),
    )
    .filter((a) => a.normalized);
}
