import Anthropic from '@anthropic-ai/sdk';
import type { Axle, Side } from '../search/parseQuery.js';

export interface CatalogEntry {
  id: number;
  name: string;
  category: string;
  examples: string[];
}

export interface Classification {
  partTypeIds: number[];
  side: Side | null;
  axle: Axle | null;
  question: string | null;
}

export interface PhotoReading {
  /** Номери, які видно на фото/етикетці (прочитані, а не вигадані) */
  numbers: string[];
  brand: string | null;
  partTypeIds: number[];
  description: string;
}

/** Перетворює опис («стукає спереду справа на поворотах») на тип деталі з каталогу. */
export interface PartClassifier {
  classify(query: string, catalog: CatalogEntry[]): Promise<Classification | null>;
}

export interface PhotoReader {
  read(image: Buffer, mediaType: ImageMediaType, catalog: CatalogEntry[]): Promise<PhotoReading>;
}

export type ImageMediaType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';

function catalogText(catalog: CatalogEntry[]): string {
  return catalog.map((c) => `${c.id} | ${c.category} | ${c.name}${c.examples.length ? ` (${c.examples.join(', ')})` : ''}`).join('\n');
}

const SYSTEM = `Ти — досвідчений продавець автозапчастин в Україні. Твоє завдання — зрозуміти, яку деталь шукає людина, і зіставити запит з типами деталей з каталогу.
Правила:
- Обирай ЛИШЕ id з наданого каталогу. Якщо нічого не підходить — поверни порожній список.
- НІКОЛИ не вигадуй номери деталей, бренди чи артикули.
- Люди пишуть народними назвами, суржиком, російською, з одруківками, або описують симптом («стукає», «скрипить», «тече»). Для симптому поверни 1–3 найімовірніші типи і коротке уточнювальне питання українською.
- side: left/right, axle: front/rear — лише якщо це явно сказано.`;

const classifyTool: Anthropic.Tool = {
  name: 'classify_part',
  description: 'Повернути типи деталей з каталогу, що відповідають запиту',
  input_schema: {
    type: 'object',
    properties: {
      part_type_ids: { type: 'array', items: { type: 'integer' }, maxItems: 3 },
      side: { type: ['string', 'null'], enum: ['left', 'right', null] },
      axle: { type: ['string', 'null'], enum: ['front', 'rear', null] },
      question: {
        type: ['string', 'null'],
        description: 'Коротке уточнювальне питання українською, якщо варіантів кілька',
      },
    },
    required: ['part_type_ids', 'side', 'axle', 'question'],
  },
};

const photoTool: Anthropic.Tool = {
  name: 'read_part_photo',
  description: 'Результат розпізнавання фото деталі або її етикетки',
  input_schema: {
    type: 'object',
    properties: {
      numbers: {
        type: 'array',
        items: { type: 'string' },
        description: 'Номери деталі, які ЧІТКО видно на фото (етикетка, гравіювання). Не вгадуй.',
      },
      brand: { type: ['string', 'null'], description: 'Бренд, якщо видно логотип/напис' },
      part_type_ids: { type: 'array', items: { type: 'integer' }, maxItems: 3 },
      description: { type: 'string', description: 'Що зображено, 1 речення українською' },
    },
    required: ['numbers', 'brand', 'part_type_ids', 'description'],
  },
};

function toolInput<T>(message: Anthropic.Message, name: string): T | null {
  const block = message.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === name);
  if (block) return block.input as T;
  // Запасний варіант: модель відповіла JSON-текстом замість виклику інструмента
  const text = message.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('\n');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

/** Модель не підтримує примусовий виклик інструмента (tool_choice: tool / any) */
export function isForcedToolUnsupported(err: unknown): boolean {
  const e = err as { status?: number; message?: unknown } | null;
  return e?.status === 400 && /tool_choice/i.test(String(e.message ?? ''));
}

type CreateParams = Anthropic.MessageCreateParamsNonStreaming;

