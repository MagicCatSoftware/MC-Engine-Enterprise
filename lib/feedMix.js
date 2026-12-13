// The our-stuff.ca front page feed: four kinds of picks woven together —
//   liked    the most liked over the past 7 days (likes given this week)
//   popular  the most popular over the past 7 days (views + follows this week, lib/analytics.js)
//   admin    made by the our-stuff.ca team (admins and super admins), newest first
//   random   everything, shuffled
// Rounds of four, one from each, in a shuffled order each round so it never feels mechanical. Nothing
// shows twice; when a kind runs out, random fills its place. Each visit gets its own seed, so the mix is
// fresh on every visit but stays put while you scroll (the order is kept for a while per seed).
const { Page } = require('../models/Page');
const User = require('../models/User');
const Like = require('../models/Like');
const { StatDay, dayOf } = require('./analytics');
const mod = require('./moderation');

const WEEK = 7 * 864e5, KEEP_MS = 15 * 60_000, MAX_ITEMS = 3000;
const cache = new Map(); // kind:seed -> { at, list: [{ id, why }] }

// a small seeded random number generator (mulberry32), so a seed always gives the same mix
function rng(seed) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const shuffle = (list, r) => { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

async function build(kind, seed) {
  const now = new Date(), banned = (await User.find({ bannedUntil: { $gt: now } }, '_id').lean()).map(u => u._id);
  const where = { hidden: { $ne: true }, unpaid: { $ne: true }, ownerId: { $nin: banned } };
  if (kind) where.kind = kind;
  where.$or = [{ kind: { $ne: 'game' } }, { 'content.source': 'flash' }]; // games show once they're made
  const pages = await Page.find(where, '_id ownerId createdAt views likes').sort({ createdAt: -1 }).limit(MAX_ITEMS).lean();
  if (!pages.length) return [];
  if (kind === 'post') return pages.map(p => ({ id: String(p._id), why: 'new' })); // the Posts tab: simply newest first
  const ids = pages.map(p => p._id), since = new Date(Date.now() - WEEK);
  const [weekLikes, weekStats, admins] = await Promise.all([
    Like.aggregate([{ $match: { kind: 'page', targetId: { $in: ids }, createdAt: { $gte: since } } }, { $group: { _id: '$targetId', n: { $sum: 1 } } }]),
    StatDay.aggregate([{ $match: { target: { $in: ids }, day: { $gte: dayOf(since) } } }, { $group: { _id: '$target', views: { $sum: '$n.views' }, follows: { $sum: '$n.follows' } } }]),
    User.find({ $or: [{ role: 'admin' }, { email: { $in: mod.superadminEmails() } }] }, '_id').lean(),
  ]);
  const likesOf = new Map(weekLikes.map(r => [String(r._id), r.n])), statOf = new Map(weekStats.map(r => [String(r._id), r]));
  const adminSet = new Set(admins.map(u => String(u._id)));
  const newest = (a, b) => b.createdAt - a.createdAt;
  const key = p => String(p._id);
  // each kind's own order
  const liked = pages.filter(p => likesOf.get(key(p))).sort((a, b) => likesOf.get(key(b)) - likesOf.get(key(a)) || (b.likes || 0) - (a.likes || 0) || newest(a, b));
  const pop = p => { const s = statOf.get(key(p)); return s ? (s.views || 0) + 3 * (s.follows || 0) : 0; };
  let popular = pages.filter(p => pop(p) > 0).sort((a, b) => pop(b) - pop(a) || (b.views || 0) - (a.views || 0) || newest(a, b));
  if (!popular.length) popular = pages.filter(p => p.views > 0).sort((a, b) => b.views - a.views || newest(a, b)); // a quiet week: all-time views instead
  const admin = pages.filter(p => adminSet.has(String(p.ownerId))).sort(newest);
  const r = rng(seed), random = shuffle(pages, r);
  const Q = { liked, popular, admin, random }, at = { liked: 0, popular: 0, admin: 0, random: 0 };
  // weave: rounds of four, a shuffled order each round
  const used = new Set(), out = [];
  const nextFrom = k => { const q = Q[k]; while (at[k] < q.length) { const p = q[at[k]++]; if (!used.has(key(p))) return p; } return null; };
  while (out.length < pages.length) {
    const before = out.length;
    for (const k of shuffle(['liked', 'popular', 'admin', 'random'], r)) {
      let p = nextFrom(k), why = k;
      if (!p) { p = nextFrom('random'); why = 'random'; } // this kind ran out: random fills its place
      if (!p) break;
      used.add(key(p)); out.push({ id: key(p), why });
    }
    if (out.length === before) break; // (random holds everything, so this only happens once all are shown)
  }
  return out;
}

// -> { ids: [{ id, why }], more } for one page of the feed
async function page(kind, seed, n, size) {
  const k = (kind || '') + ':' + seed, hit = cache.get(k);
  let list = hit && Date.now() - hit.at < KEEP_MS ? hit.list : null;
  if (!list) {
    list = await build(kind, seed);
    cache.set(k, { at: Date.now(), list });
    if (cache.size > 400) for (const [ck, v] of cache) if (Date.now() - v.at > KEEP_MS || cache.size > 300) cache.delete(ck);
  }
  return { ids: list.slice(n * size, (n + 1) * size), more: list.length > (n + 1) * size, total: list.length };
}

module.exports = { page, build, rng };
