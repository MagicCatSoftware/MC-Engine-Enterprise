// admin.our-stuff.ca — moderation for our-stuff.ca and magiccatengine.com (they share accounts).
//
// Runs inside the our-stuff.ca process but only answers requests for the admin host (see
// server.js). It has its own session: staff sign in with Google on our-stuff.ca, which hands
// them over here with a one-time, 60-second token (/admin-login → /auth/handoff). Every
// request re-checks that the account is still staff; every action is written to the audit log.
const path     = require('path');
const crypto   = require('crypto');
const express  = require('express');
const session  = require('express-session');
const { MongoStore } = require('connect-mongo');
const { mongoose } = require('../db/mongoose');
const User       = require('../models/User');
const Project    = require('../models/Project');
const Message    = require('../models/Message');
const Friendship = require('../models/Friendship');
const { Flag, Warning, IpBan, AuditLog, Appeal } = require('../models/Moderation');
const { Page } = require('../models/Page');
const Comment = require('../models/Comment');
const Comments = require('../lib/comments');
const { ChatRoom, RoomMessage } = require('../models/ChatRoom');
const Rooms = require('../lib/rooms');
const { RadioStation } = require('../models/Radio');
const Air = require('../lib/radioAir');
const { Stream, StreamNote } = require('../models/Stream');
const Streams = require('../lib/streams');
const { urlOf: urlOfPage } = require('../lib/pages');
const mod = require('../lib/moderation');
const { deleteAccount } = require('../lib/deleteAccount');
const Plans = require('../lib/plans');
// deleting whole accounts: the super admin only — always adompatchett@gmail.com
const canDelete = u => !!u && mod.roleOf(u) === 'superadmin' && String(u.email || '').toLowerCase() === mod.OWNER_EMAIL;

const HOST      = process.env.OURSTUFF_ADMIN_HOST || 'admin.our-stuff.ca';
const ADMIN_URL = process.env.OURSTUFF_ADMIN_URL || 'https://' + HOST;
const SITE_URL  = process.env.OURSTUFF_BASE_URL || 'https://our-stuff.ca';
const MCE_URL   = process.env.MCENGINE_URL || 'https://magiccatengine.com';
const DAY = 24 * 60 * 60 * 1000;

// ── Sign-in handoff from our-stuff.ca ─────────────────────────────────────────
const tokens = new Map();
function issueToken(userId) {
  const t = crypto.randomBytes(24).toString('hex'), now = Date.now();
  for (const [k, v] of tokens) if (v.exp < now) tokens.delete(k);
  tokens.set(t, { userId: String(userId), exp: now + 60_000 });
  return t;
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data:; style-src 'self' https://fonts.googleapis.com; style-src-attr 'unsafe-inline'; font-src https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  });
  next();
});
app.use(express.static(path.join(__dirname, 'admin-ui'), { index: 'index.html', maxAge: 0 }));
app.use(express.json({ limit: '32kb' }));
app.use(session({
  name: 'osa.sid',
  secret: (process.env.OURSTUFF_SESSION_SECRET || 'dev-only-our-stuff-secret') + ':admin',
  resave: false, saveUninitialized: false, rolling: true,
  store: MongoStore.create({ mongoUrl: process.env.MONGODB_URI, collectionName: 'ourstuff_admin_sessions' }),
  cookie: { maxAge: 12 * 60 * 60 * 1000, sameSite: 'lax', httpOnly: true, secure: process.env.NODE_ENV === 'production' },
}));
const asyncH = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Who is signed in here — checked fresh on every request
app.use(asyncH(async (req, res, next) => {
  if (req.session.uid) {
    const u = await User.findById(req.session.uid).catch(() => null);
    if (u && mod.isStaff(u) && (!mod.isBanned(u) || mod.roleOf(u) === 'superadmin')) req.staff = u;
    else delete req.session.uid;
  }
  next();
}));

app.get('/auth/handoff', (req, res) => {
  const key = String(req.query.t || ''), t = tokens.get(key);
  tokens.delete(key);
  if (!t || t.exp < Date.now()) return res.redirect('/#signin-expired');
  req.session.regenerate(err => {
    if (err) return res.redirect('/#signin-failed');
    req.session.uid = t.userId;
    User.findById(t.userId).then(u => mod.audit(u, 'sign-in', 'admin', req.ip)).catch(() => {});
    res.redirect('/');
  });
});

