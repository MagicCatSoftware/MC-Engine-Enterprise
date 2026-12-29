// our-stuff.ca — the social side of Magic Cat Engine.
//
// Profiles are built in MCEngine (magiccatengine.com/develop/<you>) and shown here at
// our-stuff.ca/<you>. This app adds people search, friends and real-time chat on top.
// It shares MCEngine's MongoDB and User accounts (one account, one username, both sites);
// friendships and messages live in their own collections.
//
// Real-time updates use Server-Sent Events (/api/stream): one long-lived response per
// open tab, fanned out from an in-memory map — fine for the single PM2 instance this runs as.

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });        // OURSTUFF_* (OAuth client, session secret)
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });  // MONGODB_URI shared with MCEngine

const express  = require('express');
const session  = require('express-session');
const { MongoStore } = require('connect-mongo');
const passport = require('passport');
const { Strategy: GoogleStrategy } = require('passport-google-oauth20');

const { connect: connectMongo, mongoose } = require('../db/mongoose');
const User       = require('../models/User');
const Project    = require('../models/Project');
const Friendship = require('../models/Friendship');
const Message    = require('../models/Message');
const DbRecord   = require('../models/DbRecord'); // contact-form messages from MCEngine profiles
const crypto     = require('crypto');
const { rateLimit } = require('../middleware/rateLimit');
const { USERNAME_RE, usernameProblem } = require('../lib/usernames');
const { saveAvatar, resetAvatar, isCustom } = require('../lib/avatar');
const mod   = require('../lib/moderation');
const { countView } = require('../lib/profileViews');
const likes = require('../lib/likes');
const follows = require('../lib/follows');
const analytics = require('../lib/analytics');
const handoff = require('../lib/handoff');
const { Page } = require('../models/Page');
const { urlOf: pageUrl } = require('../lib/pages');
const { Flag, Warning, Appeal, IpBan } = require('../models/Moderation');
const admin = require('./admin');
const views = require('./views');

const PORT     = process.env.PORT || 3001;
const BASE_URL = process.env.OURSTUFF_BASE_URL || `http://localhost:${PORT}`;
const MCE_URL  = process.env.MCENGINE_URL || 'https://magiccatengine.com';
const pairKey  = Friendship.pairKey;

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
// admin.our-stuff.ca is its own app (own session, own pages) — see admin.js
app.use((req, res, next) => (req.hostname === admin.HOST ? admin.app(req, res, next) : next()));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '7d', index: false }));
app.use('/api/articles', express.json({ limit: '1mb' })); // long articles, with tables
app.use('/api/flash', express.json({ limit: '16mb' }));  // Flash2 studio movies keep their pictures inside (15 MB max, routes/flash.js)
app.use(express.json({ limit: '64kb' }));
app.use(session({
  name: 'os.sid',
  secret: process.env.OURSTUFF_SESSION_SECRET || 'dev-only-our-stuff-secret',
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ mongoUrl: process.env.MONGODB_URI, collectionName: 'ourstuff_sessions' }),
  cookie: { maxAge: 30 * 24 * 60 * 60 * 1000, sameSite: 'lax', httpOnly: true, secure: process.env.NODE_ENV === 'production' },
}));

// ── Google sign-in, against the shared MCEngine user accounts ─────────────────
// Google's account id is the same across OAuth clients, so someone who signed up on
// magiccatengine.com lands in the same account here. New people get the same records
// MCEngine creates on first sign-in (a User plus an empty profile project).
passport.use(new GoogleStrategy(
  {
    clientID:     process.env.OURSTUFF_GOOGLE_CLIENT_ID,
    clientSecret: process.env.OURSTUFF_GOOGLE_CLIENT_SECRET,
    callbackURL:  BASE_URL + '/auth/google/callback',
  },
  async (accessToken, refreshToken, profile, done) => {
    try {
      const email = profile.emails && profile.emails[0] && profile.emails[0].value;
      let user = await User.findOne({ googleId: profile.id });
      if (!user && email && profile._json && profile._json.email_verified) {
        user = await User.findOne({ email: { $in: [email, email.toLowerCase()] } });
      }
      if (!user) {
        if (!email) return done(null, false);
        user = await User.create({ googleId: profile.id, email, name: profile.displayName, picture: profile.photos && profile.photos[0] && profile.photos[0].value });
        await Project.create({ userId: user._id, name: 'My Profile', data: null, isProfile: true });
      }
      done(null, user);
    } catch (e) { done(e); }
  }
));
passport.serializeUser((user, done) => done(null, user._id.toString()));
passport.deserializeUser(async (id, done) => { try { done(null, await User.findById(id)); } catch (e) { done(e); } });
app.use(passport.initialize());
app.use(passport.session());
// banned networks / accounts are turned away (but can still appeal and read the rules);
// also records the networks people use
app.use(mod.guard('our-stuff', { exempt: ['/appeal', '/api/appeals', '/rules'] }));

