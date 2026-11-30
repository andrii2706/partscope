import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodType } from 'zod';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** Додаткові поля відповіді: { code, quota } — клієнт за ними показує, що робити далі */
    public readonly extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function parse<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new HttpError(400, first ? `${first.path.join('.') || 'запит'}: ${first.message}` : 'Некоректний запит');
  }
  return result.data;
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ ...(err.extra ?? {}), error: err.message });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: 'Некоректний запит' });
    return;
  }
  if (err && typeof err === 'object' && 'code' in err && err.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ error: 'Файл завеликий (максимум 8 МБ)' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Внутрішня помилка сервера' });
}