// ── API ───────────────────────────────────────────────────────────────────────
const api = express.Router();
api.use((req, res, next) => {
  if (req.method !== 'GET' && req.get('X-Admin') !== '1') return res.status(403).json({ error: 'Bad request origin' });
  if (!req.staff) return res.status(401).json({ error: 'Sign in', code: 'LOGIN', signin: SITE_URL + '/admin-login' });
  next();
});
const need = perm => (req, res, next) => (mod.can(req.staff, perm) ? next() : res.status(403).json({ error: 'Your role can’t do that' }));
const validId = id => mongoose.Types.ObjectId.isValid(String(id));
const loadUser = asyncH(async (req, res, next) => {
  const u = validId(req.params.id) ? await User.findById(req.params.id) : null;
  if (!u) return res.status(404).json({ error: 'No such user' });
  req.target = u; next();
});
const who = u => (u ? (u.username ? '@' + u.username : u.email) : '?');
const duration = days => { const d = Number(days); return d > 0 ? new Date(Date.now() + Math.min(d, 3650) * DAY) : mod.FOREVER; };
const banOut = until => (!until ? null : +until >= +mod.FOREVER ? 'permanent' : until);

function userOut(u) {
  return {
    id: String(u._id), username: u.username || null, name: u.name || '', email: u.email, picture: u.picture || '',
    role: mod.roleOf(u), createdAt: u.createdAt, lastSeenAt: u.lastSeenAt || null, lastIp: u.lastIp || null,
    banned: mod.isBanned(u), bannedUntil: mod.isBanned(u) ? banOut(u.bannedUntil) : null, banReason: mod.isBanned(u) ? u.banReason || '' : '', bannedBy: mod.isBanned(u) ? u.bannedBy || '' : '',
  };
}

