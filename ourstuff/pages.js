// our-stuff.ca/pages/<slug> and /business/<slug> — member pages and businesses (models/Page.js).
// Mounted by server.js before the /:username catch-all.
const express = require('express');
const { Page, PageFollow } = require('../models/Page');
const FlashMovie = require('../models/FlashMovie');
const Project    = require('../models/Project');
const User       = require('../models/User');
const DbRecord   = require('../models/DbRecord');
const P = require('../lib/pages');
const aiDesign   = require('../lib/aiDesign');
const aiNetworks = require('../lib/aiNetworks');
const flash2     = require('../lib/flash2Profile');
const fs   = require('fs');
const path = require('path');
const { imageType, MEDIA_ROOT, PUBLIC_URL } = require('../lib/avatar');
const { countPageView } = require('../lib/profileViews');
const Fees = require('../lib/pageFees');
const likes = require('../lib/likes');
const analytics = require('../lib/analytics');
const Like  = require('../models/Like');
const { mongoose } = require('../db/mongoose');

module.exports = function mountPages(app, d) {
  const { views, push, requireUser, asyncH, send, viewerOf, validId, rateLimit, MCE_URL, mod } = d;
  const kindOf = seg => (seg === 'pages' ? 'page' : seg === 'business' ? 'business' : null);
  const isOwner = (req, p) => !!(req.user && String(req.user._id) === String(p.ownerId));
  const bannedOwners = async () => (await User.find({ bannedUntil: { $gt: new Date() } }, '_id').lean()).map(u => u._id);
  async function ownersOf(pages) {
    const users = await User.find({ _id: { $in: pages.map(p => p.ownerId) } }, 'username name picture').lean();
    return new Map(users.map(u => [String(u._id), { username: u.username, name: u.name || u.username, picture: u.picture || '' }]));
  }
  async function loadOwned(req, res) {
    const p = validId(req.params.id) ? await Page.findById(req.params.id) : null;
    if (!p || !isOwner(req, p)) { res.status(404).json({ error: 'Page not found' }); return null; }
    return p;
  }

  // ── pages ──
  app.get('/pages', (req, res) => send(res, views.pageDirectory({ viewer: viewerOf(req), kind: 'page', categories: P.CATEGORIES })));
  app.get('/business', (req, res) => send(res, views.pageDirectory({ viewer: viewerOf(req), kind: 'business', categories: P.CATEGORIES, category: String(req.query.category || '') })));
  const feeFor = user => ({ text: Fees.feeText(), free: Fees.isFree(user), firstFree: Fees.hasFreePage(user), days: Fees.UNPAID_DAYS });
  app.get(['/pages/new', '/business/new'], (req, res) => {
    if (!req.user) return res.redirect('/login?return=' + encodeURIComponent(req.path));
    if (!req.user.username) return res.redirect('/welcome');
    send(res, views.pageEditor({ viewer: viewerOf(req), kind: req.path.startsWith('/pages') ? 'page' : 'business', page: null, categories: P.CATEGORIES, days: P.DAYS, mce: MCE_URL, limit: P.LIMIT, fee: feeFor(req.user) }));
  });
  app.get('/:seg(pages|business)/:slug/edit', asyncH(async (req, res, next) => {
    const kind = kindOf(req.params.seg), p = await Page.findOne({ kind, slug: String(req.params.slug).toLowerCase() });
    if (!p) return next();
    // back from Stripe Checkout (?paid=<session>), or the owner checking in on an unpaid page. The session
    // is only trusted if it's one of this page's own, so this is safe whoever follows the link.
    const wasUnpaid = !!p.unpaid;
    if (wasUnpaid && (req.query.paid || isOwner(req, p))) await Fees.sync(p, String(req.query.paid || '')).catch(e => console.error('[pages fee] sync', e.message));
    if (req.query.paid && !p.unpaid && !isOwner(req, p)) return res.redirect(P.urlOf(p)); // paid by someone not signed in as the owner: show the live page
    if (!req.user) return res.redirect('/login?return=' + encodeURIComponent(req.originalUrl));
    if (!isOwner(req, p)) return send(res, views.notFound({ viewer: viewerOf(req), message: 'Only the owner can edit this page.' }), 403);
    const payState = wasUnpaid && !p.unpaid ? 'paid' : p.unpaid ? (req.query.pay === 'cancelled' ? 'cancelled' : req.query.paid ? 'pending' : 'due') : null;
    send(res, views.pageEditor({ viewer: viewerOf(req), kind, page: Object.assign(editable(p), { payState }), categories: P.CATEGORIES, days: P.DAYS, mce: MCE_URL, limit: P.LIMIT, fee: feeFor(req.user) }));
  }));
  app.get('/:seg(pages|business)/:slug', asyncH(async (req, res, next) => {
    const kind = kindOf(req.params.seg), p = await Page.findOne({ kind, slug: String(req.params.slug).toLowerCase() });
    if (!p) return next();
    const owner = await User.findById(p.ownerId);
    const staff = mod.isStaff(req.user), mine = isOwner(req, p);
    if (!owner || (mod.isBanned(owner) && !staff)) return send(res, views.notFound({ viewer: viewerOf(req), message: 'This page’s owner is suspended.' }), 404);
    if (p.hidden && !mine && !staff) return send(res, views.notFound({ viewer: viewerOf(req), message: 'This page was removed by our moderators.' }), 404);
    if (p.unpaid && mine) await Fees.sync(p).catch(() => false);
    if (p.unpaid && !mine && !staff) return next(); // not published yet: as if it didn't exist
    const counted = p.unpaid ? false : await countPageView(req, p).catch(() => false);
    const following = req.user ? !!(await PageFollow.exists({ pageId: p._id, userId: req.user._id })) : false;
    const liked = await likes.isLiked(req.user, 'page', p._id);
    send(res, views.pageView({
      viewer: viewerOf(req), mine, following,
      page: Object.assign(editable(p), { views: (p.views || 0) + (counted ? 1 : 0), followers: p.followers || 0, likes: p.likes || 0, liked, hidden: p.hidden, hiddenReason: p.hiddenReason || '', unpaid: !!p.unpaid }),
      fee: feeFor(req.user),
      owner: { username: owner.username, name: owner.name || owner.username, picture: owner.picture || '' },
      src: P.contentSrc(p, MCE_URL), phoneSrc: P.phoneSrc(p, MCE_URL), days: P.DAYS,
    }));
  }));
  function editable(p) {
    const i = p.info || {};
    return { id: String(p._id), kind: p.kind, slug: p.slug, name: p.name, url: P.urlOf(p), aiPrompt: p.aiPrompt || '', aiMedia: p.aiMedia || null, unpaid: !!p.unpaid, aiPending: !!p.aiPending,
      content: { source: (p.content && p.content.source) || 'none', movieId: p.content && p.content.movieId ? String(p.content.movieId) : '', phoneMovieId: p.content && p.content.phoneMovieId ? String(p.content.phoneMovieId) : '', projectId: p.content && p.content.projectId ? String(p.content.projectId) : '' },
      info: { description: i.description || '', category: i.category || '', address: i.address || '', phone: i.phone || '', website: i.website || '', email: i.email || '', logo: i.logo || '',
        hours: (i.hours || []).map(h => ({ day: h.day, open: h.open, close: h.close, closed: !!h.closed })) } };
  }

  // ── API ──
  app.get('/api/pages', asyncH(async (req, res) => {
    const kind = req.query.kind === 'business' ? 'business' : 'page', q = String(req.query.q || '').trim().slice(0, 60);
    const where = { kind, hidden: { $ne: true }, unpaid: { $ne: true }, ownerId: { $nin: await bannedOwners() } };
    if (q) { const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); where.$or = [{ name: re }, { slug: re }, { 'info.description': re }, { 'info.category': re }, { 'info.address': re }]; }
    if (kind === 'business' && P.CATEGORIES.includes(req.query.category)) where['info.category'] = req.query.category;
    if (req.query.owner) { const o = await User.findOne({ username: String(req.query.owner).toLowerCase() }, '_id'); where.ownerId = o ? o._id : null; }
    const rows = await Page.find(where).sort({ followers: -1, views: -1, updatedAt: -1 }).limit(60).lean();
    const owners = await ownersOf(rows);
    res.json(rows.map(p => P.pageOut(p, { owner: owners.get(String(p.ownerId)) || null, ready: p.content && p.content.source !== 'none' })));
  }));
  // The front page feed: published pages and businesses, newest first, 12 at a time.
  // ?kind=page|business, and ?before=<ISO date>&id=<page id> from the previous batch's `next`.
  app.get('/api/feed', asyncH(async (req, res) => {
    const where = { hidden: { $ne: true }, unpaid: { $ne: true }, ownerId: { $nin: await bannedOwners() } };
    if (req.query.kind === 'page' || req.query.kind === 'business') where.kind = req.query.kind;
    const before = new Date(String(req.query.before || ''));
    if (!isNaN(before) && validId(req.query.id)) where.$or = [{ createdAt: { $lt: before } }, { createdAt: before, _id: { $lt: new mongoose.Types.ObjectId(String(req.query.id)) } }];
    const rows = await Page.find(where).sort({ createdAt: -1, _id: -1 }).limit(13).lean();
    const more = rows.length > 12, items = rows.slice(0, 12);
    const owners = await ownersOf(items);
    const likedSet = new Set(req.user ? (await Like.find({ kind: 'page', userId: req.user._id, targetId: { $in: items.map(p => p._id) } }, 'targetId').lean()).map(l => String(l.targetId)) : []);
    const last = items[items.length - 1];
    res.json({
      items: items.map(p => P.pageOut(p, { owner: owners.get(String(p.ownerId)) || null, createdAt: p.createdAt, src: P.contentSrc(p, MCE_URL),
        liked: likedSet.has(String(p._id)), mine: !!(req.user && String(req.user._id) === String(p.ownerId)) })),
      next: more && last ? { before: last.createdAt.toISOString(), id: String(last._id) } : null,
    });
  }));
  app.get('/api/pages/mine', requireUser, asyncH(async (req, res) => {
    const rows = await Page.find({ ownerId: req.user._id }).sort('-updatedAt').lean();
    res.json({ limit: P.LIMIT, unlimited: Fees.isFree(req.user), fee: feeFor(req.user), pages: rows.map(p => P.pageOut(p, { unpaid: !!p.unpaid })) });
  }));
  app.get('/api/pages/check', asyncH(async (req, res) => {
    const kind = req.query.kind === 'business' ? 'business' : 'page', slug = String(req.query.slug || '').toLowerCase();
    const problem = P.slugProblem(slug);
    if (problem) return res.json({ ok: false, problem });
    res.json(await Page.exists({ kind, slug }) ? { ok: false, problem: 'That name is taken' } : { ok: true });
  }));
  // What an owner can show on a page: their Flash2 movies and their Magic Cat Engine projects
  app.get('/api/pages/sources', requireUser, asyncH(async (req, res) => {
    const [movies, projects] = await Promise.all([
      FlashMovie.find({ userId: req.user._id }, 'name published updatedAt').sort('-updatedAt').lean(),
      Project.find({ userId: req.user._id, data: { $ne: null } }, 'name isProfile source updatedAt').sort('-updatedAt').lean(),
    ]);
    res.json({ movies: movies.map(m => ({ id: String(m._id), name: m.name, published: !!m.published, updatedAt: m.updatedAt })),
      projects: projects.map(p => ({ id: String(p._id), name: p.name, isProfile: !!p.isProfile, ai: p.source === 'ai', updatedAt: p.updatedAt })) });
  }));
  // ── "Build it with AI": a prompt -> two Flash2 movies (wide + phone) shown on the page ──
  // Shares the 5-a-day AI allowance with AI profiles (lib/aiDesign.js).
  app.get('/api/pages/ai-quota', requireUser, asyncH(async (req, res) => res.json(await aiDesign.quotaFor(req.user, aiNetworks.networkKey(req.ip)))));
  // Attachments for it (photos, music, a style picture): one file per request, raw body, saved in the
  // member's media folder (shared with Magic Cat Engine, which serves /media). Checked by its first bytes.
  const aiFileLimit = rateLimit({ windowMs: 60 * 60_000, max: 40, keyFn: req => 'pgaf:' + req.user._id, message: 'That’s a lot of uploads — please try again later.' });
  const MB = 1024 * 1024, IMAGE_MAX = 6 * MB, AUDIO_MAX = 20 * MB, VIDEO_MAX = 100 * MB, STORAGE_MAX = 1024 * MB; // storage: same 1 GB as Magic Cat Engine
  function videoType(b) {
    if (b.length > 12 && b.toString('latin1', 4, 8) === 'ftyp') return b.toString('latin1', 8, 12) === 'qt  ' ? 'mov' : 'mp4';
    if (b.length > 4 && b.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
    return null;
  }
  function audioType(b) {
    if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE') return 'wav';
    if (b.length > 4 && b.toString('latin1', 0, 4) === 'OggS') return 'ogg';
    if (b.length > 12 && b.toString('latin1', 4, 8) === 'ftyp') return 'm4a';
    if (b.length > 3 && (b.toString('latin1', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0))) return 'mp3';
    return null;
  }
  const dirSize = dir => { try { return fs.readdirSync(dir).reduce((s, n) => { try { return s + fs.statSync(path.join(dir, n)).size; } catch (e) { return s; } }, 0); } catch (e) { return 0; } };
  app.post('/api/pages/ai-file', requireUser, aiFileLimit, express.raw({ type: () => true, limit: VIDEO_MAX }), asyncH(async (req, res) => {
    const kind = ['audio', 'video'].includes(req.query.kind) ? req.query.kind : 'image', audio = kind === 'audio', buf = req.body;
    if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'No file received' });
    if (kind === 'image' && buf.length > IMAGE_MAX) return res.status(413).json({ error: 'That image is too large (6 MB max)' });
    if (audio && buf.length > AUDIO_MAX) return res.status(413).json({ error: 'That track is too large (20 MB max)' });
    const ext = kind === 'video' ? videoType(buf) : audio ? audioType(buf) : imageType(buf);
    if (!ext) return res.status(415).json({ error: kind === 'video' ? 'Please choose an MP4, MOV or WebM video' : audio ? 'Please choose an MP3, M4A, WAV or OGG file' : 'Please choose a JPG, PNG or WebP image' });
    const dir = path.join(MEDIA_ROOT, String(req.user._id));
    if (dirSize(dir) + buf.length > STORAGE_MAX) return res.status(413).json({ error: 'Your storage is full (1 GB) — delete some files in Magic Cat Engine first' });
    const shown = String(req.query.name || (kind === 'video' ? 'video' : audio ? 'track' : 'photo')).replace(/[\r\n]+/g, ' ').slice(0, 120);
    const base = shown.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^a-z0-9._-]/gi, '_').slice(0, 60) || 'file';
    const name = `ai-${base}_${Date.now()}.${ext}`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), buf);
    res.json({ url: `${PUBLIC_URL}/media/${req.user._id}/${encodeURIComponent(name)}`, name: shown });
  }));
  const aiLimit = rateLimit({ windowMs: 60 * 60_000, max: 10, keyFn: req => 'pgai:' + req.user._id, message: 'That’s a lot of AI designs in an hour — please try again later.' });
  app.post('/api/pages/:id/ai', requireUser, aiLimit, asyncH(async (req, res) => {
    const p = await loadOwned(req, res); if (!p) return;
    if (p.unpaid && !(await Fees.sync(p).catch(() => false))) return res.status(402).json({ error: `Publish your ${p.kind === 'business' ? 'business' : 'page'} first (${Fees.feeText()}), then the AI can build it.` });
    let prompt = String(req.body.prompt || '').trim().slice(0, 2000);
    const fromSite = !!(req.body.media && String(req.body.media.website || '').trim());
    if (prompt.length < 10 && fromSite) prompt = `Build our ${p.kind === 'business' ? 'business page' : 'page'} from our website.`;
    if (prompt.length < 10) return res.status(400).json({ error: 'Tell the AI a little about it first — or give it your website to read.' });
    const off = aiDesign.available(); if (off) return res.status(503).json({ error: off });
    let attached;
    try { attached = aiDesign.mediaBlocks(req.user, req.body.media); }
    catch (e) { return res.status(e.status || 400).json({ error: e.message || 'Those attachments could not be used' }); }
    const netKey = aiNetworks.networkKey(req.ip);
    // kept even if the build fails, for a retry
    await Page.updateOne({ _id: p._id }, { $set: { aiPrompt: prompt, aiMedia: attached.used }, $unset: { aiPending: 1 } });
    const claimed = await aiDesign.claim(req.user, netKey);
    if (!claimed.ok) return res.status(claimed.status).json({ error: claimed.error, quota: claimed.quota });
    try {
      if (attached.used.website) await aiDesign.addWebsite(req.user, attached, attached.used.website); // "build it from my website"
      const i = p.info || {}, biz = p.kind === 'business';
      const facts = [`Name: ${p.name}`, biz && i.category && `Category: ${i.category}`, i.description && `Short description: ${i.description}`,
        i.website && `Website: ${i.website}`, biz && (i.address || i.phone || i.email || (i.hours && i.hours.length)) && 'Address, phone, email and opening hours are shown automatically on the contact screen — don’t repeat them in the sections.']
        .filter(Boolean).join('\n');
      const design = flash2.pickDesign(); // a fresh random look, layout and game for every build
      const raw = await aiDesign.askSpec(p.kind, `Design ${biz ? 'my business page' : 'my page'} from this:\n\n${prompt}\n\nWhat our-stuff.ca already knows:\n${facts}`, attached.blocks, design);
      raw.name = p.name; // the page's own name wins
      const logo = /^https:\/\/[^\s"'<>\\]+$/.test(i.logo || '') ? i.logo : '';
      const spec = flash2.cleanSpec(raw, Object.assign(aiDesign.allowedMedia(attached.used), { picture: logo, pictureIsLogo: !!logo }),
        { name: p.name, username: req.user.username }, p.kind, design);
      const stamp = new Date().toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Halifax' });
      const ctx = Object.assign(P.movieContext(p), { username: req.user.username, title: p.name + ' — AI ' + (biz ? 'business' : 'page') + ' · ' + stamp });
      const [wide, phone] = await Promise.all(['wide', 'phone'].map(lay =>
        FlashMovie.create({ userId: req.user._id, name: ctx.title + (lay === 'wide' ? '' : ' (phone)'), data: flash2.buildMovie(spec, lay, ctx), published: true })));
      await Page.updateOne({ _id: p._id }, { $set: { content: { source: 'flash', movieId: wide._id, phoneMovieId: phone._id } } });
      res.json({ ok: true, url: P.urlOf(p), movies: { wide: String(wide._id), phone: String(phone._id), name: ctx.title }, quota: await aiDesign.quotaFor(req.user, netKey) });
    } catch (e) {
      console.error('[pages AI]', e.message);
      await aiDesign.release(req.user, claimed); // failed builds don't count
      res.status(e.status && e.status < 600 ? e.status : 500).json({ error: e.status ? e.message : 'The AI builder hit a snag — please try again.' });
    }
  }));
  const createLimit = rateLimit({ windowMs: 60 * 60_000, max: 20, keyFn: req => 'pg:' + req.user._id, message: 'You’ve created a lot of pages — try again later.' });
  app.post('/api/pages', requireUser, createLimit, asyncH(async (req, res) => {
    const kind = req.body.kind === 'business' ? 'business' : 'page';
    const name = String(req.body.name || '').trim().slice(0, 80), slug = String(req.body.slug || '').toLowerCase().trim();
    if (name.length < 2) return res.status(400).json({ error: 'Give it a name' });
    const problem = P.slugProblem(slug); if (problem) return res.status(400).json({ error: problem });
    // admins create as many as they like, free; every member's first page or business is free;
    // after that each one pays the fee
    const admin = Fees.isFree(req.user);
    if (!admin && await Page.countDocuments({ ownerId: req.user._id, kind }) >= P.LIMIT)
      return res.status(400).json({ error: `You can have up to ${P.LIMIT} ${kind === 'business' ? 'businesses' : 'pages'}. Delete one to make another.` });
    const freeAt = admin ? null : await Fees.claimFreePage(req.user);
    const free = admin || !!freeAt;
    if (!free && !Fees.available()) return res.status(503).json({ error: 'Payments are unavailable right now — please try again later.' });
    const doc = { kind, slug, name, ownerId: req.user._id, info: P.cleanInfo(kind, req.body.info) };
    if (freeAt) Object.assign(doc, { paidAt: freeAt, payment: { free: true } }); // their free one
    if (!free) {
      doc.unpaid = true;
      // "Build it with AI" filled in on the create form: run it as soon as it's paid for
      const ai = req.body.ai || {}, site = !!(ai.media && String(ai.media.website || '').trim());
      const prompt = String(ai.prompt || '').trim().slice(0, 2000) || (site ? `Build our ${kind === 'business' ? 'business page' : 'page'} from our website.` : '');
      if (prompt.length >= 10) {
        let used = null; try { used = aiDesign.mediaBlocks(req.user, ai.media).used; } catch (e) { /* attachments are optional */ }
        Object.assign(doc, { aiPrompt: prompt, aiMedia: used, aiPending: true });
      }
    }
    let p;
    try { p = await Page.create(doc); }
    catch (e) {
      await Fees.releaseFreePage(req.user, freeAt); // not created, so the free one isn't used up
      if (e.code === 11000) return res.status(409).json({ error: 'That name is taken' }); throw e;
    }
    let pay = null;
    if (!free) {
      try { pay = await Fees.checkout(p, req.user); }
      catch (e) { console.error('[pages fee] checkout', e.message); await Page.deleteOne({ _id: p._id }); return res.status(e.status || 502).json({ error: e.status ? e.message : 'We couldn’t start the payment — please try again.' }); }
    }
    res.json({ ok: true, page: P.pageOut(p), edit: P.urlOf(p) + '/edit', pay });
  }));
  // Pay for an unpaid page (again — e.g. after cancelling at Stripe) -> a fresh Checkout URL
  const payLimit = rateLimit({ windowMs: 60 * 60_000, max: 20, keyFn: req => 'pgpay:' + req.user._id, message: 'Please try again later.' });
  app.post('/api/pages/:id/checkout', requireUser, payLimit, asyncH(async (req, res) => {
    const p = await loadOwned(req, res); if (!p) return;
    if (!p.unpaid || await Fees.sync(p)) return res.json({ paid: true, url: P.urlOf(p) });
    try { res.json({ url: await Fees.checkout(p, req.user) }); }
    catch (e) { console.error('[pages fee] checkout', e.message); res.status(e.status || 502).json({ error: e.status ? e.message : 'We couldn’t start the payment — please try again.' }); }
  }));
  // Unpaid pages are let go after a couple of days (their names become free again)
  const sweep = () => Fees.sweep().then(n => { if (n) console.log('[pages fee] removed', n, 'unpaid page(s)'); }, e => console.error('[pages fee] sweep', e.message));
  setTimeout(sweep, 60_000); setInterval(sweep, 60 * 60_000).unref();
  app.put('/api/pages/:id', requireUser, asyncH(async (req, res) => {
    const p = await loadOwned(req, res); if (!p) return;
    const set = {};
    if (req.body.name !== undefined) { const n = String(req.body.name).trim().slice(0, 80); if (n.length < 2) return res.status(400).json({ error: 'Give it a name' }); set.name = n; }
    if (req.body.info !== undefined) { const keepLogo = p.info && p.info.logo; set.info = Object.assign(P.cleanInfo(p.kind, req.body.info), keepLogo ? { logo: keepLogo } : {}); }
    if (req.body.content !== undefined) {
      const c = req.body.content || {}, src = c.source;
      if (src === 'flash') {
        const m = validId(c.movieId) && await FlashMovie.findOne({ _id: c.movieId, userId: req.user._id });
        if (!m) return res.status(400).json({ error: 'Pick one of your Flash2 movies' });
        if (!m.published) { m.published = true; await m.save(); } // a page is public, so the movie is too
        set.content = { source: 'flash', movieId: m._id };
        if (c.phoneMovieId) { // optional portrait version for phones
          const ph = validId(c.phoneMovieId) && await FlashMovie.findOne({ _id: c.phoneMovieId, userId: req.user._id });
          if (!ph) return res.status(400).json({ error: 'Pick one of your Flash2 movies for phones' });
          if (!ph.published) { ph.published = true; await ph.save(); }
          if (String(ph._id) !== String(m._id)) set.content.phoneMovieId = ph._id;
        }
      } else if (src === 'project') {
        const pr = validId(c.projectId) && await Project.findOne({ _id: c.projectId, userId: req.user._id, data: { $ne: null } }, '_id');
        if (!pr) return res.status(400).json({ error: 'Pick one of your Magic Cat Engine pages' });
        set.content = { source: 'project', projectId: pr._id };
      } else set.content = { source: 'none' };
    }
    await Page.updateOne({ _id: p._id }, { $set: set });
    res.json({ ok: true, url: P.urlOf(p) });
  }));
  app.delete('/api/pages/:id', requireUser, asyncH(async (req, res) => {
    const p = await loadOwned(req, res); if (!p) return;
    await Promise.all([Page.deleteOne({ _id: p._id }), PageFollow.deleteMany({ pageId: p._id }), require('../models/Like').deleteMany({ kind: 'page', targetId: p._id })]);
    res.json({ ok: true });
  }));
  const logoLimit = rateLimit({ windowMs: 60 * 60_000, max: 30, keyFn: req => 'lg:' + req.user._id, message: 'Too many logo changes — try again later.' });
  app.post('/api/pages/:id/logo', requireUser, logoLimit, express.raw({ type: () => true, limit: '3mb' }), asyncH(async (req, res) => {
    const p = await loadOwned(req, res); if (!p) return;
    try { res.json(await P.saveLogo(p, req.body)); } catch (e) { if (e && e.status) return res.status(e.status).json({ error: e.message }); throw e; }
  }));
  app.post('/api/pages/:id/follow', requireUser, asyncH(async (req, res) => {
    const p = validId(req.params.id) ? await Page.findById(req.params.id) : null;
    if (!p || p.hidden || p.unpaid) return res.status(404).json({ error: 'Page not found' });
    try { await PageFollow.create({ pageId: p._id, userId: req.user._id }); await Page.updateOne({ _id: p._id }, { $inc: { followers: 1 } }); analytics.event(p._id, 'follows'); }
    catch (e) { if (e.code !== 11000) throw e; }
    res.json({ following: true, followers: (await Page.findById(p._id, 'followers').lean()).followers });
  }));
  app.post('/api/pages/:id/unfollow', requireUser, asyncH(async (req, res) => {
    const p = validId(req.params.id) ? await Page.findById(req.params.id) : null;
    if (!p) return res.status(404).json({ error: 'Page not found' });
    const r = await PageFollow.deleteOne({ pageId: p._id, userId: req.user._id });
    if (r.deletedCount) { await Page.updateOne({ _id: p._id, followers: { $gt: 0 } }, { $inc: { followers: -1 } }); analytics.event(p._id, 'unfollows'); }
    res.json({ following: false, followers: (await Page.findById(p._id, 'followers').lean()).followers });
  }));
  // Business contact form -> the owner's our-stuff.ca inbox (anyone can write; rate-limited)
  const contactLimit = rateLimit({ windowMs: 60 * 60_000, max: 5, keyFn: req => 'bc:' + req.ip, message: 'You’ve sent a few messages already — please try again later.' });
  app.post('/api/pages/:id/contact', contactLimit, asyncH(async (req, res) => {
    const p = validId(req.params.id) ? await Page.findById(req.params.id) : null;
    if (!p || p.hidden || p.unpaid || p.kind !== 'business') return res.status(404).json({ error: 'Business not found' });
    const name = String(req.body.name || '').trim().slice(0, 100), email = String(req.body.email || '').trim().slice(0, 200), message = String(req.body.message || '').trim().slice(0, 4000);
    if (!name || !message || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Please fill in your name, a valid email and a message' });
    await DbRecord.create({ userId: p.ownerId, collection: 'contactMessages', data: { name, email, message, via: p.name + ' (our-stuff.ca' + P.urlOf(p) + ')' } });
    analytics.event(p._id, 'messages');
    push(p.ownerId, 'contact', { name, preview: message.slice(0, 140) });
    res.json({ ok: true });
  }));
};
