import type { CatalogEntry, PartClassifier } from '../llm/claude.js';
import { foldText, normalizeNumber } from './normalize.js';
import { extractNumbers, extractPosition, type Axle, type Side } from './parseQuery.js';
import { problemClauses, withoutSymptoms } from './problemText.js';
import { ATTRS, type VariantAttr } from '../variants/definitions.js';
import { chipLabel, describeVariants, extractVariants, stripVariants, valueLabel, variantsOf, type Attrs } from '../variants/extract.js';
import type { AttrCondition, FitInfo, SearchRepository } from './repository.js';
import {
  ANY_RANGE,
  breakpointsWithin,
  extractProduction,
  fmt,
  intersect,
  PRODUCTION_HINT,
  productionLabel,
  rangeLabel,
  sanitizeRange,
  segments,
  type ProdRange,
} from './production.js';
import { CONFIDENT_SCORE, decide, SynonymIndex, type Candidate } from './synonymIndex.js';
import type { ArticleCard, ArticleRow, Clarification, PartTypeInfo, ResolvedVia, ResultGroup, SearchInput, SearchResponse } from './types.js';
import { VehicleIndex, type ModelRecord } from './vehicleIndex.js';

const SIDE_LABEL: Record<Side, string> = { left: 'Ліва', right: 'Права' };
const AXLE_LABEL: Record<Axle, string> = { front: 'Передня вісь', rear: 'Задня вісь' };

/** Скільки моделей марки показати в уточненні (решта — у виборі авто) */
const MAX_MODEL_OPTIONS = 16;
/** Довше за це опис несправності не розбираємо */
const PROBLEM_TEXT_LIMIT = 1000;

/** Деталь, яку, ймовірно, згадано в описі несправності */
export interface ProblemMatch extends Candidate {
  partTypeName: string;
  /** Лише для деталей зі стороною / віссю */
  side: Side | null;
  axle: Axle | null;
}

/** Одна несправність опису («граната ліва стукає») і кандидати, від найвпевненішого */
export interface ProblemClause {
  text: string;
  matches: ProblemMatch[];
}

function modelLabel(makeName: string | null, m: ModelRecord): string {
  const years = `${m.yearFrom}–${m.yearTo ?? 'н.ч.'}`;
  return [makeName, m.name, m.generation, `(${years})`].filter(Boolean).join(' ');
}

/**
 * Конвеєр пошуку:
 *  1. номери (нормалізація, крос-номери, нечіткий збіг);
 *  2. марка/модель, сторона/вісь, бренд деталі — вирізаються з тексту;
 *  3. словник синонімів (народні/технічні назви, одруківки);
 *  4. Claude — лише якщо словник не впорався; повертає тільки id типів із каталогу;
 *  5. фільтр застосовності до авто, ціни, аналоги; запис у журнал.
 */
export class SearchService {
  private synonyms = new SynonymIndex();
  private vehicles = new VehicleIndex();
  private partTypes = new Map<number, PartTypeInfo>();
  private brands = new Map<string, string>();
  private makeNames = new Map<number, string>();
  private catalog: CatalogEntry[] = [];
  /** Слова зі словника назв: їх не вирізаємо як параметри варіанта («двомасовий маховик») */
  private aliasWords = new Set<string>();
  private loadedAt = 0;

  constructor(
    private readonly repo: SearchRepository,
    private readonly classifier: PartClassifier | null,
  ) {}

  get llmEnabled(): boolean {
    return this.classifier !== null;
  }