api.post('/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));

api.get('/me', (req, res) => res.json({
  user: userOut(req.staff),
  can: { moderate: mod.can(req.staff, 'moderate'), ban: mod.can(req.staff, 'ban'), ipban: mod.can(req.staff, 'ipban'), roles: mod.can(req.staff, 'roles'), deleteAccounts: canDelete(req.staff) },
  myNetwork: mod.networkKey(req.ip), site: SITE_URL, mce: MCE_URL,
}));

api.get('/stats', asyncH(async (req, res) => {
  const now = new Date(), week = new Date(Date.now() - 7 * DAY);
  const [users, newUsers, active, banned, openFlags, ipBans, warnings, profiles, openAppeals] = await Promise.all([
    User.countDocuments(), User.countDocuments({ createdAt: { $gt: week } }), User.countDocuments({ lastSeenAt: { $gt: week } }),
    User.countDocuments({ bannedUntil: { $gt: now } }), Flag.countDocuments({ status: 'open' }),
    IpBan.countDocuments({ until: { $gt: now } }), Warning.countDocuments({ createdAt: { $gt: week } }),
    Project.countDocuments({ isProfile: true, data: { $ne: null } }),
    Appeal.countDocuments({ status: 'open' }),
  ]);
  res.json({ users, newUsers, active, banned, openFlags, ipBans, warnings, profiles, openAppeals });
}));

// ── Reports (flags) ──
async function flagsOut(rows) {
  const ids = [...new Set(rows.flatMap(f => [String(f.targetUser), String(f.reporter)]))];
  const users = new Map((await User.find({ _id: { $in: ids } }).lean()).map(u => [String(u._id), u]));
  const msgIds = rows.filter(f => f.messageId).map(f => f.messageId);
  const live = new Set((await Message.find({ _id: { $in: msgIds } }, '_id').lean()).map(m => String(m._id)));
  const liveC = new Set((await Comment.find({ _id: { $in: rows.filter(f => f.commentId).map(f => f.commentId) } }, '_id').lean()).map(c => String(c._id)));
  const liveR = new Set((await RoomMessage.find({ _id: { $in: rows.filter(f => f.roomMessageId).map(f => f.roomMessageId) } }, '_id').lean()).map(m => String(m._id)));
  const rooms = new Map((await ChatRoom.find({ _id: { $in: rows.filter(f => f.roomId).map(f => f.roomId) } }, 'slug name hidden').lean()).map(r => [String(r._id), { id: String(r._id), name: r.name, hidden: !!r.hidden, url: SITE_URL + Rooms.urlOf(r) }]));
  const liveN = new Set((await StreamNote.find({ _id: { $in: rows.filter(f => f.streamNoteId).map(f => f.streamNoteId) } }, '_id').lean()).map(n => String(n._id)));
  const streams = new Map((await Stream.find({ _id: { $in: rows.filter(f => f.streamId).map(f => f.streamId) } }, 'title hidden').lean()).map(s => [String(s._id), { id: String(s._id), name: s.title, hidden: !!s.hidden, url: SITE_URL + Streams.urlOf(s) }]));
  const stations = new Map((await RadioStation.find({ _id: { $in: rows.filter(f => f.stationId).map(f => f.stationId) } }, 'slug name hidden').lean()).map(s => [String(s._id), { id: String(s._id), name: s.name, hidden: !!s.hidden, url: SITE_URL + '/radio/' + s.slug }]));
  const reports = await Flag.aggregate([{ $match: { targetUser: { $in: rows.map(f => f.targetUser) }, status: 'open' } }, { $group: { _id: '$targetUser', n: { $sum: 1 } } }]);
  const openBy = new Map(reports.map(r => [String(r._id), r.n]));
  const pages = new Map((await Page.find({ _id: { $in: rows.filter(f => f.pageId).map(f => f.pageId) } }, 'kind slug name hidden').lean()).map(p => [String(p._id), p]));
  return rows.map(f => {
    const t = users.get(String(f.targetUser)), r = users.get(String(f.reporter));
    return {
      id: String(f._id), type: f.type, reason: f.reason, note: f.note || '', snapshot: f.snapshot || '', status: f.status,
      createdAt: f.createdAt, resolvedBy: f.resolvedBy || '', resolvedAt: f.resolvedAt || null, resolution: f.resolution || '',
      messageId: f.messageId ? String(f.messageId) : null, messageExists: f.messageId ? live.has(String(f.messageId)) : null,
      commentExists: f.commentId ? liveC.has(String(f.commentId)) : null,
      roomMessageExists: f.roomMessageId ? liveR.has(String(f.roomMessageId)) : null, room: (f.roomId && rooms.get(String(f.roomId))) || null,
      streamNoteExists: f.streamNoteId ? liveN.has(String(f.streamNoteId)) : null, stream: (f.streamId && streams.get(String(f.streamId))) || null,
      station: (f.stationId && stations.get(String(f.stationId))) || null,
      page: f.pageId && pages.get(String(f.pageId)) ? (p => ({ id: String(p._id), kind: p.kind, name: p.name, hidden: !!p.hidden, url: SITE_URL + urlOfPage(p) }))(pages.get(String(f.pageId))) : null,
      target: t ? userOut(t) : null, targetOpenReports: openBy.get(String(f.targetUser)) || 0,
      reporter: r ? { id: String(r._id), username: r.username, name: r.name } : null,
    };
  });
}
api.get('/flags', asyncH(async (req, res) => {
  const status = req.query.status === 'closed' ? { $ne: 'open' } : 'open', q = { status };
  if (validId(req.query.user)) q.targetUser = req.query.user;
  const rows = await Flag.find(q).sort(status === 'open' ? 'createdAt' : '-resolvedAt').limit(200).lean();
  res.json(await flagsOut(rows));
}));
api.post('/flags/:id/resolve', need('moderate'), asyncH(async (req, res) => {
  const status = req.body.status === 'actioned' ? 'actioned' : 'dismissed';
  const resolution = String(req.body.resolution || (status === 'dismissed' ? 'No action needed' : 'Action taken')).slice(0, 300);
  const f = validId(req.params.id) && await Flag.findByIdAndUpdate(req.params.id, { status, resolution, resolvedBy: req.staff.email, resolvedAt: new Date() }, { new: true });
  if (!f) return res.status(404).json({ error: 'Report not found' });
  mod.audit(req.staff, 'report-' + status, f._id, resolution);
  res.json({ ok: true });
}));
api.post('/flags/:id/delete-message', need('moderate'), asyncH(async (req, res) => {
  const f = validId(req.params.id) && await Flag.findById(req.params.id);
  if (!f || !f.messageId) return res.status(404).json({ error: 'Report not found' });
  await Message.deleteOne({ _id: f.messageId });
  await Flag.updateMany({ messageId: f.messageId, status: 'open' }, { status: 'actioned', resolution: 'Message deleted', resolvedBy: req.staff.email, resolvedAt: new Date() });
  mod.audit(req.staff, 'delete-message', f.messageId, f.snapshot);
  res.json({ ok: true });
}));

api.post('/flags/:id/delete-comment', need('moderate'), asyncH(async (req, res) => {
  const f = validId(req.params.id) && await Flag.findById(req.params.id);
  if (!f || !f.commentId) return res.status(404).json({ error: 'Report not found' });
  const c = await Comment.findById(f.commentId); if (c) await Comments.remove(c);
  await Flag.updateMany({ commentId: f.commentId, status: 'open' }, { status: 'actioned', resolution: 'Comment deleted', resolvedBy: req.staff.email, resolvedAt: new Date() });
  mod.audit(req.staff, 'delete-comment', f.commentId, f.snapshot);
  res.json({ ok: true });
}));

api.post('/flags/:id/delete-room-message', need('moderate'), asyncH(async (req, res) => {
  const f = validId(req.params.id) && await Flag.findById(req.params.id);
  if (!f || !f.roomMessageId) return res.status(404).json({ error: 'Report not found' });
  const m = await RoomMessage.findById(f.roomMessageId); if (m) await Rooms.unsay(m);
  await Flag.updateMany({ roomMessageId: f.roomMessageId, status: 'open' }, { status: 'actioned', resolution: 'Chatroom message deleted', resolvedBy: req.staff.email, resolvedAt: new Date() });
  mod.audit(req.staff, 'delete-room-message', f.roomMessageId, f.snapshot);
  res.json({ ok: true });
}));
api.post('/flags/:id/delete-stream-note', need('moderate'), asyncH(async (req, res) => {
  const f = validId(req.params.id) && await Flag.findById(req.params.id);
  if (!f || !f.streamNoteId) return res.status(404).json({ error: 'Report not found' });
  const n = await StreamNote.findById(f.streamNoteId); if (n) await Streams.unsay(n);
  await Flag.updateMany({ streamNoteId: f.streamNoteId, status: 'open' }, { status: 'actioned', resolution: 'Message deleted', resolvedBy: req.staff.email, resolvedAt: new Date() });
  mod.audit(req.staff, 'delete-stream-note', f.streamNoteId, f.snapshot);
  res.json({ ok: true });
}));
// Stop and hide a stream (staff bring one back from the stream's own page)
api.post('/streams/:id/hide', need('moderate'), asyncH(async (req, res) => {
  const s = validId(req.params.id) && await Stream.findById(req.params.id).lean();
  if (!s) return res.status(404).json({ error: 'Stream not found' });
  const reason = String(req.body.reason || '').trim().slice(0, 300);
  await Streams.setHidden(s, true, reason, req.staff.email);
  await Flag.updateMany({ type: 'stream', streamId: s._id, status: 'open' }, { status: 'actioned', resolution: 'Stream hidden', resolvedBy: req.staff.email, resolvedAt: new Date() });
  mod.audit(req.staff, 'stream-hide', Streams.urlOf(s), reason);
  res.json({ ok: true });
}));
// Take a radio station off the air (staff bring one back from the station's own page)
api.post('/stations/:id/hide', need('moderate'), asyncH(async (req, res) => {
  const s = validId(req.params.id) && await RadioStation.findById(req.params.id, 'slug').lean();
  if (!s) return res.status(404).json({ error: 'Station not found' });
  const reason = String(req.body.reason || '').trim().slice(0, 300);
  await RadioStation.updateOne({ _id: s._id }, { $set: { hidden: true, hiddenReason: reason || 'Breaks our rules', hiddenBy: req.staff.email } }); Air.silence(s._id);
  await Flag.updateMany({ type: 'station', stationId: s._id, status: 'open' }, { status: 'actioned', resolution: 'Station hidden', resolvedBy: req.staff.email, resolvedAt: new Date() });
  mod.audit(req.staff, 'station-hide', '/radio/' + s.slug, reason);
  res.json({ ok: true });
}));
// Hide a chatroom (staff bring one back from the room's own page)
api.post('/rooms/:id/hide', need('moderate'), asyncH(async (req, res) => {
  const r = validId(req.params.id) && await ChatRoom.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Chatroom not found' });
  const reason = String(req.body.reason || '').trim().slice(0, 300);
  await Rooms.setHidden(r, true, reason, req.staff.email);
  await Flag.updateMany({ type: 'room', roomId: r._id, status: 'open' }, { status: 'actioned', resolution: 'Chatroom hidden', resolvedBy: req.staff.email, resolvedAt: new Date() });
  mod.audit(req.staff, 'room-hide', Rooms.urlOf(r), reason);
  res.json({ ok: true });
}));

// Hide (or bring back) a member's page or business
api.post('/pages/:id/hide', need('moderate'), asyncH(async (req, res) => {
  const p = validId(req.params.id) && await Page.findById(req.params.id);
  if (!p) return res.status(404).json({ error: 'Page not found' });
  const hidden = req.body.hidden !== false, reason = String(req.body.reason || '').trim().slice(0, 300);
  await Page.updateOne({ _id: p._id }, hidden ? { hidden: true, hiddenReason: reason || 'Breaks our rules', hiddenBy: req.staff.email } : { hidden: false, $unset: { hiddenReason: 1, hiddenBy: 1 } });
  if (hidden) await Flag.updateMany({ pageId: p._id, status: 'open' }, { status: 'actioned', resolution: (p.kind === 'business' ? 'Business' : p.kind === 'post' ? 'Post' : 'Page') + ' hidden', resolvedBy: req.staff.email, resolvedAt: new Date() });
  mod.audit(req.staff, hidden ? 'page-hide' : 'page-unhide', urlOfPage(p), reason);
  res.json({ ok: true });
}));

// ── Users ──
api.get('/users', asyncH(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1), per = 50, now = new Date();
  const q = String(req.query.q || '').trim().slice(0, 100), filter = String(req.query.filter || 'all');
  const and = [];
  if (q) {
    const net = mod.networkKey(q);
    if (net) and.push({ 'ips.ip': net });
    else { const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); and.push({ $or: [{ username: re }, { name: re }, { email: re }] }); }
  }
  if (filter === 'banned') and.push({ bannedUntil: { $gt: now } });
  if (filter === 'new') and.push({ createdAt: { $gt: new Date(Date.now() - 7 * DAY) } });
  if (filter === 'staff') and.push({ $or: [{ role: { $in: ['moderator', 'admin'] } }, { email: { $in: [...(process.env.SUPERADMIN_EMAILS || 'adompatchett@gmail.com').split(',').map(s => s.trim())] } }] });
  if (filter === 'reported') and.push({ _id: { $in: await Flag.distinct('targetUser', { status: 'open' }) } });
  if (filter === 'warned') and.push({ _id: { $in: await Warning.distinct('userId') } });
  const where = and.length ? { $and: and } : {};
  const [rows, total] = await Promise.all([User.find(where).sort('-createdAt').skip((page - 1) * per).limit(per), User.countDocuments(where)]);
  const ids = rows.map(u => u._id);
  const [fl, wa] = await Promise.all([
    Flag.aggregate([{ $match: { targetUser: { $in: ids }, status: 'open' } }, { $group: { _id: '$targetUser', n: { $sum: 1 } } }]),
    Warning.aggregate([{ $match: { userId: { $in: ids } } }, { $group: { _id: '$userId', n: { $sum: 1 } } }]),
  ]);
  const flags = new Map(fl.map(r => [String(r._id), r.n])), warns = new Map(wa.map(r => [String(r._id), r.n]));
  res.json({ total, page, pages: Math.max(1, Math.ceil(total / per)), users: rows.map(u => ({ ...userOut(u), openReports: flags.get(String(u._id)) || 0, warnings: warns.get(String(u._id)) || 0 })) });
}));

