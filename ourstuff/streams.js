// our-stuff.ca/streams: live video and recordings, each with a chat beside it and comments under it, and the studio
// where a member broadcasts. Mounted by server.js before the /:username catch-all. Anyone can watch and read; talking
// and going live need an account.
const fs = require('fs');
const path = require('path');
const express = require('express');
const User = require('../models/User');
const { Stream, StreamNote } = require('../models/Stream');
const { Flag } = require('../models/Moderation');
const Friendship = require('../models/Friendship');
const ProfileFollow = require('../models/ProfileFollow');
const { networkKey } = require('../lib/aiNetworks');
const { imageType } = require('../lib/avatar');
const Rooms = require('../lib/rooms');
const Streams = require('../lib/streams');
const V = require('./streamViews');

const SHELF = 24, TALK = 60, PAGE = 20;

module.exports = function mountStreams(app, d) {
  const { views, push, requireUser, pageLogin, asyncH, send, viewerOf, publicUser, validId, rateLimit, mod } = d;
  Streams.run();
  const same = (a, b) => String(a) === String(b), owns = (user, s) => !!user && same(user._id, s.ownerId);
  const fail = (res, e) => { if (!e || !e.status) throw e; res.status(e.status).json({ error: e.message, elsewhere: !!e.elsewhere, final: !!e.final }); };
  const people = async ids => new Map((await User.find({ _id: { $in: ids } }, 'username name picture').lean()).map(u => [String(u._id), publicUser(u)]));
  const place = req => networkKey(req.ip) || req.ip;

  // why this person can't have this stream, or '' if they can
  async function refusal(user, s) {
    if (mod.isStaff(user)) return '';
    if (s.hidden) return 'This stream was closed by our moderators.' + (owns(user, s) && s.hiddenReason ? ' Reason: ' + s.hiddenReason : '');
    if (!owns(user, s) && mod.isBanned(await User.findById(s.ownerId, 'bannedUntil').lean())) return 'This stream isn’t available right now.';
    return '';
  }
  async function load(req, res) {
    const s = validId(req.params.id) ? await Stream.findById(req.params.id).lean() : null;
    if (!s) { res.status(404).json({ error: 'That stream no longer exists', code: 'GONE' }); return null; }
    const no = await refusal(req.user, s); if (no) { res.status(403).json({ error: no, code: 'OUT' }); return null; }
    return s;
  }
  async function loadMine(req, res) {
    const s = await load(req, res); if (!s) return null;
    if (!owns(req.user, s)) { res.status(403).json({ error: 'Only the person who runs this stream can do that' }); return null; }
    return s;
  }
  const brief = s => ({ id: String(s._id), url: Streams.urlOf(s), title: s.title, about: s.about, category: s.category, status: s.status, recorded: !!s.recorded, ms: s.ms || 0, startedAt: s.startedAt || null, views: s.views || 0, watching: Streams.watching(s._id), comments: s.comments || 0, thumb: s.thumbAt ? `/streams/${s._id}/thumb.jpg?v=${s.thumbAt}` : '', chatOn: s.chatOn !== false, commentsOn: s.commentsOn !== false, hidden: !!s.hidden });

  // ── The library: live now, then recordings ──
  app.get(['/stream', '/live', '/video', '/videos', '/watch'], (req, res) => res.redirect('/streams'));
  app.get('/streams', (req, res) => send(res, V.library({ viewer: viewerOf(req), categories: Streams.CATEGORIES })));
  app.get('/api/streams', rateLimit({ windowMs: 60_000, max: 120 }), asyncH(async (req, res) => {
    const staff = mod.isStaff(req.user), q = String(req.query.q || '').trim().slice(0, 60), category = String(req.query.category || ''), and = [];
    if (!staff) and.push({ hidden: { $ne: true }, ownerId: { $nin: await Rooms.bannedIds() } });
    if (Streams.CATEGORIES.includes(category)) and.push({ category });
    if (q) { const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); and.push({ $or: [{ title: re }, { about: re }, { ownerId: { $in: (await User.find({ $or: [{ username: re }, { name: re }] }, '_id').limit(50).lean()).map(u => u._id) } }] }); }
    if (req.query.mine) { if (!req.user) return res.json({ live: [], past: [], more: false }); and.push({ ownerId: req.user._id }); } else and.push({ $or: [{ status: 'live' }, { status: 'ended', recorded: true }] });
    const n = Math.max(SHELF, Math.min(480, parseInt(req.query.n, 10) || SHELF));
    const [live, rest] = await Promise.all([Stream.find({ $and: [...and, { status: 'live' }] }).limit(50).lean(), Stream.find({ $and: [...and, { status: { $ne: 'live' } }] }).sort({ createdAt: -1 }).limit(n + 1).lean()]);
    const who = await people([...live, ...rest].map(s => s.ownerId)), out = s => ({ ...brief(s), owner: who.get(String(s.ownerId)) || null, mine: owns(req.user, s) });
    res.json({ live: live.map(out).sort((a, b) => b.watching - a.watching), past: rest.slice(0, n).map(out), more: rest.length > n });
  }));

  // ── Setting one up ──
  app.get('/streams/new', pageLogin, asyncH(async (req, res) => send(res, V.editor({ viewer: viewerOf(req), categories: Streams.CATEGORIES, used: await Streams.usedBy(req.user._id), max: Streams.MAX_STORAGE }))));
  app.post('/api/streams', requireUser, rateLimit({ windowMs: 60 * 60_000, max: 30, keyFn: req => 'sn:' + req.user._id, message: 'Too many tries. Wait a little and try again.' }), asyncH(async (req, res) => {
    try { const s = await Streams.create(req.user, req.body); res.json({ id: String(s._id), url: Streams.urlOf(s) + '/studio' }); } catch (e) { fail(res, e); }
  }));
  const editLimit = rateLimit({ windowMs: 60_000, max: 60, keyFn: req => 'se:' + req.user._id });
  app.put('/api/streams/:id', requireUser, editLimit, asyncH(async (req, res) => {
    const s = await loadMine(req, res); if (!s) return;
    try { const v = Streams.cleanStream({ ...s, ...req.body }); await Stream.updateOne({ _id: s._id }, { $set: v }); Rooms.broadcast(s._id, { type: 'changed', ...v }); res.json(v); } catch (e) { fail(res, e); }
  }));
  app.delete('/api/streams/:id', requireUser, editLimit, asyncH(async (req, res) => { const s = await loadMine(req, res); if (!s) return; await Streams.remove(s); res.json({ ok: true }); }));

  // ── Watching ──
  app.get('/streams/:id', asyncH(async (req, res, next) => {
    const s = validId(req.params.id) ? await Stream.findById(req.params.id).lean() : null; if (!s) return next();
    if (req.user && !req.user.username) return res.redirect('/welcome');
    const viewer = viewerOf(req), no = await refusal(req.user, s); if (no) return send(res, views.notFound({ viewer, message: no }), 403);
    const owner = (await people([s.ownerId])).get(String(s.ownerId)) || null, following = !!(req.user && await ProfileFollow.exists({ targetId: s.ownerId, userId: req.user._id }));
    send(res, V.watch({ viewer, owner, following, stream: { ...brief(s), mine: owns(req.user, s), staff: mod.isStaff(req.user), blocked: !!req.user && (s.blocked || []).some(b => same(b, req.user._id)) } }));
  }));
  app.get('/streams/:id/studio', pageLogin, asyncH(async (req, res, next) => {
    const s = validId(req.params.id) ? await Stream.findById(req.params.id).lean() : null; if (!s) return next();
    if (!owns(req.user, s) || s.status === 'ended') return res.redirect(Streams.urlOf(s));
    const no = await refusal(req.user, s); if (no) return send(res, views.notFound({ viewer: viewerOf(req), message: no }), 403);
    send(res, V.studio({ viewer: viewerOf(req), owner: publicUser(req.user), stream: { ...brief(s), keep: s.keep, mine: true, staff: false, blocked: false } }));
  }));

  // the video. A quick check that it's still allowed, remembered for a few seconds (many pieces are asked for)
  const allowed = new Map();
  async function maySee(req, id) {
    const k = id + '|' + (req.user ? req.user._id : ''), old = allowed.get(k); if (old && old.until > Date.now()) return old.s;
    const s = validId(id) ? await Stream.findById(id).lean() : null, ok = s && !(await refusal(req.user, s)) ? s : null;
    if (allowed.size > 3000) allowed.clear(); allowed.set(k, { s: ok, until: Date.now() + 4000 }); return ok;
  }
  const videoLimit = rateLimit({ windowMs: 60_000, max: 2400, keyFn: req => 'sv:' + place(req) });
  app.get('/streams/:id/v/:file', videoLimit, asyncH(async (req, res) => {
    if (!/^(i?\d{1,6})\.(m4s|mp4)$/.test(req.params.file) || !(await maySee(req, req.params.id))) return res.status(404).type('text').send('Not found');
    res.sendFile(path.join(Streams.dirOf(req.params.id), req.params.file), { headers: { 'Content-Type': 'video/mp4', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=86400, immutable' }, cacheControl: false }, err => { if (err && !res.headersSent) res.status(404).end(); });
  }));
  app.get('/streams/:id/video.m3u8', videoLimit, asyncH(async (req, res) => {
    const s = await maySee(req, req.params.id), t = s && await Streams.playlist(s); if (!t) return res.status(404).set('Cache-Control', 'no-store').type('text').send('Nothing to play');
    res.set({ 'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'no-store' }).send(t);
  }));
  app.get('/api/streams/:id/video', videoLimit, asyncH(async (req, res) => {
    const s = await maySee(req, req.params.id), l = s && await Streams.list(s, /^\d+$/.test(req.query.after) ? +req.query.after : -1); if (!l) return res.status(404).json({ error: 'Nothing to play' }); res.json(l);
  }));
  app.get('/streams/:id/thumb.jpg', asyncH(async (req, res) => {
    if (!(await maySee(req, req.params.id))) return res.status(404).end();
    res.sendFile(path.join(Streams.dirOf(req.params.id), 'thumb'), { headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=600' }, cacheControl: false }, err => { if (err && !res.headersSent) res.status(404).end(); });
  }));

  // every few seconds from each open page: how it's going and, for people without the live connection, what was said
  const noteOut = (n, by) => ({ id: String(n._id), body: n.text, at: n.createdAt, ms: n.ms == null ? null : n.ms, by });
  async function notes(where, n) { const rows = await StreamNote.find({ ...where, userId: { $nin: await Rooms.bannedIds() } }).sort({ _id: -1 }).limit(n + 1).lean(), list = rows.slice(0, n), who = await people(list.map(m => m.userId)); return { list: list.filter(m => who.has(String(m.userId))).map(m => noteOut(m, who.get(String(m.userId)))), more: rows.length > n, before: list.length ? String(list[list.length - 1]._id) : null }; }
  app.post('/api/streams/:id/pulse', rateLimit({ windowMs: 60_000, max: 600, keyFn: req => 'sp:' + place(req) }), asyncH(async (req, res) => {
    const s = await load(req, res); if (!s) return; let full = '';
    const key = req.user ? 'u' + req.user._id : 'n' + place(req) + '|' + String(req.body.v || '').replace(/[^a-z0-9]/gi, '').slice(0, 24);
    if (!owns(req.user, s)) { if (req.body.on) full = Streams.watch(s, key, place(req)); else Streams.leave(s._id, key); }
    const L = Streams.live(s._id), out = { status: L ? 'live' : s.status === 'live' ? 'ready' : s.status, recorded: !!s.recorded, away: !!L && Date.now() - L.lastAt > 8000, watching: Streams.watching(s._id), comments: s.comments || 0, full };
    if (validId(req.body.after) || req.body.after === '') out.chat = (await notes({ streamId: s._id, kind: 'chat', ...(req.body.after ? { _id: { $gt: req.body.after } } : {}) }, 50)).list.reverse(); res.json(out);
  }));

  // ── Chat and comments ──
  app.get('/api/streams/:id/chat', rateLimit({ windowMs: 60_000, max: 120 }), asyncH(async (req, res) => {
    const s = await load(req, res); if (!s) return; const n = s.status === 'ended' ? 500 : TALK, j = await notes({ streamId: s._id, kind: 'chat', ...(validId(req.query.before) ? { _id: { $lt: req.query.before } } : {}) }, n);
    res.json({ messages: j.list.reverse(), more: j.more, before: j.before });
  }));
  app.get('/api/streams/:id/comments', rateLimit({ windowMs: 60_000, max: 120 }), asyncH(async (req, res) => {
    const s = await load(req, res); if (!s) return; const j = await notes({ streamId: s._id, kind: 'comment', ...(validId(req.query.before) ? { _id: { $lt: req.query.before } } : {}) }, PAGE);
    res.json({ comments: j.list, more: j.more, before: j.before, total: s.comments || 0 });
  }));
  const say = (kind, limit) => [requireUser, limit, asyncH(async (req, res) => {
    const s = await load(req, res); if (!s) return; const chat = kind === 'chat';
    if (s.hidden) return res.status(403).json({ error: 'This stream is hidden. Bring it back first.' });
    if ((s.blocked || []).some(b => same(b, req.user._id))) return res.status(403).json({ error: 'The person who runs this stream turned off chat and comments for you.' });
    if (chat && (s.status === 'ended' || s.chatOn === false)) return res.status(403).json({ error: s.chatOn === false ? 'Chat is turned off for this stream.' : 'The stream is over, so the chat is closed. You can leave a comment instead.' });
    if (!chat && s.commentsOn === false) return res.status(403).json({ error: 'Comments are turned off for this stream.' });
    try {
      const n = noteOut(await Streams.say(s, req.user._id, kind, Streams.cleanNote(kind, req.body.body)), publicUser(req.user)); Rooms.broadcast(s._id, { type: chat ? 'message' : 'comment', message: n });
      if (!chat && !owns(req.user, s)) push(s.ownerId, 'comment', { name: req.user.name || req.user.username, on: 'your stream', url: Streams.urlOf(s), preview: n.body.slice(0, 80) }); res.json(n);
    } catch (e) { fail(res, e); }
  })];
  app.post('/api/streams/:id/chat', ...say('chat', rateLimit({ windowMs: 60_000, max: 25, keyFn: req => 'sc:' + req.user._id, message: 'You’re sending messages too fast. Slow down a little.' })));
  app.post('/api/streams/:id/comments', ...say('comment', rateLimit({ windowMs: 10 * 60_000, max: 20, keyFn: req => 'sm:' + req.user._id, message: 'You’re commenting very fast. Take a short break and try again.' })));
  // its writer, whoever runs the stream, or a moderator
  app.delete('/api/streams/:id/notes/:nid', requireUser, asyncH(async (req, res) => {
    const s = await load(req, res); if (!s) return; const n = validId(req.params.nid) ? await StreamNote.findOne({ _id: req.params.nid, streamId: s._id }).lean() : null; if (!n) return res.status(404).json({ error: 'That was already deleted' });
    const mine = same(n.userId, req.user._id), host = owns(req.user, s), staff = mod.can(req.user, 'moderate'); if (!mine && !host && !staff) return res.status(403).json({ error: 'You can only delete your own' });
    await Streams.unsay(n); if (staff && !mine && !host) mod.audit(req.user, 'delete-stream-' + n.kind, Streams.urlOf(s), n.text); res.json({ ok: true });
  }));
  app.get('/api/streams/:id/blocked', requireUser, asyncH(async (req, res) => { const s = await loadMine(req, res); if (s) res.json({ people: [...(await people(s.blocked || [])).values()] }); }));
  app.post('/api/streams/:id/block', requireUser, editLimit, asyncH(async (req, res) => {
    const s = await loadMine(req, res); if (!s) return; const on = req.body.on !== false, u = validId(req.body.userId) ? await User.findById(req.body.userId) : null; if (!u) return res.status(404).json({ error: 'That person couldn’t be found' });
    if (owns(u, s)) return res.status(400).json({ error: 'You can’t silence yourself' }); if (on && mod.isStaff(u)) return res.status(403).json({ error: 'Site moderators can’t be silenced' });
    await Stream.updateOne({ _id: s._id }, on ? { $addToSet: { blocked: u._id } } : { $pull: { blocked: u._id } }, { timestamps: false }); res.json({ ok: true });
  }));

  // ── Broadcasting ──
  // friends and followers who are on the site hear about it (at most every half hour per member)
  const told = new Map();
  async function tell(s) {
    const id = String(s.ownerId), o = await User.findById(id, 'username name picture').lean(); if (!o || told.get(id) > Date.now() - 30 * 60_000) return; if (told.size > 2000) told.clear(); told.set(id, Date.now());
    const [fans, friends] = await Promise.all([ProfileFollow.find({ targetId: id }, 'userId').lean(), Friendship.find({ status: 'accepted', $or: [{ requester: id }, { recipient: id }] }, 'requester recipient').lean()]);
    const to = new Set([...fans.map(f => String(f.userId)), ...friends.map(f => (same(f.requester, id) ? String(f.recipient) : String(f.requester)))]); to.delete(id);
    for (const u of to) push(u, 'streamlive', { id: String(s._id), url: Streams.urlOf(s), name: o.name || o.username, title: s.title });
  }
  app.post('/api/streams/:id/start', requireUser, rateLimit({ windowMs: 60_000, max: 20, keyFn: req => 'ss:' + req.user._id }), asyncH(async (req, res) => {
    const s = await loadMine(req, res); if (!s) return; if (mod.isBanned(req.user) || s.hidden) return res.status(403).json({ error: 'You can’t go live right now.', final: true });
    try { const L = await Streams.start(s, req.body.take === true); res.json({ session: L.session, at: L.ms }); } catch (e) { fail(res, e); }
  }));
  const pieceLimit = rateLimit({ windowMs: 60_000, max: 400, keyFn: req => 'sb:' + req.user._id }), raw = limit => express.raw({ type: () => true, limit }), bodyOf = req => (Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
  app.post('/api/streams/:id/init', requireUser, pieceLimit, raw('30kb'), asyncH(async (req, res) => {
    try { await Streams.addInit(Streams.mine(req.params.id, req.user._id, String(req.query.s || '')), bodyOf(req), String(req.query.c || '')); res.json({ ok: true }); } catch (e) { fail(res, e); }
  }));
  app.post('/api/streams/:id/piece', requireUser, pieceLimit, raw(Streams.MAX_PIECE), asyncH(async (req, res) => {
    try {
      const L = Streams.mine(req.params.id, req.user._id, String(req.query.s || '')), first = await Streams.addPiece(L, parseInt(req.query.n, 10) || 0, Math.round(+req.query.d) || 0, bodyOf(req));
      if (first) { const s = await Stream.findByIdAndUpdate(L.id, { $set: { status: 'live', startedAt: new Date() } }, { new: true }).lean(); allowed.clear(); Rooms.broadcast(L.id, { type: 'status', status: 'live' }); if (s) tell(s).catch(e => console.error('[streams] tell', e.message)); }
      res.json({ watching: Streams.watching(L.id), full: L.keptTo != null });
    } catch (e) { fail(res, e); }
  }));
  app.post('/api/streams/:id/thumb', requireUser, pieceLimit, raw('300kb'), asyncH(async (req, res) => {
    try { const L = Streams.mine(req.params.id, req.user._id, String(req.query.s || '')), b = bodyOf(req); if (imageType(b) !== 'jpg') return res.status(415).json({ error: 'Not a JPEG' }); await fs.promises.writeFile(path.join(Streams.dirOf(L.id), 'thumb'), b); await Stream.updateOne({ _id: L.id }, { $set: { thumbAt: Date.now() } }, { timestamps: false }); res.json({ ok: true }); } catch (e) { fail(res, e); }
  }));
  app.post('/api/streams/:id/end', requireUser, asyncH(async (req, res) => { const s = await loadMine(req, res); if (!s) return; await Streams.end(s._id, 'You ended this stream.'); allowed.clear(); res.json({ ok: true }); }));

  app.post('/api/streams/:id/hide', requireUser, asyncH(async (req, res) => {
    if (!mod.can(req.user, 'moderate')) return res.status(403).json({ error: 'Moderators only' }); const s = await load(req, res); if (!s) return;
    const hidden = req.body.hidden !== false, reason = String(req.body.reason || '').trim().slice(0, 300); await Streams.setHidden(s, hidden, reason, req.user.email); allowed.clear();
    if (hidden) await Flag.updateMany({ type: 'stream', streamId: s._id, status: 'open' }, { status: 'actioned', resolution: 'Stream hidden', resolvedBy: req.user.email, resolvedAt: new Date() });
    mod.audit(req.user, hidden ? 'stream-hide' : 'stream-unhide', Streams.urlOf(s), reason); res.json({ ok: true });
  }));

  // The page's live connection asks to be with a stream too: /api/stream?room=<id>
  return async function joinStream(req, res) {
    let gone = false; req.on('close', () => { gone = true; }); const s = validId(req.query.room) ? await Stream.findById(req.query.room).lean() : null;
    if (!s || await refusal(req.user, s) || gone) return; Rooms.enter(s._id, res, publicUser(req.user)); req.on('close', () => Rooms.leave(s._id, res));
  };
};
