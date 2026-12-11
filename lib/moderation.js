// Moderation shared by our-stuff.ca, admin.our-stuff.ca and magiccatengine.com (one account, both sites).
//
// Roles: super admins come from SUPERADMIN_EMAILS (default adompatchett@gmail.com) and can do
// everything, including making other people moderators or admins. Admins can also ban IP
// addresses; moderators handle reports, warnings and account bans.
//
// guard(site) runs on every request: it turns away banned networks (staff excepted, so an
// admin can't lock themselves out), signs banned accounts out, and records which networks
// each signed-in account uses (so admins can see and ban them).
const crypto = require('crypto');
const User = require('../models/User');
const { IpBan, AuditLog, Appeal } = require('../models/Moderation');
const { networkKey } = require('./aiNetworks');
const SITE_URL = (process.env.OURSTUFF_BASE_URL || 'https://our-stuff.ca').replace(/\/$/, '');

// ── Appeal links ──────────────────────────────────────────────────────────────
// Banned people are signed out and blocked networks can't sign in, so the block page gives
// them a signed link instead: it says which account (u) or network (ip) may appeal, for 14 days.
// Both sites load the same SESSION_SECRET from the shared .env, so either can sign or check.
const APPEAL_KEY = 'appeal:' + (process.env.APPEAL_SECRET || process.env.SESSION_SECRET || 'dev-only-appeal-secret');
const b64 = s => Buffer.from(s).toString('base64url');
function appealToken(subject, days = 14) {
  const body = b64(JSON.stringify(Object.assign({}, subject, { exp: Date.now() + days * 86400000 })));
  return body + '.' + crypto.createHmac('sha256', APPEAL_KEY).update(body).digest('base64url');
}
function readAppealToken(t) {
  const [body, mac] = String(t || '').split('.');
  if (!body || !mac) return null;
  const want = crypto.createHmac('sha256', APPEAL_KEY).update(body).digest('base64url');
  if (mac.length !== want.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.exp > Date.now() ? p : null; } catch (e) { return null; }
}
const appealUrl = subject => SITE_URL + '/appeal?t=' + appealToken(subject);
// The newest appeal about this ban / block (only ones made since it started)
function latestAppeal(kind, subject, since) {
  const q = kind === 'ip' ? { kind: 'ip', ipKey: subject } : { kind: 'ban', userId: subject };
  if (since) q.createdAt = { $gte: since };
  return Appeal.findOne(q).sort('-createdAt').lean();
}

const FOREVER = new Date('9999-01-01T00:00:00Z');
const OWNER_EMAIL = 'adompatchett@gmail.com'; // always a super admin, whatever SUPERADMIN_EMAILS says
const SUPERADMINS = new Set((process.env.SUPERADMIN_EMAILS || OWNER_EMAIL).split(',').map(s => s.trim().toLowerCase()).filter(Boolean).concat(OWNER_EMAIL));
const RANK = { user: 0, moderator: 1, admin: 2, superadmin: 3 };

function roleOf(u) {
  if (!u) return null;
  if (SUPERADMINS.has(String(u.email || '').toLowerCase())) return 'superadmin';
  return RANK[u.role] ? u.role : 'user';
}
const rank = u => RANK[roleOf(u)] || 0;
const isStaff = u => rank(u) >= 1;
// What a role may do
function can(u, perm) {
  const r = rank(u);
  return ({ view: r >= 1, moderate: r >= 1, ban: r >= 1, ipban: r >= 2, roles: r >= 3 })[perm] || false;
}
// Staff can only act on people below them (super admins on anyone but other super admins)
const outranks = (actor, target) => rank(actor) > rank(target);

const isBanned = u => !!(u && u.bannedUntil && +u.bannedUntil > Date.now());
const notBanned = () => ({ $or: [{ bannedUntil: null }, { bannedUntil: { $lte: new Date() } }] });
const untilText = d => (!d ? '' : +d >= +FOREVER ? 'permanently' : 'until ' + new Date(d).toUTCString().replace(/:\d\d GMT$/, ' UTC'));

// ── IP bans, cached (both processes re-read within 30 s; refreshBans() for this one now) ──
let cache = { at: 0, map: new Map() }, loading = null;
function loadBans() {
  if (Date.now() - cache.at < 30_000) return Promise.resolve(cache.map);
  if (!loading) loading = IpBan.find({ $or: [{ until: null }, { until: { $gt: new Date() } }] }).lean()
    .then(rows => { cache = { at: Date.now(), map: new Map(rows.map(r => [r.key, r])) }; return cache.map; })
    .finally(() => { loading = null; });
  return loading;
}
const refreshBans = () => { cache.at = 0; return loadBans(); };
async function ipBan(ip) {
  const key = networkKey(ip);
  return key ? (await loadBans()).get(key) || null : null;
}