api.get('/users/:id', loadUser, asyncH(async (req, res) => {
  const u = req.target, id = u._id;
  const keys = (u.ips || []).map(i => i.ip);
  const [warnings, flagsAgainst, filed, friends, sent, profile, shared, bans] = await Promise.all([
    Warning.find({ userId: id }).sort('-createdAt').lean(),
    Flag.find({ targetUser: id }).sort('-createdAt').limit(100).lean(),
    Flag.countDocuments({ reporter: id }),
    Friendship.countDocuments({ status: 'accepted', $or: [{ requester: id }, { recipient: id }] }),
    Message.countDocuments({ from: id }),
    Project.findOne({ userId: id, isProfile: true, data: { $ne: null } }, '_id updatedAt').lean(),
    User.aggregate([{ $match: { _id: { $ne: id }, 'ips.ip': { $in: keys } } }, { $unwind: '$ips' }, { $match: { 'ips.ip': { $in: keys } } }, { $group: { _id: '$ips.ip', n: { $sum: 1 } } }]),
    IpBan.find({ key: { $in: keys } }).lean(),
  ]);
  const sharedBy = new Map(shared.map(r => [r._id, r.n])), banBy = new Map(bans.filter(b => !b.until || +b.until > Date.now()).map(b => [b.key, b]));
  res.json({
    user: userOut(u),
    stats: { friends, messagesSent: sent, reportsFiled: filed, hasProfile: !!profile, profileUpdated: profile && profile.updatedAt, profileViews: u.profileViews || 0 },
    ips: (u.ips || []).slice().reverse().map(i => ({ ip: i.ip, first: i.first, last: i.last, site: i.site, otherAccounts: sharedBy.get(i.ip) || 0, banned: banBy.has(i.ip) ? { until: banOut(banBy.get(i.ip).until), reason: banBy.get(i.ip).reason || '' } : null })),
    warnings: warnings.map(w => ({ id: String(w._id), message: w.message, by: w.by, at: w.createdAt, acknowledgedAt: w.acknowledgedAt || null, rescindedAt: w.rescindedAt || null })),
    appeals: await appealsOut(await Appeal.find({ userId: id }).sort('-createdAt').limit(50).lean()),
    pages: (await Page.find({ ownerId: id }).sort('-createdAt').lean()).map(p => ({ id: String(p._id), kind: p.kind, name: p.name, url: SITE_URL + urlOfPage(p), hidden: !!p.hidden, followers: p.followers || 0, views: p.views || 0 })),
    reports: await flagsOut(flagsAgainst),
    links: u.username ? { ourstuff: SITE_URL + '/' + u.username, mce: MCE_URL + '/' + u.username } : null,
  });
}));

