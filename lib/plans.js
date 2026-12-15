// What members of our-stuff.ca can make, and what it costs. Posts, chat, radio, streams and following are free.
// The monthly plan brings a set number of each thing below, fresh every paid month; after that (or without the
// plan) each one is bought on its own. Admins make everything free.
//
// Stripe Checkout takes the money. No webhook is needed: coming back from Checkout, and looking at the plan or
// making something later, ask Stripe directly.
const { mongoose } = require('../db/mongoose');
const User = require('../models/User');
const Purchase = require('../models/Purchase');
const { roleOf } = require('./moderation');
const { isAdmin } = require('../middleware/auth');

const PLAN_CENTS = 1000, CURRENCY = 'cad';
const SITE = (process.env.OURSTUFF_BASE_URL || 'https://our-stuff.ca').replace(/\/$/, '');
// month: how many the plan brings each month; cents: one more; free: everyone gets one, once
const ITEMS = {
  build:   { month: 5, cents: 200,  one: 'AI design',   many: 'AI designs',   about: 'The AI designs your profile, a page or a business page', free: 'freeBuildUsedAt' },
  page:    { month: 5, cents: 500,  one: 'page',        many: 'pages',        about: 'A page or a business page', free: 'freePageUsedAt' },
  article: { month: 5, cents: 100,  one: 'article',     many: 'articles',     about: 'Published as a Flash2 article' },
  game:    { month: 1, cents: 1000, one: 'game',        many: 'games',        about: 'Made by the AI from your idea' },
  app:     { month: 1, cents: 500,  one: 'Flash2 app',  many: 'Flash2 apps',  about: 'Made by the AI from your idea' },
};
// Extras inside the plan that cost us money but aren't sold on their own (AI pictures for articles)
const INSIDE = { artset: { month: 10, many: 'sets of AI pictures' }, redraw: { month: 20, many: 'redraws' } };
const AI_CHANGES = 10; // AI changes that come with each game or app

const money = cents => '$' + (cents % 100 ? (cents / 100).toFixed(2) : cents / 100);
const isFree = user => !!user && (isAdmin(user) || ['admin', 'superadmin'].includes(roleOf(user))); // moderators pay like everyone else

let client = null;
function stripe() {
  if (client) return client;
  if (!process.env.STRIPE_SECRET_KEY) return null;
  let S; try { S = require('stripe'); } catch (e) { return null; }
  const api = process.env.STRIPE_API_HOST ? { host: process.env.STRIPE_API_HOST, port: process.env.STRIPE_API_PORT, protocol: 'http' } : {}; // (tests only: a stand-in for Stripe)
  client = new (S.default || S)(process.env.STRIPE_SECRET_KEY, Object.assign({ timeout: 15000, maxNetworkRetries: 1 }, api));
  return client;
}
const needStripe = () => { const s = stripe(); if (!s) throw Object.assign(new Error('Payments are unavailable right now. Please try again later.'), { status: 503 }); return s; };

// ── the plan ──
const LIVE = new Set(['active', 'trialing']);
// Paid up right now? (a day's grace, in case Stripe can't be reached just as a new month starts)
const active = u => !!(u && u.stripeSubscriptionId && LIVE.has(u.subscriptionStatus) && u.subscriptionPeriodEnd && +u.subscriptionPeriodEnd + 864e5 > Date.now());
const idOf = x => (x && typeof x === 'object' ? x.id : x) || '';

