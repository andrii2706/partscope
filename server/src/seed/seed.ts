/**
 * Наповнення бази: розділи, типи деталей зі словником синонімів, авто,
 * демо-артикули з крос-номерами, застосовністю і пропозиціями.
 *
 *   npm run db:seed             — повне перезаповнення (довідники + демо-дані + демо-СТО)
 *   npm run db:seed -- --keep   — зберегти синоніми, додані з адмінки
 *   npm run db:seed -- --force  — перезаповнити, навіть якщо в базі вже є справжні СТО
 *
 * УВАГА: seed повністю очищає базу, зокрема кабінети СТО, авто й записи.
 */
import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { notInArray, sql } from 'drizzle-orm';
import { config, describeDatabase, explainDbError } from '../config.js';
import { db, pool } from '../db/client.js';
import {
  articleCrosses,
  articles,
  bookings,
  cars,
  categories,
  diagramHotspots,
  notifications,
  diagrams,
  fitments,
  offers,
  partAliases,
  partTypes,
  searchLogs,
  stations,
  suppliers,
  users,
  vehicleMakes,
  vehicleModels,
  vehicleModifications,
  searchWallets,
  searchCharges,
  payments,
} from '../db/schema.js';
import { DEFAULT_WORK_HOURS, stationToday } from '../booking/slots.js';
import { hashPassword } from '../lib/crypto.js';
import { addDays, zonedToUtc } from '../lib/time.js';
import { planNewBooking } from '../notify/format.js';
import { DEMO_DIAGRAMS } from './demoDiagrams.js';
import { DEMO_DRIVER_EMAIL, DEMO_EMAIL, DEMO_PASSWORD, DEMO_SHOP_EMAIL } from './demoConstants.js';
import { STORE_PRESETS } from '../suppliers/stores.js';
import { normalizeNumber, normalizeText } from '../search/normalize.js';
import { changeMonth, generateArticles, rng, SUPPLIERS, type GroupDef } from './articles.js';
import { mergedAliases } from './aliasesExtra.js';
import { CATEGORIES, type AliasKind } from './partTypes.js';
import { ENGINES, MAKES, type OemSpec } from './vehicles.js';

const keepAdminAliases = process.argv.includes('--keep');
const force = process.argv.includes('--force');
/** --no-demo: лише словник, авто, загальні схеми й магазини — без вигаданих деталей, цін і демо-СТО */
const withDemo = !process.argv.includes('--no-demo');

async function chunked<T>(rows: T[], size: number, fn: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size));
}

function parseAlias(raw: string): { alias: string; weight: number } {
  const [alias, w] = raw.split('@');
  return { alias: alias!.trim(), weight: w ? Number(w) : 1 };
}