// Acting on someone: never yourself, and only on people below your own role
function actOn(req, res) {
  if (String(req.target._id) === String(req.staff._id)) { res.status(400).json({ error: 'You can’t do that to your own account' }); return false; }
  if (!mod.outranks(req.staff, req.target)) { res.status(403).json({ error: 'Only someone with a higher role can act on this account' }); return false; }
  return true;
}

api.post('/users/:id/warn', need('moderate'), loadUser, asyncH(async (req, res) => {
  if (!actOn(req, res)) return;
  const message = String(req.body.message || '').trim().slice(0, 2000);
  if (message.length < 5) return res.status(400).json({ error: 'Write the warning message' });
  await Warning.create({ userId: req.target._id, message, by: req.staff.email });
  if (req.body.flagId && validId(req.body.flagId)) await Flag.updateOne({ _id: req.body.flagId, status: 'open' }, { status: 'actioned', resolution: 'Warned', resolvedBy: req.staff.email, resolvedAt: new Date() });
  mod.audit(req.staff, 'warn', who(req.target), message);
  res.json({ ok: true });
}));

api.post('/users/:id/ban', need('ban'), loadUser, asyncH(async (req, res) => {
  if (!actOn(req, res)) return;
  const until = duration(req.body.days), reason = String(req.body.reason || '').trim().slice(0, 300);
  if (!reason) return res.status(400).json({ error: 'Give a reason — the person sees it' });
  await User.updateOne({ _id: req.target._id }, { bannedUntil: until, banReason: reason, bannedBy: req.staff.email, bannedAt: new Date() });
  if (req.body.flagId && validId(req.body.flagId)) await Flag.updateOne({ _id: req.body.flagId, status: 'open' }, { status: 'actioned', resolution: 'Banned ' + mod.untilText(until), resolvedBy: req.staff.email, resolvedAt: new Date() });
  // they can't sign in to cancel their plan, so it won't renew
  const plan = await Plans.stopRenewing(req.target).catch(e => { console.error('[ban] plan', e.message); return null; });
  mod.audit(req.staff, 'ban', who(req.target), mod.untilText(until) + ' — ' + reason + (plan ? ' (their plan won’t renew)' : plan === null ? ' (COULDN’T stop their plan renewing: cancel it in Stripe)' : ''));
  res.json({ ok: true, bannedUntil: banOut(until) });
}));

