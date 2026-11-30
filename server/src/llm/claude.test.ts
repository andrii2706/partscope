import { describe, expect, it, vi } from 'vitest';
import { ClaudeService, isForcedToolUnsupported, type CatalogEntry } from './claude.js';

const CATALOG: CatalogEntry[] = [{ id: 7, category: 'Підвіска', name: 'Стійка стабілізатора', examples: ['стійка стаба'] }];

const toolReply = (input: object) => ({ content: [{ type: 'tool_use', id: 't1', name: 'classify_part', input }] });

function withFakeClient(create: (p: Record<string, unknown>) => unknown) {
  const svc = new ClaudeService('test-key', 'some-model');
  const fn = vi.fn(async (p: Record<string, unknown>) => create(p));
  (svc as unknown as { client: unknown }).client = { messages: { create: fn } };
  return { svc, fn };
}

describe('Claude: моделі без примусового виклику інструмента', () => {
  it('розпізнає помилку API', () => {
    expect(isForcedToolUnsupported({ status: 400, message: '400 tool_choice: type "tool" and "any" are not supported for this model.' })).toBe(true);
    expect(isForcedToolUnsupported({ status: 400, message: 'max_tokens too large' })).toBe(false);
    expect(isForcedToolUnsupported({ status: 401, message: 'tool_choice' })).toBe(false);
  });

  it('перемикається на tool_choice: auto і далі одразу питає так', async () => {
    const { svc, fn } = withFakeClient((p) => {
      if ((p.tool_choice as { type: string }).type === 'tool') {
        throw Object.assign(new Error('400 tool_choice: type "tool" and "any" are not supported for this model.'), { status: 400 });
      }
      return toolReply({ part_type_ids: [7, 999], side: 'left', axle: 'front', question: '' });
    });
    const r = await svc.classify('стійка стаба', CATALOG);
    expect(r).toEqual({ partTypeIds: [7], side: 'left', axle: 'front', question: null });
    expect(fn).toHaveBeenCalledTimes(2);
    await svc.classify('ще раз', CATALOG);
    expect(fn).toHaveBeenCalledTimes(3);
    expect((fn.mock.calls[2]![0].tool_choice as { type: string }).type).toBe('auto');
  });

  it('JSON текстом замість виклику інструмента теж приймається', async () => {
    const { svc } = withFakeClient(() => ({ content: [{ type: 'text', text: 'Ось: {"part_type_ids":[7],"side":null,"axle":null}' }] }));
    expect((await svc.classify('стійка', CATALOG))?.partTypeIds).toEqual([7]);
  });

  it('інші помилки не ковтаються', async () => {
    const { svc } = withFakeClient(() => {
      throw Object.assign(new Error('401 invalid x-api-key'), { status: 401 });
    });
    await expect(svc.classify('стійка', CATALOG)).rejects.toThrow(/invalid x-api-key/);
  });
});