async function saveSubscription(userId, sub) {
  const item = (sub.items && sub.items.data && sub.items.data[0]) || {}; // (newer Stripe versions keep the dates on the item)
  const at = k => { const t = sub[k] || item[k]; return t ? new Date(t * 1000) : null; };
  await User.updateOne({ _id: userId }, { $set: { stripeSubscriptionId: sub.id, stripeCustomerId: idOf(sub.customer), subscriptionStatus: sub.status,
    subscriptionPeriodStart: at('current_period_start'), subscriptionPeriodEnd: at('current_period_end'),
    subscriptionEnding: !!(sub.cancel_at_period_end || sub.cancel_at), subscriptionCheckedAt: new Date() } });
}
// The member as they stand, with the plan checked with Stripe if it's been a while (or `now`)
async function refresh(user, now) {
  let u = await User.findById(user._id); if (!u || !u.stripeSubscriptionId || ['canceled', 'inactive', 'incomplete_expired'].includes(u.subscriptionStatus)) return u;
  const s = stripe(), old = !u.subscriptionCheckedAt || Date.now() - u.subscriptionCheckedAt > 3600_000 || (u.subscriptionPeriodEnd && u.subscriptionPeriodEnd < new Date() && Date.now() - u.subscriptionCheckedAt > 60_000);
  if (!s || !(now || old)) return u;
  try { await saveSubscription(u._id, await s.subscriptions.retrieve(u.stripeSubscriptionId)); }
  catch (e) { if (e.code !== 'resource_missing') { console.error('[plans] checking', e.message); return u; } await User.updateOne({ _id: u._id }, { $set: { subscriptionStatus: 'canceled' } }); }
  return User.findById(user._id);
}
// Checkouts this member started and we haven't seen paid yet: ask Stripe. -> how many turned out to be paid
async function settle(user, sessionId) {
  const s = stripe(); if (!s) return 0;
  const open = await Purchase.find(Object.assign({ userId: user._id, paidAt: null, closed: { $ne: true } }, sessionId ? { sessionId } : {})).sort({ _id: -1 }).limit(8).lean();
  let paid = 0;
  await Promise.all(open.map(async p => {
    let cs; try { cs = await s.checkout.sessions.retrieve(p.sessionId); } catch (e) { if (e.code === 'resource_missing') await Purchase.updateOne({ _id: p._id }, { $set: { closed: true } }); return; }
    if (cs.status === 'expired') return Purchase.updateOne({ _id: p._id }, { $set: { closed: true } });
    if (cs.status !== 'complete' || cs.payment_status !== 'paid' || cs.client_reference_id !== String(user._id)) return;
    if (p.kind === 'plan') { if (!cs.subscription) return; await saveSubscription(user._id, await s.subscriptions.retrieve(idOf(cs.subscription))); }
    const r = await Purchase.updateOne({ _id: p._id, paidAt: null }, { $set: { paidAt: new Date(), amount: cs.amount_total, currency: cs.currency, paymentIntent: idOf(cs.payment_intent) } });
    if (r.modifiedCount) paid++;
  }));
  return paid;
}

// A checkout of this member's, if it's been paid -> { kind }
async function bought(user, sessionId) { await settle(user, sessionId); return Purchase.findOne({ userId: user._id, sessionId, paidAt: { $ne: null } }, 'kind').lean(); }