api.post('/users/:id/unban', need('ban'), loadUser, asyncH(async (req, res) => {
  if (!actOn(req, res)) return;
  await User.updateOne({ _id: req.target._id }, { $unset: { bannedUntil: 1, banReason: 1, bannedBy: 1, bannedAt: 1 } });
  mod.audit(req.staff, 'unban', who(req.target), String(req.body.note || ''));
  res.json({ ok: true });
}));

api.post('/users/:id/role', need('roles'), loadUser, asyncH(async (req, res) => {
  const role = ['user', 'moderator', 'admin'].includes(req.body.role) ? req.body.role : null;
  if (!role) return res.status(400).json({ error: 'Pick a role' });
  if (mod.roleOf(req.target) === 'superadmin') return res.status(400).json({ error: 'Super admins are set on the server (SUPERADMIN_EMAILS)' });
  if (!req.target.username) return res.status(400).json({ error: 'They need a username first' });
  await User.updateOne({ _id: req.target._id }, { role });
  mod.audit(req.staff, 'role', who(req.target), role);
  res.json({ ok: true });
}));

// Delete a whole account, everything in it, on both sites — only the super admin (adompatchett@gmail.com),
// never their own account. They type the @username (or email) to confirm. Backed up first (lib/deleteAccount.js).
api.post('/users/:id/delete', loadUser, asyncH(async (req, res) => {
  if (!canDelete(req.staff)) return res.status(403).json({ error: 'Only the super admin can delete accounts' });
  const t = req.target;
  if (String(t._id) === String(req.staff._id) || String(t.email || '').toLowerCase() === mod.OWNER_EMAIL) return res.status(400).json({ error: 'You can’t delete your own account' });
  const typed = String(req.body.confirm || '').trim().replace(/^@/, '').toLowerCase();
  if (!typed || typed !== String(t.username || t.email).toLowerCase()) return res.status(400).json({ error: 'Type ' + (t.username ? '@' + t.username : t.email) + ' to confirm' });
  const r = await deleteAccount(t);
  mod.audit(req.staff, 'delete-account', who(t) + ' (' + t.email + ')', Object.entries(r.deleted).map(([k, n]) => k + ' ' + n).join(', ') + (r.media ? ', ' + r.media + ' uploads' : '') + (r.subscription ? ', subscription ' + r.subscription : '') + ' — backup ' + r.backup);
  res.json({ ok: true, ...r });
}));

