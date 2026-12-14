import type { SearchRepository } from '../src/search/repository.js';
import { SearchService } from '../src/search/searchService.js';
import type { PartTypeInfo } from '../src/search/types.js';
import { seedAliasesOf } from '../src/seed/aliasRecords.js';
import { CATEGORIES } from '../src/seed/partTypes.js';

/** Типи деталей зі стартового словника; id — порядковий номер, як після seed у порожню базу */
export const SEED_PART_TYPES: PartTypeInfo[] = CATEGORIES.flatMap((c) =>
  c.types.map((t) => ({ slug: t.slug, name: t.name, categoryName: c.name, hasSide: !!t.side, hasAxle: !!t.axle })),
).map((t, i) => ({ id: i + 1, ...t }));

export const seedPartType = (slug: string): PartTypeInfo => {
  const type = SEED_PART_TYPES.find((t) => t.slug === slug);
  if (!type) throw new Error(`Немає типу ${slug} у словнику`);
  return type;
};

const seedAliases = () =>
  CATEGORIES.flatMap((c) => c.types).flatMap((t) => seedAliasesOf(t).map((a) => ({ partTypeId: seedPartType(t.slug).id, ...a })));

/** Репозиторій лише зі словником: будь-який запит до бази (деталі, журнал пошуку) — помилка тесту */
function dictionaryOnlyRepo(): SearchRepository {
  const loaders: Partial<SearchRepository> = {
    loadAliases: async () => seedAliases(),
    loadPartTypes: async () => SEED_PART_TYPES,
    loadBrands: async () => [],
    loadVehicles: async () => ({ makes: [], models: [] }),
  };
  return new Proxy(loaders, {
    get(target, prop: string) {
      if (prop in target) return target[prop as keyof SearchRepository];
      throw new Error(`Розпізнавання звернулося до бази: ${prop}`);
    },
  }) as SearchRepository;
}

/** SearchService зі справжнім словником народних назв, без бази й без Claude */
export const seedSearchService = () => new SearchService(dictionaryOnlyRepo(), null);
