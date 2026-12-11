// "Build it from my website": reads a member's own website so the AI can turn it into a Flash2
// movie (profiles in routes/ai.js, pages and businesses in ourstuff/pages.js, via lib/aiDesign.js).
//
// Reads the home page plus up to 3 useful pages on the same site (about, menu, services, contact…),
// pulls out the words, headings, business details (schema.org data), social links, email / phone,
// and saves up to 6 of the best pictures into the member's own media folder (so the AI can look
// at them and the movie can show them).
//
// Safe to point at any address: only http(s) on the normal ports, and every connection — including
// after redirects and DNS tricks — is refused if it would reach a private / loopback / link-local
// address (this server's own network). Small time and size limits throughout. No extra packages.
const http  = require('http');
const https = require('https');
const dns   = require('dns');
const net   = require('net');
const zlib  = require('zlib');
const fs    = require('fs');
const path  = require('path');
const { imageType, MEDIA_ROOT, PUBLIC_URL } = require('./avatar');

const UA = 'Mozilla/5.0 (compatible; MagicCatEngine-SiteImport/1.0; +https://our-stuff.ca)';
const PAGE_MAX = 2 * 1024 * 1024, IMAGE_MAX = 6 * 1024 * 1024, TIMEOUT = 7000, BUDGET = 22000;
const MAX_PAGES = 4, MAX_IMAGES = 6, TEXT_PER_PAGE = 5000, TEXT_TOTAL = 12000, STORAGE_MAX = 1024 * 1024 * 1024;
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

// ── addresses we never connect to ──
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const s = ip.toLowerCase();
  if (s.startsWith('::ffff:')) return privateIp(s.slice(7));
  return s === '::' || s === '::1' || /^f[cd]/.test(s) || /^fe[89ab]/.test(s) || s.startsWith('ff') || s.startsWith('64:ff9b') || s.startsWith('2001:db8');
}
// dns lookup that refuses private answers — used for every connection, so redirects and re-resolving can't sneak past
function safeLookup(host, opts, cb) {
  dns.lookup(host, { all: true }, (err, list) => {
    if (err) return cb(err);
    const ok = (list || []).filter(a => !privateIp(a.address));
    if (!ok.length) return cb(fail('That address isn’t a public website.'));
    if (opts && opts.all) return cb(null, ok);
    cb(null, ok[0].address, ok[0].family);
  });
}
function cleanUrl(u) {
  let s = String(u || '').trim(); if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let x; try { x = new URL(s); } catch (e) { return null; }
  if (!/^https?:$/.test(x.protocol) || x.username || x.password) return null;
  if (x.port && !['80', '443'].includes(x.port)) return null;
  if (net.isIP(x.hostname.replace(/^\[|\]$/g, '')) || !/\./.test(x.hostname) || /\.(local|internal|localhost|lan|home|corp)$/i.test(x.hostname)) return null;
  x.hash = '';
  return x.toString().slice(0, 400);
}

// GET with limits; follows up to 4 redirects -> { url, type, body: Buffer }
function get(url, max, deadline, hops = 0) {
  return new Promise((resolve, reject) => {
    const left = deadline - Date.now();
    if (left < 500) return reject(fail('The website took too long to answer.'));
    const u = new URL(url), mod = u.protocol === 'https:' ? https : http;
    const req = mod.get(u, { lookup: safeLookup, timeout: Math.min(TIMEOUT, left), headers: { 'User-Agent': UA, Accept: '*/*', 'Accept-Encoding': 'gzip, deflate, br', 'Accept-Language': 'en-CA,en;q=0.8' } }, res => {
      const s = res.statusCode;
      if (s >= 300 && s < 400 && res.headers.location) {
        res.resume();
        if (hops >= 4) return reject(fail('The website redirects too many times.'));
        const next = cleanUrl(new URL(res.headers.location, url).toString());
        return next ? get(next, max, deadline, hops + 1).then(resolve, reject) : reject(fail('The website redirects somewhere we can’t read.'));
      }
      if (s >= 400) { res.resume(); return reject(fail(s === 403 || s === 401 ? 'That website doesn’t allow reading (it answered ' + s + ').' : 'That page couldn’t be loaded (error ' + s + ').')); }
      const enc = String(res.headers['content-encoding'] || '').toLowerCase();
      const stream = enc === 'gzip' ? res.pipe(zlib.createGunzip()) : enc === 'br' ? res.pipe(zlib.createBrotliDecompress()) : enc === 'deflate' ? res.pipe(zlib.createInflate()) : res;
      const parts = []; let size = 0, done = false;
      const finish = () => { if (!done) { done = true; resolve({ url, type: String(res.headers['content-type'] || ''), body: Buffer.concat(parts) }); } };
      stream.on('data', c => { size += c.length; if (size > max) { parts.push(c.slice(0, Math.max(0, max - (size - c.length)))); req.destroy(); finish(); } else parts.push(c); });
      stream.on('end', finish);
      stream.on('error', e => (size ? finish() : reject(fail('The website’s answer couldn’t be read.'))));
    });
    req.on('timeout', () => req.destroy(fail('The website took too long to answer.')));
    req.on('error', e => reject(e.status ? e : fail(e.code === 'ENOTFOUND' ? 'That website couldn’t be found — check the address.' : 'The website couldn’t be reached (' + (e.code || e.message) + ').')));
  });
}

