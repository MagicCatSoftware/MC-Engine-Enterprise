// Rules and helpers for member pages and businesses (models/Page.js).
const fs   = require('fs');
const path = require('path');
const { Page } = require('../models/Page');
const { imageType, MAX_BYTES, MEDIA_ROOT, PUBLIC_URL } = require('./avatar');

const LIMIT = 100; // of each kind, per member (staff aren't limited); what each one costs is in lib/plans.js
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const RESERVED = new Set(['new', 'edit', 'create', 'admin', 'api', 'search', 'category', 'categories', 'settings', 'mine', 'help', 'about', 'top', 'all', 'popular', 'directory', 'our-stuff', 'ourstuff']);
const CATEGORIES = ['Food & drink', 'Shopping & retail', 'Arts & crafts', 'Music & entertainment', 'Health & beauty', 'Home & garden',
  'Services', 'Technology', 'Education', 'Tourism & outdoors', 'Non-profit & community', 'Other'];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const KINDS = { page: { path: '/pages', label: 'Page' }, business: { path: '/business', label: 'Business' }, article: { path: '/articles', label: 'Article' }, game: { path: '/games', label: 'Game' }, post: { path: '/posts', label: 'Post' } };
const ARTICLE_LIMIT = 200; // articles per member (staff aren't limited)
const GAME_LIMIT = 50;     // games per member (staff aren't limited)

function slugProblem(slug) {
  if (!SLUG_RE.test(slug)) return 'Use 3–40 lowercase letters, numbers or dashes (not at the start or end)';
  if (RESERVED.has(slug)) return 'That name is reserved';
  return null;
}
// a URL-friendly name from what they typed ("Maple Bakery!" -> "maple-bakery")
const toSlug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
// Clean the info an owner submits
function cleanInfo(kind, raw) {
  raw = raw || {};
  const info = { description: clip(raw.description, 600) };
  if (kind !== 'business') return info;
  let website = clip(raw.website, 200);
  if (website && !/^https?:\/\//i.test(website)) website = 'https://' + website;
  if (website && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(website)) website = '';
  const email = clip(raw.email, 200);
  Object.assign(info, {
    category: CATEGORIES.includes(raw.category) ? raw.category : 'Other',
    address: clip(raw.address, 200), phone: clip(raw.phone, 40).replace(/[^\d+()\-.\s]/g, ''), website,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '',
    hours: (Array.isArray(raw.hours) ? raw.hours : []).slice(0, 7).map((h, i) => ({
      day: i, closed: !!(h && h.closed),
      open: h && TIME_RE.test(h.open) ? h.open : '', close: h && TIME_RE.test(h.close) ? h.close : '',
    })).filter(h => h.closed || (h.open && h.close)),
  });
  return info;
}

const urlOf = p => KINDS[p.kind].path + '/' + p.slug;
// Where the page's content is shown (inside our-stuff.ca, in a frame)
function contentSrc(p, mceUrl) {
  if (p.content && p.content.source === 'flash' && p.content.movieId) return p.content.app ? '/apps/' + p.content.movieId + '/run' : mceUrl + '/flash/play/' + p.content.movieId;
  if (p.content && p.content.source === 'project' && p.content.projectId) return mceUrl + '/embed/page/' + p._id;
  return null;
}
// The portrait movie phones get instead, when a Flash2 page has one
function phoneSrc(p, mceUrl) {
  if (p.content && p.content.source === 'flash' && p.content.movieId && p.content.phoneMovieId) return p.content.phoneApp ? '/apps/' + p.content.phoneMovieId + '/run' : mceUrl + '/flash/play/' + p.content.phoneMovieId;
  return null;
}

// "Mon–Fri 9 am–5 pm · Sat 10 am–2 pm · Sun closed" from the hours table
function hoursText(hours) {
  const SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const t12 = s => { const [h, m] = s.split(':').map(Number); return ((h % 12) || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? ' am' : ' pm'); };
  const rows = (hours || []).slice().sort((a, b) => a.day - b.day).map(h => ({ day: h.day, v: h.closed ? 'closed' : t12(h.open) + '–' + t12(h.close) }));
  const out = [];
  rows.forEach(r => { const last = out[out.length - 1]; if (last && last.v === r.v && last.to === r.day - 1) last.to = r.day; else out.push({ from: r.day, to: r.day, v: r.v }); });
  return out.map(g => SHORT[g.from] + (g.to > g.from ? '–' + SHORT[g.to] : '') + ' ' + g.v).join(' · ');
}
// What a page's Flash2 movie needs besides the AI's spec (lib/flash2Profile.js buildMovie ctx)
function movieContext(p) {
  const i = p.info || {}, info = [];
  if (p.kind === 'business') {
    if (i.address) info.push({ icon: '📍', text: i.address, url: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(i.address) });
    if (i.phone) info.push({ icon: '📞', text: i.phone, url: 'tel:' + i.phone.replace(/[^\d+]/g, '') });
    if (i.email) info.push({ icon: '✉', text: i.email, url: 'mailto:' + i.email });
    const h = hoursText(i.hours); if (h) info.push({ icon: '🕑', text: h });
    if (i.website) info.push({ icon: '🌐', text: i.website.replace(/^https?:\/\//, '').replace(/\/$/, ''), url: i.website });
  }
  return { kind: p.kind, key: 'page-' + p._id, contactPath: '/api/contact/page/' + p._id,
    homeLink: { label: 'our-stuff.ca' + urlOf(p), url: 'https://our-stuff.ca' + urlOf(p) }, info };
}

function pageOut(p, extra) {
  return Object.assign({
    id: String(p._id), kind: p.kind, slug: p.slug, name: p.name, url: urlOf(p),
    description: (p.info && p.info.description) || '', category: (p.info && p.info.category) || '', logo: (p.info && p.info.logo) || '',
    followers: p.followers || 0, views: p.views || 0, likes: p.likes || 0, hidden: !!p.hidden, tags: p.tags || [], source: (p.content && p.content.source) || 'none',
  }, p.kind === 'article' && p.article ? { minutes: Math.max(1, Math.round((p.article.words || 0) / 220)), cover: p.article.cover || '' } : {},
  p.kind === 'post' && p.post ? { text: p.post.text || '', media: p.post.media || [], editedAt: p.post.editedAt || null, comments: p.comments || 0 } : {}, extra || {});
}

// Logo: already square-cropped in the browser; stored in the owner's media folder like profile photos
async function saveLogo(page, buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw { status: 400, message: 'No image received' };
  if (buf.length > MAX_BYTES) throw { status: 413, message: 'That image is too large (2 MB max)' };
  const ext = imageType(buf);
  if (!ext) throw { status: 415, message: 'Please choose a JPG, PNG or WebP image' };
  const dir = path.join(MEDIA_ROOT, String(page.ownerId));
  fs.mkdirSync(dir, { recursive: true });
  const prefix = 'logo-' + page._id + '-', name = prefix + Date.now() + '.' + ext;
  fs.writeFileSync(path.join(dir, name), buf);
  try { fs.readdirSync(dir).filter(n => n.startsWith(prefix) && n !== name).forEach(n => fs.unlinkSync(path.join(dir, n))); } catch (e) {}
  const logo = `${PUBLIC_URL}/media/${page.ownerId}/${name}`;
  await Page.updateOne({ _id: page._id }, { 'info.logo': logo });
  return { logo };
}

module.exports = { LIMIT, ARTICLE_LIMIT, GAME_LIMIT, CATEGORIES, DAYS, KINDS, slugProblem, toSlug, cleanInfo, urlOf, contentSrc, phoneSrc, hoursText, movieContext, pageOut, saveLogo };