// ── Helpers ───────────────────────────────────────────────────────────────────
// only paths on this site (not //evil.com, nor /\evil.com, which browsers also treat as another site)
const safeReturn = r => (typeof r === 'string' && /^\/(?![/\\])/.test(r) && !/[\r\n]/.test(r) ? r : '/');
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const asyncH = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function publicUser(u) {
  return { id: String(u._id), username: u.username, name: u.name || u.username, picture: u.picture || '' };
}
// Users whose MCEngine profile has been built (the same rule magiccatengine.com/<name> uses)
async function profileSet(ids) {
  const rows = await Project.find({ userId: { $in: ids }, isProfile: true, data: { $ne: null } }, 'userId').lean();
  return new Set(rows.map(r => String(r.userId)));
}
// How `viewer` relates to each of `ids`: self | friends | requested | incoming | none
async function relations(viewer, ids) {
  const out = {}; if (!viewer) return out;
  const me = String(viewer._id);
  const rows = await Friendship.find({ pair: { $in: ids.map(id => pairKey(me, id)) } }).lean();
  rows.forEach(f => {
    const other = String(f.requester) === me ? String(f.recipient) : String(f.requester);
    out[other] = f.status === 'accepted' ? 'friends' : String(f.requester) === me ? 'requested' : 'incoming';
  });
  ids.forEach(id => { if (String(id) === me) out[String(id)] = 'self'; });
  return out;
}
async function decorate(viewer, users) {
  const ids = users.map(u => u._id), [prof, rel] = await Promise.all([profileSet(ids), relations(viewer, ids)]);
  return users.map(u => ({ ...publicUser(u), hasProfile: prof.has(String(u._id)), relation: rel[String(u._id)] || 'none', online: streams.has(String(u._id)) }));
}
async function counts(user) {
  const [unread, requests, inbox] = await Promise.all([
    Message.countDocuments({ to: user._id, readAt: null }),
    Friendship.countDocuments({ recipient: user._id, status: 'pending' }),
    DbRecord.countDocuments({ userId: user._id, collection: 'contactMessages', 'data.readAt': { $exists: false } }),
  ]);
  return { unread, requests, inbox };
}
async function areFriends(a, b) {
  return !!(await Friendship.exists({ pair: pairKey(a, b), status: 'accepted' }));
}
async function byUsername(name) {
  const slug = String(name || '').toLowerCase();
  return USERNAME_RE.test(slug) ? User.findOne({ username: slug }) : null;
}

// ── Live updates (Server-Sent Events) ────────────────────────────────────────
const streams = new Map(); // userId -> Set<res>
function push(userId, event, data) {
  const set = streams.get(String(userId)); if (!set) return;
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  set.forEach(res => res.write(msg));
}
function presence(userId, online) {
  // tell this user's accepted friends they came online / went offline
  Friendship.find({ status: 'accepted', $or: [{ requester: userId }, { recipient: userId }] }, 'requester recipient').lean()
    .then(rows => rows.forEach(f => push(String(f.requester) === String(userId) ? f.recipient : f.requester, 'presence', { id: String(userId), online })))
    .catch(() => {});
}

// ── Guards ────────────────────────────────────────────────────────────────────
function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sign in first', code: 'LOGIN' });
  if (!req.user.username) return res.status(403).json({ error: 'Pick a username first', code: 'USERNAME' });
  next();
}
// Mutating API calls must carry a custom header. Browsers can't add one cross-site
// without a CORS preflight (which this app never allows), so this blocks CSRF.
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store'); // counts, friends and messages are always live
  if (req.method !== 'GET' && req.get('X-OurStuff') !== '1') return res.status(403).json({ error: 'Bad request origin' });
  next();
});
function pageLogin(req, res, next) {
  if (!req.user) return res.redirect('/login?return=' + encodeURIComponent(req.originalUrl));
  if (!req.user.username) return res.redirect('/welcome');
  next();
}
const msgLimit    = rateLimit({ windowMs: 60_000, max: 40, keyFn: req => 'm:' + req.user._id, message: 'You are sending messages too fast — slow down a little.' });
const friendLimit = rateLimit({ windowMs: 60 * 60_000, max: 60, keyFn: req => 'f:' + req.user._id, message: 'Too many friend requests — try again later.' });
const searchLimit = rateLimit({ windowMs: 60_000, max: 90 });

// ── Auth ──────────────────────────────────────────────────────────────────────
app.get('/login', (req, res) => {
  if (req.user) return res.redirect(safeReturn(req.query.return));
  req.session.returnTo = safeReturn(req.query.return);
  res.redirect('/auth/google');
});
app.get('/auth/google', passport.authenticate('google', { scope: ['profile', 'email'], prompt: 'select_account' }));
app.get('/auth/google/callback', passport.authenticate('google', { failureRedirect: '/?signin=failed', keepSessionInfo: true }), (req, res) => {
  if (!req.user.username) return res.redirect('/welcome'); // returnTo is kept for after they pick a username
  const to = safeReturn(req.session.returnTo); delete req.session.returnTo;
  res.redirect(to);
});
app.post('/api/logout', (req, res, next) => { req.logout(err => (err ? next(err) : res.json({ ok: true }))); });

// ── Account ───────────────────────────────────────────────────────────────────
app.get('/api/me', asyncH(async (req, res) => {
  if (!req.user) return res.json({ user: null });
  res.json({ user: { ...publicUser(req.user), hasUsername: !!req.user.username, customPicture: isCustom(req.user) }, ...(req.user.username ? await counts(req.user) : { unread: 0, requests: 0 }) });
}));
app.get('/api/username/check/:name', asyncH(async (req, res) => {
  const slug = String(req.params.name).toLowerCase().trim(), problem = await usernameProblem(slug);
  if (problem) return res.json({ ok: false, problem });
  res.json(await User.exists({ username: slug }) ? { ok: false, problem: 'That username is taken' } : { ok: true });
}));
// Free — same as claiming one on magiccatengine.com
app.post('/api/username', asyncH(async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Sign in first' });
  if (req.user.username) return res.status(400).json({ error: 'You already have the username ' + req.user.username });
  const slug = String(req.body.username || '').toLowerCase().trim(), problem = await usernameProblem(slug);
  if (problem) return res.status(400).json({ error: problem });
  try {
    await User.updateOne({ _id: req.user._id, username: null }, { username: slug }); // null also matches "not set"
    // back to the page they signed in from (kept through Google sign-in and this step)
    const next = safeReturn(req.session.returnTo); delete req.session.returnTo;
    res.json({ username: slug, next });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'That username is taken' });
    throw e;
  }
}));

