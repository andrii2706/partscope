/** Код помилки PostgreSQL (SQLSTATE): з помилки драйвера або з її cause — drizzle загортає помилки запитів */
export function pgErrorCode(err: unknown): string | undefined {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code ?? e?.cause?.code;
}

export const UNIQUE_VIOLATION = '23505';
