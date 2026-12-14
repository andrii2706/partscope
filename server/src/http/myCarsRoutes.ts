/** /api/me/cars — «Мої авто» приватної особи: список своїх авто, щоб пошук одразу знав модифікацію */
import { and, count, desc, eq, sql } from 'drizzle-orm';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { requirePersonal } from '../auth/session.js';
import type { Db } from '../db/client.js';
import { userCars, vehicleModifications } from '../db/schema.js';
import { HttpError, parse } from './util.js';

export const MAX_USER_CARS = 20;
/** VIN: латиниця без I, O, Q і цифри; старі авто мають коротший номер кузова */
const VIN = /^[A-HJ-NPR-Z0-9]{11,17}$/;

const idParam = z.object({ id: z.coerce.number().int().positive() });

const carSchema = z.object({
  modificationId: z.number({ error: 'оберіть авто з каталогу' }).int().positive(),
  title: z
    .string()
    .trim()
    .max(80)
    .nullable()
    .optional()
    .transform((v) => v || null),
  vin: z
    .string()
    .trim()
    .toUpperCase()
    .nullable()
    .optional()
    .transform((v) => v || null)
    .refine((v) => v === null || VIN.test(v), 'VIN — 11–17 латинських літер і цифр (без I, O, Q)'),
});

const catalogLabel = sql<string | null>`(select concat_ws(' ', mk.name, md.name, md.generation, vm.name)
    from vehicle_modifications vm
    join vehicle_models md on md.id = vm.model_id
    join vehicle_makes mk on mk.id = md.make_id
    where vm.id = "user_cars"."modification_id")`;

export function myCarsRoutes(db: Db): Router {
  const r = Router();
  r.use(requirePersonal);
  const uid = (req: Request) => req.auth!.userId;
  const ownCar = (req: Request, id: number) => and(eq(userCars.id, id), eq(userCars.userId, uid(req)));

  async function ownedCarId(req: Request): Promise<number> {
    const { id } = parse(idParam, req.params);
    const [car] = await db.select({ id: userCars.id }).from(userCars).where(ownCar(req, id));
    if (!car) throw new HttpError(404, 'Авто не знайдено');
    return car.id;
  }

  async function assertModificationExists(id: number): Promise<void> {
    const [modification] = await db.select({ id: vehicleModifications.id }).from(vehicleModifications).where(eq(vehicleModifications.id, id));
    if (!modification) throw new HttpError(400, 'Такої модифікації немає в каталозі');
  }

  async function assertRoomForCar(req: Request): Promise<void> {
    const [row] = await db
      .select({ count: count() })
      .from(userCars)
      .where(eq(userCars.userId, uid(req)));
    if ((row?.count ?? 0) >= MAX_USER_CARS) throw new HttpError(400, `Можна зберегти до ${MAX_USER_CARS} авто`);
  }

  r.get('/', async (req, res) => {
    res.json(
      await db
        .select({ id: userCars.id, modificationId: userCars.modificationId, title: userCars.title, vin: userCars.vin, catalogLabel })
        .from(userCars)
        .where(eq(userCars.userId, uid(req)))
        .orderBy(desc(userCars.createdAt)),
    );
  });

  r.post('/', async (req, res) => {
    const body = parse(carSchema, req.body);
    await assertRoomForCar(req);
    await assertModificationExists(body.modificationId);
    const [car] = await db
      .insert(userCars)
      .values({ ...body, userId: uid(req) })
      .returning();
    res.status(201).json(car);
  });

  r.put('/:id', async (req, res) => {
    const body = parse(carSchema, req.body);
    const id = await ownedCarId(req);
    await assertModificationExists(body.modificationId);
    const [car] = await db.update(userCars).set(body).where(ownCar(req, id)).returning();
    res.json(car);
  });

  r.delete('/:id', async (req, res) => {
    const id = await ownedCarId(req);
    await db.delete(userCars).where(ownCar(req, id));
    res.json({ ok: true });
  });

  return r;
}