// ── Profile picture (shared with magiccatengine.com) ──────────────────────────
const avatarLimit = rateLimit({ windowMs: 60 * 60_000, max: 20, keyFn: req => 'av:' + req.user._id, message: 'Too many photo changes — try again later.' });
const avatarError = (res, e) => { if (e && e.status) return res.status(e.status).json({ error: e.message }); throw e; };
app.post('/api/avatar', (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'Sign in first', code: 'LOGIN' })), avatarLimit,
  express.raw({ type: () => true, limit: '3mb' }), asyncH(async (req, res) => {
    try { res.json(await saveAvatar(req.user, req.body)); } catch (e) { avatarError(res, e); }
  }));
app.delete('/api/avatar', (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'Sign in first', code: 'LOGIN' })), asyncH(async (req, res) => {
  try { res.json(await resetAvatar(req.user)); } catch (e) { avatarError(res, e); }
}));

// ── Search ────────────────────────────────────────────────────────────────────
// Everyone with a username is searchable; people with a built MCEngine profile first.
app.get('/api/search', searchLimit, asyncH(async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  let users;
  if (!q) {
    const built = await Project.find({ isProfile: true, data: { $ne: null } }, 'userId').sort('-updatedAt').limit(48).lean();
    users = await User.find({ _id: { $in: built.map(p => p.userId) }, username: { $type: 'string' }, ...mod.notBanned() }).lean();
    const order = new Map(built.map((p, i) => [String(p.userId), i]));
    users.sort((a, b) => order.get(String(a._id)) - order.get(String(b._id)));
  } else {
    const re = new RegExp(escRe(q), 'i');
    users = await User.find({ username: { $type: 'string' }, $and: [{ $or: [{ username: re }, { name: re }] }, mod.notBanned()] }).limit(40).lean();
  }
  const out = await decorate(req.user, users);
  out.sort((a, b) => (b.hasProfile - a.hasProfile) || (q ? (a.username.startsWith(q.toLowerCase()) ? -1 : 0) - (b.username.startsWith(q.toLowerCase()) ? -1 : 0) : 0));
  res.json({ q, results: out });
}));

// ── Friends ───────────────────────────────────────────────────────────────────
app.get('/api/friends', requireUser, asyncH(async (req, res) => {
  const me = req.user._id;
  const rows = await Friendship.find({ $or: [{ requester: me }, { recipient: me }] }).sort('-updatedAt').lean();
  const otherId = f => (String(f.requester) === String(me) ? f.recipient : f.requester);
  const users = await User.find({ _id: { $in: rows.map(otherId) } }).lean();
  const byId = new Map(users.map(u => [String(u._id), u])), prof = await profileSet(users.map(u => u._id));
  const unread = await Message.aggregate([{ $match: { to: me, readAt: null } }, { $group: { _id: '$from', n: { $sum: 1 } } }]);
  const unreadBy = new Map(unread.map(r => [String(r._id), r.n]));
  const out = { friends: [], incoming: [], outgoing: [] };
  rows.forEach(f => {
    const u = byId.get(String(otherId(f))); if (!u || !u.username) return;
    const item = { ...publicUser(u), hasProfile: prof.has(String(u._id)), online: streams.has(String(u._id)), unread: unreadBy.get(String(u._id)) || 0, since: f.acceptedAt || f.createdAt };
    if (f.status === 'accepted') out.friends.push(item);
    else (String(f.requester) === String(me) ? out.outgoing : out.incoming).push(item);
  });
  out.friends.sort((a, b) => (b.online - a.online) || a.name.localeCompare(b.name));
  res.json(out);
}));

app.post('/api/friends/request', requireUser, friendLimit, asyncH(async (req, res) => {
  const other = await byUsername(req.body.username);
  if (!other) return res.status(404).json({ error: 'No one has that username' });
  if (String(other._id) === String(req.user._id)) return res.status(400).json({ error: "That's you" });
  const pair = pairKey(req.user._id, other._id), f = await Friendship.findOne({ pair });
  if (f && f.status === 'accepted') return res.json({ relation: 'friends' });
  if (f && String(f.recipient) === String(req.user._id)) {             // they already asked you: accept
    f.status = 'accepted'; f.acceptedAt = new Date(); await f.save();
    push(other._id, 'friends', { type: 'accepted', user: publicUser(req.user) });
    return res.json({ relation: 'friends' });
  }
  if (!f) {
    try { await Friendship.create({ pair, requester: req.user._id, recipient: other._id }); }
    catch (e) { if (e.code !== 11000) throw e; }
    push(other._id, 'friends', { type: 'request', user: publicUser(req.user) });
  }
  res.json({ relation: 'requested' });
}));

app.post('/api/friends/accept', requireUser, asyncH(async (req, res) => {
  const other = await byUsername(req.body.username); if (!other) return res.status(404).json({ error: 'No such user' });
  const f = await Friendship.findOneAndUpdate({ pair: pairKey(req.user._id, other._id), recipient: req.user._id, status: 'pending' },
    { status: 'accepted', acceptedAt: new Date() }, { new: true });
  if (!f) return res.status(404).json({ error: 'No friend request from them' });
  push(other._id, 'friends', { type: 'accepted', user: publicUser(req.user) });
  res.json({ relation: 'friends' });
}));

// Decline an incoming request, cancel an outgoing one, or unfriend — all remove the pair
app.post('/api/friends/remove', requireUser, asyncH(async (req, res) => {
  const other = await byUsername(req.body.username); if (!other) return res.status(404).json({ error: 'No such user' });
  const f = await Friendship.findOneAndDelete({ pair: pairKey(req.user._id, other._id) });
  if (f) push(other._id, 'friends', { type: 'removed', user: publicUser(req.user) });
  res.json({ relation: 'none' });
}));

