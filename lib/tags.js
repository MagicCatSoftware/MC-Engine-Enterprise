// Hashtags on our-stuff.ca. People type #something in a post, an article, or the description of a page
// or business (or the idea for a game); each Page document keeps its list in `tags` (lowercase), so
// our-stuff.ca/hashtag/<tag>, hashtag search and the Trending / Most popular lists are quick.
const { Page } = require('../models/Page');
const User = require('../models/User');
const Like = require('../models/Like');

const MAX_TAGS = 30, MAX_LEN = 50, WEEK = 7 * 864e5, KEEP_MS = 60_000;
// Letters (any language), digits and _, with at least one letter, not in the middle of a word or address.
// (public/posts.js turns the same ones into links)
const TAG_RE = /(^|[^\p{L}\p{N}\p{M}_&/#])#(?=[\p{N}_]*\p{L})([\p{L}\p{N}\p{M}_]{1,50})(?![\p{L}\p{N}\p{M}_])/gu;

const norm = s => String(s || '').normalize('NFC').toLowerCase();
function tagsIn(...texts) {
  const out = new Set();
  for (const t of texts) for (const m of String(t || '').normalize('NFC').replace(/https?:\/\/\S+/gi, ' ').matchAll(TAG_RE)) { out.add(norm(m[2])); if (out.size >= MAX_TAGS) return [...out]; }
  return [...out];
}
// "#Halifax", "halifax" -> "halifax"; '' if it can't be a hashtag
function cleanTag(s) { const t = norm(s).trim().replace(/^#+/, ''); return tagsIn('#' + t)[0] === t ? t : ''; }

const tagsOf = p => tagsIn(p.post ? '' : p.name, p.post && p.post.text, !p.post && p.info && p.info.description, p.article && p.article.dek, p.article && p.article.text, p.game && p.game.prompt);
// Bring one page's list up to date after it's made or changed
async function sync(id) {
  const p = await Page.findById(id, 'name tags post.text info.description article.dek article.text game.prompt').lean();
  if (!p) return [];
  const tags = tagsOf(p);
  if (tags.join() !== (p.tags || []).join()) await Page.updateOne({ _id: id }, { $set: { tags } }, { timestamps: false });
  cache = null;
  return tags;
}

// What everyone can see
async function publicWhere() {
  const banned = (await User.find({ bannedUntil: { $gt: new Date() } }, '_id').lean()).map(u => u._id);
  return { hidden: { $ne: true }, unpaid: { $ne: true }, ownerId: { $nin: banned }, $or: [{ kind: { $ne: 'game' } }, { 'content.source': 'flash' }] };
}

// Every hashtag in use -> [{ tag, count, week, hot, pop }]. People count more than posts, and one person
// can only push a hashtag so far (3 things), so nobody can make something trend by repeating it.
//   hot  this week: what was made with it, who by, and likes given this week
//   pop  the same, all time
let cache = null;
async function stats() {
  if (cache && Date.now() - cache.at < KEEP_MS) return cache.list;
  const started = cache = { at: 0, list: [] };
  const pages = await Page.find(Object.assign(await publicWhere(), { 'tags.0': { $exists: true } }), 'tags ownerId createdAt likes').sort({ createdAt: -1 }).limit(20000).lean();
  const since = Date.now() - WEEK, by = new Map();
  const wl = new Map((await Like.aggregate([{ $match: { kind: 'page', targetId: { $in: pages.map(p => p._id) }, createdAt: { $gte: new Date(since) } } }, { $group: { _id: '$targetId', n: { $sum: 1 } } }])).map(r => [String(r._id), r.n]));
  for (const p of pages) for (const tag of p.tags) {
    let t = by.get(tag); if (!t) by.set(tag, t = { tag, count: 0, week: 0, likes: 0, weekLikes: 0, all: new Map(), recent: new Map() });
    const o = String(p.ownerId); t.count++; t.likes += p.likes || 0; t.weekLikes += wl.get(String(p._id)) || 0; t.all.set(o, (t.all.get(o) || 0) + 1);
    if (p.createdAt >= since) { t.week++; t.recent.set(o, (t.recent.get(o) || 0) + 1); }
  }
  const score = (owners, likes) => [...owners.values()].reduce((s, n) => s + 2 + Math.min(n, 3), 0) + likes;
  const list = [...by.values()].map(t => ({ tag: t.tag, count: t.count, week: t.week, hot: t.recent.size || t.weekLikes ? score(t.recent, t.weekLikes) : 0, pop: score(t.all, t.likes) }));
  if (cache === started) cache = { at: Date.now(), list }; // (unless something changed meanwhile)
  return list;
}
// sort: 'trending' | 'popular'; q: only hashtags containing this (ones that start with it first)
async function find({ sort, q, limit = 10 }) {
  let list = (await stats()).slice(); const want = norm(q).trim().replace(/^#+/, '').replace(/[^\p{L}\p{N}\p{M}_]+/gu, '');
  if (q && !want) return [];
  if (want) list = list.filter(t => t.tag.includes(want));
  else if (sort === 'trending') list = list.filter(t => t.hot > 0);
  const first = t => (!want ? 0 : t.tag === want ? 2 : t.tag.startsWith(want) ? 1 : 0), key = sort === 'trending' ? 'hot' : 'pop';
  list.sort((a, b) => first(b) - first(a) || b[key] - a[key] || b.pop - a.pop || (a.tag < b.tag ? -1 : 1));
  return list.slice(0, limit).map(t => ({ tag: t.tag, count: t.count, week: t.week }));
}
// The things made with one hashtag, a page at a time. sort: 'new' | 'top'
async function pagesWith(tag, { kind, sort, n, size }) {
  const where = Object.assign(await publicWhere(), { tags: tag }); if (kind) where.kind = kind;
  const rows = await Page.find(where).sort(sort === 'top' ? { likes: -1, views: -1, createdAt: -1 } : { createdAt: -1, _id: -1 }).skip(n * size).limit(size + 1).lean();
  return { rows: rows.slice(0, size), more: rows.length > size };
}

module.exports = { tagsIn, cleanTag, sync, find, pagesWith };