async function main() {
  console.log(`База: ${describeDatabase()} (адреса з: ${config.databaseUrlSource})`);
  console.time('seed');

  // Захист від випадкового стирання справжніх кабінетів СТО
  const [{ realUsers } = { realUsers: 0 }] = await db
    .select({ realUsers: sql<number>`count(*)::int` })
    .from(users)
    .where(notInArray(users.email, [DEMO_EMAIL, DEMO_SHOP_EMAIL, DEMO_DRIVER_EMAIL]));
  if (realUsers > 0 && !force) {
    throw new Error(
      `У базі вже є ${realUsers} справжніх користувач(ів) — seed стер би їхні кабінети, авто, записи й оплати. ` +
        'Якщо це справді треба: npm run db:seed -- --force',
    );
  }

  let savedAliases: Array<{ partTypeSlug: string; alias: string; normalized: string; kind: AliasKind; source: 'admin' | 'search-log' }> = [];
  if (keepAdminAliases) {
    const res = await pool.query(
      `select pt.slug, a.alias, a.normalized, a.kind, a.source from part_aliases a join part_types pt on pt.id = a.part_type_id where a.source <> 'seed'`,
    );
    savedAliases = res.rows.map((r) => ({ partTypeSlug: r.slug, alias: r.alias, normalized: r.normalized, kind: r.kind, source: r.source }));
    console.log(`Збережено ${savedAliases.length} синонімів з адмінки`);
  }

  await db.execute(sql`truncate ${searchLogs}, ${offers}, ${fitments}, ${articleCrosses}, ${articles},
    ${partAliases}, ${partTypes}, ${categories}, ${vehicleModifications}, ${vehicleModels}, ${vehicleMakes},
    ${suppliers}, ${stations}, ${users}, ${cars}, ${bookings}, ${diagrams}, ${diagramHotspots}, ${notifications}, ${searchWallets}, ${searchCharges}, ${payments} restart identity cascade`);

  // ---------- Каталог і словник ----------
  const typeIdBySlug = new Map<string, number>();
  const categoryBySlug = new Map<string, (typeof CATEGORIES)[number]>();
  let aliasCount = 0;
  for (const [i, c] of CATEGORIES.entries()) {
    categoryBySlug.set(c.slug, c);
    const [cat] = await db.insert(categories).values({ slug: c.slug, name: c.name, sortOrder: i }).returning();
    for (const t of c.types) {
      const [pt] = await db
        .insert(partTypes)
        .values({
          slug: t.slug,
          name: t.name,
          nameEn: t.nameEn,
          categoryId: cat!.id,
          hasSide: !!t.side,
          hasAxle: !!t.axle,
        })
        .returning();
      typeIdBySlug.set(t.slug, pt!.id);

      const rows = Object.entries(mergedAliases(t)).flatMap(([kind, list]) =>
        (list ?? []).map((raw) => {
          const { alias, weight } = parseAlias(raw);
          return { partTypeId: pt!.id, alias, normalized: normalizeText(alias), kind: kind as AliasKind, weight };
        }),
      );
      const valid = rows.filter((r) => r.normalized);
      if (valid.length) {
        const inserted = await db.insert(partAliases).values(valid).onConflictDoNothing().returning({ id: partAliases.id });
        aliasCount += inserted.length;
      }
    }
  }
  if (savedAliases.length) {
    const rows = savedAliases
      .filter((a) => typeIdBySlug.has(a.partTypeSlug))
      .map((a) => ({ partTypeId: typeIdBySlug.get(a.partTypeSlug)!, alias: a.alias, normalized: a.normalized, kind: a.kind, source: a.source }));
    if (rows.length) await db.insert(partAliases).values(rows).onConflictDoNothing();
  }
  console.log(`Типів деталей: ${typeIdBySlug.size}, синонімів: ${aliasCount}`);

  // ---------- Авто ----------
  // Спільна платформа чи мотор (DV6 у Peugeot, Ford і Mini; K9K у Renault і Nissan) — одна група деталей
  const platformMods = new Map<string, { oem: OemSpec; ids: number[]; electric: boolean }>();
  const engineMods = new Map<string, { oem: OemSpec; ids: number[]; fuel: 'petrol' | 'diesel' }>();
  let modCount = 0;
  const modelIdByKey = new Map<string, number>();
  const modIdByKey = new Map<string, number>();
  const modYears = new Map<number, { from: number; to: number | null }>();
  for (const mk of MAKES) {
    const [make] = await db.insert(vehicleMakes).values({ name: mk.name, country: mk.country, aliases: mk.aliases, wmi: mk.wmi }).returning();
    for (const md of mk.models) {
      const [model] = await db
        .insert(vehicleModels)
        .values({
          makeId: make!.id,
          name: md.name,
          generation: md.generation,
          yearFrom: md.from,
          yearTo: md.to,
          aliases: md.aliases,
          vinCodes: md.vinCodes,
        })
        .returning();
      modelIdByKey.set(`${mk.name}|${md.generation}`, model!.id);
      for (const m of md.mods) {
        const [mod] = await db
          .insert(vehicleModifications)
          .values({
            modelId: model!.id,
            name: m.name,
            engineFamily: m.engine,
            fuel: m.fuel,
            powerHp: m.hp,
            displacementCc: m.cc,
            yearFrom: m.from,
            yearTo: m.to,
          })
          .returning();
        modCount++;
        modYears.set(mod!.id, { from: m.from, to: m.to ?? null });
        modIdByKey.set(`${mk.name}|${md.generation}|${m.name}`, mod!.id);
        const oem = md.oem ?? mk.oem;
        const p = platformMods.get(md.platform) ?? { oem, ids: [], electric: true };
        p.ids.push(mod!.id);
        p.electric &&= m.fuel === 'electric';
        platformMods.set(md.platform, p);
        // У електромобіля немає двигунних деталей (свічок, ГРМ, фільтрів масла); гібрид — бензиновий мотор
        if (m.fuel !== 'electric') {
          const e = engineMods.get(m.engine) ?? { oem, ids: [], fuel: m.fuel === 'diesel' ? 'diesel' : 'petrol' };
          e.ids.push(mod!.id);
          engineMods.set(m.engine, e);
        }
      }
    }
  }
  console.log(`Марок: ${MAKES.length}, модифікацій: ${modCount}`);

  // ---------- Демо-артикули ----------
  const platformGroups: GroupDef[] = [...platformMods].map(([key, v]) => ({
    key,
    oem: v.oem,
    modIds: v.ids,
    fuel: v.electric ? 'electric' : 'mixed',
  }));
  // Інтернет-магазини (Exist.ua, DOK.ua): цін немає, лише кнопка «Знайти на …» у картці деталі.
  // Свої персональні ціни СТО підключає прайсом через кабінет (шаблон «Exist.ua» / «DOK.ua»).
  for (const p of STORE_PRESETS) {
    await db.insert(suppliers).values({
      name: p.name,
      kind: 'catalog',
      connector: 'link',
      website: p.website,
      searchUrl: p.searchUrl,
      description: `${p.description}. Ціни — на сайті магазину`,
      defaultDeliveryDays: p.defaultDeliveryDays,
    });
  }

  if (withDemo) {
    const engineGroups: GroupDef[] = [...engineMods].map(([key, v]) => ({ key, oem: v.oem, modIds: v.ids, fuel: v.fuel, engine: ENGINES[key] }));
    const generated = generateArticles(CATEGORIES, platformGroups, engineGroups);

    const seen = new Set<string>();
    const articleRows: Array<typeof articles.$inferInsert & { _key: string; _price: number }> = [];
    for (const g of generated) {
      for (const a of g.articles) {
        const nn = normalizeNumber(a.number);
        const uniq = `${a.brand}|${nn}`;
        if (seen.has(uniq)) continue;
        seen.add(uniq);
        articleRows.push({
          _key: a.key,
          _price: a.price,
          brand: a.brand,
          number: a.number,
          numberNormalized: nn,
          partTypeId: typeIdBySlug.get(a.partTypeSlug)!,
          name: a.name,
          side: a.side,
          axle: a.axle,
          isOem: a.isOem,
          isDemo: true,
          attrs: a.attrs,
        });
      }
    }

    const idByKey = new Map<string, number>();
    await chunked(articleRows, 1000, async (chunk) => {
      const inserted = await db
        .insert(articles)
        .values(chunk.map(({ _key, _price, ...r }) => r))
        .returning({ id: articles.id });
      inserted.forEach((row, i) => idByKey.set(chunk[i]!._key, row.id));
    });

    const crossRows: Array<typeof articleCrosses.$inferInsert> = [];
    const fitRows: Array<typeof fitments.$inferInsert> = [];
    for (const g of generated) {
      const ids = g.articles.map((a) => idByKey.get(a.key)).filter((x): x is number => x !== undefined);
      for (const a of ids) {
        for (const b of ids) if (a !== b) crossRows.push({ articleId: a, analogId: b });
        for (const m of g.modIds) {
          if (!g.change) {
            fitRows.push({ articleId: a, modificationId: m });
            continue;
          }
          // Зміна конструкції посеред випуску: стара деталь — до місяця зміни, нова — з нього
          const y = modYears.get(m);
          const slug = g.articles[0]!.partTypeSlug;
          const at = y ? changeMonth(m, slug, y.from, y.to) : null;
          if (at === null) {
            if (g.change === 'late') fitRows.push({ articleId: a, modificationId: m });
            continue;
          }
          fitRows.push(
            g.change === 'early'
              ? { articleId: a, modificationId: m, prodTo: at % 100 === 1 ? (Math.floor(at / 100) - 1) * 100 + 12 : at - 1 }
              : { articleId: a, modificationId: m, prodFrom: at },
          );
        }
      }
    }
    await chunked(crossRows, 5000, (c) => db.insert(articleCrosses).values(c).onConflictDoNothing());
    await chunked(fitRows, 5000, (c) => db.insert(fitments).values(c).onConflictDoNothing());

    // Постачальники каталогу платформи (демо — ціни згенеровані)
    const supplierIdByName = new Map<string, number>();
    for (const s of SUPPLIERS) {
      const [row] = await db
        .insert(suppliers)
        .values({
          name: s.name,
          kind: 'catalog',
          connector: 'demo',
          city: s.city,
          description: s.description,
          defaultDeliveryDays: s.delivery,
          isDemo: true,
          lastSyncStatus: 'ok',
          lastSyncAt: new Date(),
          lastSyncMessage: 'Демо-ціни з seed',
        })
        .returning({ id: suppliers.id });
      supplierIdByName.set(s.name, row!.id);
    }

    const offerRows: Array<typeof offers.$inferInsert> = [];
    for (const a of articleRows) {
      const id = idByKey.get(a._key);
      if (!id) continue;
      const rand = rng(`offers|${a._key}`);
      for (const s of SUPPLIERS) {
        if (rand() < 0.35) continue; // не в кожного постачальника є кожна позиція
        const priceUah = Math.round((a._price * (0.92 + rand() * 0.2)) / 10) * 10;
        const quantity = s.delivery >= 5 ? 10 + Math.floor(rand() * 40) : Math.floor(rand() * 9);
        offerRows.push({ articleId: id, supplierId: supplierIdByName.get(s.name)!, priceUah, quantity, deliveryDays: s.delivery });
      }
    }
    await chunked(offerRows, 5000, (c) => db.insert(offers).values(c));

    console.log(
      `Артикулів: ${articleRows.length}, крос-зв'язків: ${crossRows.length}, застосовностей: ${fitRows.length}, пропозицій: ${offerRows.length}`,
    );
    await seedDemoStation(modIdByKey);
  } else {
    console.log('Без демо-даних (--no-demo): деталі й ціни з’являться з підключених прайсів');
  }
  await seedDemoDiagrams(typeIdBySlug);
  console.timeEnd('seed');
}