// ── Messages ──────────────────────────────────────────────────────────────────
const msgOut = m => ({ id: String(m._id), from: String(m.from), to: String(m.to), body: m.body, at: m.createdAt, readAt: m.readAt || null });

app.get('/api/conversations', requireUser, asyncH(async (req, res) => {
  const me = req.user._id;
  const rows = await Message.aggregate([
    { $match: { $or: [{ from: me }, { to: me }] } },
    { $sort: { createdAt: -1 } },
    { $group: { _id: '$pair', last: { $first: '$$ROOT' }, unread: { $sum: { $cond: [{ $and: [{ $eq: ['$to', me] }, { $eq: ['$readAt', null] }] }, 1, 0] } } } },
    { $sort: { 'last.createdAt': -1 } }, { $limit: 100 },
  ]);
  const ids = rows.map(r => (String(r.last.from) === String(me) ? r.last.to : r.last.from));
  const users = new Map((await User.find({ _id: { $in: ids } }).lean()).map(u => [String(u._id), u]));
  res.json(rows.map((r, i) => {
    const u = users.get(String(ids[i])); if (!u || !u.username) return null;
    return { user: { ...publicUser(u), online: streams.has(String(u._id)) }, last: msgOut(r.last), unread: r.unread };
  }).filter(Boolean));
}));

app.get('/api/messages/:username', requireUser, asyncH(async (req, res) => {
  const other = await byUsername(req.params.username); if (!other) return res.status(404).json({ error: 'No such user' });
  const q = { pair: pairKey(req.user._id, other._id) };
  if (req.query.before) { const d = new Date(req.query.before); if (!isNaN(d)) q.createdAt = { $lt: d }; }
  const rows = await Message.find(q).sort('-createdAt').limit(50).lean();
  res.json({ user: { ...publicUser(other), online: streams.has(String(other._id)) }, friends: await areFriends(req.user._id, other._id), messages: rows.reverse().map(msgOut), more: rows.length === 50 });
}));

app.post('/api/messages/:username', requireUser, msgLimit, asyncH(async (req, res) => {
  const other = await byUsername(req.params.username); if (!other) return res.status(404).json({ error: 'No such user' });
  if (!(await areFriends(req.user._id, other._id))) return res.status(403).json({ error: 'You can only message friends' });
  const body = String(req.body.body || '').replace(/\r\n/g, '\n').trim();
  if (!body) return res.status(400).json({ error: 'Message is empty' });
  if (body.length > 2000) return res.status(400).json({ error: 'Messages can be up to 2000 characters' });
  const m = await Message.create({ pair: pairKey(req.user._id, other._id), from: req.user._id, to: other._id, body });
  const out = msgOut(m);
  push(other._id, 'message', { ...out, user: publicUser(req.user) });
  push(req.user._id, 'message', { ...out, user: publicUser(other) }); // your other tabs
  res.json(out);
}));

app.post('/api/messages/:username/read', requireUser, asyncH(async (req, res) => {
  const other = await byUsername(req.params.username); if (!other) return res.status(404).json({ error: 'No such user' });
  const at = new Date();
  const r = await Message.updateMany({ from: other._id, to: req.user._id, readAt: null }, { readAt: at });
  if (r.modifiedCount) { push(other._id, 'read', { by: String(req.user._id), at }); push(req.user._id, 'read', { by: String(req.user._id), with: String(other._id), at }); }
  res.json({ read: r.modifiedCount });
}));

// ── Inbox: messages sent through the contact form on your MCEngine profile ─────
const inboxOut = r => ({ id: String(r._id), name: r.data.name || '', email: r.data.email || '', message: r.data.message || '', at: r.createdAt, read: !!r.data.readAt, via: r.data.via || '' });
const inboxQ = (req, extra) => Object.assign({ userId: req.user._id, collection: 'contactMessages' }, extra || {});
const validId = id => mongoose.Types.ObjectId.isValid(String(id));
app.get('/api/inbox', requireUser, asyncH(async (req, res) => {
  const rows = await DbRecord.find(inboxQ(req)).sort('-createdAt').limit(200).lean();
  res.json(rows.map(inboxOut));
}));
app.post('/api/inbox/read-all', requireUser, asyncH(async (req, res) => {
  const r = await DbRecord.updateMany(inboxQ(req, { 'data.readAt': { $exists: false } }), { $set: { 'data.readAt': new Date() } });
  res.json({ read: r.modifiedCount });
}));
app.post('/api/inbox/:id/read', requireUser, asyncH(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found' });
  await DbRecord.updateOne(inboxQ(req, { _id: req.params.id, 'data.readAt': { $exists: false } }), { $set: { 'data.readAt': new Date() } });
  res.json({ ok: true });
}));
app.delete('/api/inbox/:id', requireUser, asyncH(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found' });
  const r = await DbRecord.deleteOne(inboxQ(req, { _id: req.params.id }));
  if (!r.deletedCount) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
}));
// MCEngine's contact route calls this (localhost, shared key) so the owner sees it live
app.post('/internal/contact', (req, res) => {
  const key = process.env.INTERNAL_NOTIFY_KEY || '', got = String(req.get('X-Internal-Key') || '');
  if (!key || got.length !== key.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(key))) return res.status(403).end();
  push(String(req.body.userId || ''), 'contact', { name: String(req.body.name || '').slice(0, 100), preview: String(req.body.preview || '').slice(0, 140) });
  res.json({ ok: true });
});