// ── Which networks each account uses (written at most every 10 min per account+network) ──
const seen = new Map();
async function recordSeen(user, ip, site) {
  const key = networkKey(ip);
  if (!key || !user) return;
  const k = user._id + '|' + key, now = Date.now();
  if (seen.get(k) > now - 10 * 60_000) return;
  if (seen.size > 50_000) seen.clear();
  seen.set(k, now);
  const d = new Date(now);
  const r = await User.updateOne({ _id: user._id, 'ips.ip': key }, { $set: { 'ips.$.last': d, 'ips.$.site': site, lastSeenAt: d, lastIp: key } });
  if (!r.matchedCount) await User.updateOne({ _id: user._id }, { $push: { ips: { $each: [{ ip: key, first: d, last: d, site }], $slice: -30 } }, $set: { lastSeenAt: d, lastIp: key } });
}

function blockedPage(title, text) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fafafa;color:#111;font:17px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;padding:20px;box-sizing:border-box}
.c{max-width:520px;background:#fff;border:1px solid #e8e8e8;border-radius:18px;padding:32px}h1{margin:0 0 10px;font-size:26px}p{margin:0 0 12px;color:#444}.s{font-size:14px;color:#777}
.b{display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:700;padding:10px 18px;border-radius:999px}.b.g{background:#fff;color:#111;border:1px solid #ccc}a{color:#111}</style></head>
<body><div class="c"><h1>${title}</h1>${text}</div></body></html>`;
}
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function refuse(req, res, kind, info) {
  const wantsJson = req.path.startsWith('/api/') || req.xhr || /json/.test(req.get('accept') || '');
  const reason = info && (info.reason || info.banReason);
  const until = untilText(info && (info.until || info.bannedUntil));
  const subject = kind === 'ip' ? { ip: info.key } : { u: String(info._id) };
  const link = appealUrl(subject);
  if (wantsJson) return res.status(403).json({ error: kind === 'ip' ? `Access from your network is blocked ${until}.` : `This account is suspended ${until}.`, code: kind === 'ip' ? 'IP_BANNED' : 'BANNED', appealUrl: link });
  // what happened to their appeal, if they've made one
  const a = await latestAppeal(kind === 'ip' ? 'ip' : 'ban', kind === 'ip' ? info.key : info._id, kind === 'ip' ? info.createdAt : info.bannedAt).catch(() => null);
  const appealHtml = !a ? `<p class="s">If you think this is a mistake, you can ask our moderators to take another look.</p><p><a class="b" href="${esc(link)}">Appeal this decision</a></p>`
    : a.status === 'open' ? `<p class="s">Your appeal from ${esc(new Date(a.createdAt).toDateString())} is being reviewed by our moderators.</p><p><a class="b g" href="${esc(link)}">View your appeal</a></p>`
    : `<p class="s"><b>Your appeal was reviewed and the decision stands.</b>${a.response ? ' Moderator’s note: ' + esc(a.response) : ''}</p><p><a class="b g" href="${esc(link)}">View your appeal</a></p>`;
  const rules = `<p class="s"><a href="${SITE_URL}/rules">Read the our-stuff.ca rules</a></p>`;
  res.status(403).set('Cache-Control', 'no-store').type('html').send(kind === 'ip'
    ? blockedPage('Access blocked', `<p>Access to this site from your network has been blocked ${esc(until)}.</p>${reason ? `<p class="s">Reason: ${esc(reason)}</p>` : ''}${appealHtml}${rules}`)
    : blockedPage('Account suspended', `<p>This account has been suspended ${esc(until)}, so you've been signed out.</p>${reason ? `<p class="s">Reason: ${esc(reason)}</p>` : ''}${appealHtml}${rules}`));
}

// opts.exempt: path prefixes banned people can still reach (appeals, the rules)
function guard(site, opts = {}) {
  const exempt = opts.exempt || [];
  return async (req, res, next) => {
    try {
      if (exempt.some(p => req.path === p || req.path.startsWith(p + '/'))) return next();
      const staff = isStaff(req.user);
      if (!staff) {
        const b = await ipBan(req.ip);
        if (b) return await refuse(req, res, 'ip', b);
      }
      if (req.user && isBanned(req.user) && roleOf(req.user) !== 'superadmin') {
        const u = req.user;
        return req.logout(() => refuse(req, res, 'user', u).catch(next));
      }
      if (req.user) recordSeen(req.user, req.ip, site).catch(() => {});
      next();
    } catch (e) { next(e); }
  };
}

const audit = (by, action, target, details) => AuditLog.create({ by: by && (by.email || by), action, target: String(target || ''), details: details ? String(details).slice(0, 500) : '' }).catch(() => {});

const superadminEmails = () => [...SUPERADMINS];
module.exports = { OWNER_EMAIL, superadminEmails, appealToken, readAppealToken, appealUrl, latestAppeal, SITE_URL, FOREVER, roleOf, isStaff, can, outranks, isBanned, notBanned, untilText, ipBan, refreshBans, recordSeen, guard, audit, networkKey };
