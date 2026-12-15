// The Flash2 API (magiccatengine.com/api/v1): other people's programs ask for Flash2 movies and apps from a prompt.
// The manual is docs/flash2-api.md, shown at magiccatengine.com/developers, where people also make their keys.
//
// - /api/v1/*  answers to an API key only (Authorization: Bearer f2_…), never to the browser's sign-in, so another
//              site can't make a signed-in visitor's browser spend their plan.
// - /api/keys  making and revoking keys: the signed-in member, from magiccatengine.com itself only.
//
// Every new movie or app uses one "Flash2 app" from the member's our-stuff.ca plan (lib/plans.js) — or one they bought,
// and admins are free — exactly as making one on our-stuff.ca/apps/new does. The build itself is lib/movieJobs.js, shared
// with our-stuff.ca, so the result is the same and shows up in the member's our-stuff.ca/apps/mine too.
const express    = require('express');
const FlashMovie = require('../models/FlashMovie');
const User       = require('../models/User');
const { ApiKey, hashOf, newKey, PREFIX, MAX_PER_USER } = require('../models/ApiKey');
const aiDesign   = require('../lib/aiDesign');
const aiNetworks = require('../lib/aiNetworks');
const Plans      = require('../lib/plans');
const Movies     = require('../lib/movies');
const Movie      = require('../lib/movieBuilder');
const Apps       = require('../lib/appBuilder');
const Jobs       = require('../lib/movieJobs');
const { viewPass } = require('../lib/handoff');
const { isBanned, isStaff } = require('../lib/moderation');