// ── Reports and warnings (handled by staff at admin.our-stuff.ca) ─────────────
const REPORT_REASONS = ['spam', 'harassment', 'hate', 'sexual', 'violence', 'impersonation', 'copyright', 'other'];
const { KINDS } = require('../lib/pages');
const Comment = require('../models/Comment');
const { ChatRoom, RoomMessage } = require('../models/ChatRoom');
const { RadioStation, RadioSub } = require('../models/Radio');
const { Stream, StreamNote } = require('../models/Stream');
const reportLimit = rateLimit({ windowMs: 60 * 60_000, max: 20, keyFn: req => 'rp:' + req.user._id, message: 'You’ve sent a lot of reports — please try again later.' });
app.post('/api/reports', requireUser, reportLimit, asyncH(async (req, res) => {
  const type = req.body.type, reason = String(req.body.reason || ''), note = String(req.body.note || '').trim().slice(0, 1000);
  if (!REPORT_REASONS.includes(reason)) return res.status(400).json({ error: 'Pick a reason' });
  let target = null, snapshot = '', messageId = null, pageId = null, commentId = null, roomId = null, roomMessageId = null, stationId = null, streamId = null, streamNoteId = null;
  if (type === 'page') {
    const pg = validId(req.body.pageId) ? await Page.findById(req.body.pageId) : null;
    if (pg) { target = await User.findById(pg.ownerId); pageId = pg._id; snapshot = `${KINDS[pg.kind].label}: ${pg.name} (our-stuff.ca${pageUrl(pg)})`; }
  } else if (type === 'comment') {
    const c = validId(req.body.commentId) ? await Comment.findById(req.body.commentId).lean() : null;
    if (c) { target = await User.findById(c.userId); commentId = c._id; pageId = c.postId; snapshot = c.text.slice(0, 2000); }
  } else if (type === 'room') {
    const r = validId(req.body.roomId) ? await ChatRoom.findById(req.body.roomId).lean() : null;
    if (r) { target = await User.findById(r.ownerId); roomId = r._id; snapshot = `Chatroom: ${r.name} (our-stuff.ca/chatrooms/${r.slug})${r.about ? ' — ' + r.about : ''}`; }
  } else if (type === 'station') {
    const s = validId(req.body.stationId) ? await RadioStation.findById(req.body.stationId, '-tracks').lean() : null;
    if (s) { target = await User.findById(s.ownerId); stationId = s._id; snapshot = `Radio station: ${s.name} (our-stuff.ca/radio/${s.slug})${s.about ? ' — ' + s.about : ''}`; }
  } else if (type === 'stream') {
    const s = validId(req.body.streamId) ? await Stream.findById(req.body.streamId).lean() : null;
    if (s) { target = await User.findById(s.ownerId); streamId = s._id; snapshot = `Stream: ${s.title} (our-stuff.ca/streams/${s._id})${s.about ? ' — ' + s.about : ''}`; }
  } else if (type === 'streamnote') {
    const n = validId(req.body.streamNoteId) ? await StreamNote.findById(req.body.streamNoteId).lean() : null;
    if (n) { target = await User.findById(n.userId); streamNoteId = n._id; streamId = n.streamId; snapshot = n.text.slice(0, 2000); }
  } else if (type === 'roommessage') {
    const m = validId(req.body.roomMessageId) ? await RoomMessage.findById(req.body.roomMessageId).lean() : null;
    if (m) { target = await User.findById(m.userId); roomMessageId = m._id; roomId = m.roomId; snapshot = m.body.slice(0, 2000); }
  } else if (type === 'profile') {
    target = await byUsername(req.body.username);
    if (target) snapshot = `${target.name || ''} (@${target.username}) — profile`;
  } else if (type === 'message') {
    const m = validId(req.body.messageId) ? await Message.findById(req.body.messageId).lean() : null;
    if (m && String(m.to) === String(req.user._id)) { // only the person it was sent to can report a message
      target = await User.findById(m.from); messageId = m._id; snapshot = m.body.slice(0, 2000);
    }
  } else return res.status(400).json({ error: 'Unknown report type' });
  if (!target) return res.status(404).json({ error: 'That couldn’t be found' });
  if (String(target._id) === String(req.user._id)) return res.status(400).json({ error: 'You can’t report yourself' });
  // one open report per person per thing — reporting again just updates it
  await Flag.findOneAndUpdate({ reporter: req.user._id, type, targetUser: target._id, messageId, pageId, commentId, roomId, roomMessageId, stationId, streamId, streamNoteId, status: 'open' },
    { $set: { reason, note, snapshot }, $setOnInsert: { reporter: req.user._id, type, targetUser: target._id, messageId, pageId, commentId, roomId, roomMessageId, stationId, streamId, streamNoteId } }, { upsert: true });
  res.json({ ok: true });
}));
app.get('/api/warnings', requireUser, asyncH(async (req, res) => {
  const rows = await Warning.find({ userId: req.user._id, acknowledgedAt: null }).sort('createdAt').lean();
  res.json(rows.map(w => ({ id: String(w._id), message: w.message, at: w.createdAt })));
}));
app.post('/api/warnings/:id/ack', requireUser, asyncH(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: 'Not found' });
  await Warning.updateOne({ _id: req.params.id, userId: req.user._id }, { acknowledgedAt: new Date() });
  res.json({ ok: true });
}));