  async reload(): Promise<void> {
    const [aliases, types, brands, vehicles] = await Promise.all([
      this.repo.loadAliases(),
      this.repo.loadPartTypes(),
      this.repo.loadBrands(),
      this.repo.loadVehicles(),
    ]);
    this.synonyms.load(aliases);
    this.partTypes = new Map(types.map((t) => [t.id, t]));
    this.aliasWords = new Set([...aliases.map((a) => a.alias), ...types.map((t) => t.name)].flatMap((x) => foldText(x).split(' ')).filter(Boolean));
    // Бренд розпізнаємо за першим словом: «mann» → «Mann-Filter», «febi» → «Febi Bilstein»
    this.brands = new Map();
    for (const b of brands) {
      const folded = foldText(b);
      const first = folded.split(' ')[0] ?? '';
      if (first.length >= 3 && !this.brands.has(first)) this.brands.set(first, b);
      if (!folded.includes(' ')) this.brands.set(folded, b);
    }
    this.vehicles.load(vehicles.makes, vehicles.models);
    this.makeNames = new Map(vehicles.makes.map((m) => [m.id, m.name]));

    const examples = new Map<number, string[]>();
    for (const a of aliases) {
      const list = examples.get(a.partTypeId) ?? [];
      if (list.length < 6 && a.alias !== this.partTypes.get(a.partTypeId)?.name) list.push(a.alias);
      examples.set(a.partTypeId, list);
    }
    this.catalog = types.map((t) => ({
      id: t.id,
      name: t.name,
      category: t.categoryName,
      examples: examples.get(t.id) ?? [],
    }));
    this.loadedAt = Date.now();
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loadedAt === 0) await this.reload();
  }

  /**
   * Тип деталі, сторона й вісь за назвою товару з прайсу (каталог із прайсів).
   * Та сама логіка, що й у пошуку, але без звернень до бази й без Claude: прайси бувають на сотні тисяч рядків.
   * Повертає null, якщо словник не впевнений.
   */
  classifyName(name: string): { partTypeId: number; side: Side | null; axle: Axle | null; attrs: Attrs } | null {
    const { rest } = extractNumbers(stripVariants(name.slice(0, 200), this.protectedWords(name.slice(0, 200))));
    let tokens = foldText(rest).split(' ').filter(Boolean);
    const hint = this.vehicles.detect(tokens);
    tokens = tokens.filter((_, i) => !hint.consumed.has(i));
    const pos = extractPosition(tokens);
    const withPosition = tokens.filter((t) => !this.brands.has(t));
    const core = pos.tokens.filter((t) => !this.brands.has(t));
    if (core.length === 0 && withPosition.length === 0) return null;
    const full = withPosition.length > core.length ? this.synonyms.match(withPosition) : [];
    const candidates = full[0]?.score === 1 ? full : this.synonyms.match(core);
    const d = decide(candidates);
    // Неоднозначно — беремо найкращий варіант, якщо він достатньо впевнений
    const chosen = d.chosen ?? (d.ambiguous[0] && d.ambiguous[0].score >= CONFIDENT_SCORE ? d.ambiguous[0] : null);
    if (!chosen) return null;
    const t = this.partTypes.get(chosen.partTypeId);
    return {
      partTypeId: chosen.partTypeId,
      side: t?.hasSide ? (pos.side ?? null) : null,
      axle: t?.hasAxle ? (pos.axle ?? null) : null,
      attrs: t ? extractVariants(this.withoutVehicle(name), t.slug, t.hasAxle ? null : (pos.axle ?? null)) : {},
    };
  }

  /**
   * Опис несправності («граната ліва стукає, скрипить ремінь») — які деталі, ймовірно, згадано.
   * Лише словник у пам'яті: без бази, без Claude і без запису в журнал пошуку, тож нічого не коштує.
   */
  async recognizeProblem(problem: string): Promise<ProblemClause[]> {
    await this.ensureLoaded();
    return problemClauses(problem.slice(0, PROBLEM_TEXT_LIMIT)).map((clause) => ({ text: clause, matches: this.problemMatches(clause) }));
  }

  private problemMatches(clause: string): ProblemMatch[] {
    const { rest } = extractNumbers(clause);
    let tokens = foldText(rest).split(' ').filter(Boolean);
    const hint = this.vehicles.detect(tokens);
    tokens = withoutSymptoms(tokens.filter((t, i) => !hint.consumed.has(i) && !this.brands.has(t)));
    const pos = extractPosition(tokens);
    // Ціла фраза зі словами позиції має пріоритет, як у пошуку: «задня фара» — ліхтар
    const full = tokens.length > pos.tokens.length ? this.synonyms.match(tokens) : [];
    const candidates = full[0]?.score === 1 ? full : pos.tokens.length ? this.synonyms.match(pos.tokens) : [];
    return candidates.flatMap((c) => {
      const type = this.partTypes.get(c.partTypeId);
      if (!type) return [];
      return [{ ...c, partTypeName: type.name, side: type.hasSide ? (pos.side ?? null) : null, axle: type.hasAxle ? (pos.axle ?? null) : null }];
    });
  }

  /** Параметри варіанта з назви для вже відомого типу (рядки прайсу для наявних деталей) */
  variantsFromName(partTypeId: number, name: string): Attrs {
    const t = this.partTypes.get(partTypeId);
    return t ? extractVariants(name, t.slug) : {};
  }

  /**
   * Слова, які не можна приймати за параметри варіанта: назви деталей зі словника
   * і назва авто, яку знайдено в цьому запиті («спортейдж» — не «спортивний амортизатор», «l200» — не довжина).
   */
  private protectedWords(raw: string): Set<string> {
    const tokens = foldText(raw).split(' ').filter(Boolean);
    const hint = this.vehicles.detect(tokens);
    if (hint.consumed.size === 0) return this.aliasWords;
    return new Set([...this.aliasWords, ...[...hint.consumed].map((i) => tokens[i]!)]);
  }

  /** Текст без згадки авто — щоб «паджеро спорт» чи «l200» не стали параметрами деталі */
  private withoutVehicle(raw: string): string {
    const words = raw.split(/\s+/).filter(Boolean);
    const folded = words.map((w) => foldText(w).split(' ').filter(Boolean));
    const hint = this.vehicles.detect(folded.flat());
    if (hint.consumed.size === 0) return raw;
    let i = 0;
    return words
      .filter((_, wi) => {
        const idx = folded[wi]!.map(() => i++);
        return idx.length === 0 || !idx.every((x) => hint.consumed.has(x));
      })
      .join(' ');
  }

  /** Індекси в пам'яті завантажені (для каталогу з прайсів у фоні) */
  async ready(): Promise<void> {
    await this.ensureLoaded();
  }

  getCatalog(): CatalogEntry[] {
    return this.catalog;
  }

  async search(input: SearchInput): Promise<SearchResponse> {
    await this.ensureLoaded();
    const started = Date.now();
    const q = input.q.trim().slice(0, 200);
    const limit = Math.min(Math.max(input.limit ?? 30, 1), 100);
    const supplierIds = input.supplierIds ?? [];

    // ---- 1. Номери та текстовий залишок
    // Записи параметрів («27/36 abs 48», «+0.25», «6pk1050») не заважають розпізнати тип;
    // номери беремо з повного запиту — «6PK1050» може бути й номером артикула
    // Дата випуску в запиті («2016 р.в.», «06.2015») — окремо, щоб рік не став номером
    const prodQ = extractProduction(q);
    const production = intersect(sanitizeRange(input.production), prodQ.range);
    const { numbers } = extractNumbers(prodQ.rest);
    const { rest } = extractNumbers(stripVariants(prodQ.rest, this.protectedWords(prodQ.rest)));
    let tokens = foldText(rest).split(' ').filter(Boolean);

    // ---- 2. Авто, позиція, бренд
    const hint = this.vehicles.detect(tokens);
    tokens = tokens.filter((_, i) => !hint.consumed.has(i));

    const pos = extractPosition(tokens);
    // Запит разом зі словами позиції — на випадок назв на кшталт «задня фара» чи «rear light»
    const tokensWithPosition = tokens;
    tokens = pos.tokens;
    const side = input.side ?? pos.side ?? null;
    const axle = input.axle ?? pos.axle ?? null;

    let brand: string | null = null;
    tokens = tokens.filter((t) => {
      const b = this.brands.get(t);
      if (b && !brand) {
        brand = b;
        return false;
      }
      return true;
    });
    const fullTokens = tokensWithPosition.filter((t) => !(brand && this.brands.get(t) === brand));

    // Лише марка («колодки на тойоту») — деталі для всіх її моделей і питання, яка саме модель
    const makeModels = !input.modificationId && hint.makeId && hint.models.length === 0 ? this.vehicles.modelsOf(hint.makeId) : [];
    let modificationIds: number[] = [];
    if (input.modificationId) modificationIds = [input.modificationId];
    else if (hint.models.length > 0) modificationIds = await this.repo.modificationIdsForModels(hint.models.map((m) => m.id));
    else if (makeModels.length > 0) modificationIds = await this.repo.modificationIdsForModels(makeModels.map((m) => m.id));

    const clarifications: Clarification[] = [];
    if (!input.modificationId && hint.models.length > 1) {
      clarifications.push({
        type: 'vehicle',
        question: 'Яке саме авто?',
        options: hint.models.map((m) => ({ modelId: m.id, label: modelLabel(hint.makeName, m) })),
      });
    } else if (makeModels.length > 0) {
      clarifications.push({
        type: 'vehicle',
        question: `Яка модель ${hint.makeName}?`,
        options: makeModels.slice(0, MAX_MODEL_OPTIONS).map((m) => ({ modelId: m.id, label: modelLabel(null, m) })),
      });
    }

    const groups: ResultGroup[] = [];
    let variantAttrs: Attrs = {};
    let variantNote: string | null = null;
    let statsFilter: Parameters<SearchRepository['variantStats']>[0] | null = null;
    let groupHasItems = false;
    let resolvedVia: ResolvedVia = 'none';
    let partTypeCandidates: Candidate[] = [];
    let message: string | null = null;

    // ---- 3a. Пошук за номером
    let numberHits: ArticleRow[] = [];
    if (numbers.length > 0) {
      numberHits = await this.repo.findByNumbers(numbers);
      if (numberHits.length === 0 && tokens.length === 0) {
        // лише номер і точного збігу немає: шукаємо схожі (одруківка, без суфікса)
        const longest = [...numbers].sort((a, b) => b.length - a.length)[0]!;
        numberHits = await this.repo.findByNumberFuzzy(longest, 10);
        if (numberHits.length > 0) message = `Точного збігу для «${longest}» немає — показані схожі номери.`;
      }
      if (numberHits.length > 0) {
        resolvedVia = 'number';
        const cards = await this.toCards(numberHits.slice(0, limit), modificationIds, true, supplierIds, production);
        groups.push({
          kind: 'byNumber',
          title: numberHits.length === 1 ? 'Знайдено за номером' : 'Знайдено за номерами',
          partTypeId: numberHits[0]!.partTypeId,
          items: cards,
        });
        partTypeCandidates = [...new Set(numberHits.map((a) => a.partTypeId))].map((id) => ({ partTypeId: id, score: 1, matchedAlias: '' }));
      }
    }

    // ---- 3b. Пошук за назвою (якщо номер нічого не дав)
    if (groups.length === 0) {
      let chosenIds: number[] = [];
      if (input.partTypeId && this.partTypes.has(input.partTypeId)) {
        chosenIds = [input.partTypeId];
        partTypeCandidates = [{ partTypeId: input.partTypeId, score: 1, matchedAlias: '' }];
        resolvedVia = 'dictionary';
      } else if (tokens.length > 0) {
        // Точний збіг цілої фрази (зі словами позиції) має пріоритет: «задня фара» — це ліхтар, а не фара
        const full = fullTokens.length > tokens.length ? this.synonyms.match(fullTokens) : [];
        const candidates = full[0]?.score === 1 ? full : this.synonyms.match(tokens);
        const decision = decide(candidates);
        if (decision.chosen) {
          chosenIds = [decision.chosen.partTypeId];
          partTypeCandidates = [decision.chosen];
          resolvedVia = 'dictionary';
        } else if (decision.ambiguous.length > 0) {
          chosenIds = decision.ambiguous.map((c) => c.partTypeId);
          partTypeCandidates = decision.ambiguous;
          resolvedVia = 'dictionary';
          clarifications.unshift({
            type: 'partType',
            question: 'Уточніть, що саме ви шукаєте',
            options: decision.ambiguous.map((c) => ({
              partTypeId: c.partTypeId,
              label: this.partTypes.get(c.partTypeId)?.name ?? '',
              matchedAlias: c.matchedAlias,
            })),
          });
        } else if (this.classifier) {
          // ---- 4. Claude як запасний варіант
          const llm = await this.classifier.classify(q, this.catalog).catch((err: unknown) => {
            console.error('[search] Claude classify failed:', err);
            return null;
          });
          if (llm && llm.partTypeIds.length > 0) {
            chosenIds = llm.partTypeIds;
            resolvedVia = 'llm';
            partTypeCandidates = llm.partTypeIds.map((id, i) => ({
              partTypeId: id,
              score: Math.round((0.9 - i * 0.1) * 100) / 100,
              matchedAlias: '',
            }));
            if (llm.partTypeIds.length > 1) {
              clarifications.unshift({
                type: 'partType',
                question: llm.question ?? 'Уточніть, що саме ви шукаєте',
                options: llm.partTypeIds.map((id) => ({
                  partTypeId: id,
                  label: this.partTypes.get(id)?.name ?? '',
                  matchedAlias: '',
                })),
              });
            }
          }
        } else if (candidates.length > 0) {
          // Слабкі збіги без Claude — пропонуємо як «можливо, ви мали на увазі»
          partTypeCandidates = candidates.slice(0, 3);
          clarifications.unshift({
            type: 'partType',
            question: 'Можливо, ви мали на увазі',
            options: candidates.slice(0, 3).map((c) => ({
              partTypeId: c.partTypeId,
              label: this.partTypes.get(c.partTypeId)?.name ?? '',
              matchedAlias: c.matchedAlias,
            })),
          });
        }
      }

      const effSide = side ?? undefined;
      const effAxle = axle ?? undefined;
      const perType = chosenIds.length > 1 ? Math.max(6, Math.floor(limit / chosenIds.length)) : limit;
      let anyUnfitted = false;

      // Варіант деталі (ремонтний розмір, шліци, ABS…) — лише коли тип один
      const single = chosenIds.length === 1 ? this.partTypes.get(chosenIds[0]!) : undefined;
      if (single) {
        variantAttrs = {
          ...extractVariants(this.withoutVehicle(q), single.slug, single.hasAxle ? null : axle),
          ...sanitizeAttrs(single.slug, input.attrs),
        };
      }
      const attrConds = single ? toConditions(variantAttrs) : [];

      for (const id of chosenIds) {
        const type = this.partTypes.get(id);
        if (!type) continue;
        const filter = {
          partTypeIds: [id],
          supplierIds,
          side: type.hasSide ? effSide : undefined,
          axle: type.hasAxle ? effAxle : undefined,
          brand: brand ?? undefined,
          production,
          limit: perType,
        };
        const fetchRows = async (attrs: AttrCondition[]) => {
          let fitted = true;
          let rows = await this.repo.findByPartTypes({ ...filter, attrs, modificationIds });
          if (rows.length === 0 && modificationIds.length > 0) {
            rows = await this.repo.findByPartTypes({ ...filter, attrs });
            if (rows.length > 0) fitted = false;
          }
          if (rows.length === 0 && brand) {
            rows = await this.repo.findByPartTypes({ ...filter, attrs, brand: undefined, modificationIds });
          }
          return { rows, fitted };
        };
        let { rows, fitted } = await fetchRows(attrConds);
        if (rows.length === 0 && attrConds.length > 0) {
          // У постачальників параметр часто не вказано — показуємо такі, з приміткою
          ({ rows, fitted } = await fetchRows(attrConds.map((c) => ({ ...c, orMissing: true }))));
          variantNote =
            rows.length > 0
              ? 'Деталей із точно вказаним параметром не знайшли — показано ті, де параметр у постачальника не вказано. Звірте за номером або описом.'
              : `Такого варіанта (${describeAttrs(type.slug, variantAttrs)}) у каталозі поки немає.`;
        }
        if (!fitted) anyUnfitted = true;
        if (single) {
          statsFilter = { ...filter, attrs: attrConds, modificationIds: fitted ? modificationIds : [] };
          groupHasItems = rows.length > 0;
        }
        groups.push({
          kind: 'byPartType',
          title: type.name,
          partTypeId: id,
          items: await this.toCards(rows, modificationIds, false, supplierIds, production),
        });
      }

      // Уточнення сторони/осі для обраного типу
      if (chosenIds.length === 1) {
        const type = this.partTypes.get(chosenIds[0]!);
        if (type?.hasAxle && !axle) {
          clarifications.push({
            type: 'axle',
            question: 'Передня чи задня?',
            options: (['front', 'rear'] as const).map((v) => ({ value: v, label: AXLE_LABEL[v] })),
          });
        }
        if (type?.hasSide && !side) {
          clarifications.push({
            type: 'side',
            question: 'Яка сторона?',
            options: (['left', 'right'] as const).map((v) => ({ value: v, label: SIDE_LABEL[v] })),
          });
        }
        if (type && statsFilter && groupHasItems) {
          // Зміни конструкції протягом випуску: різні деталі до й після певного місяця
          if (statsFilter.modificationIds?.length && !input.productionUnknown && (!production || production.from !== production.to)) {
            const range = production ?? ANY_RANGE;
            const points = breakpointsWithin(await this.repo.productionStats(statsFilter), range);
            if (points.length > 0) {
              clarifications.push({
                type: 'production',
                question: `Коли випущено авто? Деталь змінювали з ${points.map(fmt).join(', з ')}`,
                hint: PRODUCTION_HINT,
                breakpoints: points,
                options: segments(points, range),
              });
            }
          }
          const stats = await this.repo.variantStats(statsFilter);
          clarifications.push(...variantQuestions(type.slug, variantAttrs, stats, modificationIds.length > 0));
        }
      }
      if (anyUnfitted || variantNote) {
        message = [anyUnfitted ? 'Для цього авто немає підтвердженої застосовності — показані всі варіанти, перевірте за VIN.' : null, variantNote]
          .filter(Boolean)
          .join(' ');
      }
    }

    // ---- 5. Нічого не знайшли словником — шукаємо в назвах товарів із прайсів
    // (там є й те, чого немає в словнику: масла, автохімія, аксесуари)
    if (groups.every((g) => g.items.length === 0)) {
      const terms = nameTerms(q);
      if (terms.length > 0) {
        const rows = await this.repo.findByName(terms, supplierIds, limit);
        if (rows.length > 0) {
          groups.length = 0;
          clarifications.splice(0, clarifications.length, ...clarifications.filter((c) => c.type === 'vehicle'));
          if (resolvedVia === 'none') resolvedVia = 'dictionary';
          groups.push({
            kind: 'byPartType',
            title: 'Збіг у назвах товарів',
            partTypeId: null,
            items: await this.toCards(rows, modificationIds, false, supplierIds, production),
          });
        }
      }
    }

    const total = groups.reduce((n, g) => n + g.items.length, 0);
    const understood = groups.filter((g) => g.kind === 'byPartType' && g.partTypeId !== null).map((g) => g.title);
    if (total === 0 && !message && understood.length > 0) {
      message = 'Запит зрозуміли, але таких деталей у каталозі поки немає. Вони з’являться, коли постачальник додасть їх у прайс.';
    }
    if (total === 0 && !message) {
      message =
        numbers.length > 0
          ? 'За цим номером нічого не знайдено. Перевірте номер або спробуйте назву деталі.'
          : 'Не вдалося зрозуміти запит. Спробуйте інакше назвати деталь або вкажіть номер.';
    }

    const queryType = numbers.length > 0 && tokens.length > 0 ? 'mixed' : numbers.length > 0 ? 'number' : 'text';
    const topPartType = partTypeCandidates[0]?.partTypeId ?? null;

    await this.repo
      .logSearch({
        query: q,
        queryType,
        resolvedVia,
        resolvedPartTypeId: topPartType,
        modificationId: input.modificationId ?? null,
        resultCount: total,
        latencyMs: Date.now() - started,
      })
      .catch((err: unknown) => console.error('[search] log failed:', err));

    return {
      query: q,
      queryType,
      resolvedVia,
      interpretation: {
        numbers,
        partTypes: partTypeCandidates.map((c) => ({
          id: c.partTypeId,
          name: this.partTypes.get(c.partTypeId)?.name ?? '',
          score: c.score,
          matchedAlias: c.matchedAlias || null,
        })),
        side,
        axle,
        brand,
        production: production ? { ...production, label: productionLabel(production) } : null,
        variants: Object.entries(variantAttrs).flatMap(([key, value]) => {
          const attr = ATTRS.get(key);
          return attr ? [{ key, label: attr.label, value, valueLabel: value === '?' ? 'не знаю' : chipLabel(attr, value) }] : [];
        }),
        vehicle:
          hint.models.length > 0 || hint.makeName
            ? {
                makeName: hint.makeName,
                models: hint.models.map((m) => ({
                  id: m.id,
                  label: modelLabel(this.makeNames.get(m.makeId) ?? hint.makeName, m),
                })),
              }
            : null,
      },
      clarifications,
      groups,
      total,
      message,
    };
  }

  /** Пошук за номерами, прочитаними з фото (тільки точні збіги в базі). */
  async searchNumbersExact(numbers: string[], modificationIds: number[], supplierIds: number[] = []): Promise<ArticleCard[]> {
    await this.ensureLoaded();
    const normalized = [...new Set(numbers.map(normalizeNumber).filter((n) => n.length >= 4))];
    const rows = await this.repo.findByNumbers(normalized);
    return this.toCards(rows, modificationIds, true, supplierIds);
  }

  partTypeName(id: number): string | null {
    return this.partTypes.get(id)?.name ?? null;
  }

  private async toCards(
    rows: ArticleRow[],
    modificationIds: number[],
    withAnalogs: boolean,
    supplierIds: number[],
    production?: ProdRange | null,
  ): Promise<ArticleCard[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const analogs = await this.repo.analogsOf(ids);
    const analogIds = withAnalogs ? [...analogs.values()].flat().map((a) => a.id) : [];
    const allIds = [...new Set([...ids, ...analogIds])];
    const [fitting, offersMap] = await Promise.all([
      modificationIds.length ? this.repo.fittingSet(allIds, modificationIds, production) : Promise.resolve(new Map<number, FitInfo>()),
      this.repo.offerSummaries(allIds, supplierIds),
    ]);

    const card = (r: ArticleRow, analogCount: number): ArticleCard => ({
      ...r,
      partTypeName: this.partTypes.get(r.partTypeId)?.name ?? '',
      fits: modificationIds.length ? fitting.has(r.id) : null,
      fitNote: fitNoteOf(fitting.get(r.id)),
      analogCount,
      bestOffer: offersMap.get(r.id) ?? null,
      variants: describeVariants(this.partTypes.get(r.partTypeId)?.slug ?? '', r.attrs),
    });

    const cards = rows.map((r) => {
      const list = analogs.get(r.id) ?? [];
      const c = card(r, list.length);
      if (withAnalogs) {
        c.analogs = list.map((a) => card(a, 0)).sort((a, b) => (a.bestOffer?.priceUah ?? Infinity) - (b.bestOffer?.priceUah ?? Infinity));
      }
      return c;
    });

    // Спершу те, що підходить до авто; для пошуку за номером — оригінал вище; далі дешевші
    return cards.sort((a, b) => {
      const fa = a.fits === true ? 0 : a.fits === null ? 1 : 2;
      const fb = b.fits === true ? 0 : b.fits === null ? 1 : 2;
      if (fa !== fb) return fa - fb;
      if (withAnalogs && a.isOem !== b.isOem) return a.isOem ? -1 : 1;
      return (a.bestOffer?.priceUah ?? Infinity) - (b.bestOffer?.priceUah ?? Infinity);
    });
  }
}

