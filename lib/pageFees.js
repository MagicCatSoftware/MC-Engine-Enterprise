// The one-time fee to publish an our-stuff.ca page or business ($5 CAD by default; PAGE_FEE_CENTS /
// PAGE_FEE_CURRENCY override it). Every member's first page or business is free; admins create pages free. Payment is Stripe Checkout; a page stays
// unpublished (`unpaid: true`) until Stripe says its checkout session is paid. No webhook is needed:
// the return from Checkout, and every later look at the page by its owner, asks Stripe directly.
const { Page, PageFollow } = require('../models/Page');
const { roleOf } = require('./moderation');
const { urlOf } = require('./pages');

const FEE_CENTS = Math.max(50, parseInt(process.env.PAGE_FEE_CENTS, 10) || 500);
// Games cost more: each one is designed by the AI ($10 CAD by default; GAME_FEE_CENTS overrides). Paid before
// the AI starts; changes afterwards are free (they use the daily AI allowance). Admins make games free.
const GAME_FEE_CENTS = Math.max(50, parseInt(process.env.GAME_FEE_CENTS, 10) || 1000);
const centsFor = kind => (kind === 'game' ? GAME_FEE_CENTS : FEE_CENTS);
const CURRENCY = String(process.env.PAGE_FEE_CURRENCY || 'cad').toLowerCase();
const SITE = (process.env.OURSTUFF_BASE_URL || 'https://our-stuff.ca').replace(/\/$/, '');
const UNPAID_DAYS = 2; // unpaid pages (and the names they hold) are let go after this

// Every member's first page or business is free (once per account — deleting it doesn't give another)
const User = require('../models/User');
const hasFreePage = user => !!user && !user.freePageUsedAt;
async function claimFreePage(user) { // atomic, so two quick creates can't both be free
  const at = new Date();
  const r = await User.updateOne({ _id: user._id, freePageUsedAt: null }, { $set: { freePageUsedAt: at } });
  return r.modifiedCount === 1 ? at : null;
}
async function releaseFreePage(user, at) { // the free page couldn't be created after all
  if (at) await User.updateOne({ _id: user._id, freePageUsedAt: at }, { $unset: { freePageUsedAt: 1 } });
}

const feeText = kind => { const c = centsFor(kind); return '$' + (c % 100 ? (c / 100).toFixed(2) : c / 100) + ' ' + CURRENCY.toUpperCase(); };
const isFree = user => ['admin', 'superadmin'].includes(roleOf(user)); // moderators pay like everyone else

let client = null;
function stripe() {
  if (client) return client;
  if (!process.env.STRIPE_SECRET_KEY) return null;
  let S; try { S = require('stripe'); } catch (e) { return null; }
  client = new (S.default || S)(process.env.STRIPE_SECRET_KEY);
  return client;
}
const available = () => !!stripe();

// A Checkout session for this page -> its URL. Remembers the session id on the page (last 5).
async function checkout(page, user) {
  const s = stripe(); if (!s) throw Object.assign(new Error('Payments are unavailable right now — please try again later.'), { status: 503 });
  const game = page.kind === 'game', what = game ? 'game' : page.kind === 'business' ? 'business' : 'page';
  const back = SITE + urlOf(page) + (game ? '' : '/edit'); // a game comes back to its own page, which starts building it
  const session = await s.checkout.sessions.create({
    mode: 'payment',
    payment_method_types: ['card'], // named explicitly: the account's automatic payment methods may not cover CAD
    line_items: [{ quantity: 1, price_data: { currency: CURRENCY, unit_amount: centsFor(page.kind),
      product_data: { name: `our-stuff.ca ${what}: ${page.name}`.slice(0, 250),
        description: game ? `An AI-made Flash2 game at our-stuff.ca${urlOf(page)} — one-time fee` : `One-time fee to publish our-stuff.ca${urlOf(page)}` } } }],
    customer_email: user.email || undefined,
    client_reference_id: String(user._id),
    metadata: { pageId: String(page._id), kind: page.kind, slug: page.slug, userId: String(user._id) },
    payment_intent_data: { description: `our-stuff.ca${urlOf(page)}`, metadata: { pageId: String(page._id) }, receipt_email: user.email || undefined },
    success_url: back + '?paid={CHECKOUT_SESSION_ID}',
    cancel_url: back + '?pay=cancelled',
  });
  await Page.updateOne({ _id: page._id }, { $push: { checkoutIds: { $each: [session.id], $slice: -5 } } });
  return session.url;
}

// Has this unpaid page been paid for? Asks Stripe about its checkout sessions; marks it paid if so.
// `sessionId` (from the Checkout return) is checked first. -> true when the page is (now) paid.
async function sync(page, sessionId) {
  if (!page.unpaid) return true;
  const s = stripe(); if (!s) return false;
  const ids = (page.checkoutIds || []).slice().reverse();
  if (sessionId && ids.includes(sessionId)) ids.unshift(sessionId);
  for (const id of [...new Set(ids)]) {
    let cs; try { cs = await s.checkout.sessions.retrieve(id); } catch (e) { continue; }
    if (cs.payment_status === 'paid' && cs.metadata && cs.metadata.pageId === String(page._id)) {
      await Page.updateOne({ _id: page._id, unpaid: true }, { $unset: { unpaid: 1 }, $set: { paidAt: new Date(),
        payment: { sessionId: cs.id, amount: cs.amount_total, currency: cs.currency, paymentIntent: typeof cs.payment_intent === 'string' ? cs.payment_intent : (cs.payment_intent && cs.payment_intent.id) } } });
      page.unpaid = undefined;
      return true;
    }
  }
  return false;
}

// Let go of pages left unpaid for UNPAID_DAYS (after one last check with Stripe)
async function sweep() {
  const old = await Page.find({ unpaid: true, createdAt: { $lt: new Date(Date.now() - UNPAID_DAYS * 864e5) } });
  let removed = 0;
  for (const p of old) {
    if (await sync(p).catch(() => true)) continue; // paid after all (or Stripe unreachable: try again later)
    await Promise.all([Page.deleteOne({ _id: p._id, unpaid: true }), PageFollow.deleteMany({ pageId: p._id })]);
    removed++;
  }
  return removed;
}

module.exports = { FEE_CENTS, GAME_FEE_CENTS, centsFor, CURRENCY, UNPAID_DAYS, feeText, isFree, hasFreePage, claimFreePage, releaseFreePage, available, checkout, sync, sweep, stripe };