// ── Appeals: ask staff to reconsider a ban, a warning or a network block ───────
// Bans and blocks are appealed with the signed link from the block page (no sign-in needed);
// warnings by the signed-in person. One open appeal at a time, at most 3 per decision.
const MAX_APPEALS = 3;
const appealLimit = rateLimit({ windowMs: 60 * 60_000, max: 6, keyFn: req => 'ap:' + req.ip, message: 'Too many appeals from your network — please try again later.' });
// What is being appealed -> { kind, user, warning, ipKey, context, active } or { error }
async function appealSubject(req, src) {
  if (src.w) {
    if (!req.user) return { error: 'login' };
    const w = validId(src.w) ? await Warning.findOne({ _id: src.w, userId: req.user._id }).lean() : null;
    if (!w) return { error: 'missing' };
    return { kind: 'warning', user: req.user, warning: w, active: !w.rescindedAt, context: { text: w.message, by: w.by, at: w.createdAt } };
  }
  const p = mod.readAppealToken(src.t);
  if (!p) return { error: 'expired' };
  if (p.u) {
    const u = validId(p.u) ? await User.findById(p.u) : null;
    if (!u) return { error: 'missing' };
    return { kind: 'ban', user: u, active: mod.isBanned(u), since: u.bannedAt, context: { reason: u.banReason, until: u.bannedUntil, by: u.bannedBy, at: u.bannedAt } };
  }
  if (p.ip) {
    const b = await IpBan.findOne({ key: p.ip }).lean();
    return { kind: 'ip', ipKey: p.ip, active: !!(b && (!b.until || +b.until > Date.now())), since: b && b.createdAt, context: b ? { reason: b.reason, until: b.until, by: b.by, at: b.createdAt } : {} };
  }
  return { error: 'expired' };
}
function appealsAbout(s) {
  const q = s.kind === 'warning' ? { kind: 'warning', warningId: s.warning._id } : s.kind === 'ban' ? { kind: 'ban', userId: s.user._id } : { kind: 'ip', ipKey: s.ipKey };
  if (s.since && s.kind !== 'warning') q.createdAt = { $gte: s.since };
  return Appeal.find(q).sort('createdAt').lean();
}
const appealOut = a => ({ id: String(a._id), status: a.status, message: a.message, response: a.response || '', at: a.createdAt, decidedAt: a.decidedAt || null });

app.get('/appeal', asyncH(async (req, res) => {
  const src = { t: req.query.t, w: req.query.w };
  const s = await appealSubject(req, src);
  if (s.error === 'login') return res.redirect('/login?return=' + encodeURIComponent(req.originalUrl));
  let state;
  if (s.error) state = { error: s.error };
  else {
    const list = await appealsAbout(s);
    state = {
      kind: s.kind, active: s.active, token: src.t || null, warningId: src.w || null,
      context: { reason: s.context.reason || '', text: s.context.text || '', at: s.context.at || null, until: s.context.until ? (+s.context.until >= +mod.FOREVER ? 'permanent' : s.context.until) : null },
      appeals: list.map(appealOut),
      canAppeal: s.active && !list.some(a => a.status === 'open') && list.length < MAX_APPEALS,
      limitReached: list.length >= MAX_APPEALS,
    };
  }
  send(res, views.appeal({ viewer: req.user && !mod.isBanned(req.user) ? viewerOf(req) : null, state }));
}));

app.post('/api/appeals', appealLimit, asyncH(async (req, res) => {
  const src = { t: req.body.t, w: req.body.warningId };
  const s = await appealSubject(req, src);
  if (s.error) return res.status(s.error === 'login' ? 401 : 400).json({ error: s.error === 'expired' ? 'This appeal link has expired — open the site again to get a new one.' : 'That couldn’t be found.' });
  if (!s.active) return res.status(400).json({ error: 'This decision has already been lifted.' });
  const list = await appealsAbout(s);
  if (list.some(a => a.status === 'open')) return res.status(400).json({ error: 'You already have an appeal waiting — our moderators will get to it.' });
  if (list.length >= MAX_APPEALS) return res.status(400).json({ error: 'You’ve reached the limit of ' + MAX_APPEALS + ' appeals for this decision.' });
  const message = String(req.body.message || '').trim().slice(0, 2000);
  if (message.length < 20) return res.status(400).json({ error: 'Please explain a little more (at least 20 characters).' });
  const email = String(req.body.email || '').trim().slice(0, 200);
  if (s.kind === 'ip' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Please give an email address so we can reach you.' });
  const a = await Appeal.create({
    kind: s.kind, userId: s.user && s.user._id, warningId: s.warning && s.warning._id, ipKey: s.ipKey,
    email: email || (s.user && s.user.email) || '', username: String(req.body.username || '').trim().slice(0, 40),
    message, context: s.context, fromIp: mod.networkKey(req.ip) || '',
  });
  res.json({ ok: true, appeal: appealOut(a) });
}));

// Decided appeals the person hasn't seen yet (shown once on their next visit)
app.get('/api/appeals/updates', requireUser, asyncH(async (req, res) => {
  // (a declined suspension appeal was already shown on the suspension page itself)
  const rows = await Appeal.find({ userId: req.user._id, status: { $ne: 'open' }, seenAt: null, $or: [{ kind: 'warning' }, { status: 'overturned' }] }).sort('decidedAt').lean();
  res.json(rows.map(a => ({ ...appealOut(a), kind: a.kind, context: { reason: a.context && a.context.reason, text: a.context && a.context.text } })));
}));
app.post('/api/appeals/:id/seen', requireUser, asyncH(async (req, res) => {
  if (validId(req.params.id)) await Appeal.updateOne({ _id: req.params.id, userId: req.user._id }, { seenAt: new Date() });
  res.json({ ok: true });
}));

// Staff sign in to admin.our-stuff.ca through here: Google sign-in on this site, then a
// one-time token carries them over (no separate OAuth client for the admin host)
app.get('/admin-login', (req, res) => {
  if (!req.user) return res.redirect('/login?return=/admin-login');
  if (!mod.isStaff(req.user)) return send(res, views.notFound({ viewer: viewerOf(req), message: 'This account doesn’t have access to the admin site.' }), 403);
  res.redirect(admin.ADMIN_URL + '/auth/handoff?t=' + admin.issueToken(req.user._id));
});

let joinRoom = null, joinStream = null; // (rooms.js and streams.js, mounted below)
app.get('/api/stream', requireUser, (req, res) => {
  const id = String(req.user._id);
  const set = streams.get(id) || new Set();
  if (set.size >= 12) return res.status(429).end(); // runaway tabs
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write('retry: 3000\n\n');
  const wasOnline = set.size > 0;
  set.add(res); streams.set(id, set);
  if (!wasOnline) presence(req.user._id, true);
  if (req.query.room && joinRoom) joinRoom(req, res).catch(e => console.error('[rooms] join', e.message));
  if (req.query.room && joinStream) joinStream(req, res).catch(e => console.error('[streams] join', e.message));
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => {
    clearInterval(ping); set.delete(res);
    if (!set.size) { streams.delete(id); presence(req.user._id, false); }
  });
});