const SITE = (process.env.OURSTUFF_BASE_URL || 'https://our-stuff.ca').replace(/\/$/, '');
const MAX_BUILDING = 3; // at once, per member
const validId = id => /^[a-f0-9]{24}$/i.test(String(id || ''));
const fail = (res, status, code, message, extra) => res.status(status).json(Object.assign({ error: { code, message } }, extra || {}));
// a fixed window per member: -> true, or answers 429 and -> false
function limiter(max, ms, message) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, e] of hits) if (e.reset <= now) hits.delete(k); }, Math.min(ms, 60_000)).unref();
  return (key, res) => {
    const now = Date.now(); let e = hits.get(key); if (!e || e.reset <= now) hits.set(key, e = { n: 0, reset: now + ms });
    e.n++; res.set({ 'X-RateLimit-Limit': String(max), 'X-RateLimit-Remaining': String(Math.max(0, max - e.n)) });
    if (e.n <= max) return true;
    res.set('Retry-After', String(Math.ceil((e.reset - now) / 1000))); fail(res, 429, 'rate_limited', message); return false;
  };
}
// a movie as the API shows it, without the heavy parts (the drawing, and the AI's design: only whether there is one)
const LIGHT = { 'data.layers': 0, 'data.symbols': 0, 'data.assets': 0, 'ai.raw': 0, 'ai.prev': 0 };
const light = (match, sort, limit) => FlashMovie.aggregate([{ $match: match }, ...(sort ? [{ $sort: sort }] : []), ...(limit ? [{ $limit: limit }] : []),
  { $addFields: { 'ai.hasRaw': { $ne: [{ $type: '$ai.raw' }, 'missing'] }, 'ai.hasPrev': { $ne: [{ $type: '$ai.prev' }, 'missing'] } } }, { $project: LIGHT }]);
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = function flash2Api({ baseUrl, playerHTML }) {
  const BASE = String(baseUrl).replace(/\/$/, '');

  // ── what a movie looks like to the API ──
  function movieJSON(m) {
    const a = m.ai || {}, d = m.data || {}, raw = !!(a.raw || a.hasRaw), prev = !!(a.prev || a.hasPrev), ready = !m.notReady && !!m.data, app = Movies.appShape(m) || (a.kind === 'app' ? a.shape || 'tall' : ''), id = String(m._id);
    const pass = m.published ? '' : '?pass=' + viewPass(id), q = pass ? pass + '&' : '?';
    const out = {
      id, kind: app ? 'app' : 'movie', name: m.name, status: a.status || 'ready', step: a.step || '', error: a.error || null,
      prompt: a.prompt || '', description: a.description || '', public: !!m.published,
      created_at: m.createdAt, updated_at: m.updatedAt,
    };
    if (app) Object.assign(out, { shape: app, how_to_use: a.howTo || '' }); else out.seconds = a.seconds || 0;
    out.changes = { made: a.changeCount || 0, left: !raw && !m.notReady ? 0 : Math.max(0, Plans.AI_CHANGES - (a.changeCount || 0)), can_undo: prev && raw, edited_by_hand: !!a.status && !m.notReady && !raw };
    if (ready) {
      const play = BASE + (app ? '/flash/app/' : '/flash/play/') + id + pass;
      out.width = d.width; out.height = d.height;
      out.urls = { play, still: BASE + '/flash/play/' + id + q + 'still=1', embed_js: m.published ? BASE + '/flash/embed/' + id + '.js' : null,
        project: BASE + '/api/v1/movies/' + id + '/project', html: BASE + '/api/v1/movies/' + id + '/html', studio: BASE + '/flash?movie=' + id };
      out.embed_html = `<iframe src="${play}" width="${d.width}" height="${d.height}" style="border:0;max-width:100%;aspect-ratio:${d.width}/${d.height};height:auto" allow="autoplay; fullscreen" allowfullscreen title="${String(m.name).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';')}"></iframe>`;
      if (!m.published) out.urls_expire_at = new Date(Date.now() + 6 * 3600e3 - 60e3).toISOString();
    }
    return out;
  }

  // ── /api/v1: the API key, and the member it belongs to ──
  const v1 = express.Router();
  v1.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  v1.use(wrap(async (req, res, next) => {
    const h = String(req.get('authorization') || ''), key = (/^Bearer\s+(\S+)$/i.exec(h) || [])[1] || req.get('x-api-key') || '';
    if (!key) return fail(res, 401, 'no_key', 'Send your API key: Authorization: Bearer ' + PREFIX + '…  Make one at ' + BASE + '/developers');
    const k = key.startsWith(PREFIX) && await ApiKey.findOne({ hash: hashOf(key), revokedAt: null });
    if (!k) return fail(res, 401, 'bad_key', 'That API key isn’t right, or it was revoked.');
    const user = await User.findById(k.userId);
    if (!user) return fail(res, 401, 'bad_key', 'That API key isn’t right, or it was revoked.');
    if (isBanned(user)) return fail(res, 403, 'suspended', 'This account is suspended, so its API keys don’t work for now.');
    if (!k.lastUsedAt || Date.now() - k.lastUsedAt > 60e3) ApiKey.updateOne({ _id: k._id }, { $set: { lastUsedAt: new Date() }, $inc: { uses: 1 } }).catch(() => {});
    req.apiUser = user; req.apiKey = k; next();
  }));
  const reads = limiter(120, 60_000, 'Too many requests: at most 120 a minute. Wait a little and try again.');
  const builds = limiter(15, 60 * 60_000, 'That’s a lot in an hour: at most 15 new movies and changes. Try again later.'); // counted only when one is really started
  v1.use((req, res, next) => { if (reads(String(req.apiUser._id), res)) next(); });

  const mine = req => ({ _id: new FlashMovie.base.Types.ObjectId(req.params.id), userId: req.apiUser._id, 'ai.status': { $exists: true } });
  const lightOne = async req => (await light(mine(req)))[0];
  const own = async (req, res, fields) => {
    const m = validId(req.params.id) && (fields === 'light' ? await lightOne(req) : await FlashMovie.findOne(mine(req), fields).lean());
    if (!m) fail(res, 404, 'not_found', 'No movie with that id was made with your account.');
    return m || null;
  };
  // the AI can't run, or they can't have one: answered here -> null
  const notNow = res => { const off = aiDesign.available(); if (off) fail(res, 503, 'ai_unavailable', off); return !!off; };
  const refused = (res, r) => (r.pay
    ? fail(res, r.status || 402, 'payment_required', r.error.replace('Flash2 apps come', 'Flash2 movies and apps come').replace(/Flash2 app\b/g, 'Flash2 movie or app'), { plan_url: SITE + '/plan', buy_one_url: SITE + '/plan/pay/app' })
    : fail(res, r.status || 429, 'limit_reached', r.error));
  const tooBusy = async (req, res) => {
    if (await FlashMovie.countDocuments({ userId: req.apiUser._id, 'ai.status': 'building' }) < MAX_BUILDING) return false;
    fail(res, 429, 'too_many_building', `You have ${MAX_BUILDING} being made already. Wait for one to finish.`); return true;
  };

  v1.get('/account', wrap(async (req, res) => {
    const s = await Plans.standing(req.apiUser), i = s.items.app;
    res.json({ name: req.apiUser.name || '', username: req.apiUser.username || null, plan: { free: !!s.free, active: !!s.active, renews_or_ends: s.until || null, ending: !!s.ending },
      movies_left: i.left === Infinity ? null : i.left, unlimited: i.left === Infinity, plan_url: SITE + '/plan', buy_one_url: SITE + '/plan/pay/app' });
  }));

  v1.post('/movies', wrap(async (req, res) => {
    const b = req.body || {}, kind = b.kind == null ? 'movie' : String(b.kind), prompt = String(b.prompt || '').trim(), name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!['movie', 'app'].includes(kind)) return fail(res, 400, 'bad_kind', 'kind is "movie" or "app".');
    if (prompt.length < 15) return fail(res, 400, 'prompt_too_short', 'Describe it in at least 15 characters: what happens in it, or what people tap and type in.');
    if (prompt.length > 2000) return fail(res, 400, 'prompt_too_long', 'Keep the prompt under 2,000 characters.');
    const length = b.length == null ? 'short' : String(b.length), shape = b.shape == null ? 'tall' : String(b.shape);
    if (kind === 'movie' && !Movie.LENGTHS[length]) return fail(res, 400, 'bad_length', 'length is "short" (about 10 s), "medium" (20 s) or "long" (35 s).');
    if (kind === 'app' && !Apps.SHAPES[shape]) return fail(res, 400, 'bad_shape', 'shape is "tall" (720×1080, phone shape) or "wide" (1280×720).');
    if (b.public != null && typeof b.public !== 'boolean') return fail(res, 400, 'bad_public', 'public is true or false.');
    if (notNow(res) || await tooBusy(req, res)) return;
    if (!builds(String(req.apiUser._id), res)) return;
    if (!isStaff(req.apiUser) && await FlashMovie.countDocuments({ userId: req.apiUser._id, 'ai.status': { $exists: true } }) >= Movies.LIMIT)
      return fail(res, 409, 'too_many_movies', `You can keep up to ${Movies.LIMIT} movies and apps. Delete one to make another.`);
    const claimed = await aiDesign.claim(req.apiUser, aiNetworks.networkKey(req.ip), 'app'); if (!claimed.ok) return refused(res, claimed);
    let m;
    try {
      m = await FlashMovie.create({ userId: req.apiUser._id, name: name || (kind === 'app' ? 'New app' : 'New movie'), notReady: true, published: b.public === true,
        ai: Object.assign({ kind: kind === 'app' ? 'app' : 'movie', prompt, named: !!name, spend: Plans.note(claimed.spent), status: 'building', runner: 'mce', via: 'api', key: req.apiKey._id,
          step: kind === 'app' ? 'Designing your app…' : 'Drawing the storyboard…', startedAt: new Date() }, kind === 'app' ? { shape } : { length }) });
    } catch (e) { await aiDesign.release(req.apiUser, claimed); throw e; }
    Jobs.run(m.toObject(), req.apiUser, claimed, {}); // in the background
    res.status(202).location(BASE + '/api/v1/movies/' + m._id).json(movieJSON(m.toObject()));
  }));

  v1.get('/movies', wrap(async (req, res) => {
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20)), q = { userId: req.apiUser._id, 'ai.status': { $exists: true } };
    if (req.query.before) { if (!validId(req.query.before)) return fail(res, 400, 'bad_before', 'before is a movie id from the last page.'); q._id = { $lt: req.query.before }; }
    if (req.query.status) q['ai.status'] = String(req.query.status);
    if (q._id) q._id = { $lt: new FlashMovie.base.Types.ObjectId(req.query.before) };
    const rows = await light(q, { _id: -1 }, limit + 1);
    const more = rows.length > limit; rows.length = Math.min(rows.length, limit);
    res.json({ movies: rows.map(movieJSON), next_before: more ? String(rows[rows.length - 1]._id) : null });
  }));

  v1.get('/movies/:id', wrap(async (req, res) => { const m = await own(req, res, 'light'); if (m) res.json(movieJSON(m)); }));

  v1.post('/movies/:id/changes', wrap(async (req, res) => {
    const m = await own(req, res, '-data'); if (!m) return;
    const a = m.ai, request = String((req.body || {}).request || '').trim();
    if (a.status === 'building') return fail(res, 409, 'building', 'It’s still being made. Wait for it to finish first.');
    if (m.notReady) return fail(res, 409, 'not_made', 'This one failed before it was made. Make a new one instead (it didn’t use anything up).');
    if (!a.raw) return fail(res, 409, 'edited_by_hand', 'It was edited by hand in the Flash2 studio, so the AI can’t change it any more: it would undo that work.');
    if (request.length < 5) return fail(res, 400, 'request_too_short', 'Say what you’d like to change.');
    if (request.length > 1500) return fail(res, 400, 'request_too_long', 'Keep the request under 1,500 characters.');
    if (notNow(res) || await tooBusy(req, res)) return;
    if (!(await Plans.aiOn(req.apiUser, a.spend))) return refused(res, { status: 402, pay: 'plan', error: 'AI changes come with the plan. The movie stays just as it is.' });
    if (!Plans.isFree(req.apiUser) && (a.changeCount || 0) >= Plans.AI_CHANGES) return fail(res, 409, 'no_changes_left', `This one has had all ${Plans.AI_CHANGES} of its AI changes. Edit it in the Flash2 studio, or make a new one.`);
    if (!builds(String(req.apiUser._id), res)) return;
    const claimed = await aiDesign.claimChange(req.apiUser); if (!claimed.ok) return refused(res, claimed);
    const go = await FlashMovie.updateOne({ _id: m._id, 'ai.status': { $ne: 'building' } }, { $set: { 'ai.status': 'building', 'ai.runner': 'mce', 'ai.step': 'Making your change…', 'ai.error': '', 'ai.startedAt': new Date() } });
    if (!go.modifiedCount) { await aiDesign.release(req.apiUser, claimed); return fail(res, 409, 'building', 'It’s still being made. Wait for it to finish first.'); }
    Jobs.run(m, req.apiUser, claimed, { change: request });
    res.status(202).json(movieJSON(Object.assign({}, m, { ai: Object.assign({}, a, { status: 'building', step: 'Making your change…', error: '' }) })));
  }));

  v1.post('/movies/:id/undo', wrap(async (req, res) => {
    const m = await own(req, res, '-data'); if (!m) return;
    const a = m.ai;
    if (a.status === 'building') return fail(res, 409, 'building', 'It’s still being made. Wait for it to finish first.');
    if (!a.prev || !a.raw) return fail(res, 409, 'nothing_to_undo', 'There’s no AI change to undo.');
    const set = { 'ai.raw': a.prev, 'ai.status': 'ready', 'ai.error': '', 'ai.changes': (a.changes || []).slice(0, -1) };
    if (a.kind === 'app') { const spec = Apps.cleanSpec(JSON.parse(a.prev), a.shape); Object.assign(set, { data: Apps.buildApp(spec, m.name), 'ai.description': spec.description, 'ai.howTo': spec.howToUse }); }
    else { const spec = Movie.cleanSpec(JSON.parse(a.prev)); Object.assign(set, { data: Movie.buildMovie(spec, m.name), 'ai.description': spec.description, 'ai.seconds': Math.round(spec.seconds) }); }
    await FlashMovie.updateOne({ _id: m._id, 'ai.status': { $ne: 'building' } }, { $set: set, $unset: { 'ai.prev': 1 } });
    res.json(movieJSON(await lightOne(req)));
  }));

  v1.patch('/movies/:id', wrap(async (req, res) => {
    const m = await own(req, res, '-data'); if (!m) return;
    const b = req.body || {}, set = {};
    if (b.name != null) { const n = String(b.name).replace(/\s+/g, ' ').trim().slice(0, 60); if (!n) return fail(res, 400, 'bad_name', 'name can’t be empty.'); Object.assign(set, { name: n, 'ai.named': true }, m.notReady ? {} : { 'data.name': n }); }
    if (b.public != null) { if (typeof b.public !== 'boolean') return fail(res, 400, 'bad_public', 'public is true or false.'); set.published = b.public; }
    if (!Object.keys(set).length) return fail(res, 400, 'nothing_to_change', 'Send name and/or public.');
    if (set.published === false && (await Movies.usedOn(req.apiUser._id, m._id)).length) return fail(res, 409, 'in_use', 'It’s showing on our-stuff.ca, so it has to stay public. Take it out of there first.');
    await FlashMovie.updateOne({ _id: m._id }, { $set: set });
    res.json(movieJSON(await lightOne(req)));
  }));

  v1.delete('/movies/:id', wrap(async (req, res) => {
    const m = await own(req, res, '-data'); if (!m) return;
    if (m.ai.status === 'building') return fail(res, 409, 'building', 'It’s still being made. Wait for it to finish first.');
    const used = m.notReady ? [] : await Movies.usedOn(req.apiUser._id, m._id);
    if (used.length) return fail(res, 409, 'in_use', `It’s in ${used[0].name}${used.length > 1 ? ' and ' + (used.length - 1) + ' other place' + (used.length > 2 ? 's' : '') : ''}. Take it out of there first.`);
    await FlashMovie.deleteOne({ _id: m._id, userId: req.apiUser._id });
    res.json({ deleted: true, id: String(m._id) });
  }));

  const readyOne = async (req, res) => { const m = await own(req, res); if (m && (m.notReady || !m.data)) { fail(res, 409, 'not_ready', 'It isn’t ready yet (status: ' + m.ai.status + ').'); return null; } return m; };
  const fileName = m => (String(m.name).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'flash2');
  v1.get('/movies/:id/project', wrap(async (req, res) => {
    const m = await readyOne(req, res); if (!m) return;
    if (req.query.download) res.attachment(fileName(m) + '.flash2.json');
    res.json(m.data);
  }));
  v1.get('/movies/:id/html', wrap(async (req, res) => {
    const m = await readyOne(req, res); if (!m) return;
    const html = playerHTML(m); if (!html) return fail(res, 503, 'player_unavailable', 'The Flash2 player isn’t available right now. Try again soon.');
    if (req.query.download) res.attachment(fileName(m) + '.html');
    res.type('html').send(html);
  }));

  v1.use((req, res) => fail(res, 404, 'no_such_endpoint', 'There’s no ' + req.method + ' ' + req.originalUrl.split('?')[0] + '. See ' + BASE + '/developers'));
  // errors, in the API's own shape: from these routes, and from reading the body (server.js puts this after the API too)
  const onError = (err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err.type === 'entity.parse.failed') return fail(res, 400, 'bad_json', 'The body isn’t valid JSON.');
    if (err.type === 'entity.too.large') return fail(res, 413, 'too_large', 'The body is too large.');
    console.error('[flash2 api]', err.message); fail(res, 500, 'server_error', 'Something went wrong on our side. Please try again.');
  };
  v1.use(onError);

  // ── /api/keys: the member's own keys, for the /developers page ──
  const keys = express.Router();
  const keyLimit = limiter(20, 60 * 60_000, 'Too many changes to keys in an hour. Try again later.'), keyCount = (req, res, next) => { if (keyLimit(String(req.user._id), res)) next(); };
  keys.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!req.user) return fail(res, 401, 'sign_in', 'Sign in first.');
    let host = ''; try { host = req.get('origin') ? new URL(req.get('origin')).host : req.get('host'); } catch (e) {}
    if (host !== req.get('host') || (req.method !== 'GET' && req.get('x-mce') !== '1')) return fail(res, 403, 'wrong_site', 'Keys can only be managed on ' + BASE + '/developers.');
    if (isBanned(req.user)) return fail(res, 403, 'suspended', 'This account is suspended.');
    next();
  });
  const keyJSON = k => ({ id: String(k._id), name: k.name, start: k.start + '…', created_at: k.createdAt, last_used_at: k.lastUsedAt || null });
  keys.get('/', wrap(async (req, res) => res.json({ keys: (await ApiKey.find({ userId: req.user._id, revokedAt: null }).sort({ createdAt: -1 }).lean()).map(keyJSON), max: MAX_PER_USER })));
  keys.post('/', keyCount, wrap(async (req, res) => {
    const name = String((req.body || {}).name || '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'My key';
    if (await ApiKey.countDocuments({ userId: req.user._id, revokedAt: null }) >= MAX_PER_USER) return fail(res, 409, 'too_many_keys', `You can have ${MAX_PER_USER} keys. Revoke one to make another.`);
    const key = newKey(), k = await ApiKey.create({ userId: req.user._id, name, hash: hashOf(key), start: key.slice(0, PREFIX.length + 6) });
    res.status(201).json(Object.assign(keyJSON(k), { key }));
  }));
  keys.delete('/:id', keyCount, wrap(async (req, res) => {
    const r = validId(req.params.id) && await ApiKey.updateOne({ _id: req.params.id, userId: req.user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    if (!r || !r.modifiedCount) return fail(res, 404, 'not_found', 'No such key.');
    res.json({ revoked: true });
  }));

  Jobs.sweep('mce').catch(e => console.error('[flash2 api] restart', e.message));
  return { v1, keys, onError };
};