/** Слова запиту для пошуку в назвах: нижній регістр, без розділювачів, корінь без закінчення */
export function nameTerms(q: string): string[] {
  const words = q
    .toLocaleLowerCase('uk-UA')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 || /\d/.test(w));
  return [...new Set(words.slice(0, 5).map((w) => (/\d/.test(w) ? w : w.length > 5 ? w.slice(0, w.length - 2) : w.length > 4 ? w.slice(0, -1) : w)))];
}

// ---------- варіанти ----------

const MAX_VARIANT_QUESTIONS = 2;

/** Відповіді з клієнта: лише відомі параметри цього типу й правдоподібні значення */
function sanitizeAttrs(slug: string, raw: Record<string, string> | undefined): Attrs {
  if (!raw) return {};
  const out: Attrs = {};
  for (const { attr } of variantsOf(slug)) {
    const v = raw[attr.key];
    if (typeof v !== 'string' || v.length === 0 || v.length > 40) continue;
    if (v === '?') out[attr.key] = v;
    else if (attr.kind === 'enum') {
      if (attr.options?.some((o) => o.value === v)) out[attr.key] = v;
    } else if (attr.kind === 'number') {
      if (/^\d{1,4}(\.\d{1,2})?$/.test(v)) out[attr.key] = String(Number(v));
    } else if (/^[\p{L}\p{N} .x/+-]+$/u.test(v)) out[attr.key] = v;
  }
  return out;
}