// ── Pages ─────────────────────────────────────────────────────────────────────
const viewerOf = req => (req.user ? { ...publicUser(req.user), hasUsername: !!req.user.username } : null);
const send = (res, html, status = 200) => { res.status(status).set('Content-Type', 'text/html; charset=utf-8').set('Cache-Control', 'no-store').send(html); };

app.get('/', (req, res) => {
  if (req.user && !req.user.username) return res.redirect('/welcome');
  send(res, views.home({ viewer: viewerOf(req), mce: MCE_URL, signinFailed: req.query.signin === 'failed' }));
});
// the founder's mission statement and story
app.get('/our-story', asyncH(async (req, res) => {
  const a = await User.findOne({ username: 'adom' }, 'username name picture').lean();
  send(res, views.story({ viewer: viewerOf(req), author: a ? { username: a.username, name: 'Adom Patchett', picture: a.picture || '' } : null }));
}));
app.get(['/about', '/story', '/mission'], (req, res) => res.redirect(301, '/our-story'));
// what used to be the front page: the welcome, the AI profile builder, friends and Discover
app.get('/get-started', (req, res) => {
  if (req.user && !req.user.username) return res.redirect('/welcome');
  send(res, views.getStarted({ viewer: viewerOf(req), mce: MCE_URL, signinFailed: req.query.signin === 'failed' }));
});
app.get('/search', (req, res) => /^\s*#/.test(String(req.query.q || '')) ? res.redirect('/hashtags?q=' + encodeURIComponent(String(req.query.q).trim().slice(0, 60))) : send(res, views.search({ viewer: viewerOf(req), q: String(req.query.q || '').slice(0, 60), mce: MCE_URL })));
app.get('/welcome', (req, res) => {
  if (!req.user) return res.redirect('/login?return=/welcome');
  if (req.user.username) return res.redirect('/');
  send(res, views.welcome({ viewer: viewerOf(req), suggestion: String(req.user.email || '').split('@')[0].toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20) }));
});
app.get('/rules', (req, res) => send(res, views.rules({ viewer: viewerOf(req) })));
// Like / unlike a profile or a page / business — { kind: 'profile' | 'page', id, on } -> { liked, likes }
const likeLimit = rateLimit({ windowMs: 60 * 60_000, max: 300, keyFn: req => 'like:' + req.user._id, message: 'Slow down a little — please try again later.' });
app.post('/api/likes', requireUser, likeLimit, asyncH(async (req, res) => {
  const kind = ['profile', 'page', 'comment'].includes(req.body.kind) ? req.body.kind : null, id = String(req.body.id || '');
  if (!kind || !validId(id)) return res.status(400).json({ error: 'Bad request' });
  const me = String(req.user._id);
  if (kind === 'profile') {
    const u = await User.findById(id, '_id bannedUntil');
    if (!u || mod.isBanned(u)) return res.status(404).json({ error: 'Profile not found' });
    if (String(u._id) === me) return res.status(400).json({ error: 'You can’t like your own profile' });
  } else if (kind === 'comment') {
    const c = await Comment.findById(id, 'userId postId'), p = c && await Page.findById(c.postId, 'hidden');
    if (!p || p.hidden) return res.status(404).json({ error: 'That comment was removed' });
    if (String(c.userId) === me) return res.status(400).json({ error: 'You can’t like your own comment' });
  } else {
    const p = await Page.findById(id, 'ownerId hidden unpaid');
    if (!p || p.hidden || p.unpaid) return res.status(404).json({ error: 'Page not found' });
    if (String(p.ownerId) === me) return res.status(400).json({ error: 'You can’t like your own page' });
  }
  res.json(await likes.setLike(req.user, kind, id, req.body.on !== false));
}));
// Follow / unfollow a profile — { id, on } -> { following, followers }. (Pages: /api/pages/:id/follow.)
const followLimit = rateLimit({ windowMs: 60 * 60_000, max: 300, keyFn: req => 'follow:' + req.user._id, message: 'Slow down a little — please try again later.' });
app.post('/api/follows', requireUser, followLimit, asyncH(async (req, res) => {
  const id = String(req.body.id || '');
  if (!validId(id)) return res.status(400).json({ error: 'Bad request' });
  const u = await User.findById(id, '_id bannedUntil username');
  if (!u || !u.username || mod.isBanned(u)) return res.status(404).json({ error: 'Profile not found' });
  if (String(u._id) === String(req.user._id)) return res.status(400).json({ error: 'You can’t follow yourself' });
  res.json(await follows.setProfileFollow(req.user, u._id, req.body.on !== false));
}));
// "Build my profile with AI" goes to magiccatengine.com, which has its own sign-in: this short-lived
// pass tells it which member clicked, so the profile is built in their account (lib/handoff.js)
app.post('/api/ai-handoff', requireUser, (req, res) => res.json({ token: handoff.sign(req.user._id) }));
// Everything the signed-in member follows: profiles, pages and businesses
app.get('/api/following', requireUser, asyncH(async (req, res) => res.json({ items: await follows.followingOf(req.user, profileSet) })));
app.get('/following', pageLogin, (req, res) => send(res, views.following({ viewer: viewerOf(req) })));
// Analytics for the member's own profile, pages and businesses (lib/analytics.js)
app.get('/analytics', pageLogin, (req, res) => send(res, views.analytics({ viewer: viewerOf(req) })));
app.get('/api/analytics', requireUser, asyncH(async (req, res) => {
  const days = [7, 30, 90, 365].includes(+req.query.days) ? +req.query.days : 30;
  const u = req.user, pages = await Page.find({ ownerId: u._id }).sort('-createdAt').lean();
  const items = [{ id: 'profile', target: u._id, kind: 'profile', name: u.name || u.username, url: '/' + u.username, views: u.profileViews || 0, likes: u.profileLikes || 0, followers: u.profileFollowers || 0 }]
    .concat(pages.map(p => ({ id: String(p._id), target: p._id, kind: p.kind, name: p.name, url: pageUrl(p), views: p.views || 0, likes: p.likes || 0, followers: p.followers || 0,
      note: p.hidden ? 'hidden by moderators' : p.unpaid ? 'not published' : '' })));
  const pick = String(req.query.item || 'all'), chosen = pick === 'all' ? items : items.filter(i => i.id === pick);
  if (!chosen.length) return res.status(404).json({ error: 'Not found' });
  const s = await analytics.summary(chosen.map(i => i.target), days);
  const all = pick === 'all' ? s : await analytics.summary(items.map(i => i.target), days); // the per-item table always shows everything
  const messagesAllTime = await DbRecord.countDocuments({ userId: u._id, collection: 'contactMessages' });
  res.json({
    days, item: pick, messagesAllTime,
    items: items.map(i => ({ id: i.id, kind: i.kind, name: i.name, url: i.url, note: i.note || '', views: i.views, likes: i.likes, followers: i.followers, range: all.perTarget[String(i.target)] || null })),
    series: s.series, totals: s.totals, prev: s.prev, ref: s.ref, device: s.device, site: s.site, hour: s.hour, since: s.since, today: s.today, tz: analytics.TZ,
    allTime: chosen.reduce((a, i) => ({ views: a.views + i.views, likes: a.likes + i.likes, followers: a.followers + i.followers }), { views: 0, likes: 0, followers: 0 }),
  });
}));
// our-stuff.ca/pages/<name> and /business/<name> (before the /:username catch-all)
require('./pages')(app, { views, push, requireUser, asyncH, send, viewerOf, validId, rateLimit, MCE_URL, mod });
require('./flash')(app, { requireUser, MCE_URL }); // the Flash2 studio, /flash
// our-stuff.ca/plan
require('./plans')(app, { views, pageLogin, requireUser, asyncH, send, viewerOf, rateLimit });
// our-stuff.ca/chatrooms
joinRoom = require('./rooms')(app, { views, requireUser, pageLogin, asyncH, send, viewerOf, publicUser, validId, rateLimit, mod });
// our-stuff.ca/streams
joinStream = require('./streams')(app, { views, push, requireUser, pageLogin, asyncH, send, viewerOf, publicUser, validId, rateLimit, mod });
// our-stuff.ca/radio
require('./radio')(app, { views, push, requireUser, pageLogin, asyncH, send, viewerOf, publicUser, validId, rateLimit, mod });
app.get('/friends', pageLogin, (req, res) => send(res, views.friends({ viewer: viewerOf(req), mce: MCE_URL })));
app.get('/inbox', pageLogin, (req, res) => send(res, views.inbox({ viewer: viewerOf(req), mce: MCE_URL })));
app.get('/messages', pageLogin, (req, res) => send(res, views.messages({ viewer: viewerOf(req), with: null })));
app.get('/messages/:username', pageLogin, (req, res) => send(res, views.messages({ viewer: viewerOf(req), with: String(req.params.username).toLowerCase() })));

