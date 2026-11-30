import { Router } from 'express';
import { z } from 'zod';
import { actorOf } from '../billing/actor.js';
import { createPayment, markCancelled, markPaid, paymentOf, paymentsOf, productsFor, providerFor } from '../billing/payments.js';
import { getPricing } from '../billing/pricing.js';
import { quotaStatus, searchHistory } from '../billing/quota.js';
import { requireUser } from '../auth/session.js';
import { config } from '../config.js';
import type { Db } from '../db/client.js';
import { HttpError, parse } from './util.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });

export function billingRoutes(db: Db): Router {
  const r = Router();

  /** Публічні тарифи: скільки безкоштовно, пакети, підписка */
  r.get('/pricing', async (_req, res) => {
    const p = await getPricing(db);
    res.json({
      freeSearches: p.freeSearches,
      packs: p.packs,
      subscription: p.subscription,
      trialDays: p.trialDays,
      provider: config.paymentProvider,
    });
  });

  /** Скільки пошуків лишилось / до коли підписка */
  r.get('/status', async (req, res) => {
    const actor = actorOf(req, null);
    res.json({ actor: actor.type, quota: await quotaStatus(db, actor), products: actor.type === 'guest' ? [] : await productsFor(db, actor) });
  });

  r.get('/history', requireUser, async (req, res) => {
    res.json(await searchHistory(db, actorOf(req, null)));
  });

  r.get('/payments', requireUser, async (req, res) => {
    res.json(await paymentsOf(db, actorOf(req, null)));
  });

  r.post('/checkout', requireUser, async (req, res) => {
    const body = parse(z.object({ product: z.string().max(40), returnTo: z.string().max(200).optional() }), req.body);
    const actor = actorOf(req, null);
    if (actor.type === 'business' && req.auth?.role !== 'owner') throw new HttpError(403, 'Оплачувати підписку може лише власник кабінету');
    const payment = await createPayment(db, actor, body.product, config.paymentProvider);
    // Повертаємось лише на сторінки PartScope
    const returnTo = body.returnTo && /^\/[a-zA-Z0-9/_?=&.%-]*$/.test(body.returnTo) && !body.returnTo.startsWith('//') ? body.returnTo : '/';
    const { url } = await providerFor(payment.provider).createCheckout(payment, returnTo);
    res.status(201).json({ paymentId: payment.id, url });
  });

  r.get('/payments/:id', requireUser, async (req, res) => {
    const { id } = parse(idParam, req.params);
    res.json(await paymentOf(db, actorOf(req, null), id));
  });

  /** Тестова оплата: підтвердити чи скасувати без реальних грошей */
  r.post('/payments/:id/test', requireUser, async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { result } = parse(z.object({ result: z.enum(['paid', 'cancelled']) }), req.body);
    const payment = await paymentOf(db, actorOf(req, null), id);
    if (payment.provider !== 'test' || config.paymentProvider !== 'test') throw new HttpError(400, 'Це не тестова оплата');
    if (result === 'paid') await markPaid(db, id, `test-${Date.now()}`);
    else await markCancelled(db, id);
    res.json({ payment: await paymentOf(db, actorOf(req, null), id), quota: await quotaStatus(db, actorOf(req, null)) });
  });

  /** Сюди надсилатимуть підтвердження LiqPay / Monobank після підключення */
  r.post('/callback/:provider', (_req, _res) => {
    throw new HttpError(501, 'Реальну платіжну систему ще не підключено');
  });

  return r;
}
