import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { personalUser, stoOwner, supplierOwner, supplierStaff } from '../../test/httpHarness.js';
import { HttpError } from '../http/util.js';
import { requireOwner, requirePersonal, requireStationKind, type AuthInfo } from './session.js';

type Middleware = (req: Request, res: Response, next: () => void) => void;

/** Викликає middleware і повертає помилку, якою воно відмовило (або null, якщо пропустило далі) */
function rejectionOf(middleware: Middleware, auth: AuthInfo | null): HttpError | null {
  const next = vi.fn();
  try {
    middleware({ auth } as Request, {} as Response, next);
  } catch (err) {
    return err as HttpError;
  }
  expect(next).toHaveBeenCalledOnce();
  return null;
}

describe('requireStationKind — розділи за типом кабінету', () => {
  it('пропускає кабінет СТО в розділи СТО', () => {
    expect(rejectionOf(requireStationKind('sto'), stoOwner)).toBeNull();
  });

  it('пропускає кабінет постачальника в розділи постачальника', () => {
    expect(rejectionOf(requireStationKind('shop'), supplierOwner)).toBeNull();
  });

  it('не пускає постачальника в розділи СТО', () => {
    const err = rejectionOf(requireStationKind('sto'), supplierOwner);
    expect(err?.status).toBe(403);
    expect(err?.message).toBe('Цей розділ доступний лише для кабінету СТО');
  });

  it('не пускає СТО в розділи постачальника', () => {
    const err = rejectionOf(requireStationKind('shop'), stoOwner);
    expect(err?.status).toBe(403);
    expect(err?.message).toBe('Цей розділ доступний лише для кабінету постачальника');
  });

  it('особистий кабінет — 403', () => {
    expect(rejectionOf(requireStationKind('sto'), personalUser)?.status).toBe(403);
  });

  it('без входу — 401', () => {
    expect(rejectionOf(requireStationKind('shop'), null)?.status).toBe(401);
  });
});

describe('requireOwner', () => {
  it('працівнику постачальника пояснює, що це для власника кабінету (не «власника СТО»)', () => {
    const err = rejectionOf(requireOwner, supplierStaff);
    expect(err?.status).toBe(403);
    expect(err?.message).toBe('Доступно лише власнику кабінету');
  });

  it('пропускає власника', () => {
    expect(rejectionOf(requireOwner, supplierOwner)).toBeNull();
  });
});

describe('requirePersonal — розділи особистого кабінету', () => {
  it('пропускає приватну особу', () => {
    expect(rejectionOf(requirePersonal, personalUser)).toBeNull();
  });

  it('бізнес-кабінету — 403 з поясненням', () => {
    const err = rejectionOf(requirePersonal, stoOwner);
    expect(err?.status).toBe(403);
    expect(err?.message).toBe('Цей розділ доступний лише в особистому кабінеті');
  });

  it('без входу — 401', () => {
    expect(rejectionOf(requirePersonal, null)?.status).toBe(401);
  });
});
