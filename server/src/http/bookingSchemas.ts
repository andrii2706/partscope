/** Поля запису на СТО, спільні для онлайн-запису клієнта й запису в кабінеті */
import { z } from 'zod';
import { missingProblem } from '../booking/bookingRules.js';
import { BOOKING_KINDS, type BookingKind } from '../db/schema.js';

const PROBLEM_MAX = 1000;
const VIN_MAX = 20;
const MAX_MILEAGE_KM = 5_000_000;

const blankToNull = (v: unknown) => (typeof v === 'string' && !v.trim() ? null : v);

export const bookingDetails = {
  kind: z.enum(BOOKING_KINDS, { message: 'тип запису: планове ТО чи поломка' }),
  problem: z.preprocess(blankToNull, z.string().trim().max(PROBLEM_MAX, 'опис — до 1000 символів').nullable().optional()),
  mileageKm: z.number().int('пробіг — ціле число км').min(0).max(MAX_MILEAGE_KM).nullable().optional(),
  modificationId: z.number().int().positive().nullable().optional(),
  vin: z.preprocess(
    blankToNull,
    z
      .string()
      .trim()
      .max(VIN_MAX, 'VIN — до 20 символів')
      .transform((v) => v.toUpperCase())
      .nullable()
      .optional(),
  ),
};

/** Для «Поломки» опис обов'язковий: з нього підбираємо деталі */
export function requireProblemForRepair(booking: { kind?: BookingKind; problem?: string | null }, ctx: z.RefinementCtx): void {
  if (booking.kind && missingProblem({ kind: booking.kind, problem: booking.problem ?? null })) {
    ctx.addIssue({ code: 'custom', path: ['problem'], message: 'опишіть, що турбує' });
  }
}
