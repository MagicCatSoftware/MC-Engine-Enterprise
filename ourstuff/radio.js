// our-stuff.ca/radio: the dial (every station), stations at /radio/<name>, and the studio where a member runs theirs.
// Mounted by server.js before the /:username catch-all. Anyone can listen; subscribing and running a station need an account.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');
const { Transform } = require('stream');
const express = require('express');
const User = require('../models/User');
const { RadioStation, RadioSub } = require('../models/Radio');
const { Flag } = require('../models/Moderation');
const { imageType, MEDIA_ROOT, PUBLIC_URL } = require('../lib/avatar');
const { networkKey } = require('../lib/aiNetworks');
const Radio = require('../lib/radio');
const Air = require('../lib/radioAir');
const Live = require('../lib/radioLive');
const V = require('./radioViews');

const SHELF = 24;

module.exports = function mountRadio(app, d) {
  const { views, push, requireUser, pageLogin, asyncH, send, viewerOf, publicUser, validId, rateLimit, mod } = d;
  const same = (a, b) => String(a) === String(b), owns = (user, s) => !!user && same(user._id, s.ownerId);
  const fail = (res, e) => { if (!e || !e.status) throw e; res.status(e.status).json({ error: e.message }); };
  const people = async ids => new Map((await User.find({ _id: { $in: ids } }, 'username name picture').lean()).map(u => [String(u._id), publicUser(u)]));
  const bannedIds = async () => (await User.find({ bannedUntil: { $gt: new Date() } }, '_id').lean()).map(u => u._id);

  // why this person can't have this station, or '' if they can
  async function refusal(user, s) {
    if (mod.isStaff(user)) return '';
    if (s.hidden) return 'This station was taken off the air by our moderators.' + (owns(user, s) && s.hiddenReason ? ' Reason: ' + s.hiddenReason : '');
    if (!owns(user, s) && mod.isBanned(await User.findById(s.ownerId, 'bannedUntil').lean())) return 'This station isn’t available right now.';
    return '';
  }
  const bySlug = slug => RadioStation.findOne({ slug: String(slug).toLowerCase() }).lean();
  async function load(req, res) {
    const s = validId(req.params.id) ? await RadioStation.findById(req.params.id).lean() : null;
    if (!s) { res.status(404).json({ error: 'That station no longer exists' }); return null; }
    const no = await refusal(req.user, s); if (no) { res.status(403).json({ error: no }); return null; }
    return s;
  }
  async function loadMine(req, res) {
    const s = await load(req, res); if (!s) return null;
    if (!owns(req.user, s)) { res.status(403).json({ error: 'Only the person who runs this station can do that' }); return null; }
    return s;
  }
  const brief = s => ({ id: String(s._id), slug: s.slug, url: Radio.urlOf(s), name: s.name, about: s.about, genre: s.genre, logo: s.logo || '', subscribers: s.subscribers || 0, listens: s.listens || 0, listening: Air.listening(s._id), live: !!Live.onAir(s._id), hidden: !!s.hidden });
  // what's on: the live show if there is one, else the playlist
  const nowOf = (s, at) => { const L = Live.onAir(s._id); return L ? { live: true, track: L.track || { title: L.title || 'Live show', artist: '' }, show: L.title, ms: 0, at: 0, endsIn: 15_000, next: [] } : Radio.nowOut(s, at); };

  // ── The dial ──
  app.get('/radio', (req, res) => send(res, V.dial({ viewer: viewerOf(req), genres: Radio.GENRES })));
  app.get('/api/radio', rateLimit({ windowMs: 60_000, max: 120 }), asyncH(async (req, res) => {
    const staff = mod.isStaff(req.user), q = String(req.query.q || '').trim().slice(0, 60), genre = String(req.query.genre || ''), and = [];
    if (!staff) and.push({ hidden: { $ne: true }, ownerId: { $nin: await bannedIds() } });
    if (Radio.GENRES.includes(genre)) and.push({ genre });
    if (q) { const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); and.push({ $or: [{ name: re }, { about: re }, { slug: re }] }); }
    const subs = new Set(req.user ? (await RadioSub.find({ userId: req.user._id }, 'stationId').lean()).map(x => String(x.stationId)) : []);
    if (req.query.mine) { if (!req.user) return res.json({ stations: [], more: false }); and.push({ $or: [{ ownerId: req.user._id }, { _id: { $in: [...subs] } }] }); }
    else and.push({ $or: [{ 'tracks.0': { $exists: true } }, { _id: { $in: Live.ids() } }, ...(req.user ? [{ ownerId: req.user._id }] : [])] }); // (empty ones show only to whoever runs them)
    const n = Math.max(SHELF, Math.min(480, parseInt(req.query.n, 10) || SHELF)), now = Date.now();
    const all = (await RadioStation.find({ $and: and }, 'subscribers createdAt').lean()).map(s => ({ s, ears: Air.listening(s._id), live: Live.onAir(s._id) ? 1 : 0 })).sort((a, b) => b.live - a.live || b.ears - a.ears || b.s.subscribers - a.s.subscribers || b.s.createdAt - a.s.createdAt);
    const ids = all.slice(0, n).map(x => x.s._id), by = new Map((await RadioStation.find({ _id: { $in: ids } }).lean()).map(s => [String(s._id), s])), rows = ids.map(id => by.get(String(id))).filter(Boolean), who = await people(rows.map(s => s.ownerId));
    res.json({ more: all.length > n, stations: rows.map(s => ({ ...brief(s), now: nowOf(s, now).track, owner: who.get(String(s.ownerId)) || null, mine: owns(req.user, s), subscribed: subs.has(String(s._id)) })) });
  }));

  // ── Making one ──
  app.get('/radio/new', pageLogin, (req, res) => send(res, V.editor({ viewer: viewerOf(req), genres: Radio.GENRES })));
  app.get('/api/radio/check', requireUser, rateLimit({ windowMs: 60_000, max: 90 }), asyncH(async (req, res) => { const no = await Radio.slugProblem(String(req.query.slug || '').toLowerCase()); res.json({ ok: !no, reason: no }); }));
  app.post('/api/radio', requireUser, rateLimit({ windowMs: 60 * 60_000, max: 30, keyFn: req => 'ra:' + req.user._id, message: 'Too many tries. Wait a little and try again.' }), asyncH(async (req, res) => {
    try { const s = await Radio.create(req.user, req.body); res.json({ id: String(s._id), url: Radio.urlOf(s) + '/studio' }); } catch (e) { fail(res, e); }
  }));

  // ── A station ──
  app.get('/radio/:slug', asyncH(async (req, res, next) => {
    const s = await bySlug(req.params.slug); if (!s) return next();
    const viewer = viewerOf(req), no = await refusal(req.user, s); if (no) return send(res, views.notFound({ viewer, message: no }), 403);
    const owner = (await people([s.ownerId])).get(String(s.ownerId)) || null, subscribed = !!(req.user && await RadioSub.exists({ stationId: s._id, userId: req.user._id }));
    send(res, V.station({ viewer, owner, subscribed, mine: owns(req.user, s), staff: mod.isStaff(req.user), station: { ...brief(s), tracks: s.tracks.length }, on: nowOf(s) }));
  }));
  app.get('/radio/:slug/studio', pageLogin, asyncH(async (req, res, next) => {
    const s = await bySlug(req.params.slug); if (!s) return next();
    if (!owns(req.user, s)) return res.redirect(Radio.urlOf(s));
    const no = await refusal(req.user, s); if (no) return send(res, views.notFound({ viewer: viewerOf(req), message: no }), 403);
    send(res, V.studio({ viewer: viewerOf(req), station: brief(s), genres: Radio.GENRES }));
  }));
  // The sound itself: one endless MP3. It also plays in car radios, VLC and other radio apps.
  app.get('/radio/:slug/listen.mp3', rateLimit({ windowMs: 60_000, max: 60, keyFn: req => 'rl:' + (networkKey(req.ip) || req.ip) }), asyncH(async (req, res) => {
    const s = await bySlug(req.params.slug), say = (code, t) => res.status(code).set('Cache-Control', 'no-store').type('text').send(t); if (!s) return say(404, 'No such station');
    const no = await refusal(req.user, s); if (no) return say(403, no);
    if (!s.tracks.length && !Live.onAir(s._id)) return say(404, 'This station has nothing to play yet');
    if (req.method === 'HEAD') return res.set({ 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'none', 'Cache-Control': 'no-store' }).end();
    if (res.destroyed) return;
    const place = networkKey(req.ip) || req.ip, full = Air.listen(s, req, res, req.user ? 'u' + req.user._id : 'n' + place, place); if (full) say(503, full);
  }));
  app.get('/api/radio/:id/now', rateLimit({ windowMs: 60_000, max: 240 }), asyncH(async (req, res) => {
    const s = await load(req, res); if (!s) return;
    res.json({ ...nowOf(s), listening: Air.listening(s._id), subscribers: s.subscribers || 0, name: s.name });
  }));
  app.post('/api/radio/:id/subscribe', requireUser, rateLimit({ windowMs: 60_000, max: 40, keyFn: req => 'rsub:' + req.user._id }), asyncH(async (req, res) => {
    const s = await load(req, res); if (!s) return; const on = req.body.on !== false;
    if (on && owns(req.user, s)) return res.status(400).json({ error: 'This is your own station' });
    res.json(await Radio.subscribe(req.user._id, s._id, on));
  }));

  // ── The studio ──
  const soundOf = s => { const k = (s.tracks.length && s) || Live.get(s._id) || {}; return { rate: k.rate || null, channels: k.channels || null }; }; // what new tracks have to match
  const studioOut = async s => ({ tracks: s.tracks.map(t => ({ id: String(t._id), title: t.title, artist: t.artist || '', ms: t.ms })), on: (o => o && { id: String(o.track._id), at: Math.round(o.at) })(Radio.onNow(s)), listening: Air.listening(s._id), used: await Radio.usedBy(s.ownerId), max: Radio.MAX_STORAGE, ...soundOf(s) });
  const edited = async (res, s) => { Air.changed(s); res.json(await studioOut(s)); };
  const editLimit = rateLimit({ windowMs: 60_000, max: 120, keyFn: req => 're:' + req.user._id });
  app.get('/api/radio/:id/studio', requireUser, asyncH(async (req, res) => { const s = await loadMine(req, res); if (s) res.json(await studioOut(s)); }));
  app.put('/api/radio/:id', requireUser, editLimit, asyncH(async (req, res) => {
    const s = await loadMine(req, res); if (!s) return;
    try { const v = Radio.cleanStation(req.body); await RadioStation.updateOne({ _id: s._id }, { $set: v }); res.json(v); } catch (e) { fail(res, e); }
  }));
  // a track, straight to disk as it arrives (they can be long)
  const uploading = new Set();
  app.post('/api/radio/:id/tracks', requireUser, rateLimit({ windowMs: 60 * 60_000, max: 200, keyFn: req => 'rt:' + req.user._id, message: 'That’s a lot of uploads. Please try again later.' }), asyncH(async (req, res) => {
    const refuse = (code, error) => { const say = () => res.status(code).json({ error }); if (req.complete) return say(); req.on('end', say); req.resume(); }; // (let the upload finish, or the browser only sees a dropped connection)
    const me = String(req.user._id), s = await loadMine(req, res); if (!s) return req.resume();
    if (req.query.rights !== '1') return refuse(400, 'Please confirm that you made this music or have permission to broadcast it.');
    if (+req.get('content-length') > Radio.MAX_FILE) { res.status(413).set('Connection', 'close').json({ error: 'That file is too large (150 MB max).' }); return req.resume(); }
    const no = await Radio.room(s.ownerId, s); if (no) return refuse(413, no);
    if (uploading.has(me)) return refuse(429, 'Another track is still uploading. Wait for it to finish.');
    uploading.add(me); const tmp = path.join(Radio.DIR, 'up-' + crypto.randomBytes(8).toString('hex')); let got = 0;
    try {
      const cap = new Transform({ transform(b, _, next) { got += b.length; next(got > Radio.MAX_FILE ? { status: 413, message: 'That file is too large (150 MB max).' } : null, b); } });
      await pipeline(req, cap, fs.createWriteStream(tmp));
      const r = await Radio.addTrack(s, tmp, req.query.name, Live.get(s._id)); await edited(res, r.station);
    } catch (e) {
      fs.promises.unlink(tmp).catch(() => {}); if (req.destroyed && !req.complete) return; // they left part way
      fail(res, e);
    } finally { uploading.delete(me); }
  }));
  // ── Going live ──
  const told = new Map(); // station -> when its subscribers were last told it's live
  async function tell(s, L) {
    const id = String(s._id); if (told.get(id) > Date.now() - 30 * 60_000) return; if (told.size > 2000) told.clear(); told.set(id, Date.now());
    const to = await RadioSub.find({ stationId: s._id }, 'userId').lean(); for (const x of to) push(x.userId, 'radio', { id, slug: s.slug, url: Radio.urlOf(s), name: s.name, logo: s.logo || '', title: L.title });
  }
  const liveFail = (res, e) => { if (!e || !e.status) throw e; res.status(e.status).json({ error: e.message, elsewhere: !!e.elsewhere, final: !!e.final }); };
  app.post('/api/radio/:id/live', requireUser, rateLimit({ windowMs: 60_000, max: 20, keyFn: req => 'lv:' + req.user._id }), asyncH(async (req, res) => {
    const s = await loadMine(req, res); if (!s) return;
    if (mod.isBanned(req.user)) return res.status(403).json({ error: 'You can’t go live right now.' });
    try { const L = Live.start(s, Radio.line(req.body.title, 80), req.body.take === true); res.json({ session: L.session, rate: L.rate, channels: L.channels }); } catch (e) { liveFail(res, e); }
  }));
  app.post('/api/radio/:id/live/audio', requireUser, rateLimit({ windowMs: 60_000, max: 400, keyFn: req => 'la:' + req.user._id }), express.raw({ type: () => true, limit: '600kb' }), asyncH(async (req, res) => {
    try {
      const was = Live.onAir(req.params.id), L = Live.audio(req.params.id, req.user._id, String(req.query.s || ''), parseInt(req.query.n, 10) || 0, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
      if (!was && L.on) { const s = await RadioStation.findById(L.id, '-tracks').lean(); if (s) tell(s, L).catch(e => console.error('[radio] tell', e.message)); }
      res.json({ on: L.on, listening: Air.listening(L.id) });
    } catch (e) { liveFail(res, e); }
  }));
  // the track being played into the show, so listeners see its name
  app.put('/api/radio/:id/live', requireUser, editLimit, asyncH(async (req, res) => {
    const L = Live.mine(req.params.id, req.user._id, String(req.body.session || '')); if (!L) return res.status(410).json({ error: 'The show is over' });
    const s = await RadioStation.findById(L.id, 'tracks').lean(), t = s && s.tracks.find(t => same(t._id, req.body.track)); L.track = t ? { title: t.title, artist: t.artist || '' } : null; res.json({ ok: true });
  }));
  app.delete('/api/radio/:id/live', requireUser, asyncH(async (req, res) => {
    const L = Live.mine(req.params.id, req.user._id, String(req.body.session || '')); if (L) Live.end(L.id, 'You ended this show.'); res.json({ ok: true });
  }));
  // hear one on its own (only whoever runs the station)
  app.get('/api/radio/:id/tracks/:tid.mp3', requireUser, asyncH(async (req, res) => {
    const s = await loadMine(req, res), t = s && s.tracks.find(t => same(t._id, req.params.tid)); if (!s) return; if (!t) return res.status(404).json({ error: 'Not found' });
    res.sendFile(Radio.fileOf(s, t), { headers: { 'Content-Type': 'audio/mpeg' } }, err => { if (err && !res.headersSent) res.status(404).end(); });
  }));
  app.put('/api/radio/:id/order', requireUser, editLimit, asyncH(async (req, res) => {
    const s = await loadMine(req, res); if (!s) return; await edited(res, await Radio.reorder(s, (Array.isArray(req.body.ids) ? req.body.ids : []).slice(0, 1000)));
  }));
  app.put('/api/radio/:id/tracks/:tid', requireUser, editLimit, asyncH(async (req, res) => {
    const s = await loadMine(req, res); if (!s) return; try { await edited(res, await Radio.rename(s, req.params.tid, req.body)); } catch (e) { fail(res, e); }
  }));
  app.delete('/api/radio/:id/tracks/:tid', requireUser, editLimit, asyncH(async (req, res) => {
    const s = await loadMine(req, res); if (!s) return; try { await edited(res, await Radio.dropTrack(s, req.params.tid)); } catch (e) { fail(res, e); }
  }));
  // the station's picture, with the member's other pictures (Magic Cat Engine serves them)
  const dropLogo = s => { const n = /\/([^/]+)$/.exec(s.logo || ''); if (n && n[1].startsWith('radio-' + s._id)) fs.promises.unlink(path.join(MEDIA_ROOT, String(s.ownerId), path.basename(n[1]))).catch(() => {}); };
  app.post('/api/radio/:id/logo', requireUser, editLimit, express.raw({ type: () => true, limit: '3mb' }), asyncH(async (req, res) => {
    const s = await loadMine(req, res); if (!s) return; const ext = Buffer.isBuffer(req.body) && imageType(req.body); if (!ext) return res.status(415).json({ error: 'Please choose a JPG, PNG or WebP picture' });
    const dir = path.join(MEDIA_ROOT, String(s.ownerId)), name = `radio-${s._id}-${Date.now()}.${ext}`; fs.mkdirSync(dir, { recursive: true }); await fs.promises.writeFile(path.join(dir, name), req.body);
    const logo = `${PUBLIC_URL}/media/${s.ownerId}/${name}`; await RadioStation.updateOne({ _id: s._id }, { $set: { logo } }); dropLogo(s); res.json({ logo });
  }));
  app.delete('/api/radio/:id', requireUser, asyncH(async (req, res) => {
    const s = await loadMine(req, res); if (!s) return; Air.silence(s._id); await Radio.remove(s); dropLogo(s); res.json({ ok: true });
  }));
  app.post('/api/radio/:id/hide', requireUser, asyncH(async (req, res) => {
    if (!mod.can(req.user, 'moderate')) return res.status(403).json({ error: 'Moderators only' });
    const s = await load(req, res); if (!s) return;
    const hidden = req.body.hidden !== false, reason = String(req.body.reason || '').trim().slice(0, 300);
    await RadioStation.updateOne({ _id: s._id }, hidden ? { $set: { hidden: true, hiddenReason: reason || 'Breaks our rules', hiddenBy: req.user.email } } : { $set: { hidden: false }, $unset: { hiddenReason: 1, hiddenBy: 1 } });
    if (hidden) { Air.silence(s._id); await Flag.updateMany({ type: 'station', stationId: s._id, status: 'open' }, { status: 'actioned', resolution: 'Station hidden', resolvedBy: req.user.email, resolvedAt: new Date() }); }
    mod.audit(req.user, hidden ? 'station-hide' : 'station-unhide', Radio.urlOf(s), reason); res.json({ ok: true });
  }));
};
