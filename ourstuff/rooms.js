// our-stuff.ca/chatrooms: the library of rooms, and the rooms. Mounted by server.js before the
// /:username catch-all. Anyone can look through the library; reading and talking needs an account.
const User = require('../models/User');
const { ChatRoom, RoomMessage } = require('../models/ChatRoom');
const { Flag } = require('../models/Moderation');
const Rooms = require('../lib/rooms');
const V = require('./roomViews');

const PAGE = 50, SHELF = 24;

module.exports = function mountRooms(app, d) {
  const { views, requireUser, pageLogin, asyncH, send, viewerOf, publicUser, validId, rateLimit, mod } = d;
  const same = (a, b) => String(a) === String(b);
  const owns = (user, r) => !!user && same(user._id, r.ownerId);
  const people = async ids => new Map((await User.find({ _id: { $in: ids } }, 'username name picture').lean()).map(u => [String(u._id), publicUser(u)]));
  const fail = (res, e) => { if (!e || !e.status) throw e; res.status(e.status).json({ error: e.message, url: e.url }); };

  // why this person (null: someone signed out) can't be in this room, or '' if they can
  async function refusal(user, r) {
    if (mod.isStaff(user)) return '';
    if (r.hidden) return 'This chatroom was closed by our moderators.' + (owns(user, r) && r.hiddenReason ? ' Reason: ' + r.hiddenReason : '');
    if (user && (r.blocked || []).some(id => same(id, user._id))) return 'The person who runs this chatroom removed you from it.';
    if (!owns(user, r) && mod.isBanned(await User.findById(r.ownerId, 'bannedUntil').lean())) return 'This chatroom isn’t available right now.';
    return '';
  }
  // the room in the address, for someone allowed in; otherwise answers and returns null
  async function load(req, res) {
    const r = validId(req.params.id) ? await ChatRoom.findById(req.params.id) : null;
    if (!r) { res.status(404).json({ error: 'That chatroom no longer exists', code: 'GONE' }); return null; }
    const no = await refusal(req.user, r);
    if (no) { res.status(403).json({ error: no, code: 'OUT' }); return null; }
    return r;
  }
  async function loadMine(req, res) {
    const r = await load(req, res); if (!r) return null;
    if (!owns(req.user, r)) { res.status(403).json({ error: 'Only the person who runs this chatroom can do that' }); return null; }
    return r;
  }
  const msgOut = (m, by) => ({ id: String(m._id), body: m.body, at: m.createdAt, by });

  // ── The library ──
  app.get('/chat', (req, res) => res.redirect('/chatrooms'));
  app.get('/chatrooms', (req, res) => send(res, V.library({ viewer: viewerOf(req), topics: Rooms.TOPICS })));
  app.get('/api/rooms', rateLimit({ windowMs: 60_000, max: 120 }), asyncH(async (req, res) => {
    const staff = mod.isStaff(req.user), where = {}, q = String(req.query.q || '').trim().slice(0, 60), topic = String(req.query.topic || '');
    if (!staff) Object.assign(where, { hidden: { $ne: true }, ownerId: { $nin: await Rooms.bannedIds() } });
    if (req.user && !staff) where.blocked = { $ne: req.user._id };
    if (Rooms.TOPICS.includes(topic)) where.topic = topic;
    if (q) { const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); where.$or = [{ name: re }, { about: re }]; }
    if (req.query.mine) { // rooms you run or have talked in
      if (!req.user) return res.json({ rooms: [], more: false });
      where.$and = [{ $or: [{ ownerId: req.user._id }, { _id: { $in: await RoomMessage.distinct('roomId', { userId: req.user._id }) } }] }];
    }
    // the busiest right now first, then the ones talked in most recently
    const all = (await ChatRoom.find(where, '-blocked').sort({ lastAt: -1 }).limit(500).lean()).map(r => ({ r, here: Rooms.here(r._id) })).sort((a, b) => b.here - a.here || b.r.lastAt - a.r.lastAt);
    const n = Math.max(SHELF, Math.min(500, parseInt(req.query.n, 10) || SHELF)), rows = all.slice(0, n), who = await people(rows.map(x => x.r.ownerId));
    res.json({ more: all.length > n, rooms: rows.map(({ r, here }) => ({ id: String(r._id), url: Rooms.urlOf(r), name: r.name, about: r.about, topic: r.topic, here, messages: r.messages, lastAt: r.messages ? r.lastAt : null, owner: who.get(String(r.ownerId)) || null, mine: owns(req.user, r), hidden: !!r.hidden })) });
  }));

  // ── Making one ──
  app.get('/chatrooms/new', pageLogin, (req, res) => send(res, V.editor({ viewer: viewerOf(req), topics: Rooms.TOPICS })));
  const makeLimit = rateLimit({ windowMs: 60 * 60_000, max: 40, keyFn: req => 'rm:' + req.user._id, message: 'Too many tries. Wait a little and try again.' });
  app.post('/api/rooms', requireUser, makeLimit, asyncH(async (req, res) => {
    try { const r = await Rooms.create(req.user, req.body); res.json({ id: String(r._id), url: Rooms.urlOf(r) }); } catch (e) { fail(res, e); }
  }));

  // ── A room ──
  app.get('/chatrooms/:slug', asyncH(async (req, res, next) => {
    const r = await ChatRoom.findOne({ slug: String(req.params.slug).toLowerCase() }).lean(); if (!r) return next();
    if (req.user && !req.user.username) return res.redirect('/welcome');
    const viewer = viewerOf(req), no = await refusal(req.user, r);
    if (no) return send(res, views.notFound({ viewer, message: no }), 403);
    const owner = (await people([r.ownerId])).get(String(r.ownerId)) || null;
    const room = { id: String(r._id), url: Rooms.urlOf(r), name: r.name, about: r.about, topic: r.topic, owner, mine: owns(req.user, r), staff: mod.isStaff(req.user), hidden: !!r.hidden };
    if (!req.user) return send(res, V.door({ viewer, room, here: Rooms.here(r._id) })); // what it's about, and how to get in
    send(res, V.room({ viewer, room, topics: Rooms.TOPICS }));
  }));
  // newest 50, or the 50 before ?before=<message id>
  app.get('/api/rooms/:id/messages', requireUser, asyncH(async (req, res) => {
    const r = await load(req, res); if (!r) return;
    const where = { roomId: r._id, userId: { $nin: await Rooms.bannedIds() } };
    if (validId(req.query.before)) where._id = { $lt: req.query.before };
    const rows = await RoomMessage.find(where).sort({ _id: -1 }).limit(PAGE + 1).lean(), list = rows.slice(0, PAGE).reverse(), who = await people(list.map(m => m.userId));
    res.json({ messages: list.filter(m => who.has(String(m.userId))).map(m => msgOut(m, who.get(String(m.userId)))), more: rows.length > PAGE, before: list.length ? String(list[0]._id) : null, ...Rooms.peopleOut(r._id) });
  }));
  const sayLimit = rateLimit({ windowMs: 60_000, max: 25, keyFn: req => 'rs:' + req.user._id, message: 'You’re sending messages too fast. Slow down a little.' });
  app.post('/api/rooms/:id/messages', requireUser, sayLimit, asyncH(async (req, res) => {
    const r = await load(req, res); if (!r) return;
    if (r.hidden) return res.status(403).json({ error: 'This chatroom is hidden. Bring it back first.' });
    try {
      const m = msgOut(await Rooms.say(r, req.user._id, Rooms.cleanBody(req.body.body)), publicUser(req.user));
      Rooms.broadcast(r._id, { type: 'message', message: m }); res.json(m);
    } catch (e) { fail(res, e); }
  }));
  // its writer, whoever runs the room, or a moderator
  app.delete('/api/rooms/:id/messages/:mid', requireUser, asyncH(async (req, res) => {
    const r = await load(req, res); if (!r) return;
    const m = validId(req.params.mid) ? await RoomMessage.findOne({ _id: req.params.mid, roomId: r._id }) : null;
    if (!m) return res.status(404).json({ error: 'That message was already deleted' });
    const mine = same(m.userId, req.user._id), host = owns(req.user, r), staff = mod.can(req.user, 'moderate');
    if (!mine && !host && !staff) return res.status(403).json({ error: 'You can only delete your own messages' });
    await Rooms.unsay(m);
    if (staff && !mine && !host) mod.audit(req.user, 'delete-room-message', Rooms.urlOf(r), m.body);
    res.json({ ok: true });
  }));

  // ── Running a room ──
  app.put('/api/rooms/:id', requireUser, asyncH(async (req, res) => {
    const r = await loadMine(req, res); if (!r) return;
    try { const v = Rooms.cleanRoom(req.body); await ChatRoom.updateOne({ _id: r._id }, { $set: v }); Rooms.broadcast(r._id, { type: 'changed', ...v }); res.json(v); } catch (e) { fail(res, e); }
  }));
  app.delete('/api/rooms/:id', requireUser, asyncH(async (req, res) => {
    const r = await loadMine(req, res); if (!r) return;
    await Rooms.remove(r); res.json({ ok: true });
  }));
  app.get('/api/rooms/:id/blocked', requireUser, asyncH(async (req, res) => {
    const r = await loadMine(req, res); if (!r) return;
    res.json({ people: [...(await people(r.blocked)).values()] });
  }));
  app.post('/api/rooms/:id/block', requireUser, asyncH(async (req, res) => {
    const r = await loadMine(req, res); if (!r) return;
    const on = req.body.on !== false, u = validId(req.body.userId) ? await User.findById(req.body.userId) : null;
    if (!u) return res.status(404).json({ error: 'That person couldn’t be found' });
    if (owns(u, r)) return res.status(400).json({ error: 'You can’t remove yourself' });
    if (on && mod.isStaff(u)) return res.status(403).json({ error: 'Site moderators can’t be removed from chatrooms' });
    await ChatRoom.updateOne({ _id: r._id }, on ? { $addToSet: { blocked: u._id } } : { $pull: { blocked: u._id } }, { timestamps: false });
    if (on) Rooms.turnOut(r._id, u._id, 'The person who runs this chatroom removed you from it.');
    res.json({ ok: true });
  }));
  app.post('/api/rooms/:id/hide', requireUser, asyncH(async (req, res) => {
    if (!mod.can(req.user, 'moderate')) return res.status(403).json({ error: 'Moderators only' });
    const r = await load(req, res); if (!r) return;
    const hidden = req.body.hidden !== false, reason = String(req.body.reason || '').trim().slice(0, 300);
    await Rooms.setHidden(r, hidden, reason, req.user.email);
    if (hidden) await Flag.updateMany({ type: 'room', roomId: r._id, status: 'open' }, { status: 'actioned', resolution: 'Chatroom hidden', resolvedBy: req.user.email, resolvedAt: new Date() });
    mod.audit(req.user, hidden ? 'room-hide' : 'room-unhide', Rooms.urlOf(r), reason);
    res.json({ ok: true });
  }));

  // The page's live connection asks to be in a room too: /api/stream?room=<id>
  return async function joinStream(req, res) {
    let gone = false; req.on('close', () => { gone = true; });
    const r = validId(req.query.room) ? await ChatRoom.findById(req.query.room).lean() : null;
    if (!r || await refusal(req.user, r) || gone) return;
    Rooms.enter(r._id, res, publicUser(req.user));
    req.on('close', () => Rooms.leave(r._id, res));
  };
};
