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
const Plans = require('../lib/plans');
const likes = require('../lib/likes');
const analytics = require('../lib/analytics');
const Art = require('../lib/articleMovie');
const feedMix = require('../lib/feedMix');
const Game = require('../lib/gameBuilder');
const Movie = require('../lib/movieBuilder');
const Apps = require('../lib/appBuilder');
const Movies = require('../lib/movies');
const Jobs = require('../lib/movieJobs');
const siteScan = require('../lib/siteScan');
const ArtAI = require('../lib/articleArt');
const Tidy = require('../lib/articleTidy');
const wordDoc = require('../lib/wordDoc');
const Posts = require('../lib/posts');
const Tags = require('../lib/tags');
const Comments = require('../lib/comments');
const Comment = require('../models/Comment');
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
  // "Uses 1 of the 4 pages left in your plan": for beside a Create button
  const planLine = async (user, kind) => Plans.line(await Plans.standing(user), kind);
  app.get(['/pages/new', '/business/new'], asyncH(async (req, res) => {
    if (!req.user) return res.redirect('/login?return=' + encodeURIComponent(req.path));
    if (!req.user.username) return res.redirect('/welcome');
    send(res, views.pageEditor({ viewer: viewerOf(req), kind: req.path.startsWith('/pages') ? 'page' : 'business', page: null, categories: P.CATEGORIES, days: P.DAYS, mce: MCE_URL, cost: await planLine(req.user, 'page') }));
  }));
  app.get('/:seg(pages|business)/:slug/edit', asyncH(async (req, res, next) => {
    const kind = kindOf(req.params.seg), p = await Page.findOne({ kind, slug: String(req.params.slug).toLowerCase() });
    if (!p) return next();
    if (!req.user) return res.redirect('/login?return=' + encodeURIComponent(req.originalUrl));
    if (!isOwner(req, p)) return send(res, views.notFound({ viewer: viewerOf(req), message: 'Only the owner can edit this page.' }), 403);
    send(res, views.pageEditor({ viewer: viewerOf(req), kind, page: editable(p), categories: P.CATEGORIES, days: P.DAYS, mce: MCE_URL }));
  }));
  app.get('/:seg(pages|business)/:slug', asyncH(async (req, res, next) => {
    const kind = kindOf(req.params.seg), p = await Page.findOne({ kind, slug: String(req.params.slug).toLowerCase() });
    if (!p) return next();
    const owner = await User.findById(p.ownerId);
    const staff = mod.isStaff(req.user), mine = isOwner(req, p);
    if (!owner || (mod.isBanned(owner) && !staff)) return send(res, views.notFound({ viewer: viewerOf(req), message: 'This page’s owner is suspended.' }), 404);
    if (p.hidden && !mine && !staff) return send(res, views.notFound({ viewer: viewerOf(req), message: 'This page was removed by our moderators.' }), 404);
    if (p.unpaid && !mine && !staff) return next(); // not published yet: as if it didn't exist
    const counted = p.unpaid ? false : await countPageView(req, p).catch(() => false);
    const following = req.user ? !!(await PageFollow.exists({ pageId: p._id, userId: req.user._id })) : false;
    const liked = await likes.isLiked(req.user, 'page', p._id);
    send(res, views.pageView({
      viewer: viewerOf(req), mine, following,
      page: Object.assign(editable(p), { views: (p.views || 0) + (counted ? 1 : 0), followers: p.followers || 0, likes: p.likes || 0, liked, hidden: p.hidden, hiddenReason: p.hiddenReason || '' }),
      owner: { username: owner.username, name: owner.name || owner.username, picture: owner.picture || '' },
      src: P.contentSrc(p, MCE_URL), phoneSrc: P.phoneSrc(p, MCE_URL), days: P.DAYS,
    }));
  }));
  function editable(p) {
    const i = p.info || {};
    return { id: String(p._id), tags: p.tags || [], kind: p.kind, slug: p.slug, name: p.name, url: P.urlOf(p), aiPrompt: p.aiPrompt || '', aiMedia: p.aiMedia || null,
      content: { source: (p.content && p.content.source) || 'none', movieId: p.content && p.content.movieId ? String(p.content.movieId) : '', phoneMovieId: p.content && p.content.phoneMovieId ? String(p.content.phoneMovieId) : '', projectId: p.content && p.content.projectId ? String(p.content.projectId) : '' },
      info: { description: i.description || '', category: i.category || '', address: i.address || '', phone: i.phone || '', website: i.website || '', email: i.email || '', logo: i.logo || '',
        hours: (i.hours || []).map(h => ({ day: h.day, open: h.open, close: h.close, closed: !!h.closed })) } };
  }

  // ── API ──
  app.get('/api/pages', asyncH(async (req, res) => {
    const kind = ['business', 'article', 'game'].includes(req.query.kind) ? req.query.kind : 'page', q = String(req.query.q || '').trim().slice(0, 60);
    const where = { kind, hidden: { $ne: true }, unpaid: { $ne: true }, ownerId: { $nin: await bannedOwners() } };
    if (kind === 'game') where['content.source'] = 'flash'; // made, not still being made
    if (q) { const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); where.$or = [{ name: re }, { slug: re }, { 'info.description': re }, { 'info.category': re }, { 'info.address': re }]; }
    if (kind === 'business' && P.CATEGORIES.includes(req.query.category)) where['info.category'] = req.query.category;
    if (kind === 'game' && Game.GENRES.includes(req.query.category)) where['info.category'] = req.query.category;
    if (req.query.owner) { const o = await User.findOne({ username: String(req.query.owner).toLowerCase() }, '_id'); where.ownerId = o ? o._id : null; }
    const rows = await Page.find(where).sort(kind === 'article' ? { createdAt: -1 } : { followers: -1, views: -1, updatedAt: -1 }).limit(60).lean(); // articles: newest first
    const owners = await ownersOf(rows);
    res.json(rows.map(p => P.pageOut(p, { owner: owners.get(String(p.ownerId)) || null, ready: p.content && p.content.source !== 'none' })));
  }));
  // The front page feed: published pages and businesses, newest first, 12 at a time.
  // ?kind=page|business, and ?before=<ISO date>&id=<page id> from the previous batch's `next`.
  // The front page feed (lib/feedMix.js): most liked this week, most popular this week, made by the team
  // and random, woven together. ?kind=page|business|article, ?seed=<this visit's mix>&page=<n>, 12 at a time.
  app.get('/api/feed', asyncH(async (req, res) => {
    const kind = ['page', 'business', 'article', 'game', 'post'].includes(req.query.kind) ? req.query.kind : '';
    const seed = /^[a-z0-9]{4,16}$/.test(String(req.query.seed || '')) ? String(req.query.seed) : Math.random().toString(36).slice(2, 10);
    const n = Math.max(0, Math.min(500, parseInt(req.query.page, 10) || 0));
    if (req.query.tag !== undefined) { // one hashtag's page: ?tag=<tag>&sort=new|top
      const tag = Tags.cleanTag(req.query.tag); if (!tag) return res.json({ items: [], next: null });
      const r = await Tags.pagesWith(tag, { kind, sort: req.query.sort === 'top' ? 'top' : 'new', n, size: 12 });
      return res.json({ items: await feedItems(req, r.rows), next: r.more ? { seed, page: n + 1 } : null });
    }
    const pick = await feedMix.page(kind, seed, n, 12);
    const byId = new Map((await Page.find({ _id: { $in: pick.ids.map(x => x.id) }, hidden: { $ne: true }, unpaid: { $ne: true } }).lean()).map(p => [String(p._id), p]));
    const items = pick.ids.map(x => byId.get(x.id) && Object.assign(byId.get(x.id), { _why: x.why })).filter(Boolean); // (removed since the mix was made: skipped)
    res.json({ items: await feedItems(req, items), next: pick.more ? { seed, page: n + 1 } : null });
  }));
  // ── hashtags (lib/tags.js): our-stuff.ca/hashtag/<tag>, and /hashtags to search and browse them ──
  app.get('/api/tags', rateLimit({ windowMs: 60_000, max: 120 }), asyncH(async (req, res) => {
    const limit = Math.max(1, Math.min(60, parseInt(req.query.limit, 10) || 10));
    res.json({ tags: await Tags.find({ sort: req.query.sort === 'popular' ? 'popular' : 'trending', q: String(req.query.q || '').slice(0, 60), limit }) });
  }));
  app.get('/hashtags', (req, res) => send(res, views.hashtags({ viewer: viewerOf(req), q: String(req.query.q || '').slice(0, 60) })));
  app.get('/hashtag/:tag', (req, res) => {
    const tag = Tags.cleanTag(req.params.tag);
    if (!tag) return res.redirect('/hashtags');
    if (tag !== req.params.tag) return res.redirect('/hashtag/' + encodeURIComponent(tag));
    send(res, views.home({ viewer: viewerOf(req), mce: MCE_URL, tag }));
  });
  // pages, posts… as the feed shows them
  async function feedItems(req, items) {
    const owners = await ownersOf(items), apps = items.filter(p => p.content && p.content.app), names = new Map(apps.length ? (await FlashMovie.find({ _id: { $in: apps.map(p => p.content.movieId) } }, 'name').lean()).map(m => [String(m._id), m.name]) : []);
    const likedSet = new Set(req.user ? (await Like.find({ kind: 'page', userId: req.user._id, targetId: { $in: items.map(p => p._id) } }, 'targetId').lean()).map(l => String(l.targetId)) : []);
    return items.map(p => P.pageOut(p, { owner: owners.get(String(p.ownerId)) || null, createdAt: p.createdAt, src: P.contentSrc(p, MCE_URL), why: p._why,
      ...(p.content && p.content.app && names.has(String(p.content.movieId)) ? { app: { name: names.get(String(p.content.movieId)), shape: p.content.app, still: MCE_URL + '/flash/play/' + p.content.movieId + '?still=1' } } : {}),
      liked: likedSet.has(String(p._id)), mine: !!(req.user && String(req.user._id) === String(p.ownerId)) }));
  }
  app.get('/api/pages/mine', requireUser, asyncH(async (req, res) => {
    const rows = await Page.find({ ownerId: req.user._id }).sort('-updatedAt').lean();
    res.json({ pages: rows.map(p => P.pageOut(p, { unpaid: !!p.unpaid })) });
  }));
  app.get('/api/pages/check', asyncH(async (req, res) => {
    const kind = ['business', 'article', 'game'].includes(req.query.kind) ? req.query.kind : 'page', slug = String(req.query.slug || '').toLowerCase();
    const problem = P.slugProblem(slug);
    if (problem) return res.json({ ok: false, problem });
    res.json(await Page.exists({ kind, slug }) ? { ok: false, problem: 'That name is taken' } : { ok: true });
  }));
  // What an owner can show on a page: their Flash2 movies and their Magic Cat Engine projects
  app.get('/api/pages/sources', requireUser, asyncH(async (req, res) => {
    const [movies, projects] = await Promise.all([
      FlashMovie.find({ userId: req.user._id, notReady: { $ne: true } }, 'name published updatedAt').sort('-updatedAt').lean(),
      Project.find({ userId: req.user._id, data: { $ne: null } }, 'name isProfile source updatedAt').sort('-updatedAt').lean(),
    ]);
    res.json({ movies: movies.map(m => ({ id: String(m._id), name: m.name, published: !!m.published, updatedAt: m.updatedAt })),
      projects: projects.map(p => ({ id: String(p._id), name: p.name, isProfile: !!p.isProfile, ai: p.source === 'ai', updatedAt: p.updatedAt })) });
  }));
  // ── "Build it with AI": a prompt -> two Flash2 movies (wide + phone) shown on the page ──
  // Shares the 5-a-day AI allowance with AI profiles (lib/aiDesign.js).
  app.get('/api/pages/ai-quota', requireUser, asyncH(async (req, res) => res.json(await aiDesign.quotaFor(req.user))));
  // Attachments for it (photos, music, a style picture): one file per request, raw body, saved in the
  // member's media folder (shared with Magic Cat Engine, which serves /media). Checked by its first bytes.
  const aiFileLimit = rateLimit({ windowMs: 60 * 60_000, max: 120, keyFn: req => 'pgaf:' + req.user._id, message: 'That’s a lot of uploads — please try again later.' });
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
  const saveUpload = prefix => asyncH(async (req, res) => {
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
    const name = `${prefix}${base}_${Date.now()}.${ext}`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), buf);
    res.json({ url: `${PUBLIC_URL}/media/${req.user._id}/${encodeURIComponent(name)}`, name: shown });
  });
  app.post('/api/pages/ai-file', requireUser, aiFileLimit, express.raw({ type: () => true, limit: VIDEO_MAX }), saveUpload('ai-'));
  // Is it really an MP3? After any ID3 tag (title, cover art…) there has to be an MPEG layer III frame
  function isMP3(b) {
    let i = 0;
    if (b.length > 10 && b.toString('latin1', 0, 3) === 'ID3') i = 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127));
    for (const end = Math.min(b.length - 3, i + 8192); i < end; i++) // (some files pad the gap with zeros)
      if (b[i] === 0xff && (b[i + 1] & 0xe6) === 0xe2 && (b[i + 1] & 0x18) !== 0x08 && (b[i + 2] & 0xf0) !== 0xf0 && (b[i + 2] & 0x0c) !== 0x0c) return true;
    return false;
  }
  // photos, videos and MP3s for posts (the same, kept apart so they can be deleted with their post)
  const postFileLimit = rateLimit({ windowMs: 60 * 60_000, max: 120, keyFn: req => 'postf:' + req.user._id, message: 'That’s a lot of uploads — please try again later.' });
  app.post('/api/posts/file', requireUser, postFileLimit, express.raw({ type: () => true, limit: VIDEO_MAX }),
    (req, res, next) => (req.query.kind === 'audio' && !(Buffer.isBuffer(req.body) && isMP3(req.body)) ? res.status(415).json({ error: 'That isn’t an MP3 file' }) : next()), saveUpload(Posts.FILE_PREFIX));
  // video and music the Flash2 studio (/flash, ourstuff/flash.js) keeps outside the movie
  const flashFileLimit = rateLimit({ windowMs: 60 * 60_000, max: 60, keyFn: req => 'flf:' + req.user._id, message: 'That’s a lot of uploads — please try again later.' });
  app.post('/api/flash/file', requireUser, flashFileLimit, express.raw({ type: () => true, limit: VIDEO_MAX }), saveUpload('flash-'));
  const aiLimit = rateLimit({ windowMs: 60 * 60_000, max: 10, keyFn: req => 'pgai:' + req.user._id, message: 'That’s a lot of AI designs in an hour — please try again later.' });
  app.post('/api/pages/:id/ai', requireUser, aiLimit, asyncH(async (req, res) => {
    const p = await loadOwned(req, res); if (!p) return;
    if (!['page', 'business'].includes(p.kind)) return res.status(400).json({ error: 'The AI builds pages and businesses here' });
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
    await Page.updateOne({ _id: p._id }, { $set: { aiPrompt: prompt, aiMedia: attached.used } });
    const claimed = await aiDesign.claim(req.user, netKey, 'build');
    if (!claimed.ok) return Plans.refuse(res, claimed);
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
      res.json({ ok: true, url: P.urlOf(p), movies: { wide: String(wide._id), phone: String(phone._id), name: ctx.title } });
    } catch (e) {
      console.error('[pages AI]', e.message);
      await aiDesign.release(req.user, claimed); // failed builds don't count
      res.status(e.status && e.status < 600 ? e.status : 500).json({ error: e.status ? e.message : 'The AI builder hit a snag — please try again.' });
    }
  }));
  // ── articles: our-stuff.ca/articles/<slug> — words and pictures, laid out by the AI as a Flash2 movie
  // in our-stuff.ca's own look (lib/articleMovie.js). Counted by the plan (lib/plans.js); the AI only arranges, never rewrites. Every article goes
  // through the format filter first (lib/articleTidy.js), and can start from a Word document (lib/wordDoc.js). ──
  app.get('/articles', (req, res) => send(res, views.pageDirectory({ viewer: viewerOf(req), kind: 'article', categories: [] })));
  app.get('/articles/new', asyncH(async (req, res) => {
    if (!req.user) return res.redirect('/login?return=' + encodeURIComponent('/articles/new'));
    if (!req.user.username) return res.redirect('/welcome');
    send(res, views.articleEditor({ viewer: viewerOf(req), article: null, cost: await planLine(req.user, 'article') }));
  }));
  app.get('/articles/:slug/edit', asyncH(async (req, res, next) => {
    const p = await Page.findOne({ kind: 'article', slug: String(req.params.slug).toLowerCase() });
    if (!p) return next();
    if (!req.user) return res.redirect('/login?return=' + encodeURIComponent(req.originalUrl));
    if (!isOwner(req, p)) return send(res, views.notFound({ viewer: viewerOf(req), message: 'Only the writer can edit this article.' }), 403);
    send(res, views.articleEditor({ viewer: viewerOf(req), article: Object.assign(articleOut(p), { filter: (p.article && p.article.filter) || null }) }));
  }));
  app.get('/articles/:slug', asyncH(async (req, res, next) => {
    const p = await Page.findOne({ kind: 'article', slug: String(req.params.slug).toLowerCase() });
    if (!p) return next();
    const owner = await User.findById(p.ownerId);
    const staff = mod.isStaff(req.user), mine = isOwner(req, p);
    if (!owner || (mod.isBanned(owner) && !staff)) return send(res, views.notFound({ viewer: viewerOf(req), message: 'This article’s writer is suspended.' }), 404);
    if (p.hidden && !mine && !staff) return send(res, views.notFound({ viewer: viewerOf(req), message: 'This article was removed by our moderators.' }), 404);
    const counted = await countPageView(req, p).catch(() => false);
    const liked = await likes.isLiked(req.user, 'page', p._id);
    send(res, views.articleView({ viewer: viewerOf(req), mine,
      article: Object.assign(articleOut(p), { views: (p.views || 0) + (counted ? 1 : 0), likes: p.likes || 0, liked, hidden: p.hidden, hiddenReason: p.hiddenReason || '' }),
      owner: { username: owner.username, name: owner.name || owner.username, picture: owner.picture || '' },
      src: P.contentSrc(p, MCE_URL), phoneSrc: P.phoneSrc(p, MCE_URL), plain: Art.plainHTML(p.article || {}, htmlEsc),
      sources: (p.article && p.article.citations && p.article.citations.length) ? Art.sourcesHTML(p.article.citations, htmlEsc) : '' }));
  }));
  const htmlEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function articleOut(p) {
    const a = p.article || {};
    return { id: String(p._id), tags: p.tags || [], slug: p.slug, title: p.name, url: P.urlOf(p), dek: a.dek || '', shownDek: (p.info && p.info.description) || '', text: a.text || '',
      images: (a.images || []).map(i => ({ url: i.url, name: i.name, caption: i.caption || '', ai: !!i.ai })), cover: a.cover || '', words: a.words || 0, minutes: Math.max(1, Math.round((a.words || 0) / 220)), citations: a.citations || [],
      createdAt: p.createdAt, updatedAt: p.updatedAt, laidOutBy: (a.layout && a.layout.by) || 'auto' };
    // (the editor always offers the AI layout; "laidOutBy" says which one the current version got)
  }
  // the writer's input -> { title, dek, text, blocks, images (with sizes), imageBlocks, coverIdx } or throws { status, message }
  function cleanArticle(user, body) {
    const title = String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, 120), dek = String(body.dek || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (title.length < 3) throw { status: 400, message: 'Give your article a title' };
    const text = String(body.text || '').replace(/\r/g, '').trim();
    if (text.length > Art.MAX_TEXT) throw { status: 413, message: `That’s a long one! Articles can be up to ${Art.MAX_TEXT.toLocaleString('en-CA')} characters.` };
    const found = Art.extractCitations(text), blocks = Art.blocksOf(found.body, 2); // links become [n] markers; a "Sources" list at the end becomes the citations
    if (found.body.length < 80 || !blocks.some(b => b.p)) throw { status: 400, message: 'Write a little more first — at least a paragraph.' };
    const list = (Array.isArray(body.images) ? body.images : []).slice(0, Art.MAX_IMAGES);
    const att = aiDesign.mediaBlocks(user, { images: list }, { images: Art.MAX_IMAGES }); // only pictures in their own media folder; gives sizes + what the AI looks at
    const capOf = new Map(list.map(i => [String(i && i.url), String((i && i.caption) || '').replace(/\s+/g, ' ').trim().slice(0, 100)]));
    const images = att.used.images.map(i => Object.assign({ url: i.url, name: i.name, w: i.w, h: i.h, caption: capOf.get(i.url) || '' }, ArtAI.isArt(i.url) ? { ai: true } : {})); // ai: drawn by the AI (labelled as such)
    const ci = images.findIndex(i => i.url === body.cover);
    return { title, dek, text, blocks, images, imageBlocks: att.blocks, coverIdx: ci >= 0 ? ci : null, useAI: body.ai !== false, cites: found.cites, words: Art.wordsOf(found.body) };
  }
  // AI layouts per member per day (formatting only, so separate from — and more generous than — the AI design allowance)
  const artAi = new Map();
  const artAiOk = user => { const now = Date.now(), k = String(user._id), list = (artAi.get(k) || []).filter(t => now - t < 864e5); artAi.set(k, list);
    if (Plans.isFree(user) || list.length < 5) { list.push(now); return true; } return false; };
  // ── the format filter ── the editor asks for the full clean-up before it publishes (a background job, like the
  // drawings); what came out is remembered here, so publishing knows it's done. Anything that arrives unfiltered
  // still gets the quick rules. { before, changes } stays with the article, so the writer can put their version back.
  const cleaned = new Map(), cleanUse = new Map(), hashOf = t => require('crypto').createHash('sha1').update(String(t)).digest('hex');
  const oneForm = t => String(t || '').replace(/\r/g, '').trim();
  function filterFor(user, body, prev) {
    const text = oneForm(body.text), k = user._id + hashOf(text), done = cleaned.get(k);
    if (prev && prev.hash === hashOf(text)) return { text, filter: prev };
    if (done) return { text, filter: done.filter };
    if (body.clean === false) return { text, filter: null };
    const r = Tidy.tidy(text); return { text: r.text, filter: r.changes.length ? { before: text, changes: r.changes, ai: false, hash: hashOf(r.text), at: new Date() } : null };
  }
  app.post('/api/articles/clean', requireUser, asyncH(async (req, res) => {
    const text = oneForm(req.body.text), title = String(req.body.title || '').trim().slice(0, 120);
    if (text.length < 80) return res.status(400).json({ error: 'Write a little more first — at least a paragraph.' });
    if (text.length > Art.MAX_TEXT) return res.status(413).json({ error: `That’s a long one! Articles can be up to ${Art.MAX_TEXT.toLocaleString('en-CA')} characters.` });
    const u = String(req.user._id), now = Date.now(), used = (cleanUse.get(u) || []).filter(t => now - t < 864e5),
      made = validId(req.body.id) ? await Page.findOne({ _id: req.body.id, ownerId: req.user._id, kind: 'article' }, 'spend').lean() : null, // (an article they're editing)
      on = await Plans.aiOn(req.user, made && made.spend) || !!(await Plans.standing(req.user)).items.article.left, full = !aiDesign.available() && on && (Plans.isFree(req.user) || used.length < 10);
    if (full) used.push(now); cleanUse.set(u, used);
    res.json({ job: artJob(req.user, async step => {
      step('Looking for repeats, leftovers and broken tables…');
      let r, note = full ? '' : on ? 'You’ve used today’s AI clean-ups, so only the quick checks were done.' : 'The quick checks were done. The full AI clean-up comes with the plan.';
      try { r = await Tidy.clean(title, text, !full); }
      catch (e) { console.error('[article filter]', e.message); r = Object.assign(Tidy.tidy(text), { ai: false }); note = 'The AI was busy, so only the quick checks were done.'; }
      const filter = r.changes.length ? { before: text, changes: r.changes, ai: r.ai, hash: hashOf(r.text), at: new Date() } : null;
      for (const [k, v] of cleaned) if (Date.now() - v.at > 6 * 3600_000) cleaned.delete(k);
      cleaned.set(u + hashOf(r.text), { at: Date.now(), filter });
      return { text: r.text, changes: r.changes, note };
    }) });
  }));
  // a Word document -> words, tables, charts and pictures for the editor (the pictures come back as data: the
  // browser shrinks and crops them, then saves them like any other)
  const wordLimit = rateLimit({ windowMs: 60 * 60_000, max: 30, keyFn: req => 'word:' + req.user._id, message: 'That’s a lot of documents in an hour — please try again later.' });
  app.post('/api/articles/word', requireUser, wordLimit, express.raw({ type: () => true, limit: wordDoc.MAX_FILE + 1024 }), asyncH(async (req, res) => {
    let w; try { w = wordDoc.read(req.body, String(req.query.name || '').slice(0, 200)); }
    catch (e) { if (!e.status) console.error('[word]', e.message); return res.status(e.status || 422).json({ error: e.status ? e.message : 'We couldn’t read that document. Open it in Word, save it again as .docx, and try once more.' }); }
    res.json(Object.assign(w, { pictures: w.pictures.map(p => ({ name: p.name, caption: p.caption, crop: p.crop, data: `data:${p.type};base64,${p.data.toString('base64')}` })), tooLong: w.text.length > Art.MAX_TEXT }));
  }));
  async function buildArticle(req, p, a) {
    let layout = null, note = '';
    const on = a.useAI && await Plans.aiOn(req.user, p.spend);
    if (on && !aiDesign.available() && artAiOk(req.user)) {
      try { layout = Art.cleanLayout(Object.assign(await Art.askLayout(a), a.coverIdx != null ? { cover: a.coverIdx } : {}), a.blocks, a.images.length, a.dek); }
      catch (e) { console.error('[articles AI]', e.message); note = 'The AI was busy, so it was laid out automatically — try “Update” later for the AI layout.'; }
    } else if (a.useAI) note = on ? 'You’ve used today’s AI layouts, so this one was laid out automatically.' : 'It was laid out automatically. AI layouts come with the plan.';
    if (!layout) layout = Art.autoLayout(a.blocks, a.images.length, a.dek, a.coverIdx);
    const citations = await checkCitations(a.cites, layout.mentions || []);
    const author = { name: req.user.name || req.user.username, username: req.user.username, picture: req.user.picture || '' };
    const date = new Date(p.createdAt || Date.now()).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Halifax' });
    const art = { title: a.title, dek: layout.dek, text: a.text, images: a.images, layout, author, date, citations };
    const name = 'Article · ' + a.title.slice(0, 60);
    const [wide, phone] = await Promise.all(['wide', 'phone'].map(lay => FlashMovie.create({ userId: req.user._id, name: name + (lay === 'wide' ? '' : ' (phone)'), data: Art.buildArticleMovie(art, lay, { title: name }), published: true })));
    const old = p.content && [p.content.movieId, p.content.phoneMovieId].filter(Boolean);
    await Page.updateOne({ _id: p._id }, { $set: { name: a.title, 'info.description': layout.dek || '', 'info.logo': a.images[layout.cover] ? a.images[layout.cover].url : '',
      content: { source: 'flash', movieId: wide._id, phoneMovieId: phone._id },
      article: { text: a.text, dek: a.dek, images: a.images, cover: a.images[layout.cover] ? a.images[layout.cover].url : '', layout, citations, words: a.words, filter: a.filter || null } } });
    if (old && old.length) await FlashMovie.deleteMany({ _id: { $in: old }, userId: req.user._id }); // the movies of the last version
    await Tags.sync(p._id);
    return { url: P.urlOf(p), laidOutBy: layout.by, note, citations: citations.length, cleaned: a.filter ? a.filter.changes.length : 0 };
  }
  // The article's citations: its links and source list (each link visited for its real title and site —
  // safely, see lib/siteScan.js — and flagged if it seems broken), then sources the AI found named in the text
  async function checkCitations(cites, mentions) {
    const list = cites.map(c => Object.assign({}, c));
    await Promise.all(list.filter(c => c.url).slice(0, 30).map(async c => {
      const m = await siteScan.pageMeta(c.url, 8000);
      if (m.ok) { c.site = m.site; if (m.type) c.type = m.type; if (c.kind === 'link' || !c.label) c.title = (c.label && c.kind === 'link' && c.label.length > 12 ? c.label : m.title) || m.title; }
      else if (/error 4(?:04|10)\b/.test(m.reason)) c.broken = true; // (slow sites and ones that turn robots away aren't broken)
    }));
    let n = list.reduce((x, c) => Math.max(x, c.n), 0);
    // (a named source that's already in the list — "according to Statistics Canada [1]" — isn't added twice)
    const low = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), known = list.map(c => low([c.label, c.title, c.site].join(' ')));
    mentions.forEach(m => { const k = low(m.source); if (!k || known.some(t => t.includes(k) || (k.length > 8 && k.includes(t.split(' ').slice(0, 3).join(' '))))) return;
      known.push(k); list.push({ n: ++n, kind: 'mention', source: m.source, quote: m.quote, paragraph: m.paragraph }); });
    return list.slice(0, 60).map(c => ({ n: c.n, kind: c.kind, url: c.url || '', title: c.title || c.label || c.source || '', label: c.label || '', site: c.site || '', type: c.type || '', broken: !!c.broken, quote: c.quote || '' }));
  }
  // ── "Let AI draw the pictures" (lib/articleArt.js): a matching set of vector illustrations, drawn in the
  // background (about a minute) while the editor checks in. In the plan only, so many a month (lib/plans.js INSIDE).
  const artJobs = new Map();
  function artJob(user, work, spent) { // (spent: given back if it fails)
    const id = require('crypto').randomBytes(9).toString('hex'), job = { owner: String(user._id), status: 'working', step: 'Reading your article…', at: Date.now() };
    artJobs.set(id, job);
    for (const [k, j] of artJobs) if (Date.now() - j.at > 30 * 60_000) artJobs.delete(k);
    work(s => { job.step = s; }).then(r => Object.assign(job, { status: 'done', result: r }), e => Object.assign(job, { status: 'failed', error: e.status ? e.message : 'The AI couldn’t draw that — please try again.' }))
      .then(() => { if (job.status === 'failed') { console.error('[article art]', job.error); return Plans.release(user, spent); } });
    return id;
  }
  app.post('/api/articles/illustrate', requireUser, asyncH(async (req, res) => {
    const off = aiDesign.available(); if (off) return res.status(503).json({ error: off });
    const title = String(req.body.title || '').trim().slice(0, 120), body = Art.extractCitations(String(req.body.text || '')).body;
    if (body.trim().length < 200) return res.status(400).json({ error: 'Write a bit more of your article first — the AI draws from what it says.' });
    const room = Math.max(0, Art.MAX_IMAGES - Math.max(0, Math.min(Art.MAX_IMAGES, parseInt(req.body.have, 10) || 0)));
    if (!room) return res.status(400).json({ error: `You already have ${Art.MAX_IMAGES} pictures — remove some to make room.` });
    const parts = Art.blocksOf(body, 2).filter(b => b.p).length;
    const count = Math.min(room, req.body.count === 'auto' || !req.body.count ? Math.max(2, Math.min(6, 1 + Math.ceil(parts / 3))) : Math.max(1, Math.min(6, parseInt(req.body.count, 10) || 3)));
    const may = await Plans.inside(req.user, 'artset'); if (!may.ok) return Plans.refuse(res, may);
    res.json({ job: artJob(req.user, step => ArtAI.illustrate(req.user, { title, dek: String(req.body.dek || '').slice(0, 200), text: body, count }, step), may), count });
  }));
  app.post('/api/articles/redraw', requireUser, asyncH(async (req, res) => {
    const off = aiDesign.available(); if (off) return res.status(503).json({ error: off });
    const brief = String(req.body.brief || req.body.caption || '').trim().slice(0, 700);
    if (brief.length < 5) return res.status(400).json({ error: 'Say what the picture should show.' });
    const may = await Plans.inside(req.user, 'redraw'); if (!may.ok) return Plans.refuse(res, may);
    res.json({ job: artJob(req.user, step => { step('Drawing it again…'); return ArtAI.redraw(req.user, { style: String(req.body.style || 'warm flat editorial illustration with soft gradients').slice(0, 400), brief, note: String(req.body.note || '').slice(0, 300), caption: String(req.body.caption || '').slice(0, 90) }); }, may) });
  }));
  app.get('/api/articles/illustrate/:job', requireUser, (req, res) => {
    const j = artJobs.get(String(req.params.job));
    if (!j || j.owner !== String(req.user._id)) return res.status(404).json({ error: 'That drawing job has finished or expired — try again.' });
    res.json({ status: j.status, step: j.step, error: j.error || '', result: j.status === 'done' ? j.result : null });
  });

  const artLimit = rateLimit({ windowMs: 60 * 60_000, max: 30, keyFn: req => 'art:' + req.user._id, message: 'You’ve published a lot in the last hour — please try again later.' });
  app.post('/api/articles', requireUser, artLimit, asyncH(async (req, res) => {
    if (!req.user.username) return res.status(400).json({ error: 'Choose a username first' });
    const f = filterFor(req.user, req.body);
    let a; try { a = Object.assign(cleanArticle(req.user, Object.assign({}, req.body, { text: f.text })), { filter: f.filter }); } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    const slug = String(req.body.slug || '').toLowerCase().trim(), problem = P.slugProblem(slug);
    if (problem) return res.status(400).json({ error: problem });
    if (!Plans.isFree(req.user) && await Page.countDocuments({ ownerId: req.user._id, kind: 'article' }) >= P.ARTICLE_LIMIT)
      return res.status(400).json({ error: `You can have up to ${P.ARTICLE_LIMIT} articles. Delete one to write another.` });
    if (await Page.exists({ kind: 'article', slug })) return res.status(409).json({ error: 'That address is taken — try another' });
    const spent = await Plans.spend(req.user, 'article'); if (!spent.ok) return Plans.refuse(res, spent);
    let p;
    try { p = await Page.create({ kind: 'article', slug, name: a.title, ownerId: req.user._id, info: { description: a.dek }, content: { source: 'none' }, article: { text: a.text, dek: a.dek, images: a.images }, spend: Plans.note(spent) }); }
    catch (e) { await Plans.release(req.user, spent); if (e.code === 11000) return res.status(409).json({ error: 'That address is taken — try another' }); throw e; }
    try { res.json(await buildArticle(req, p, a)); }
    catch (e) { await Page.deleteOne({ _id: p._id }); await Plans.release(req.user, spent); throw e; } // nothing half-made is left behind
  }));
  app.put('/api/articles/:id', requireUser, artLimit, asyncH(async (req, res) => {
    const p = await loadOwned(req, res); if (!p) return;
    if (p.kind !== 'article') return res.status(400).json({ error: 'That’s not an article' });
    const f = filterFor(req.user, req.body, p.article && p.article.filter);
    let a; try { a = Object.assign(cleanArticle(req.user, Object.assign({}, req.body, { text: f.text })), { filter: f.filter }); } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    res.json(await buildArticle(req, p, a));
  }));

  // ── games: our-stuff.ca/games/<slug> — Claude designs a Flash2 game from the member's prompt
  // (lib/gameBuilder.js), test-plays it, and it's shown like any other movie. Builds take a while, so they
  // run in the background and the game page shows progress. Counted by the plan (lib/plans.js). ──
  app.get('/games', (req, res) => send(res, views.pageDirectory({ viewer: viewerOf(req), kind: 'game', categories: Game.GENRES, category: String(req.query.category || '') })));
  app.get('/games/new', asyncH(async (req, res) => {
    if (!req.user) return res.redirect('/login?return=' + encodeURIComponent('/games/new'));
    if (!req.user.username) return res.redirect('/welcome');
    send(res, views.gameEditor({ viewer: viewerOf(req), cost: await planLine(req.user, 'game') }));
  }));
  app.get('/games/:slug', asyncH(async (req, res, next) => {
    const p = await Page.findOne({ kind: 'game', slug: String(req.params.slug).toLowerCase() });
    if (!p) return next();
    const owner = await User.findById(p.ownerId);
    const staff = mod.isStaff(req.user), mine = isOwner(req, p), ready = p.content && p.content.source === 'flash';
    if (!owner || (mod.isBanned(owner) && !staff)) return send(res, views.notFound({ viewer: viewerOf(req), message: 'This game’s maker is suspended.' }), 404);
    if (p.hidden && !mine && !staff) return send(res, views.notFound({ viewer: viewerOf(req), message: 'This game was removed by our moderators.' }), 404);
    if (!ready && !mine && !staff) return next(); // still being made: as if it didn't exist yet
    const counted = ready ? await countPageView(req, p).catch(() => false) : false;
    send(res, views.gameView({ viewer: viewerOf(req), mine,
      game: Object.assign(gameOut(p), { views: (p.views || 0) + (counted ? 1 : 0), likes: p.likes || 0, liked: await likes.isLiked(req.user, 'page', p._id), hidden: p.hidden, hiddenReason: p.hiddenReason || '' }),
      owner: { username: owner.username, name: owner.name || owner.username, picture: owner.picture || '' }, src: P.contentSrc(p, MCE_URL) }));
  }));
  function gameOut(p) {
    const g = p.game || {};
    return { id: String(p._id), tags: p.tags || [], slug: p.slug, name: p.name, url: P.urlOf(p), genre: (p.info && p.info.category) || '', description: (p.info && p.info.description) || '',
      howToPlay: (g.spec && g.spec.howToPlay) || '', prompt: g.prompt || '', status: g.status || 'ready', step: g.step || '', error: g.error || '', canUndo: !!g.prev,
      changes: (g.changes || []).slice(-5), createdAt: p.createdAt, ready: !!(p.content && p.content.source === 'flash') };
  }
  // the background build: design (or change) -> test-play -> movie -> live
  async function runGame(p, user, claimed, job) {
    const step = s => Page.updateOne({ _id: p._id }, { $set: { 'game.step': s } }).catch(() => {});
    try {
      const spec = job.change ? await Game.changeGame({ spec: p.game.spec, request: job.change }, step) : await Game.createGame({ prompt: job.prompt, title: job.title }, step);
      await step('Putting it on our-stuff.ca…');
      const keep = { title: spec.title, genre: spec.genre, description: spec.description, howToPlay: spec.howToPlay, background: spec.background, source: spec.source, script: spec.script };
      const name = job.title || p.name || spec.title;
      const movie = await FlashMovie.create({ userId: user._id, name: 'Game · ' + name, data: Game.buildMovie(spec, name), published: true });
      const fresh = await Page.findById(p._id), g = (fresh && fresh.game) || {};
      if (!fresh) { await FlashMovie.deleteOne({ _id: movie._id }); return; } // deleted while it was being made
      const oldMovie = fresh.content && fresh.content.movieId, olderMovie = g.prevMovie;
      await Page.updateOne({ _id: p._id }, { $set: {
        'info.description': spec.description, 'info.category': spec.genre, content: { source: 'flash', movieId: movie._id },
        'game.status': 'ready', 'game.step': '', 'game.error': '', 'game.spec': keep,
        'game.prev': g.spec || null, 'game.prevMovie': oldMovie || null, ...(job.change ? { 'game.changes': (g.changes || []).concat([{ request: job.change, at: new Date() }]).slice(-20), 'game.changeCount': (g.changeCount || 0) + 1 } : {}) } });
      await Tags.sync(p._id);
      if (olderMovie) await FlashMovie.deleteOne({ _id: olderMovie, userId: user._id }).catch(() => {}); // keep just the current and the one before (for undo)
      push(user._id, 'game', { name, url: P.urlOf(fresh), changed: !!job.change });
    } catch (e) {
      console.error('[games]', e.message);
      await aiDesign.release(user, claimed); // failed builds don't count
      await Page.updateOne({ _id: p._id }, { $set: { 'game.status': 'failed', 'game.step': '', 'game.error': e.status ? e.message : 'The AI builder hit a snag — please try again.' } }).catch(() => {});
      push(user._id, 'game', { name: p.name, url: P.urlOf(p), failed: true });
    }
  }
  // builds that were running when the server restarted won't finish
  (async () => {
    for (const p of await Page.find({ kind: 'game', 'game.status': 'building' }, 'ownerId spend game.spec')) {
      const r = await Page.updateOne({ _id: p._id, 'game.status': 'building' }, { $set: { 'game.status': 'failed', 'game.step': '', 'game.error': 'The build was interrupted by a server restart. Please try again: it didn’t use anything up.' } });
      if (r.modifiedCount && !(p.game && p.game.spec)) await Plans.release({ _id: p.ownerId }, p.spend && Object.assign({ ok: true }, p.spend));
    }
  })().catch(e => console.error('[games] restart', e.message));
  const gameLimit = rateLimit({ windowMs: 60 * 60_000, max: 12, keyFn: req => 'gm:' + req.user._id, message: 'That’s a lot of games in an hour — please try again later.' });
  // one new game or app from the member's allowance (lib/plans.js) -> claimed, or answers the request and returns null
  async function claimAI(req, res, kind) {
    const off = aiDesign.available(); if (off) { res.status(503).json({ error: off }); return null; }
    const claimed = await aiDesign.claim(req.user, aiNetworks.networkKey(req.ip), kind);
    if (!claimed.ok) { Plans.refuse(res, claimed); return null; }
    return claimed;
  }
  // one AI change to something they made: comes with the plan, or with a thing bought on its own -> the same
  async function claimChange(req, res, made, count, after) {
    const off = aiDesign.available(); if (off) { res.status(503).json({ error: off }); return null; }
    if (!(await Plans.aiOn(req.user, made))) { Plans.refuse(res, { status: 402, pay: 'plan', error: 'AI changes to this come with the plan. It stays up just as it is.' }); return null; }
    if (!Plans.isFree(req.user) && count >= Plans.AI_CHANGES) { res.status(400).json({ error: `This one has had all ${Plans.AI_CHANGES} of its AI changes. ${after}` }); return null; }
    const claimed = await aiDesign.claimChange(req.user);
    if (!claimed.ok) { Plans.refuse(res, claimed); return null; }
    return claimed;
  }
  async function launch(req, res, p, claimed, job, again) { // again: a retry or a change (a new game is already marked as building)
    const go = await Page.updateOne(Object.assign({ _id: p._id }, again ? { 'game.status': { $ne: 'building' } } : {}), { $set: Object.assign({ 'game.status': 'building', 'game.step': job.change ? 'Making your change…' : 'Designing your game…', 'game.error': '', 'game.startedAt': new Date() }, claimed.spent ? { spend: Plans.note(claimed.spent) } : {}) });
    if (!go.modifiedCount && again) { await aiDesign.release(req.user, claimed); return res.status(409).json({ error: 'It’s still being made — wait for it to finish first.' }); }
    runGame(p, req.user, claimed, job); // in the background
    res.json({ ok: true, url: P.urlOf(p), id: String(p._id) });
  }
  app.post('/api/games', requireUser, gameLimit, asyncH(async (req, res) => {
    if (!req.user.username) return res.status(400).json({ error: 'Choose a username first' });
    const name = String(req.body.name || '').replace(/\s+/g, ' ').trim().slice(0, 60), slug = String(req.body.slug || '').toLowerCase().trim();
    const prompt = String(req.body.prompt || '').trim().slice(0, 2000);
    if (name.length < 2) return res.status(400).json({ error: 'Give your game a name' });
    if (prompt.length < 15) return res.status(400).json({ error: 'Describe your game a little more — what do you do, and how do you win?' });
    const problem = P.slugProblem(slug); if (problem) return res.status(400).json({ error: problem });
    if (!Plans.isFree(req.user) && await Page.countDocuments({ ownerId: req.user._id, kind: 'game' }) >= P.GAME_LIMIT)
      return res.status(400).json({ error: `You can have up to ${P.GAME_LIMIT} games. Delete one to make another.` });
    if (await Page.exists({ kind: 'game', slug })) return res.status(409).json({ error: 'That address is taken — try another' });
    const claimed = await claimAI(req, res, 'game'); if (!claimed) return;
    let p;
    try { p = await Page.create({ kind: 'game', slug, name, ownerId: req.user._id, info: { description: '' }, content: { source: 'none' }, game: { prompt, status: 'building' }, spend: Plans.note(claimed.spent) }); }
    catch (e) { await aiDesign.release(req.user, claimed); if (e.code === 11000) return res.status(409).json({ error: 'That address is taken — try another' }); throw e; }
    return launch(req, res, p, claimed, { prompt, title: name });
  }));
  const loadGame = async (req, res) => { const p = await loadOwned(req, res); if (p && p.kind !== 'game') { res.status(400).json({ error: 'That’s not a game' }); return null; } return p; };
  app.post('/api/games/:id/change', requireUser, gameLimit, asyncH(async (req, res) => {
    const p = await loadGame(req, res); if (!p) return;
    const g = p.game || {};
    if (g.status === 'building') return res.status(409).json({ error: 'It’s still being made — wait for it to finish first.' });
    const request = String(req.body.request || '').trim().slice(0, 1500);
    if (!g.spec) { // the first build failed (what it used was given back): try again
      const claimed = await claimAI(req, res, 'game'); if (!claimed) return;
      return launch(req, res, p, claimed, { prompt: g.prompt, title: p.name }, true);
    }
    if (request.length < 5) return res.status(400).json({ error: 'Say what you’d like to change.' });
    const claimed = await claimChange(req, res, p.spend, g.changeCount || 0, 'Make a new game to keep going.'); if (!claimed) return;
    return launch(req, res, p, claimed, { change: request }, true);
  }));
  app.post('/api/games/:id/undo', requireUser, asyncH(async (req, res) => {
    const p = await loadGame(req, res); if (!p) return;
    const g = p.game || {};
    if (!g.prev || !g.prevMovie) return res.status(400).json({ error: 'There’s nothing to undo.' });
    if (g.status === 'building') return res.status(409).json({ error: 'It’s still being made — wait for it to finish first.' });
    await Page.updateOne({ _id: p._id }, { $set: { content: { source: 'flash', movieId: g.prevMovie }, 'game.spec': g.prev, 'game.prev': g.spec, 'game.prevMovie': p.content.movieId,
      'info.description': g.prev.description || '', 'info.category': g.prev.genre || 'Other', 'game.changes': (g.changes || []).slice(0, -1) } });
    res.json({ ok: true });
  }));
  app.get('/api/games/:id/status', requireUser, asyncH(async (req, res) => {
    const p = await loadGame(req, res); if (!p) return;
    const g = p.game || {};
    res.json({ status: g.status || 'ready', step: g.step || '', error: g.error || '', startedAt: g.startedAt || null, ready: !!(p.content && p.content.source === 'flash') });
  }));

  // ── Flash2 apps: our-stuff.ca/apps — everyone's shared ones; /apps/mine — the member's own (private until they put one in
  // a post or page); /apps/new — making one from a prompt (lib/appBuilder.js, lib/movies.js). Counted by the plan
  // (lib/plans.js). (Before apps there were movies made from a storyboard, lib/movieBuilder.js: those can still be changed.) ──
  app.get(['/movies', '/movies/new', '/movies/:id'], (req, res, next) => (req.path === '/movies' ? res.redirect(301, '/apps/mine') : req.path === '/movies/new' ? res.redirect(301, '/apps/new') : validId(req.params.id) ? res.redirect(301, '/apps/' + req.params.id) : next()));
  app.get('/apps', asyncH(async (req, res) => {
    const rows = await Page.find({ kind: { $in: ['post', 'page', 'business'] }, 'content.app': { $in: ['tall', 'wide'] }, hidden: { $ne: true }, unpaid: { $ne: true }, ownerId: { $nin: await bannedOwners() } }).sort({ createdAt: -1 }).limit(120).lean();
    const seen = new Set(), items = (await feedItems(req, rows)).filter(p => p.app && p.owner && !seen.has(p.src) && seen.add(p.src)).slice(0, 60); // (each app once, where it was last shared)
    send(res, views.appGallery({ viewer: viewerOf(req), items }));
  }));
  app.get(['/apps/mine', '/apps/new'], asyncH(async (req, res) => {
    if (!req.user) return res.redirect('/login?return=' + encodeURIComponent(req.path));
    if (!req.user.username) return res.redirect('/welcome');
    if (req.path === '/apps/new') return send(res, views.movieEditor({ viewer: viewerOf(req), mce: MCE_URL, cost: await planLine(req.user, 'app') }));
    send(res, views.movieLibrary({ viewer: viewerOf(req), mce: MCE_URL, movies: await Movies.library(req.user._id, MCE_URL) }));
  }));
  // what the frames on our pages show: the app itself, shut in a sandbox
  app.get('/apps/:id/run', asyncH(async (req, res, next) => {
    const m = validId(req.params.id) && await FlashMovie.findOne({ _id: req.params.id, notReady: { $ne: true } }, 'name published userId data.bg').lean();
    if (!m || !(m.published || (req.user && String(req.user._id) === String(m.userId)))) return next();
    res.set('Cache-Control', 'no-store').type('html').send(Movies.runHTML(m, MCE_URL));
  }));
  app.get('/apps/:id', asyncH(async (req, res, next) => {
    if (!validId(req.params.id)) return next();
    const m = req.user && await FlashMovie.findOne({ _id: req.params.id, userId: req.user._id }, '-data.layers -data.symbols -data.assets').lean();
    if (!m) { // someone else's: where it was shared
      const p = await Page.findOne({ 'content.movieId': req.params.id, hidden: { $ne: true }, unpaid: { $ne: true }, ownerId: { $nin: await bannedOwners() } }).sort({ createdAt: -1 });
      return p ? res.redirect(P.urlOf(p)) : req.user ? next() : res.redirect('/login?return=' + encodeURIComponent(req.path));
    }
    const a = m.ai || {};
    send(res, views.movieView({ viewer: viewerOf(req), mce: MCE_URL, movie: Object.assign(Movies.movieOut(m, MCE_URL), { prompt: a.prompt || '', howTo: a.howTo || '', canChange: !!a.raw, canUndo: !!a.prev, edited: !!a.status && !m.notReady && !a.raw, changes: (a.changes || []).slice(-5) }), used: m.notReady ? [] : await Movies.usedOn(req.user._id, m._id) }));
  }));
  app.get(['/api/apps', '/api/movies'], requireUser, asyncH(async (req, res) => res.json({ movies: await Movies.library(req.user._id, MCE_URL, { ready: !!req.query.ready }) })));
  async function loadMovie(req, res) {
    const m = validId(req.params.id) ? await FlashMovie.findOne({ _id: req.params.id, userId: req.user._id }, '-data').lean() : null;
    if (!m) { res.status(404).json({ error: 'App not found' }); return null; }
    return m;
  }
  // the background build: design (or change) -> test use -> app (lib/movieJobs.js, shared with the Flash2 API)
  const runMovie = (m, user, claimed, job) => Jobs.run(m, user, claimed, job, r => push(user._id, 'movie', Object.assign({ name: r.name, url: '/apps/' + m._id }, r.failed ? { failed: true } : { changed: r.changed })));
  Jobs.sweep('ourstuff').catch(e => console.error('[apps] restart', e.message));
  const movieLimit = rateLimit({ windowMs: 60 * 60_000, max: 15, keyFn: req => 'mv:' + req.user._id, message: 'That’s a lot of apps in an hour — please try again later.' });
  app.post('/api/apps', requireUser, movieLimit, asyncH(async (req, res) => {
    if (!req.user.username) return res.status(400).json({ error: 'Choose a username first' });
    const named = String(req.body.name || '').replace(/\s+/g, ' ').trim().slice(0, 60), prompt = String(req.body.prompt || '').trim().slice(0, 2000), shape = req.body.shape === 'wide' ? 'wide' : 'tall';
    if (prompt.length < 15) return res.status(400).json({ error: 'Describe your app a little more. What does it do, and what do people tap or type in?' });
    if (!mod.isStaff(req.user) && await FlashMovie.countDocuments({ userId: req.user._id, 'ai.status': { $exists: true } }) >= Movies.LIMIT) return res.status(400).json({ error: `You can keep up to ${Movies.LIMIT} apps. Delete one to make another.` });
    const claimed = await claimAI(req, res, 'app'); if (!claimed) return;
    let m;
    try { m = await FlashMovie.create({ userId: req.user._id, name: named || 'New app', notReady: true, ai: { kind: 'app', shape, prompt, named: !!named, spend: Plans.note(claimed.spent), status: 'building', runner: 'ourstuff', step: 'Designing your app…', startedAt: new Date() } }); }
    catch (e) { await aiDesign.release(req.user, claimed); throw e; }
    runMovie(m.toObject(), req.user, claimed, {}); // in the background
    res.json({ ok: true, id: String(m._id), url: '/apps/' + m._id });
  }));
  // change it ({ request }), or try again if the first build failed
  app.post('/api/apps/:id/change', requireUser, movieLimit, asyncH(async (req, res) => {
    const m = await loadMovie(req, res); if (!m) return;
    const a = m.ai || {}, request = String(req.body.request || '').trim().slice(0, 1500);
    if (!a.status) return res.status(400).json({ error: 'The AI can only change apps it made. Edit this one in Flash2.' });
    if (!m.notReady && !a.raw) return res.status(400).json({ error: 'You’ve edited this in Flash2, so keep editing it there. The AI would undo your work.' });
    if (!m.notReady && request.length < 5) return res.status(400).json({ error: 'Say what you’d like to change.' });
    const claimed = m.notReady ? await claimAI(req, res, 'app') : await claimChange(req, res, a.spend, a.changeCount || 0, 'Keep going by hand with “Edit in Flash2”, or make a new one.'); if (!claimed) return;
    const go = await FlashMovie.updateOne({ _id: m._id, 'ai.status': { $ne: 'building' } }, { $set: { 'ai.status': 'building', 'ai.runner': 'ourstuff', 'ai.step': !m.notReady ? 'Making your change…' : a.kind === 'app' ? 'Designing your app…' : 'Drawing the storyboard…', 'ai.error': '', 'ai.startedAt': new Date(), ...(m.notReady ? { 'ai.spend': Plans.note(claimed.spent) } : {}) } });
    if (!go.modifiedCount) { await aiDesign.release(req.user, claimed); return res.status(409).json({ error: 'It’s still being made — wait for it to finish first.' }); }
    runMovie(m, req.user, claimed, m.notReady ? {} : { change: request });
    res.json({ ok: true });
  }));
  app.post('/api/apps/:id/undo', requireUser, asyncH(async (req, res) => {
    const m = await loadMovie(req, res); if (!m) return;
    const a = m.ai || {};
    if (a.status === 'building') return res.status(409).json({ error: 'It’s still being made — wait for it to finish first.' });
    if (!a.prev || !a.raw) return res.status(400).json({ error: 'There’s nothing to undo.' });
    if (a.kind === 'app') {
      const spec = Apps.cleanSpec(JSON.parse(a.prev), a.shape);
      await FlashMovie.updateOne({ _id: m._id }, { $set: { data: Apps.buildApp(spec, m.name), 'ai.raw': a.prev, 'ai.status': 'ready', 'ai.error': '', 'ai.description': spec.description, 'ai.howTo': spec.howToUse, 'ai.changes': (a.changes || []).slice(0, -1) }, $unset: { 'ai.prev': 1 } });
      return res.json({ ok: true });
    }
    const spec = Movie.cleanSpec(JSON.parse(a.prev));
    await FlashMovie.updateOne({ _id: m._id }, { $set: { data: Movie.buildMovie(spec, m.name), 'ai.raw': a.prev, 'ai.status': 'ready', 'ai.error': '', 'ai.description': spec.description, 'ai.seconds': Math.round(spec.seconds), 'ai.changes': (a.changes || []).slice(0, -1) }, $unset: { 'ai.prev': 1 } });
    res.json({ ok: true });
  }));
  app.get('/api/apps/:id/status', requireUser, asyncH(async (req, res) => {
    const m = await loadMovie(req, res); if (!m) return;
    res.json({ status: (m.ai && m.ai.status) || 'ready', step: (m.ai && m.ai.step) || '' });
  }));
  app.put('/api/apps/:id', requireUser, asyncH(async (req, res) => {
    const m = await loadMovie(req, res); if (!m) return;
    const name = String(req.body.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) return res.status(400).json({ error: 'Give your app a name' });
    await FlashMovie.updateOne({ _id: m._id }, { $set: Object.assign({ name }, m.ai ? { 'ai.named': true } : {}, m.notReady ? {} : { 'data.name': name }) });
    res.json({ ok: true, name });
  }));
  app.delete('/api/apps/:id', requireUser, asyncH(async (req, res) => {
    const m = await loadMovie(req, res); if (!m) return;
    const used = m.notReady ? [] : await Movies.usedOn(req.user._id, m._id);
    if (used.length) return res.status(409).json({ error: `This app is in ${used[0].name}${used.length > 1 ? ' and ' + (used.length - 1) + ' other place' + (used.length > 2 ? 's' : '') : ''}. Take it out of there first, then delete it.` });
    await FlashMovie.deleteOne({ _id: m._id, userId: req.user._id });
    res.json({ ok: true });
  }));

  // ── posts: our-stuff.ca/posts/<id> — up to 2,000 words, with photos, videos and a Flash2 movie (lib/posts.js). Free. ──
  app.get('/posts', (req, res) => send(res, views.home({ viewer: viewerOf(req), mce: MCE_URL, tab: 'post' })));
  app.get('/posts/new', (req, res) => {
    if (!req.user) return res.redirect('/login?return=' + encodeURIComponent(req.originalUrl));
    if (!req.user.username) return res.redirect('/welcome');
    send(res, views.postEditor({ viewer: viewerOf(req), mce: MCE_URL, post: null, tag: Tags.cleanTag(req.query.tag), movie: validId(req.query.movie) ? String(req.query.movie) : '' }));
  });
  app.get('/posts/:slug/edit', asyncH(async (req, res, next) => {
    const p = await Page.findOne({ kind: 'post', slug: String(req.params.slug).toLowerCase() });
    if (!p) return next();
    if (!req.user) return res.redirect('/login?return=' + encodeURIComponent(req.originalUrl));
    if (!isOwner(req, p)) return send(res, views.notFound({ viewer: viewerOf(req), message: 'Only the person who posted this can edit it.' }), 403);
    send(res, views.postEditor({ viewer: viewerOf(req), mce: MCE_URL, post: { id: String(p._id), url: P.urlOf(p), text: p.post.text || '', media: p.post.media || [], movieId: p.content && p.content.movieId ? String(p.content.movieId) : '' } }));
  }));
  app.get('/posts/:slug', asyncH(async (req, res, next) => {
    const p = await Page.findOne({ kind: 'post', slug: String(req.params.slug).toLowerCase() });
    if (!p) return next();
    const owner = await User.findById(p.ownerId), staff = mod.isStaff(req.user), mine = isOwner(req, p);
    if (!owner || (mod.isBanned(owner) && !staff)) return send(res, views.notFound({ viewer: viewerOf(req), message: 'This account is suspended.' }), 404);
    if (p.hidden && !mine && !staff) return send(res, views.notFound({ viewer: viewerOf(req), message: 'This post was removed by our moderators.' }), 404);
    const counted = await countPageView(req, p).catch(() => false), [item] = await feedItems(req, [p]);
    item.views += counted ? 1 : 0;
    send(res, views.postView({ viewer: viewerOf(req), mine, post: Object.assign(item, { hiddenReason: p.hiddenReason || '' }) }));
  }));
  // Posts newest first, for one member (their profile): ?owner=<username>&before=<ISO date>
  app.get('/api/posts', asyncH(async (req, res) => {
    const o = await User.findOne({ username: String(req.query.owner || '').toLowerCase() }, '_id bannedUntil');
    if (!o || mod.isBanned(o)) return res.json({ items: [], next: null });
    const where = { kind: 'post', ownerId: o._id, hidden: { $ne: true } }, before = new Date(String(req.query.before || ''));
    if (!isNaN(before)) where.createdAt = { $lt: before };
    const rows = await Page.find(where).sort({ createdAt: -1 }).limit(11).lean(), more = rows.length > 10;
    res.json({ items: await feedItems(req, rows.slice(0, 10)), next: more ? rows[9].createdAt : null });
  }));
  // the member's input -> { post, content } or throws { status, message }
  async function readPost(req, before) {
    const post = Posts.cleanPost(req.user, req.body, before);
    let content = { source: 'none' };
    if (req.body.movieId) {
      const m = validId(req.body.movieId) && await FlashMovie.findOne({ _id: req.body.movieId, userId: req.user._id, notReady: { $ne: true } }, 'published data.width data.height data.design');
      if (!m) throw { status: 400, message: 'Pick one of your Flash2 apps' };
      if (!m.published) await FlashMovie.updateOne({ _id: m._id }, { $set: { published: true } }); // posts are public, so the app is too
      content = Object.assign({ source: 'flash', movieId: m._id }, Movies.appShape(m) ? { app: Movies.appShape(m) } : {});
    }
    if (!post.text && !post.media.length && content.source === 'none') throw { status: 400, message: 'Write something, or add a photo, a video, an MP3 or a Flash2 app.' };
    return { post, content };
  }
  const postLimit = rateLimit({ windowMs: 60 * 60_000, max: 30, keyFn: req => 'post:' + req.user._id, message: 'You’ve posted a lot in the last hour — please try again later.' });
  const postEditLimit = rateLimit({ windowMs: 60 * 60_000, max: 60, keyFn: req => 'poste:' + req.user._id, message: 'That’s a lot of edits — please try again later.' });
  app.post('/api/posts', requireUser, postLimit, asyncH(async (req, res) => {
    let r; try { r = await readPost(req); } catch (e) { if (!e.status) throw e; return res.status(e.status).json({ error: e.message }); }
    const p = await Page.create({ kind: 'post', slug: Posts.newSlug(), name: Posts.titleOf(r.post, r.content.movieId), ownerId: req.user._id, info: { description: Posts.snippet(r.post.text) }, content: r.content, post: r.post, tags: Tags.tagsIn(r.post.text) });
    await Tags.sync(p._id);
    res.json({ ok: true, url: P.urlOf(p), item: (await feedItems(req, [p.toObject()]))[0] });
  }));
  app.put('/api/posts/:id', requireUser, postEditLimit, asyncH(async (req, res) => {
    const p = await loadOwned(req, res); if (!p) return;
    if (p.kind !== 'post') return res.status(400).json({ error: 'That’s not a post' });
    let r; try { r = await readPost(req, (p.post && p.post.media) || []); } catch (e) { if (!e.status) throw e; return res.status(e.status).json({ error: e.message }); }
    const gone = ((p.post && p.post.media) || []).filter(m => !r.post.media.some(n => n.url === m.url));
    await Page.updateOne({ _id: p._id }, { $set: { name: Posts.titleOf(r.post, r.content.movieId), 'info.description': Posts.snippet(r.post.text), content: r.content, post: Object.assign(r.post, { editedAt: new Date() }) } });
    await Tags.sync(p._id);
    if (gone.length) await Posts.removeFiles(p.ownerId, gone).catch(e => console.error('[posts] files', e.message));
    res.json({ ok: true, url: P.urlOf(p) });
  }));

  // ── comments on posts (lib/comments.js), and their likes (POST /api/likes, kind 'comment') ──
  async function visiblePost(req, res) {
    const p = validId(req.params.id) ? await Page.findOne({ _id: req.params.id, kind: 'post' }) : null, owner = p && await User.findById(p.ownerId, 'bannedUntil');
    if (!owner || ((p.hidden || mod.isBanned(owner)) && !mod.isStaff(req.user) && !isOwner(req, p))) { res.status(404).json({ error: 'That post was removed' }); return null; }
    return p;
  }
  async function commentsOut(req, p, rows) {
    const people = new Map((await User.find({ _id: { $in: rows.map(c => c.userId) } }, 'username name picture').lean()).map(u => [String(u._id), { username: u.username, name: u.name || u.username, picture: u.picture || '' }]));
    const liked = new Set(req.user ? (await Like.find({ kind: 'comment', userId: req.user._id, targetId: { $in: rows.map(c => c._id) } }, 'targetId').lean()).map(l => String(l.targetId)) : []);
    const staff = mod.isStaff(req.user), host = isOwner(req, p);
    return rows.map(c => { const mine = !!(req.user && String(req.user._id) === String(c.userId));
      return { id: String(c._id), text: c.text, at: c.createdAt, likes: c.likes || 0, liked: liked.has(String(c._id)), mine, canDelete: mine || host || staff, by: people.get(String(c.userId)) || null }; }).filter(c => c.by);
  }
  // newest first, 20 at a time: ?before=<comment id>
  app.get('/api/posts/:id/comments', asyncH(async (req, res) => {
    const p = await visiblePost(req, res); if (!p) return;
    const where = { postId: p._id, userId: { $nin: await bannedOwners() } };
    if (validId(req.query.before)) where._id = { $lt: req.query.before };
    const rows = await Comment.find(where).sort({ _id: -1 }).limit(21).lean();
    res.json({ comments: await commentsOut(req, p, rows.slice(0, 20)), next: rows.length > 20 ? String(rows[19]._id) : null, total: p.comments || 0 });
  }));
  const commentLimit = rateLimit({ windowMs: 10 * 60_000, max: 30, keyFn: req => 'com:' + req.user._id, message: 'You’re commenting very fast — take a short break and try again.' });
  app.post('/api/posts/:id/comments', requireUser, commentLimit, asyncH(async (req, res) => {
    const p = await visiblePost(req, res); if (!p) return;
    let text; try { text = Comments.clean(req.body.text); } catch (e) { return res.status(e.status).json({ error: e.message }); }
    const c = await Comments.add(p._id, req.user._id, text);
    if (!isOwner(req, p)) push(p.ownerId, 'comment', { name: req.user.name || req.user.username, url: P.urlOf(p), preview: text.slice(0, 80) });
    res.json({ comment: (await commentsOut(req, p, [c.toObject()]))[0], total: (p.comments || 0) + 1 });
  }));
  // its writer, the post's owner, or a moderator
  app.delete('/api/comments/:id', requireUser, asyncH(async (req, res) => {
    const c = validId(req.params.id) ? await Comment.findById(req.params.id) : null, p = c && await Page.findById(c.postId);
    if (!p) return res.status(404).json({ error: 'That comment was already removed' });
    const mine = String(c.userId) === String(req.user._id), host = isOwner(req, p), staff = mod.isStaff(req.user);
    if (!mine && !host && !staff) return res.status(403).json({ error: 'You can only delete your own comments' });
    await Comments.remove(c);
    if (staff && !mine && !host) mod.audit(req.user, 'delete-comment', P.urlOf(p), c.text);
    res.json({ ok: true, total: ((await Page.findById(p._id, 'comments').lean()) || {}).comments || 0 });
  }));

  const createLimit = rateLimit({ windowMs: 60 * 60_000, max: 20, keyFn: req => 'pg:' + req.user._id, message: 'You’ve created a lot of pages — try again later.' });
  app.post('/api/pages', requireUser, createLimit, asyncH(async (req, res) => {
    const kind = req.body.kind === 'business' ? 'business' : 'page';
    const name = String(req.body.name || '').trim().slice(0, 80), slug = String(req.body.slug || '').toLowerCase().trim();
    if (name.length < 2) return res.status(400).json({ error: 'Give it a name' });
    const problem = P.slugProblem(slug); if (problem) return res.status(400).json({ error: problem });
    if (!Plans.isFree(req.user) && await Page.countDocuments({ ownerId: req.user._id, kind }) >= P.LIMIT)
      return res.status(400).json({ error: `You can have up to ${P.LIMIT} ${kind === 'business' ? 'businesses' : 'pages'}. Delete one to make another.` });
    if (await Page.exists({ kind, slug })) return res.status(409).json({ error: 'That name is taken' });
    const spent = await Plans.spend(req.user, 'page'); if (!spent.ok) return Plans.refuse(res, spent);
    let p;
    try { p = await Page.create({ kind, slug, name, ownerId: req.user._id, info: P.cleanInfo(kind, req.body.info), spend: Plans.note(spent) }); }
    catch (e) {
      await Plans.release(req.user, spent); // not created, so nothing was used up
      if (e.code === 11000) return res.status(409).json({ error: 'That name is taken' }); throw e;
    }
    await Tags.sync(p._id);
    res.json({ ok: true, page: P.pageOut(p), edit: P.urlOf(p) + '/edit' });
  }));
  app.put('/api/pages/:id', requireUser, asyncH(async (req, res) => {
    const p = await loadOwned(req, res); if (!p) return;
    if (['article', 'game', 'post'].includes(p.kind)) return res.status(400).json({ error: p.kind === 'post' ? 'Posts are changed in the post editor' : p.kind === 'game' ? 'Games are changed on the game’s page' : 'Articles are changed in the article editor' });
    const set = {};
    if (req.body.name !== undefined) { const n = String(req.body.name).trim().slice(0, 80); if (n.length < 2) return res.status(400).json({ error: 'Give it a name' }); set.name = n; }
    if (req.body.info !== undefined) { const keepLogo = p.info && p.info.logo; set.info = Object.assign(P.cleanInfo(p.kind, req.body.info), keepLogo ? { logo: keepLogo } : {}); }
    if (req.body.content !== undefined) {
      const c = req.body.content || {}, src = c.source;
      if (src === 'flash') {
        const m = validId(c.movieId) && await FlashMovie.findOne({ _id: c.movieId, userId: req.user._id, notReady: { $ne: true } });
        if (!m) return res.status(400).json({ error: 'Pick one of your Flash2 apps' });
        if (!m.published) { m.published = true; await m.save(); } // a page is public, so the movie is too
        set.content = { source: 'flash', movieId: m._id }; if (Movies.appShape(m)) set.content.app = Movies.appShape(m);
        if (c.phoneMovieId) { // optional portrait version for phones
          const ph = validId(c.phoneMovieId) && await FlashMovie.findOne({ _id: c.phoneMovieId, userId: req.user._id, notReady: { $ne: true } });
          if (!ph) return res.status(400).json({ error: 'Pick one of your Flash2 apps for phones' });
          if (!ph.published) { ph.published = true; await ph.save(); }
          if (String(ph._id) !== String(m._id)) { set.content.phoneMovieId = ph._id; if (Movies.appShape(ph)) set.content.phoneApp = Movies.appShape(ph); }
        }
      } else if (src === 'project') {
        const pr = validId(c.projectId) && await Project.findOne({ _id: c.projectId, userId: req.user._id, data: { $ne: null } }, '_id');
        if (!pr) return res.status(400).json({ error: 'Pick one of your Magic Cat Engine pages' });
        set.content = { source: 'project', projectId: pr._id };
      } else set.content = { source: 'none' };
    }
    await Page.updateOne({ _id: p._id }, { $set: set });
    await Tags.sync(p._id);
    res.json({ ok: true, url: P.urlOf(p) });
  }));
  app.delete('/api/pages/:id', requireUser, asyncH(async (req, res) => {
    const p = await loadOwned(req, res); if (!p) return;
    await Promise.all([Page.deleteOne({ _id: p._id }), PageFollow.deleteMany({ pageId: p._id }), require('../models/Like').deleteMany({ kind: 'page', targetId: p._id })]);
    if (p.kind === 'post') await Comments.removeAll(p._id);
    if (p.kind === 'post' && p.post) await Posts.removeFiles(p.ownerId, p.post.media).catch(e => console.error('[posts] files', e.message)); // (its Flash2 movie stays in their library)
    // an article's movies were made just for it
    if ((p.kind === 'article' || p.kind === 'game') && p.content) await FlashMovie.deleteMany({ _id: { $in: [p.content.movieId, p.content.phoneMovieId, p.game && p.game.prevMovie].filter(Boolean) }, userId: req.user._id });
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