const validIds = (ids: unknown, catalog: CatalogEntry[]): number[] => {
  const known = new Set(catalog.map((c) => c.id));
  return Array.isArray(ids) ? ids.filter((x): x is number => typeof x === 'number' && known.has(x)) : [];
};
const asSide = (v: unknown): Side | null => (v === 'left' || v === 'right' ? v : null);
const asAxle = (v: unknown): Axle | null => (v === 'front' || v === 'rear' ? v : null);

export class ClaudeService implements PartClassifier, PhotoReader {
  private client: Anthropic;
  /** Деякі моделі не дозволяють примусовий виклик інструмента — тоді просимо словами */
  private forcedToolUnsupported = false;

  constructor(
    apiKey: string,
    private readonly model: string,
  ) {
    this.client = new Anthropic({ apiKey });
  }

  /**
   * Запит, у якому модель має відповісти викликом інструмента.
   * Спершу tool_choice: tool; якщо модель його не підтримує — tool_choice: auto з явною вимогою.
   */
  private async callTool(params: Omit<CreateParams, 'tool_choice'>, toolName: string): Promise<Anthropic.Message> {
    if (!this.forcedToolUnsupported) {
      try {
        return await this.client.messages.create({ ...params, tool_choice: { type: 'tool', name: toolName } });
      } catch (err) {
        if (!isForcedToolUnsupported(err)) throw err;
        this.forcedToolUnsupported = true;
        console.warn(`[claude] модель ${this.model} не підтримує примусовий виклик інструмента — перемикаюсь на tool_choice: auto`);
      }
    }
    const instruction = `Відповідай лише викликом інструмента ${toolName}, без тексту.`;
    const system = Array.isArray(params.system)
      ? [...params.system, { type: 'text' as const, text: instruction }]
      : `${params.system ?? ''}\n\n${instruction}`;
    return this.client.messages.create({ ...params, system, max_tokens: Math.max(params.max_tokens, 1024), tool_choice: { type: 'auto' } });
  }

  async classify(query: string, catalog: CatalogEntry[]): Promise<Classification | null> {
    const message = await this.callTool(
      {
        model: this.model,
        max_tokens: 400,
        system: [
          { type: 'text', text: SYSTEM },
          // Каталог стабільний між запитами — кешуємо
          { type: 'text', text: `Каталог (id | розділ | назва):\n${catalogText(catalog)}`, cache_control: { type: 'ephemeral' } },
        ],
        tools: [classifyTool],
        messages: [{ role: 'user', content: `Запит покупця: «${query}»` }],
      },
      classifyTool.name,
    );
    const out = toolInput<Record<string, unknown>>(message, classifyTool.name);
    if (!out) return null;
    return {
      partTypeIds: validIds(out.part_type_ids, catalog),
      side: asSide(out.side),
      axle: asAxle(out.axle),
      question: typeof out.question === 'string' && out.question.trim() ? out.question.trim() : null,
    };
  }

  async read(image: Buffer, mediaType: ImageMediaType, catalog: CatalogEntry[]): Promise<PhotoReading> {
    const message = await this.callTool(
      {
        model: this.model,
        max_tokens: 500,
        system: [
          { type: 'text', text: SYSTEM },
          { type: 'text', text: `Каталог (id | розділ | назва):\n${catalogText(catalog)}`, cache_control: { type: 'ephemeral' } },
        ],
        tools: [photoTool],
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: mediaType, data: image.toString('base64') } },
              {
                type: 'text',
                text: 'Що це за деталь? Перепиши номери, які чітко видно на деталі чи етикетці.',
              },
            ],
          },
        ],
      },
      photoTool.name,
    );
    const out = toolInput<Record<string, unknown>>(message, photoTool.name);
    return {
      numbers: Array.isArray(out?.numbers) ? out.numbers.filter((n): n is string => typeof n === 'string') : [],
      brand: typeof out?.brand === 'string' ? out.brand : null,
      partTypeIds: validIds(out?.part_type_ids, catalog),
      description: typeof out?.description === 'string' ? out.description : '',
    };
  }
}