// ── Checkout ── kind: 'plan' or an item -> the address to pay at
async function checkout(user, kind) {
  const s = needStripe(), plan = kind === 'plan', it = ITEMS[kind]; if (!plan && !it) throw Object.assign(new Error('That isn’t something we sell'), { status: 400 });
  const u = await User.findById(user._id);
  // an earlier unfinished checkout for the same thing is closed first, so two open tabs can't both be paid
  const open = await Purchase.find({ userId: u._id, kind, paidAt: null, closed: { $ne: true } }).limit(8).lean();
  for (const p of open) { await s.checkout.sessions.expire(p.sessionId).catch(() => {}); }
  if (open.length && await settle(u)) return SITE + '/plan/done'; // (one of them had just been paid)
  const about = plan ? Object.values(ITEMS).map(i => i.month + ' ' + (i.month > 1 ? i.many : i.one)).join(', ') + ' every month' : it.about;
  const make = customer => s.checkout.sessions.create({
    mode: plan ? 'subscription' : 'payment',
    payment_method_types: ['card'], // named explicitly: the account's automatic payment methods may not cover CAD
    line_items: [{ quantity: 1, price_data: Object.assign({ currency: CURRENCY, unit_amount: plan ? PLAN_CENTS : it.cents,
      product_data: { name: plan ? 'our-stuff.ca plan' : 'our-stuff.ca: one ' + it.one, description: about } }, plan ? { recurring: { interval: 'month' } } : {}) }],
    client_reference_id: String(u._id),
    metadata: { site: 'our-stuff.ca', kind, userId: String(u._id) },
    ...(customer ? { customer } : { customer_email: u.email || undefined }),
    ...(plan ? { subscription_data: { metadata: { site: 'our-stuff.ca', userId: String(u._id) } } } : { payment_intent_data: { description: 'our-stuff.ca: one ' + it.one, receipt_email: u.email || undefined } }),
    success_url: SITE + '/plan/done?cs={CHECKOUT_SESSION_ID}',
    cancel_url: SITE + '/plan?cancelled=1',
  });
  let cs; try { cs = await make(u.stripeCustomerId); } catch (e) { if (!u.stripeCustomerId || e.code !== 'resource_missing') throw e; cs = await make(''); } // (a customer Stripe no longer knows)
  await Purchase.create({ userId: u._id, kind, sessionId: cs.id });
  return cs.url;
}
// Stripe's own page for changing the card, seeing receipts and cancelling
let portalId = '';
async function portal(user) {
  const s = needStripe(), u = await User.findById(user._id); if (!u.stripeCustomerId) throw Object.assign(new Error('You don’t have a plan yet'), { status: 400 });
  if (!portalId) {
    const all = await s.billingPortal.configurations.list({ active: true, limit: 100 }), mine = all.data.find(c => c.metadata && c.metadata.site === 'our-stuff.ca');
    portalId = (mine || await s.billingPortal.configurations.create({ metadata: { site: 'our-stuff.ca' }, business_profile: { headline: 'Your our-stuff.ca plan' }, default_return_url: SITE + '/plan?back=1',
      features: { payment_method_update: { enabled: true }, invoice_history: { enabled: true }, subscription_cancel: { enabled: true, mode: 'at_period_end' } } })).id;
  }
  return (await s.billingPortal.sessions.create({ customer: u.stripeCustomerId, configuration: portalId, return_url: SITE + '/plan?back=1' })).url;
}
// A suspended member can't sign in to cancel, so the plan isn't renewed (what's paid for runs out by itself)
async function stopRenewing(user) {
  const u = await refresh(user).catch(() => null), s = stripe(); if (!s || !u || !u.stripeSubscriptionId || !['active', 'trialing', 'past_due', 'unpaid'].includes(u.subscriptionStatus)) return false;
  await saveSubscription(u._id, await s.subscriptions.update(u.stripeSubscriptionId, { cancel_at_period_end: true })); return true;
}

// ── using one up ──
// `month` of them since this paid month began? Claimed in one step, so two requests at once can't both have the last one.
async function fromPlan(u, kind, month) {
  if (!active(u)) return null;
  const id = new mongoose.Types.ObjectId(), since = u.subscriptionPeriodStart || new Date(0);
  const r = await User.updateOne({ _id: u._id, $expr: { $lt: [{ $size: { $filter: { input: { $ifNull: ['$planUses', []] }, cond: { $and: [{ $eq: ['$$this.kind', kind] }, { $gte: ['$$this.at', since] }] } } } }, month] } },
    { $push: { planUses: { $each: [{ _id: id, kind, at: new Date() }], $slice: -300 } } });
  return r.modifiedCount ? { ok: true, src: 'plan', kind, id: String(id) } : null;
}
// -> { ok: true, src: 'admin' | 'plan' | 'free' | 'bought', … } (keep it: release() gives it back if the making fails),
// or { ok: false, status: 402, error, pay: kind }
async function spend(user, kind) {
  if (isFree(user)) return { ok: true, src: 'admin', kind };
  const it = ITEMS[kind];
  const attempt = async () => {
    const u = await refresh(user), p = await fromPlan(u, kind, it.month); if (p) return p;
    if (it.free) { const r = await User.updateOne({ _id: user._id, [it.free]: null }, { $set: { [it.free]: new Date() } }); if (r.modifiedCount) return { ok: true, src: 'free', kind }; }
    const b = await Purchase.findOneAndUpdate({ userId: user._id, kind, paidAt: { $ne: null }, usedAt: null }, { $set: { usedAt: new Date() } }, { sort: { paidAt: 1 } });
    return b && { ok: true, src: 'bought', kind, id: String(b._id) };
  };
  const got = await attempt() || (await settle(user) && await attempt()); if (got) return got;
  const on = active(await User.findById(user._id));
  return { ok: false, status: 402, pay: kind, planOn: on, error: on ? `You’ve used this month’s ${it.month > 1 ? it.month + ' ' + it.many : it.one}. You can buy one more for ${money(it.cents)}.`
    : `${it.one[0].toUpperCase() + it.one.slice(1)}s come with the ${money(PLAN_CENTS)} a month plan, or you can buy one for ${money(it.cents)}.` };
}
async function release(user, s) {
  if (!s || !s.ok) return;
  if (s.src === 'plan') await User.updateOne({ _id: user._id }, { $pull: { planUses: { _id: new mongoose.Types.ObjectId(s.id) } } });
  if (s.src === 'free') await User.updateOne({ _id: user._id }, { $unset: { [ITEMS[s.kind].free]: 1 } });
  if (s.src === 'bought') await Purchase.updateOne({ _id: s.id }, { $set: { usedAt: null } });
}
const giveBack = (user, s) => release(user, s).catch(e => console.error('[plans] release', e.message));
// what's remembered with the thing made: enough to give it back, and to know it was bought on its own
const note = s => (s && s.ok ? { src: s.src, kind: s.kind, id: s.id || '' } : null);