function toConditions(attrs: Attrs): AttrCondition[] {
  return Object.entries(attrs).flatMap(([key, value]): AttrCondition[] => {
    if (value === '?') return [];
    const pseudo = ATTRS.get(key)?.options?.find((o) => o.value === value && o.anyExcept);
    return [pseudo ? { key, notValue: pseudo.anyExcept! } : { key, value }];
  });
}

function describeAttrs(slug: string, attrs: Attrs): string {
  return variantsOf(slug)
    .flatMap(({ attr }) => (attrs[attr.key] && attrs[attr.key] !== '?' ? [`${attr.label.toLowerCase()}: ${valueLabel(attr, attrs[attr.key]!)}`] : []))
    .join(', ');
}

function sortValues(attr: VariantAttr, values: string[]): string[] {
  return attr.kind === 'number' ? values.sort((a, b) => Number(a) - Number(b)) : values.sort();
}

/**
 * Питання асистента про варіант деталі.
 * always — питаємо завжди (стан конкретного авто: капремонт, кількість шліців);
 * ifDiffers — лише коли авто обрано, а підходять різні варіанти.
 */
function variantQuestions(slug: string, current: Attrs, stats: Map<string, Map<string, number>>, vehicleChosen: boolean): Clarification[] {
  const out: Clarification[] = [];
  for (const { attr, tv } of variantsOf(slug)) {
    if (out.length >= MAX_VARIANT_QUESTIONS) break;
    const cur = current[attr.key];
    const pseudo = cur ? attr.options?.find((o) => o.value === cur && o.anyExcept) : undefined;
    if (cur && !pseudo) continue;
    const counts = stats.get(attr.key) ?? new Map<string, number>();
    const known = [...counts.keys()];
    const ask = tv.ask === 'always' || (vehicleChosen && known.length >= 2);
    if (!ask) continue;

    let options: Array<{ value: string; label: string; count: number | null }>;
    if (attr.kind === 'enum') {
      options = (attr.options ?? [])
        .filter((o) => !o.anyExcept && o.value !== pseudo?.anyExcept)
        .filter((o) => tv.ask === 'always' || counts.has(o.value))
        .map((o) => ({ value: o.value, label: o.label, count: counts.get(o.value) ?? null }));
    } else {
      const common = tv.ask === 'always' ? (tv.common ?? attr.common ?? []) : [];
      const values = sortValues(attr, [...new Set([...known, ...common])]).slice(0, 12);
      options = values.map((v) => ({ value: v, label: valueLabel(attr, v), count: counts.get(v) ?? null }));
    }
    if (options.length === 0 && attr.kind !== 'number') continue;
    out.push({
      type: 'variant',
      key: attr.key,
      label: attr.label,
      question: pseudo ? `${attr.label}: який саме?` : (tv.question ?? attr.question),
      hint: tv.hint ?? attr.hint,
      kind: attr.kind,
      unit: attr.unit ?? null,
      options,
      allowInput: attr.kind === 'number',
      range: tv.range ?? attr.range ?? null,
    });
  }
  return out;
}

/** «з 06.2015 · з шасі № …» — обмеження деталі для обраного авто */
function fitNoteOf(f: FitInfo | undefined): string | null {
  if (!f) return null;
  return [rangeLabel(f.prodFrom, f.prodTo), f.note].filter(Boolean).join(' · ') || null;
}