app.get('/:username', asyncH(async (req, res, next) => {
  const u = await byUsername(req.params.username);
  if (!u) return next();
  if (mod.isBanned(u) && !mod.isStaff(req.user)) return send(res, views.notFound({ viewer: viewerOf(req), message: 'This account is suspended.' }), 404);
  const counted = await countView(req, u).catch(() => false);
  const [d] = await decorate(req.user, [u]);
  d.views = (u.profileViews || 0) + (counted ? 1 : 0);
  d.likes = u.profileLikes || 0;
  d.liked = await likes.isLiked(req.user, 'profile', u._id);
  d.followers = u.profileFollowers || 0;
  d.following = await follows.isFollowingProfile(req.user, u._id);
  if (d.relation === 'self') d.customPicture = isCustom(u);
  send(res, views.profile({ viewer: viewerOf(req), user: d, mce: MCE_URL }));
}));

app.use((req, res) => send(res, views.notFound({ viewer: viewerOf(req) }), 404));
app.use((err, req, res, next) => {
  console.error('[ourstuff]', err);
  if (req.path.startsWith('/api/')) return res.status(500).json({ error: 'Something went wrong' });
  send(res, views.notFound({ viewer: null, message: 'Something went wrong. Please try again.' }), 500);
});

(async () => {
  await connectMongo();
  await Promise.all([Friendship.init(), Message.init(), ChatRoom.init(), RoomMessage.init(), RadioStation.init(), RadioSub.init(), Stream.init(), StreamNote.init()]);
  app.listen(PORT, () => console.log(`our-stuff.ca listening on ${BASE_URL} (port ${PORT})`));
})().catch(e => { console.error(e); process.exit(1); });

module.exports = { app, mongoose };
