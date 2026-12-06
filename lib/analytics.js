// Analytics for profiles, pages and businesses — shared by our-stuff.ca and magiccatengine.com.
// One small document per thing per day (Atlantic time) with counters: views, unique visitors,
// members vs guests, where visitors came from, their device, which site, the hour of day, and
// likes / follows / contact messages. Views are recorded by lib/profileViews.js (which already
// leaves out bots, link previews and the owner's own visits); the rest by lib/likes.js,
// lib/follows.js, ourstuff/pages.js and routes/contact.js. Nothing identifying is stored.
const { mongoose } = require('../db/mongoose');

const statSchema = new mongoose.Schema({
  target: { type: mongoose.Schema.Types.ObjectId, required: true },  // a user (profile) or a page / business
  day:    { type: String, required: true },                           // YYYY-MM-DD, Atlantic time
  n:      { type: mongoose.Schema.Types.Mixed, default: {} },         // { views, visitors, members, guests, likes, unlikes, follows, unfollows, messages }
  ref:    { type: mongoose.Schema.Types.Mixed, default: {} },         // where visitors came from: label -> visitors
  device: { type: mongoose.Schema.Types.Mixed, default: {} },         // mobile / tablet / desktop -> visitors
  site:   { type: mongoose.Schema.Types.Mixed, default: {} },         // ourstuff / mce -> views
  hour:   { type: mongoose.Schema.Types.Mixed, default: {} },         // '0'..'23' -> views
}, { minimize: false, versionKey: false });
statSchema.index({ target: 1, day: 1 }, { unique: true });
const StatDay = mongoose.models.StatDay || mongoose.model('StatDay', statSchema);

const TZ = 'America/Halifax';
const parts = d => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
  .formatToParts(d).map(p => [p.type, p.value]));
const dayOf = (d = new Date()) => { const p = parts(d); return `${p.year}-${p.month}-${p.day}`; };
const hourOf = (d = new Date()) => String(+parts(d).hour);

// where a visitor came from -> a short label (keys can't contain dots, so hosts use '_')
const KNOWN = [[/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, 'Facebook'], [/(^|\.)instagram\.com$/, 'Instagram'], [/(^|\.)(t\.co|twitter\.com|x\.com)$/, 'X'],
  [/(^|\.)google\./, 'Google'], [/(^|\.)bing\.com$/, 'Bing'], [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo'], [/(^|\.)yahoo\./, 'Yahoo'], [/(^|\.)reddit\.com$/, 'Reddit'],
  [/(^|\.)linkedin\.com$|^lnkd\.in$/, 'LinkedIn'], [/(^|\.)tiktok\.com$/, 'TikTok'], [/(^|\.)youtube\.com$/, 'YouTube'], [/(^|\.)pinterest\./, 'Pinterest'],
  [/(^|\.)our-stuff\.ca$/, 'our-stuff.ca'], [/(^|\.)magiccatengine\.com$/, 'magiccatengine.com']];
function refOf(req) {
  if (req.query && req.query.fbclid) return 'Facebook';
  let host = '';
  try { host = new URL(String(req.get('referer') || '')).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) {}
  if (!host) return 'Direct';
  for (const [re, label] of KNOWN) if (re.test(host)) return label;
  return host.slice(0, 60).replace(/\./g, '_').replace(/^\$/, '_');
}
const deviceOf = ua => (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua) ? 'tablet' : /Mobi|iPhone|iPod|Android|Phone/i.test(ua) ? 'mobile' : 'desktop');
const siteOf = req => (/magiccatengine/i.test(req.hostname || '') ? 'mce' : 'ourstuff');

function bump(target, inc) {
  return StatDay.updateOne({ target, day: dayOf() }, { $inc: inc }, { upsert: true }).catch(e => {
    if (e.code === 11000) return StatDay.updateOne({ target, day: dayOf() }, { $inc: inc }); // two first-of-the-day writes at once
    console.error('[analytics]', e.message);
  });
}

// A counted view (not the owner, not a bot). unique = first visit by this person today.
function view(req, target, unique) {
  const inc = { 'n.views': 1, ['site.' + siteOf(req)]: 1, ['hour.' + hourOf()]: 1 };
  if (unique) Object.assign(inc, { 'n.visitors': 1, ['n.' + (req.user ? 'members' : 'guests')]: 1,
    ['ref.' + refOf(req).replace(/\./g, '_')]: 1, ['device.' + deviceOf(String(req.get('user-agent') || ''))]: 1 });
  return bump(target, inc);
}
// event: 'likes' | 'unlikes' | 'follows' | 'unfollows' | 'messages'
const event = (target, name) => (target ? bump(target, { ['n.' + name]: 1 }) : Promise.resolve());

// ── reading ──
const N = ['views', 'visitors', 'members', 'guests', 'likes', 'unlikes', 'follows', 'unfollows', 'messages'];
// the n calendar days ending with `last` (YYYY-MM-DD), oldest first
function daysBack(n, last = dayOf()) {
  const end = Date.UTC(+last.slice(0, 4), +last.slice(5, 7) - 1, +last.slice(8, 10)), out = [];
  for (let i = n - 1; i >= 0; i--) out.push(new Date(end - i * 86400000).toISOString().slice(0, 10));
  return out;
}
const addMap = (into, from) => { for (const k in from || {}) into[k] = (into[k] || 0) + (from[k] || 0); };
// Summary for these targets over the last `days` days -> { days: [...], series, totals, prev, perTarget, ref, device, site, hour, since }
async function summary(targets, days) {
  const list = daysBack(days), prevList = daysBack(days, daysBack(days + 1)[0]);
  const rows = await StatDay.find({ target: { $in: targets }, day: { $gte: prevList[0], $lte: list[list.length - 1] } }).lean();
  const inRange = new Set(list), zero = () => Object.fromEntries(N.map(k => [k, 0]));
  const byDay = new Map(list.map(d => [d, zero()])), totals = zero(), prev = zero(), perTarget = {};
  const ref = {}, device = {}, site = {}, hour = {};
  for (const r of rows) {
    if (!inRange.has(r.day)) { addMap(prev, r.n); continue; }
    addMap(byDay.get(r.day), r.n); addMap(totals, r.n);
    addMap(perTarget[String(r.target)] = perTarget[String(r.target)] || zero(), r.n);
    addMap(ref, r.ref); addMap(device, r.device); addMap(site, r.site); addMap(hour, r.hour);
  }
  const first = await StatDay.findOne({ target: { $in: targets } }, 'day').sort('day').lean();
  return {
    series: list.map(d => Object.assign({ day: d }, byDay.get(d))), totals, prev, perTarget,
    ref: Object.entries(ref).map(([k, v]) => [k.replace(/_/g, '.'), v]).sort((a, b) => b[1] - a[1]).slice(0, 12),
    device, site, hour: Array.from({ length: 24 }, (_, h) => hour[h] || 0), since: first ? first.day : null, today: dayOf(),
  };
}

module.exports = { view, event, summary, StatDay, dayOf, refOf, deviceOf, TZ };