// May they use the AI on something they already made? With the plan, or if that thing was bought on its own.
async function aiOn(user, made) { return isFree(user) || !!(made && made.src === 'bought') || active(await refresh(user)); }
// AI pictures for articles: in the plan only
async function inside(user, what) {
  if (isFree(user)) return { ok: true };
  const i = INSIDE[what], u = await refresh(user), p = await fromPlan(u, what, i.month); if (p) return p;
  return active(u) ? { ok: false, status: 429, error: `You’ve used this month’s ${i.month} ${i.many}. You can still add your own pictures.` }
    : { ok: false, status: 402, pay: 'plan', error: `AI pictures come with the ${money(PLAN_CENTS)} a month plan. You can still add your own pictures.` };
}

// Where a member stands -> { free, active, status, until, ending, items: { build: { month, used, left, extra, taste, price } … } }
async function standing(user, { check } = {}) {
  if (isFree(user)) return { free: true, active: true, items: Object.fromEntries(Object.keys(ITEMS).map(k => [k, { left: Infinity }])) };
  if (check) await settle(user);
  const u = await refresh(user, check), on = active(u), since = on ? u.subscriptionPeriodStart || new Date(0) : null;
  const bought = await Purchase.aggregate([{ $match: { userId: u._id, paidAt: { $ne: null }, usedAt: null, kind: { $ne: 'plan' } } }, { $group: { _id: '$kind', n: { $sum: 1 } } }]), extra = new Map(bought.map(b => [b._id, b.n]));
  const items = {};
  for (const [k, it] of Object.entries(ITEMS)) {
    const used = on ? (u.planUses || []).filter(x => x.kind === k && x.at >= since).length : 0, taste = it.free && !u[it.free] ? 1 : 0, more = extra.get(k) || 0;
    items[k] = { month: it.month, used, taste, extra: more, left: (on ? Math.max(0, it.month - used) : 0) + taste + more };
  }
  return { free: false, active: on, status: u.subscriptionStatus || 'inactive', until: u.subscriptionPeriodEnd || null, ending: !!u.subscriptionEnding, customer: !!u.stripeCustomerId, items };
}
// One line for beside a button
function line(st, kind) {
  if (st.free) return 'Free for admins'; const it = ITEMS[kind], i = st.items[kind], n = x => x + ' ' + (x === 1 ? it.one : it.many);
  if (st.active && i.used < i.month) return `Uses 1 of the ${n(i.month - i.used)} left in your plan this month`;
  if (i.taste) return `Your first ${it.one} is free`;
  if (i.extra) return `Uses 1 of the ${n(i.extra)} you bought`;
  return st.active ? `You’ve used this month’s. One more is ${money(it.cents)}` : `${money(it.cents)}, or included in the ${money(PLAN_CENTS)} a month plan`;
}

// Answer a request that needed paying for: the browser offers the plan, or one of the thing (ourstuff/views.js OS.paywall)
const offer = r => { const it = ITEMS[r.pay]; return r.pay ? { pay: r.pay, offer: { plan: r.planOn ? '' : money(PLAN_CENTS), one: it ? money(it.cents) : '', name: it ? it.one : '' } } : {}; };
const refuse = (res, r) => res.status(r.status || 402).json(Object.assign({ error: r.error }, offer(r)));

module.exports = { ITEMS, INSIDE, AI_CHANGES, PLAN_CENTS, money, isFree, stripe, active, refresh, settle, bought, checkout, portal, stopRenewing, spend, release: giveBack, note, aiOn, inside, standing, line, offer, refuse };