// Ban every network a person has used (never the one you're on yourself)
api.post('/users/:id/ban-ips', need('ipban'), loadUser, asyncH(async (req, res) => {
  if (!actOn(req, res)) return;
  const mine = mod.networkKey(req.ip), until = duration(req.body.days), reason = String(req.body.reason || '').trim().slice(0, 300) || 'Ban evasion';
  const keys = [...new Set((req.target.ips || []).map(i => i.ip))].filter(k => k && k !== mine);
  for (const key of keys) await IpBan.updateOne({ key }, { $set: { until, reason, by: req.staff.email, userId: req.target._id } }, { upsert: true });
  await mod.refreshBans();
  mod.audit(req.staff, 'ip-ban', who(req.target), keys.join(', ') + ' — ' + mod.untilText(until) + ' — ' + reason);
  res.json({ ok: true, banned: keys.length, skippedOwn: (req.target.ips || []).some(i => i.ip === mine) });
}));

// ── Appeals ──
// Is the decision an appeal is about still in force?
async function stillActive(a) {
  if (a.kind === 'warning') { const w = await Warning.findById(a.warningId).lean(); return !!(w && !w.rescindedAt); }
  if (a.kind === 'ban') { const u = await User.findById(a.userId, 'bannedUntil').lean(); return mod.isBanned(u); }
  const b = await IpBan.findOne({ key: a.ipKey }).lean(); return !!(b && (!b.until || +b.until > Date.now()));
}
async function appealsOut(rows) {
  const users = new Map((await User.find({ _id: { $in: rows.map(a => a.userId).filter(Boolean) } })).map(u => [String(u._id), u]));
  return Promise.all(rows.map(async a => {
    const u = a.userId && users.get(String(a.userId));
    const earlier = await Appeal.countDocuments({ _id: { $ne: a._id }, kind: a.kind, ...(a.kind === 'warning' ? { warningId: a.warningId } : a.kind === 'ban' ? { userId: a.userId } : { ipKey: a.ipKey }), createdAt: { $lt: a.createdAt } });
    return {
      id: String(a._id), kind: a.kind, status: a.status, message: a.message, email: a.email || '', username: a.username || '', ip: a.ipKey || '', fromIp: a.fromIp || '',
      context: { reason: a.context && a.context.reason || '', text: a.context && a.context.text || '', by: a.context && a.context.by || '', at: a.context && a.context.at || null,
        until: a.context && a.context.until ? banOut(a.context.until) : null },
      user: u ? userOut(u) : null, at: a.createdAt, earlier, active: await stillActive(a),
      response: a.response || '', decidedBy: a.decidedBy || '', decidedAt: a.decidedAt || null,
    };
  }));
}
api.get('/appeals', asyncH(async (req, res) => {
  const open = req.query.status !== 'closed', q = { status: open ? 'open' : { $ne: 'open' } };
  if (validId(req.query.user)) q.userId = req.query.user;
  const rows = await Appeal.find(q).sort(open ? 'createdAt' : '-decidedAt').limit(200).lean();
  res.json(await appealsOut(rows));
}));
// outcome 'overturned' withdraws the decision (unban / rescind warning / lift IP ban); 'upheld' keeps it
api.post('/appeals/:id/decide', asyncH(async (req, res) => {
  const a = validId(req.params.id) && await Appeal.findById(req.params.id);
  if (!a) return res.status(404).json({ error: 'Appeal not found' });
  if (a.status !== 'open') return res.status(400).json({ error: 'That appeal was already decided by ' + a.decidedBy });
  if (!mod.can(req.staff, a.kind === 'ip' ? 'ipban' : 'ban')) return res.status(403).json({ error: 'Your role can’t decide this kind of appeal' });
  const outcome = req.body.outcome === 'overturned' ? 'overturned' : req.body.outcome === 'upheld' ? 'upheld' : null;
  if (!outcome) return res.status(400).json({ error: 'Choose accept or decline' });
  const response = String(req.body.response || '').trim().slice(0, 2000);
  if (outcome === 'upheld' && response.length < 5) return res.status(400).json({ error: 'Write a short reply explaining why the decision stands — they’ll see it' });
  if (a.userId) {
    const target = await User.findById(a.userId);
    if (target && String(target._id) === String(req.staff._id)) return res.status(400).json({ error: 'You can’t decide an appeal about your own account' });
    if (target && !mod.outranks(req.staff, target)) return res.status(403).json({ error: 'Only someone with a higher role can decide this appeal' });
  }
  if (outcome === 'overturned') {
    if (a.kind === 'ban') await User.updateOne({ _id: a.userId }, { $unset: { bannedUntil: 1, banReason: 1, bannedBy: 1, bannedAt: 1 } });
    if (a.kind === 'warning') await Warning.updateOne({ _id: a.warningId }, { rescindedAt: new Date(), acknowledgedAt: new Date() });
    if (a.kind === 'ip') { await IpBan.deleteOne({ key: a.ipKey }); await mod.refreshBans(); }
  }
  a.status = outcome; a.response = response; a.decidedBy = req.staff.email; a.decidedAt = new Date();
  await a.save();
  const u = a.userId && await User.findById(a.userId, 'username email');
  mod.audit(req.staff, 'appeal-' + (outcome === 'overturned' ? 'accepted' : 'declined'), a.kind === 'ip' ? a.ipKey : who(u), a.kind + (response ? ' — ' + response : ''));
  res.json({ ok: true });
}));