// ── reading HTML (no parser needed for what we want) ──
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', copy: '©', reg: '®', trade: '™', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', bull: '•', middot: '·' };
const decode = s => String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === '#' ? (n => (n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''))(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] != null ? ENT[e.toLowerCase()] : m);
const strip = s => decode(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const attr = (tag, name) => { const m = new RegExp('\\s' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag); return m ? decode(m[2] != null ? m[2] : m[3] != null ? m[3] : m[4]) : ''; };
function toText(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|head|form|select)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<(nav|footer)\b[\s\S]*?<\/\1\s*>/gi, m => (m.length < 4000 ? ' ' : m)) // menus and footers repeat on every page
    .replace(/<(br|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/?(p|div|section|article|header|main|aside|li|ul|ol|tr|table|h[1-6]|blockquote|dd|dt|figure|figcaption)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .split('\n').map(l => decode(l).replace(/\s+/g, ' ').trim()).filter(l => l.length > 1);
}
function charsetOf(type, buf) {
  const m = /charset=([\w-]+)/i.exec(type) || /<meta[^>]+charset=["']?([\w-]+)/i.exec(buf.slice(0, 4096).toString('latin1'));
  const c = m ? m[1].toLowerCase() : 'utf-8';
  try { return new TextDecoder(c === 'iso-8859-1' || c === 'latin1' ? 'windows-1252' : c); } catch (e) { return new TextDecoder('utf-8'); }
}
const SOCIAL = [[/(^|\.)instagram\.com$/, 'Instagram'], [/(^|\.)(facebook\.com|fb\.com)$/, 'Facebook'], [/(^|\.)(twitter\.com|x\.com)$/, 'X'], [/(^|\.)tiktok\.com$/, 'TikTok'],
  [/(^|\.)youtube\.com$|^youtu\.be$/, 'YouTube'], [/(^|\.)linkedin\.com$/, 'LinkedIn'], [/(^|\.)pinterest\./, 'Pinterest'], [/(^|\.)etsy\.com$/, 'Etsy'], [/(^|\.)spotify\.com$/, 'Spotify'],
  [/(^|\.)bandcamp\.com$/, 'Bandcamp'], [/(^|\.)soundcloud\.com$/, 'SoundCloud'], [/(^|\.)threads\.net$/, 'Threads'], [/(^|\.)bsky\.app$/, 'Bluesky']];
const USEFUL = /about|story|who-we|our-team|team|menu|services?|what-we|products?|shop|work|portfolio|gallery|projects?|contact|visit|hours|location|find-us|music|events?/i;

function readPage(html, base) {
  const out = { title: '', desc: '', site: '', ogImage: '', headings: [], lines: [], links: [], social: [], emails: [], phones: [], images: [], jsonld: [] };
  const head = (html.match(/<head\b[\s\S]*?<\/head>/i) || [''])[0];
  out.title = strip((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
  (html.match(/<meta\b[^>]*>/gi) || []).forEach(t => {
    const k = (attr(t, 'property') || attr(t, 'name')).toLowerCase(), v = attr(t, 'content');
    if (!v) return;
    if (k === 'description' || k === 'og:description') out.desc = out.desc || v.trim();
    if (k === 'og:site_name') out.site = v.trim();
    if (k === 'og:title' && !out.title) out.title = v.trim();
    if ((k === 'og:image' || k === 'og:image:url' || k === 'twitter:image') && !out.ogImage) out.ogImage = v.trim();
  });
  (html.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) || []).forEach(s => {
    try { out.jsonld.push(JSON.parse(s.replace(/^<script[^>]*>|<\/script>$/gi, '').trim())); } catch (e) {}
  });
  // everything below reads the page without its scripts, styles and comments (their text isn't the page's)
  html = html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  (html.match(/<h[1-3]\b[^>]*>[\s\S]*?<\/h[1-3]>/gi) || []).forEach(h => { const t = strip(h); if (t && t.length < 140) out.headings.push(t); });
  out.lines = toText(html.replace(head, ' '));
  (html.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || []).forEach(a => {
    const href = attr(a.match(/<a\b[^>]*>/i)[0], 'href'), label = strip(a).slice(0, 60);
    if (!href) return;
    if (/^mailto:/i.test(href)) { const e = href.slice(7).split('?')[0].trim(); if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) out.emails.push(e); return; }
    if (/^tel:/i.test(href)) { out.phones.push(decodeURIComponent(href.slice(4)).trim()); return; }
    let u; try { u = new URL(href, base); } catch (e) { return; }
    if (!/^https?:$/.test(u.protocol)) return;
    const host = u.hostname.replace(/^www\./, '').toLowerCase(), soc = SOCIAL.find(([re]) => re.test(host));
    if (soc && u.pathname.length > 1 && !/share|sharer|intent|plugins|dialog/i.test(u.pathname + u.search)) out.social.push({ label: soc[1], url: u.toString().slice(0, 300) });
    else out.links.push({ url: u.toString().split('#')[0], label });
  });
  (html.match(/<img\b[^>]*>/gi) || []).forEach(t => {
    const src = attr(t, 'src') || attr(t, 'data-src') || (attr(t, 'srcset') || attr(t, 'data-srcset')).split(',').pop().trim().split(/\s+/)[0];
    if (!src || /^data:/i.test(src) || /\.svg(\?|$)/i.test(src)) return;
    const w = +attr(t, 'width') || 0, h = +attr(t, 'height') || 0, alt = attr(t, 'alt').trim();
    if ((w && w < 160) || (h && h < 120) || /logo|icon|sprite|pixel|tracking|spacer|badge|avatar|emoji|gravatar|payment|flag/i.test(src + ' ' + alt + ' ' + attr(t, 'class'))) return;
    try { out.images.push({ url: new URL(src, base).toString(), alt, w, h }); } catch (e) {}
  });
  // phone numbers written in the text
  (out.lines.join(' ').match(/(\+?1[\s.-]?)?\(?\b[2-9]\d{2}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g) || []).forEach(p => out.phones.push(p.trim()));
  return out;
}
// schema.org business details, flattened for the AI
function businessFacts(jsonld) {
  const facts = [];
  const visit = (o, depth) => {
    if (!o || typeof o !== 'object' || depth > 4) return;
    if (Array.isArray(o)) return o.forEach(x => visit(x, depth + 1));
    if (o['@graph']) visit(o['@graph'], depth + 1);
    const t = [].concat(o['@type'] || []).join(',');
    if (/Organization|Business|Restaurant|Store|Person|Bakery|Cafe|Service|Place|Shop|Bar|Salon|Studio|Club/i.test(t)) {
      const a = o.address, addr = typeof a === 'string' ? a : a && [a.streetAddress, a.addressLocality, a.addressRegion, a.postalCode].filter(Boolean).join(', ');
      const hours = [].concat(o.openingHours || []).join('; ') || [].concat(o.openingHoursSpecification || []).map(h => [].concat(h.dayOfWeek || []).map(d => String(d).replace(/.*\//, '')).join(',') + ' ' + (h.opens || '') + '–' + (h.closes || '')).join('; ');
      const f = [o.name && 'Name: ' + o.name, t && 'Type: ' + t, o.description && 'About: ' + String(o.description).slice(0, 400), addr && 'Address: ' + addr, o.telephone && 'Phone: ' + o.telephone,
        o.email && 'Email: ' + o.email, hours && 'Hours: ' + hours, o.priceRange && 'Price range: ' + o.priceRange, o.servesCuisine && 'Cuisine: ' + [].concat(o.servesCuisine).join(', '),
        o.sameAs && 'Elsewhere: ' + [].concat(o.sameAs).slice(0, 6).join(', ')].filter(Boolean);
      if (f.length > 1) facts.push(f.join('\n'));
    }
  };
  jsonld.forEach(j => visit(j, 0));
  return [...new Set(facts)].slice(0, 2).join('\n\n');
}

// Scan `url` for `user` -> { url, site, title, text (for the AI), images: [{ url, name, w, h, fp, ext }], social, emails, phones, pages }
async function scan(rawUrl, user, opts = {}) {
  const start = cleanUrl(rawUrl);
  if (!start) throw fail('Enter your website’s address, like example.com');
  const deadline = Date.now() + BUDGET, maxImages = Math.max(0, Math.min(MAX_IMAGES, opts.maxImages == null ? MAX_IMAGES : opts.maxImages));
  const fetchPage = async u => {
    const r = await get(u, PAGE_MAX, deadline);
    if (!/html|xml|text\/plain/i.test(r.type) && !/^\s*</.test(r.body.slice(0, 200).toString('latin1'))) throw fail('That address isn’t a web page.');
    return { url: r.url, ...readPage(charsetOf(r.type, r.body).decode(r.body), r.url) };
  };
  const home = await fetchPage(start);
  const hostOf = u => new URL(u).hostname.replace(/^www\./, '').toLowerCase(), host = hostOf(home.url);
  // a few more pages that usually say the most (same site only)
  const seen = new Set([home.url.replace(/\/$/, '')]), extra = [];
  for (const l of home.links) {
    let key; try { key = l.url.replace(/\/$/, ''); if (hostOf(l.url) !== host) continue; } catch (e) { continue; }
    if (seen.has(key) || /\.(pdf|jpe?g|png|gif|webp|zip|mp[34]|docx?)(\?|$)/i.test(l.url) || /login|signin|cart|checkout|account|privacy|terms|cookie|wp-admin|feed/i.test(l.url)) continue;
    if (USEFUL.test(l.url + ' ' + l.label)) { seen.add(key); extra.push(l.url); }
    if (extra.length >= MAX_PAGES - 1) break;
  }
  const more = (await Promise.all(extra.map(u => fetchPage(u).catch(() => null)))).filter(Boolean);
  const pages = [home, ...more];

  // the words: each page's lines, skipping ones already said on an earlier page
  const said = new Set(); let text = '';
  for (const p of pages) {
    const fresh = p.lines.filter(l => { const k = l.toLowerCase(); if (said.has(k) || l.length < 3) return false; said.add(k); return true; });
    const block = fresh.join('\n').slice(0, TEXT_PER_PAGE);
    if (block) text += `\n\n--- ${p === home ? 'HOME PAGE' : 'PAGE'}: ${p.url}${p.title ? ' — "' + p.title + '"' : ''} ---\n` + block;
    if (text.length > TEXT_TOTAL) { text = text.slice(0, TEXT_TOTAL) + '\n[…]'; break; }
  }
  const all = k => [...new Set(pages.flatMap(p => p[k]))];
  const social = Object.values(Object.fromEntries(pages.flatMap(p => p.social).map(s => [s.label, s]))).slice(0, 6);
  const emails = all('emails').slice(0, 3), phones = [...new Set(all('phones').map(p => p.replace(/\s+/g, ' ')))].slice(0, 3);
  const facts = businessFacts(pages.flatMap(p => p.jsonld));
  if (text.trim().length < 80 && !facts) throw fail('We couldn’t find any words on that website — it may build its pages with JavaScript only. Try describing it in the box instead.');

  // the pictures: the share picture first, then big ones from the pages
  const cand = [], urls = new Set();
  const addImg = (u, alt) => { if (!u || urls.has(u)) return; try { if (!/^https?:$/.test(new URL(u).protocol)) return; } catch (e) { return; } urls.add(u); cand.push({ url: u, alt }); };
  pages.forEach(p => { if (p.ogImage) try { addImg(new URL(p.ogImage, p.url).toString(), 'Share picture'); } catch (e) {} });
  pages.forEach(p => p.images.sort((a, b) => (b.w * b.h || 1e5) - (a.w * a.h || 1e5)).forEach(i => addImg(i.url, i.alt)));
  const images = [];
  if (maxImages && user) {
    const dir = path.join(MEDIA_ROOT, String(user._id));
    let used = 0; try { used = fs.readdirSync(dir).reduce((s, n) => { try { return s + fs.statSync(path.join(dir, n)).size; } catch (e) { return s; } }, 0); } catch (e) {}
    const got = await Promise.all(cand.slice(0, maxImages * 3).map(c => (cleanUrl(c.url) ? get(cleanUrl(c.url), IMAGE_MAX, deadline).then(r => ({ c, r }), () => null) : null)));
    const { imageSize } = require('./flash2Profile');
    const slug = host.replace(/[^a-z0-9]+/g, '-').slice(0, 30), same = new Set();
    for (const g of got) {
      if (!g || images.length >= maxImages) continue;
      const ext = imageType(g.r.body); if (!ext) continue;
      const hash = require('crypto').createHash('sha1').update(g.r.body).digest('hex'); // the same picture under two addresses
      if (same.has(hash)) continue; same.add(hash);
      if (used + g.r.body.length > STORAGE_MAX) break;
      fs.mkdirSync(dir, { recursive: true });
      const name = `site-${slug}-${Date.now()}-${images.length + 1}.${ext}`, fp = path.join(dir, name);
      fs.writeFileSync(fp, g.r.body);
      const size = imageSize(fp);
      if (!size || size.w < 240 || size.h < 160 || size.w / size.h > 4.5 || size.h / size.w > 3) { fs.rmSync(fp, { force: true }); continue; } // icons and thin banners
      used += g.r.body.length;
      images.push({ url: `${PUBLIC_URL}/media/${user._id}/${encodeURIComponent(name)}`, name: (g.c.alt || 'From ' + host).slice(0, 100), w: size.w, h: size.h, fp, ext });
    }
  }
  const site = home.site || home.title.split(/\s[|–—-]\s/)[0] || host;
  const summary = [
    `Website: ${home.url}`, `Site name: ${site}`, home.title && `Home page title: ${home.title}`, home.desc && `Description: ${home.desc}`,
    home.headings.length && `Main headings: ${[...new Set(pages.flatMap(p => p.headings))].slice(0, 14).join(' · ')}`,
    facts && `Business details (from the site's own data):\n${facts}`,
    emails.length && `Email: ${emails.join(', ')}`, phones.length && `Phone: ${phones.join(', ')}`,
    social.length && `Social links: ${social.map(s => s.label + ' ' + s.url).join(' · ')}`,
    `Pages read: ${pages.map(p => p.url).join(' · ')}`,
  ].filter(Boolean).join('\n');
  return { url: home.url, site, title: home.title, text: summary + '\n\nWORDS ON THE SITE:' + text, images, social, emails, phones, pages: pages.map(p => p.url) };
}

// One link's title and site name, for an article's citations — same safety rules as scan().
// -> { ok: true, title, site, url } or { ok: false, reason }
async function pageMeta(raw, ms = 8000) {
  const url = cleanUrl(raw);
  if (!url) return { ok: false, reason: 'not a public web address' };
  try {
    const r = await get(url, 512 * 1024, Date.now() + ms);
    const host = new URL(r.url).hostname.replace(/^www\./, '');
    if (!/html|xml/i.test(r.type)) { // a PDF, an image…: the file name will do
      const file = decodeURIComponent((new URL(r.url).pathname.split('/').pop() || '')).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_]+/g, ' ').trim();
      return { ok: true, url: r.url, site: host, title: (file || host).slice(0, 160), type: (/pdf/i.test(r.type) ? 'PDF' : '') };
    }
    const html = charsetOf(r.type, r.body).decode(r.body), page = readPage(html, r.url);
    return { ok: true, url: r.url, site: (page.site || host).slice(0, 80), title: (page.title || page.desc || host).replace(/\s+/g, ' ').trim().slice(0, 160) };
  } catch (e) { return { ok: false, reason: e.message || 'could not be reached' }; }
}

module.exports = { scan, pageMeta, cleanUrl, privateIp };