main()
  .catch((err) => {
    const hint = explainDbError(err);
    console.error(hint ? `\n✖ ${hint}\n` : err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());

// ===================== Демо-СТО =====================

async function seedDemoStation(modIdByKey: Map<string, number>) {
  const [station] = await db
    .insert(stations)
    .values({
      name: 'Демо СТО «Гараж на Стрийській»',
      slug: 'demo',
      city: 'Львів',
      address: 'вул. Стрийська, 1 (демо)',
      phone: '+380 00 000 00 00',
      workHours: DEFAULT_WORK_HOURS,
      slotMinutes: 60,
      bays: 2,
      // Сповіщення в мок-режимі: Telegram «підключено», SMS клієнтам увімкнено — усе видно в журналі кабінету
      notify: { newBookingTelegram: true, newBookingSms: false, smsPhone: null, clientSms: true },
      telegramChatId: 'mock-demo',
      telegramChatTitle: 'Тестовий чат (мок)',
      // Демо-кабінет з оплаченою підпискою на рік — пошук без обмежень
      subscriptionUntil: new Date(Date.now() + 365 * 86400_000),
    })
    .returning();
  // Демо-магазин автозапчастин (без записів на ремонт), підписка в пробному періоді
  const [shop] = await db
    .insert(stations)
    .values({
      kind: 'shop',
      name: 'Демо-магазин «Деталь на Городоцькій»',
      slug: 'demo-shop',
      city: 'Львів',
      workHours: DEFAULT_WORK_HOURS,
      onlineBooking: false,
      trialUntil: new Date(Date.now() + 14 * 86400_000),
    })
    .returning();
  await db.insert(users).values([
    { stationId: shop!.id, email: DEMO_SHOP_EMAIL, name: 'Демо Продавець', passwordHash: await hashPassword(DEMO_PASSWORD), role: 'owner' },
    // Особистий кабінет водія: 3 безкоштовні пошуки, далі пакети
    { stationId: null, email: DEMO_DRIVER_EMAIL, name: 'Демо Водій', passwordHash: await hashPassword(DEMO_PASSWORD), role: 'owner' },
  ]);
  await db.insert(users).values({
    stationId: station!.id,
    email: DEMO_EMAIL,
    name: 'Демо Майстер',
    passwordHash: await hashPassword(DEMO_PASSWORD),
    role: 'owner',
  });
  const carRows = await db
    .insert(cars)
    .values([
      {
        stationId: station!.id,
        title: 'Audi A4 B9 2.0 TFSI',
        plate: 'BC 1234 AB',
        modificationId: modIdByKey.get('Audi|B9 (8W)|2.0 TFSI (190 к.с.)') ?? null,
        year: 2018,
        mileageKm: 142000,
        ownerName: 'Остап (демо)',
        ownerPhone: '+380 00 000 00 01',
        notes: 'Стукає спереду справа на ямах',
      },
      {
        stationId: station!.id,
        title: 'VW Golf 7 1.4 TSI',
        plate: 'BC 7777 CE',
        modificationId: modIdByKey.get('Volkswagen|VII (Mk7)|1.4 TSI (125 к.с.)') ?? null,
        year: 2016,
        mileageKm: 98000,
        ownerName: 'Марта (демо)',
        ownerPhone: '+380 00 000 00 02',
      },
      {
        stationId: station!.id,
        title: 'BMW 330i GT F34',
        plate: 'BC 3300 GT',
        modificationId: modIdByKey.get('BMW|F34|330i GT (252 к.с.)') ?? null,
        year: 2017,
        mileageKm: 120500,
        ownerName: 'Андрій (демо)',
        ownerPhone: '+380 00 000 00 03',
      },
    ])
    .returning({ id: cars.id, title: cars.title, ownerName: cars.ownerName, ownerPhone: cars.ownerPhone });

  const today = stationToday(station!);
  const at = (days: number, time: string) => zonedToUtc(addDays(today, days), time, station!.timezone);
  const hour = 3600_000;
  const book = (carIdx: number, days: number, time: string, status: 'new' | 'confirmed' | 'done', comment: string) => {
    const c = carRows[carIdx]!;
    const start = at(days, time);
    return {
      stationId: station!.id,
      carId: c.id,
      clientName: c.ownerName ?? 'Клієнт',
      clientPhone: c.ownerPhone ?? '',
      carText: c.title,
      comment,
      startAt: start,
      endAt: new Date(start.getTime() + hour),
      status,
      source: 'manual' as const,
    };
  };
  const inserted = await db
    .insert(bookings)
    .values([
      book(0, 1, '10:00', 'confirmed', 'Діагностика ходової, заміна стійок стабілізатора'),
      book(1, 1, '12:00', 'confirmed', 'ТО: масло, фільтри'),
      book(2, 2, '09:00', 'confirmed', 'Заміна колодок і дисків спереду'),
      book(0, -7, '11:00', 'done', 'Заміна масла'),
      {
        stationId: station!.id,
        clientName: 'Онлайн-клієнт (демо)',
        clientPhone: '+380 00 000 00 09',
        carText: 'Skoda Octavia A7',
        comment: 'Скрипить при гальмуванні',
        startAt: at(1, '15:00'),
        endAt: new Date(at(1, '15:00').getTime() + hour),
        status: 'new' as const,
        source: 'online' as const,
      },
    ])
    .returning();
  // Як виглядало б сповіщення про онлайн-запис (мок)
  for (const b of inserted.filter((x) => x.source === 'online')) {
    for (const m of planNewBooking(station!, b, config.publicUrl)) {
      await db.insert(notifications).values({
        stationId: station!.id,
        bookingId: b.id,
        event: m.event,
        audience: m.audience,
        channel: m.channel,
        recipient: m.recipient ?? m.recipientRaw,
        text: m.text,
        buttons: m.buttons ?? null,
        provider: 'mock',
        status: 'sent',
        createdAt: new Date(Date.now() - 20 * 60_000),
      });
    }
  }
  console.log(`Демо-СТО: вхід ${DEMO_EMAIL} / ${DEMO_PASSWORD}, сторінка запису /s/demo`);
}

// ===================== Демо-схема =====================

/**
 * Загальні схеми вузлів, які ми намалювали самі (не схеми виробника): показуються для будь-якого авто,
 * поки для моделі немає власної схеми. Справжні схеми додаються в адмінці → «Схеми».
 */
async function seedDemoDiagrams(typeIdBySlug: Map<string, number>) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const dir = path.join(config.uploadDir, 'diagrams');
  mkdirSync(dir, { recursive: true });
  const pct = (v: number, of: number) => Math.round((v / of) * 1000) / 10;
  for (const def of DEMO_DIAGRAMS) {
    copyFileSync(path.join(here, 'assets', def.file), path.join(dir, def.file));
    const [d] = await db
      .insert(diagrams)
      .values({
        modelId: null,
        title: def.title,
        imageUrl: `/uploads/diagrams/${def.file}`,
        source: 'Загальна схема PartScope — не схема виробника',
        isDemo: false,
      })
      .returning();
    await db.insert(diagramHotspots).values(
      def.spots.map(([label, x, y, lx, ly, slug]) => ({
        diagramId: d!.id,
        label,
        x: pct(x, def.width),
        y: pct(y, def.height),
        labelX: lx === null ? null : pct(lx, def.width),
        labelY: ly === null ? null : pct(ly, def.height),
        partTypeId: typeIdBySlug.get(slug) ?? null,
        side: def.side,
        axle: def.axle,
      })),
    );
  }
  console.log(`Загальні схеми: ${DEMO_DIAGRAMS.length} (${DEMO_DIAGRAMS.reduce((n, d) => n + d.spots.length, 0)} позначок)`);
}