// ── IP bans ──
api.get('/ip-bans', asyncH(async (req, res) => {
  const rows = await IpBan.find({ $or: [{ until: null }, { until: { $gt: new Date() } }] }).sort('-createdAt').limit(500).lean();
  const users = new Map((await User.find({ _id: { $in: rows.map(r => r.userId).filter(Boolean) } }, 'username email').lean()).map(u => [String(u._id), u]));
  const usage = await User.aggregate([{ $match: { 'ips.ip': { $in: rows.map(r => r.key) } } }, { $unwind: '$ips' }, { $match: { 'ips.ip': { $in: rows.map(r => r.key) } } }, { $group: { _id: '$ips.ip', n: { $sum: 1 } } }]);
  const used = new Map(usage.map(r => [r._id, r.n]));
  res.json(rows.map(r => ({ id: String(r._id), ip: r.key, until: banOut(r.until), reason: r.reason || '', by: r.by || '', at: r.createdAt,
    user: r.userId && users.get(String(r.userId)) ? who(users.get(String(r.userId))) : null, accounts: used.get(r.key) || 0 })));
}));
api.post('/ip-bans', need('ipban'), asyncH(async (req, res) => {
  const key = mod.networkKey(String(req.body.ip || '').trim());
  if (!key) return res.status(400).json({ error: 'That doesn’t look like an IP address' });
  if (key === mod.networkKey(req.ip)) return res.status(400).json({ error: 'That’s the network you’re on right now — banning it would block your own access' });
  const until = duration(req.body.days), reason = String(req.body.reason || '').trim().slice(0, 300) || 'Blocked by staff';
  await IpBan.updateOne({ key }, { $set: { until, reason, by: req.staff.email } }, { upsert: true });
  await mod.refreshBans();
  mod.audit(req.staff, 'ip-ban', key, mod.untilText(until) + ' — ' + reason);
  res.json({ ok: true, ip: key });
}));
api.delete('/ip-bans/:id', need('ipban'), asyncH(async (req, res) => {
  const b = validId(req.params.id) && await IpBan.findByIdAndDelete(req.params.id);
  if (!b) return res.status(404).json({ error: 'Not found' });
  await mod.refreshBans();
  mod.audit(req.staff, 'ip-unban', b.key, '');
  res.json({ ok: true });
}));

// ── Staff and the audit log ──
api.get('/staff', asyncH(async (req, res) => {
  const supers = (process.env.SUPERADMIN_EMAILS || 'adompatchett@gmail.com').split(',').map(s => s.trim());
  const rows = await User.find({ $or: [{ role: { $in: ['moderator', 'admin'] } }, { email: { $in: supers } }] }).lean();
  const order = { superadmin: 0, admin: 1, moderator: 2 };
  res.json(rows.map(userOut).sort((a, b) => order[a.role] - order[b.role]));
}));
api.get('/log', asyncH(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const rows = await AuditLog.find().sort('-createdAt').skip((page - 1) * 100).limit(100).lean();
  res.json(rows.map(r => ({ at: r.createdAt, by: r.by, action: r.action, target: r.target, details: r.details })));
}));

app.use('/api', api);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((req, res) => res.redirect('/'));
app.use((err, req, res, next) => { console.error('[admin]', err); res.status(500).json({ error: 'Something went wrong' }); });

module.exports = { app, HOST, ADMIN_URL, issueToken };
