// Network (IP) limits for AI profile designs, on top of the 5-per-account daily limit:
//  - each network gets NET_DAILY designs per rolling 24 h, shared by every account on it
//  - more than NET_MAX_ACCOUNTS accounts using AI designs from one network within 24 h
//    looks like extra accounts made to get around the limit: the network is blocked for BLOCK_DAYS
//  - admins can block / unblock / trust networks from /admin
const AiNetwork = require('../models/AiNetwork');

const NET_DAILY = 10, NET_MAX_ACCOUNTS = 3, BLOCK_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000, KEEP_MS = 30 * DAY_MS;
const FOREVER = new Date('9999-01-01T00:00:00Z');

// IPv4 as is; IPv6 by its /64 (phones and home routers hand out many addresses inside one /64)
function networkKey(ip) {
  ip = String(ip || '').trim();
  const v4 = ip.replace(/^::ffff:/i, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v4)) return v4;
  if (!ip.includes(':') || !/^[0-9a-f:]+$/i.test(ip)) return null;
  const [head, tail] = ip.split('::');
  const h = head ? head.split(':') : [], t = tail !== undefined && tail ? tail.split(':') : [];
  const groups = tail !== undefined ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  if (groups.length !== 8) return null;
  return groups.slice(0, 4).map(g => parseInt(g || '0', 16).toString(16)).join(':') + '::/64';
}

const fmtUntil = d => +d >= +FOREVER ? 'further notice' : d.toUTCString().replace(/:\d\d GMT$/, ' UTC');
function waitText(ms) {
  const m = Math.max(1, Math.ceil(ms / 60000)), h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}` : `${m} min`;
}
function blockedMessage(doc) {
  return `AI designs are paused for your network until ${fmtUntil(doc.blockedUntil)}` +
    (doc.blockedBy === 'auto' ? ', because several accounts were used from it to get around the daily limit' : '') +
    '. If this is a mistake — for example a shared school or office network — please contact Magic Cat Engine.';
}

// Read-only view for the quota display: { blocked, notice, remaining, nextIn }
async function networkState(key) {
  if (!key) return null;
  const doc = await AiNetwork.findOne({ key }).lean();
  if (!doc) return { blocked: false, remaining: NET_DAILY };
  if (doc.trusted) return { blocked: false, remaining: Infinity };
  if (doc.blockedUntil && +doc.blockedUntil > Date.now()) return { blocked: true, notice: blockedMessage(doc), remaining: 0 };
  const recent = (doc.builds || []).map(b => +new Date(b.at)).filter(t => t > Date.now() - DAY_MS).sort((a, b) => a - b);
  const remaining = Math.max(0, NET_DAILY - recent.length);
  return { blocked: false, remaining, nextIn: remaining ? null : waitText(recent[recent.length - NET_DAILY] + DAY_MS - Date.now()) };
}

// Claim one design for this network. -> { ok: true, key, at } | { ok: false, status, error }
async function reserve(key, userId) {
  if (!key) return { ok: true, key: null, at: null };
  const now = new Date(), since = new Date(now - DAY_MS);
  await AiNetwork.updateOne({ key }, { $setOnInsert: { key, builds: [] } }, { upsert: true });
  const doc = await AiNetwork.findOneAndUpdate(
    { key, $expr: { $or: [
      { $eq: ['$trusted', true] },
      { $and: [
        { $or: [{ $eq: [{ $ifNull: ['$blockedUntil', null] }, null] }, { $lte: ['$blockedUntil', now] }] },
        { $lt: [{ $size: { $filter: { input: { $ifNull: ['$builds', []] }, cond: { $gt: ['$$this.at', since] } } } }, NET_DAILY] },
      ] },
    ] } },
    { $push: { builds: { $each: [{ at: now, userId }], $slice: -100 } }, $set: { expiresAt: new Date(+now + KEEP_MS) } },
    { new: true });
  if (!doc) { // blocked, or the network's designs for today are used up
    const s = await networkState(key);
    return s.blocked
      ? { ok: false, status: 403, error: s.notice }
      : { ok: false, status: 429, error: `Your network has used today’s ${NET_DAILY} AI designs (they’re shared by everyone on it). You can build another in ${s.nextIn}.` };
  }
  if (!doc.trusted) {
    const accounts = new Set(doc.builds.filter(b => +b.at > +since).map(b => String(b.userId)));
    if (accounts.size > NET_MAX_ACCOUNTS) {
      const until = new Date(+now + BLOCK_DAYS * DAY_MS);
      const blocked = await AiNetwork.findOneAndUpdate({ key }, {
        $pull: { builds: { at: now } },
        $set: { blockedUntil: until, blockedBy: 'auto', blockedReason: `${accounts.size} accounts used AI designs from this network within 24 hours`, expiresAt: new Date(+until + KEEP_MS) },
      }, { new: true });
      console.warn('[AI] blocked network', key, '—', blocked.blockedReason);
      return { ok: false, status: 403, error: blockedMessage(blocked) };
    }
  }
  return { ok: true, key, at: now };
}

// Give a design back (the build failed, or the account limit refused it)
async function refund(r) {
  if (r && r.key && r.at) await AiNetwork.updateOne({ key: r.key }, { $pull: { builds: { at: r.at } } }).catch(() => {});
}

module.exports = { networkKey, networkState, reserve, refund, NET_DAILY, NET_MAX_ACCOUNTS, BLOCK_DAYS, FOREVER, KEEP_MS, DAY_MS };
