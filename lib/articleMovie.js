// Articles (our-stuff.ca/articles/<slug>): a writer's own words and pictures, turned into an interactive
// Flash2 movie in our-stuff.ca's own look — no random designs, no game. The AI only LAYS IT OUT
// (section breaks, headings where the writer gave none, which picture goes where, the cover, a few
// pull quotes copied word for word, captions); it never rewrites the text. If the AI can't help,
// autoLayout does the same job by rule, so an article always publishes.
//
// The movie: a cover, then screens of text and pictures (Next / Back, arrow keys, swipe on phones),
// a progress bar and page counter, a Contents list, tap-to-enlarge pictures and an end screen.
// Wide 1280×720 and a 400×720 phone twin, like profiles and pages.

let Anthropic; try { Anthropic = require('@anthropic-ai/sdk'); } catch (e) {}

const C = { bg: '#f4f4f4', card: '#ffffff', ink: '#111111', dim: '#6b6b6b', faint: '#9a9a9a', line: '#e8e8e8', red: '#d52b1e', redDark: '#a51f16', soft: '#fff4f2', track: '#ececec' };
const HEAD = '"Fredoka", "Baloo 2", system-ui, sans-serif', BODY = '"Nunito", system-ui, sans-serif';
// the our-stuff.ca mark (as on the site): a red tile tilted −7° on a darker one, with a white maple leaf
const LEAF = 'm-90 2030 45-863a95 95 0 0 0-111-98l-859 151 116-320a65 65 0 0 0-20-73l-941-762 212-99a65 65 0 0 0 34-79l-186-572 542 115a65 65 0 0 0 73-38l105-247 423 454a65 65 0 0 0 111-57l-204-1052 327 189a65 65 0 0 0 91-27l332-652 332 652a65 65 0 0 0 91 27l327-189-204 1052a65 65 0 0 0 111 57l423-454 105 247a65 65 0 0 0 73 38l542-115-186 572a65 65 0 0 0 34 79l212 99-941 762a65 65 0 0 0-20 73l116 320-859-151a95 95 0 0 0-111 98l45 863z';
const LOGO = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 64 64"><g transform="rotate(-7 32 32)"><rect x="8" y="12" width="48" height="48" rx="15" fill="#a51f16"/><rect x="8" y="8" width="48" height="48" rx="15" fill="#d52b1e"/><svg x="16.5" y="16.5" width="31" height="31" viewBox="-2015 -2000 4030 4030"><path fill="#fff" d="${LEAF}"/></svg></g></svg>`);
const MAX_TEXT = 40000, MAX_IMAGES = 8;

const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const norm = s => String(s || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();

// ── the writer's text -> blocks: paragraphs, and the headings they wrote ──
// A heading is a "# heading" / "**heading**" line, or a short line on its own that reads like a title:
// no sentence punctuation at the end, not a list item, and followed by longer prose.
const LIST_ITEM = /^\s*(?:[-*•>]|\d+[.)]|\(?[a-z0-9]\))\s/i;
function headingOf(line, next) {
  const md = /^\s*(?:#{1,3}\s+(.+?)|\*\*(.+?)\*\*|__(.+?)__)\s*#*\s*$/.exec(line);
  if (md) return clip(md[1] || md[2] || md[3], 80);
  const t = line.trim(), words = t.split(/\s+/).length;
  if (t.length < 2 || t.length > 80 || words > 12 || !next) return '';
  if (/[.,;:!…"”'’)\]]$/.test(t) || (/\?$/.test(t) && words > 10)) return '';        // ends like a sentence
  if (LIST_ITEM.test(t) || /https?:\/\/|www\./i.test(t) || !/^[\p{Lu}\p{N}"“‘'¿¡]/u.test(t)) return '';
  const n = next.trim(); if (n.length < Math.max(40, t.length * 1.5) || LIST_ITEM.test(n)) return ''; // prose follows it
  return clip(t, 80);
}
function blocksOf(text) {
  const out = [];
  const chunks = String(text || '').replace(/\r/g, '').slice(0, MAX_TEXT).split(/\n\s*\n+/).map(b => b.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim()).filter(Boolean);
  chunks.forEach((b, ci) => {
    const lines = b.split('\n'), after = i => lines[i + 1] != null ? lines[i + 1] : (chunks[ci + 1] || '').split('\n')[0];
    // prose written with single line breaks (long lines): each line is its own paragraph; short lines (a poem, an address) stay together
    const prose = lines.length >= 3 && lines.reduce((s, l) => s + l.length, 0) / lines.length > 60;
    let para = [];
    const flush = () => { if (para.length) out.push({ p: para.join('\n') }); para = []; };
    lines.forEach((l, i) => {
      const h = headingOf(l, after(i));
      if (h) { flush(); out.push({ h }); }
      else if (prose) { flush(); para.push(l); flush(); }
      else para.push(l);
    });
    flush();
  });
  return out.slice(0, 300);
}
// ── citations ──
// Finds what the writer cites: links in the text ([words](link) or a bare address) and a "Sources" /
// "References" / "Works cited" list at the end. Links in the text become numbered markers ("words [2]"),
// the list leaves the body (it's shown as the Sources screen instead); the writer's own [1] markers stay.
// -> { body, cites: [{ n, url, label, kind: 'link' | 'list' }] }
const REF_HEAD = /^\s*(?:#{1,3}\s*)?(sources?|references?|citations?|works cited|bibliography|further reading|notes(?: and sources)?|footnotes)\s*:?\s*$/i;
const URL_RE = /\bhttps?:\/\/[^\s<>"'`]+[^\s<>"'`.,;:!?)\]]/gi;
function extractCitations(text) {
  let t = String(text || '').replace(/\r/g, '').slice(0, MAX_TEXT);
  const cites = [], byUrl = new Map();
  // the list at the end: its heading starts a line in the last part of the text
  const lines = t.split('\n'); let at = -1;
  for (let i = lines.length - 1; i >= Math.floor(lines.length * 0.4); i--) if (REF_HEAD.test(lines[i])) { at = i; break; }
  if (at > 0) {
    const entries = lines.slice(at + 1).map(l => l.trim()).filter(Boolean);
    let next = 1;
    entries.forEach(l => {
      const m = /^(?:\[(\d{1,3})\]|(\d{1,3})[.)]|[-*•·–])\s*(.+)$/.exec(l), n = m && +(m[1] || m[2]) || next, body = (m ? m[3] : l).trim();
      const md = /\[([^\]]{1,200})\]\((https?:\/\/[^\s)]+)\)/.exec(body), url = md ? md[2] : (body.match(URL_RE) || [])[0] || '';
      const label = (md ? body.replace(md[0], md[1]) : body.replace(URL_RE, '')).replace(/\s+[-–—:]\s*$/, '').replace(/\s+/g, ' ').trim();
      if (!label && !url) return;
      cites.push({ n, url, label: label.slice(0, 240), kind: 'list' }); if (url) byUrl.set(url, n); next = Math.max(next, n) + 1;
    });
    if (cites.length) t = lines.slice(0, at).join('\n').trim();
  }
  let next = cites.reduce((m, c) => Math.max(m, c.n), 0) + 1;
  const numberFor = (url, label) => { if (byUrl.has(url)) return byUrl.get(url); const n = next++; byUrl.set(url, n); cites.push({ n, url, label: (label || '').slice(0, 240), kind: 'link' }); return n; };
  t = t.replace(/\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]+)\)/g, (m, label, url) => label + ' [' + numberFor(url, label) + ']'); // [words](link)
  t = t.replace(URL_RE, url => '[' + numberFor(url, '') + ']'); // a bare address
  return { body: t, cites: cites.sort((a, b) => a.n - b.n).slice(0, 60) };
}

const wordsOf = text => (String(text || '').match(/[\p{L}\p{N}’']+/gu) || []).length;
const readMinutes = text => Math.max(1, Math.round(wordsOf(text) / 220));

// ── the layout: { dek, cover, sections: [{ start, heading, images: [{ i, place }], quote }], captions: { i: text } } ──
// `start` counts paragraphs only (P0, P1 …); the writer's own headings always start a section
function forcedStarts(blocks) {
  const out = new Map(); let n = 0, pending = null;
  blocks.forEach(b => { if (b.h) pending = b.h; else { if (pending != null) { out.set(n, pending); pending = null; } n++; } });
  return { starts: out, paras: n };
}
function autoLayout(blocks, nImg, dek, coverPick) {
  const { starts, paras } = forcedStarts(blocks), sections = [];
  const pText = blocks.filter(b => b.p).map(b => b.p);
  let chars = 0;
  for (let i = 0; i < paras; i++) {
    const startHere = i === 0 || starts.has(i) || (!starts.size && chars > 1400);
    if (startHere) { sections.push({ start: i, heading: starts.get(i) || '', images: [], quote: '' }); chars = 0; }
    chars += pText[i].length;
  }
  if (!sections.length) sections.push({ start: 0, heading: '', images: [], quote: '' });
  const cover = coverPick != null && coverPick < nImg ? coverPick : nImg ? 0 : null;
  const rest = []; for (let i = 0; i < nImg; i++) if (i !== cover) rest.push(i);
  rest.forEach((img, k) => { const s = sections[k % sections.length]; s.images.push({ i: img, place: s.images.length ? 'full' : (k % 2 ? 'left' : 'right') }); });
  const first = pText[0] || '', sentence = (first.match(/^[^.!?]{20,180}[.!?]/) || [''])[0];
  return { dek: dek || sentence, cover, sections, captions: {}, by: 'auto' };
}
// Keep only what's valid from the AI's layout; anything missing is filled in by rule
function cleanLayout(raw, blocks, nImg, dek) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const { starts, paras } = forcedStarts(blocks), pText = blocks.filter(b => b.p).map(b => b.p);
  const int = (v, max) => (Number.isInteger(+v) && +v >= 0 && +v < max ? +v : null);
  const given = new Map();
  (Array.isArray(raw.sections) ? raw.sections : []).forEach(s => { const st = int(s && s.start, paras); if (st != null && !given.has(st)) given.set(st, s); });
  const all = [...new Set([0, ...starts.keys(), ...given.keys()])].sort((a, b) => a - b);
  const usedImg = new Set(), cover = int(raw.cover, nImg);
  if (cover != null) usedImg.add(cover);
  let quotes = 0;
  const sections = all.map((st, k) => {
    const s = given.get(st) || {}, end = k + 1 < all.length ? all[k + 1] : paras, body = norm(pText.slice(st, end).join(' '));
    const images = (Array.isArray(s.images) ? s.images : []).map(x => ({ i: int(x && x.image, nImg), place: ['left', 'right', 'full'].includes(x && x.place) ? x.place : 'right' }))
      .filter(x => x.i != null && !usedImg.has(x.i) && usedImg.add(x.i));
    let quote = clip(s.quote, 240);
    if (quote && (quotes >= 3 || !body.includes(norm(quote).replace(/^["“]|["”]$/g, '')) || quote.length < 25)) quote = ''; // must be the writer's own words
    if (quote) quotes++;
    return { start: st, heading: starts.get(st) || clip(s.heading, 60), images, quote };
  });
  // pictures the AI left out go where there's room
  for (let i = 0; i < nImg; i++) if (!usedImg.has(i)) {
    const s = sections.find(x => !x.images.length) || sections[i % sections.length];
    s.images.push({ i, place: s.images.length ? 'full' : 'right' }); usedImg.add(i);
  }
  const captions = {};
  (Array.isArray(raw.captions) ? raw.captions : []).forEach(c => { const i = int(c && c.image, nImg); if (i != null && c.caption) captions[i] = clip(c.caption, 100); });
  // sources the writer names without a link: kept only when the quoted words really are in that paragraph
  const mentions = [], seen = new Set();
  (Array.isArray(raw.citations) ? raw.citations : []).forEach(c => {
    const pi = int(c && c.paragraph, paras), source = clip(c && c.source, 160), quote = clip(c && c.quote, 160);
    if (pi == null || source.length < 3 || quote.length < 6 || !norm(pText[pi]).includes(norm(quote))) return;
    const k = norm(source); if (seen.has(k) || mentions.length >= 25) return; seen.add(k);
    mentions.push({ source, quote, paragraph: pi });
  });
  return { dek: dek || clip(raw.dek, 200), cover: cover != null ? cover : (nImg ? 0 : null), sections, captions, mentions, by: 'ai' };
}

// ── asking the AI for a layout ──
const RULES = `You lay out articles for our-stuff.ca. The writer's words are final: you NEVER rewrite, shorten or add to their text. You only decide how it is presented as a slide-by-slide interactive reading experience.

Return ONLY one JSON object — no markdown, no explanation:
{
  "dek": "a one-sentence summary in the writer's tone, max 180 chars (only used if they didn't write one)",
  "cover": picture number for the cover, or null,
  "sections": [ { "start": paragraph number where this section begins, "heading": "short heading, max 50 chars", "images": [ { "image": picture number, "place": "left | right | full" } ], "quote": "one striking sentence copied EXACTLY from this section, or empty" } ],
  "captions": [ { "image": picture number, "caption": "short caption, max 90 chars" } ],
  "citations": [ { "paragraph": paragraph number, "source": "who or what is cited, e.g. 'Statistics Canada, 2021 Census'", "quote": "the exact words in that paragraph that credit the source, max 120 chars" } ]
}

Rules:
- Sections go in order, the first starts at paragraph 0. Aim for 2–5 paragraphs per section; a short article can be one or two sections.
- Every [H] heading the writer wrote starts a section at the paragraph right after it — keep their heading. Write a heading only where they didn't, in their tone.
- Put each picture beside the paragraph it best relates to ("left"/"right"), or "full" for a wide or important picture that deserves its own screen. Each picture once. The cover is the picture that best represents the whole article (it's not used again).
- Pull quotes: at most 3 in the whole article, only strong lines, copied word for word.
- Captions: describe what you see; keep the writer's own caption when they gave one (just return it). Don't guess names of people.
- Citations: list every place the writer credits an outside source for a fact, number or quote ("according to Statistics Canada", "a 2023 CBC report found", "as Margaret Atwood wrote", "the Halifax Examiner reported"). Copy the crediting words exactly in "quote". Never invent or guess sources; if there are none, return []. Links and [n] markers are handled already — skip those.`;
async function askLayout({ title, dek, blocks, images, imageBlocks }) {
  if (!Anthropic || !process.env.ANTHROPIC_API_KEY) throw new Error('AI not available');
  let n = 0;
  const list = blocks.map(b => (b.h ? `[H] ${b.h}` : `P${n++}: ${b.p}`)).join('\n\n');
  const msg = `TITLE: ${title}\n${dek ? 'THE WRITER’S SUMMARY: ' + dek + '\n' : ''}\nTHE ARTICLE (P = paragraph number, [H] = the writer's own heading):\n\n${list}\n\nPICTURES: ${images.length}` +
    images.map((im, i) => `\nPICTURE ${i}: file "${im.name}"${im.caption ? ', writer’s caption: "' + im.caption + '"' : ''}`).join('') +
    (images.length ? '\n\nThe pictures themselves are attached below in the same order (MY PHOTO 1 is PICTURE 0, MY PHOTO 2 is PICTURE 1, and so on).' : '');
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const r = await client.messages.create({ model: process.env.AI_MODEL || 'claude-sonnet-4-6', max_tokens: 3000, temperature: 0.3, system: RULES,
    messages: [{ role: 'user', content: [{ type: 'text', text: msg }, ...(imageBlocks || [])] }] });
  const text = (r.content.find(c => c.type === 'text') || {}).text || '', m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('No layout returned');
  return JSON.parse(m[0]);
}

// ── text measuring ──
// The player centres text on its position, so where text starts depends on how many lines it wraps to.
// These are the real character widths (in em) of Nunito 400 / 700 and Fredoka 700, measured in Chrome,
// and lines() wraps words exactly the way the player does.
const EM = {
  body: '0.26,0.23,0.39,0.6,0.6,0.93,0.69,0.22,0.32,0.32,0.45,0.6,0.23,0.42,0.23,0.28,0.6,0.6,0.6,0.6,0.6,0.6,0.6,0.6,0.6,0.6,0.23,0.23,0.6,0.6,0.6,0.44,0.95,0.73,0.68,0.67,0.74,0.58,0.55,0.73,0.76,0.26,0.32,0.63,0.54,0.86,0.74,0.77,0.63,0.77,0.67,0.62,0.6,0.73,0.69,1.1,0.65,0.6,0.59,0.32,0.28,0.32,0.6,0.5,0.36,0.53,0.58,0.46,0.58,0.53,0.33,0.59,0.57,0.23,0.24,0.5,0.3,0.86,0.57,0.56,0.58,0.58,0.36,0.48,0.35,0.56,0.52,0.84,0.53,0.51,0.46,0.35,0.27,0.35,0.6',
  bold: '0.27,0.25,0.45,0.6,0.6,0.95,0.73,0.24,0.36,0.36,0.45,0.6,0.25,0.43,0.25,0.31,0.6,0.6,0.6,0.6,0.6,0.6,0.6,0.6,0.6,0.6,0.25,0.25,0.6,0.6,0.6,0.46,0.95,0.74,0.69,0.68,0.76,0.6,0.56,0.74,0.77,0.28,0.35,0.67,0.56,0.87,0.75,0.79,0.65,0.79,0.69,0.63,0.62,0.74,0.71,1.11,0.67,0.62,0.61,0.35,0.31,0.35,0.6,0.5,0.38,0.55,0.6,0.47,0.6,0.54,0.36,0.6,0.59,0.26,0.26,0.54,0.32,0.88,0.59,0.58,0.6,0.6,0.39,0.49,0.38,0.58,0.53,0.85,0.55,0.53,0.47,0.39,0.29,0.39,0.6',
  head: '0.24,0.25,0.4,0.7,0.44,0.78,0.7,0.19,0.36,0.36,0.47,0.49,0.22,0.4,0.22,0.49,0.57,0.38,0.57,0.57,0.55,0.49,0.52,0.52,0.54,0.52,0.22,0.22,0.58,0.45,0.58,0.48,0.84,0.71,0.61,0.63,0.66,0.6,0.61,0.72,0.65,0.24,0.53,0.6,0.57,0.81,0.67,0.72,0.6,0.78,0.6,0.54,0.64,0.68,0.73,0.95,0.69,0.64,0.6,0.32,0.49,0.32,0.49,0.77,0.45,0.56,0.55,0.5,0.55,0.54,0.42,0.55,0.56,0.25,0.23,0.51,0.31,0.79,0.57,0.56,0.54,0.54,0.43,0.46,0.43,0.57,0.58,0.74,0.54,0.58,0.55,0.35,0.2,0.35,0.56',
};
Object.keys(EM).forEach(k => { EM[k] = EM[k].split(',').map(Number); });
const strW = (s, fs, face, ls) => { let w = 0; for (const ch of s) { const c = ch.codePointAt(0); w += c >= 32 && c < 127 ? EM[face][c - 32] : c > 0x2e7f ? 1 : 0.55; } return w * fs + (ls || 0) * [...s].length; };
function lines(str, fs, width, face, ls) {
  let n = 0;
  String(str).split('\n').forEach(p => {
    let line = '';
    p.split(' ').forEach(word => { const t = line ? line + ' ' + word : word; if (line && strW(t, fs, face, ls) > width) { n++; line = word; } else line = t; });
    n++;
  });
  return n;
}
// height of text in a box `width` wide; cw (old estimate) now picks the face: ≥0.58 = Fredoka headings
function textH(str, fs, width, lh, cw, face) { return lines(str, fs, width, face || (cw >= 0.58 ? 'head' : 'body')) * fs * lh; }
function fitSize(str, width, height, max, min, lh, cw) { for (let f = max; f >= min; f -= 1) if (textH(str, f, width, lh, cw) <= height) return f; return min; }
function sentences(p) { return p.match(/[^.!?…]+[.!?…]+["”’)]*\s*|[^.!?…]+$/g) || [p]; }

// ── the movie ──
// article: { title, dek, text, images: [{ url, w, h, caption, name }], layout, author: { name, username, picture }, date }
function buildArticleMovie(article, lay, ctx) {
  const wide = lay === 'wide', W = wide ? 1280 : 400, H = 720, CX = W / 2;
  const L = article.layout, blocks = blocksOf(extractCitations(article.text).body), pText = blocks.filter(b => b.p).map(b => b.p); // (links as [n] markers; the source list becomes the Sources screens)
  const imgs = (article.images || []).slice(0, MAX_IMAGES);
  // captions; AI-drawn pictures always say so
  const cap = i => { const im = imgs[i]; if (!im) return ''; const c = im.caption || L.captions[i] || ''; return im.ai ? (c ? c + '  ·  ✨ AI illustration' : '✨ AI illustration') : c; };
  let n = 0; const id = p => (p || 'o') + (++n).toString(36);
  const text = (name, str, x, y, o = {}) => Object.assign({ id: id('t'), type: 'text', name, x, y, w: 0, h: 0, rotation: 0, alpha: 1, text: str, fontSize: 16, font: BODY, bold: false, fill: C.ink, align: 'center' }, o);
  const faceOf = o => (o.font === HEAD ? 'head' : (o.weight || 400) >= 700 ? 'bold' : 'body');
  const ltext = (name, str, left, top, width, o = {}) => { const h = textH(str, o.fontSize || 16, width, o.lineHeight || 1.3, 0, faceOf(o)); const t = text(name, str, left + width / 2, top + h / 2, Object.assign({ align: 'left', wrap: width }, o)); delete t.cw; t._h = h; return t; };
  const rect = (name, x, y, w, h, o = {}) => Object.assign({ id: id('r'), type: 'rect', name, x, y, w, h, rotation: 0, alpha: 1, radius: 0, fill: C.card, stroke: null, strokeWidth: 0 }, o);
  const image = (name, asset, x, y, w, h, o = {}) => Object.assign({ id: id('i'), type: 'image', asset, name, x, y, w, h, rotation: 0, alpha: 1 }, o);
  const key = (objects, o = {}) => Object.assign({ objects, tween: false, ease: 'easeOut' }, o);
  const clone = o => JSON.parse(JSON.stringify(o));
  const J = v => JSON.stringify(v);
  const hov = (on, off) => (wide ? { onRollOver: on, onRollOut: off } : {});
  const head = o => Object.assign({ font: HEAD, weight: 700, cw: 0.58 }, o);
  const btn = (name, label, x, y, w, h, primary, onClick, fs) => [
    rect(name, x, y, w, h, Object.assign({ radius: h / 2, fill: primary ? C.red : C.card, stroke: primary ? null : '#d6d6d6', strokeWidth: primary ? 0 : 1.5, onClick },
      hov(primary ? `this.fill = '${C.redDark}';` : `this.stroke = '${C.ink}';`, primary ? `this.fill = '${C.red}';` : `this.stroke = '#d6d6d6';`))),
    text(name + 'L', label, x, y, { fontSize: fs || (wide ? 16 : 14.5), font: HEAD, weight: 600, fill: primary ? '#ffffff' : C.ink }),
  ];

  // geometry
  const G = wide
    ? { top: 64, cardT: 84, cardB: 644, left: 92, right: 1188, cT: 118, cB: 612, body: 20, lh: 1.62, h: 44, navY: 684, textW: 800, sideText: 560, sideImg: 480 }
    : { top: 56, cardT: 68, cardB: 652, left: 26, right: 374, cT: 92, cB: 628, body: 15.5, lh: 1.56, h: 28, navY: 688, textW: 348, sideText: 348, sideImg: 348 };
  const CW = G.right - G.left;

  // assets: the logo, the pictures, the author's photo
  const assets = { logo: { id: 'logo', kind: 'image', name: 'our-stuff.ca', src: LOGO, w: 256, h: 256, duration: 0 } };
  imgs.forEach((im, i) => { assets['img' + i] = { id: 'img' + i, kind: 'image', name: im.name || 'Picture ' + (i + 1), src: im.url, w: im.w || 1200, h: im.h || 800, duration: 0 }; });
  const pic = article.author && /^https:\/\/[^\s"'<>\\]+$/.test(article.author.picture || '') ? article.author.picture : '';
  if (pic) assets.author = { id: 'author', kind: 'image', name: 'Author', src: pic, w: 96, h: 96, duration: 0 };
  const fitImg = (i, bw, bh) => { const a = assets['img' + i], s = Math.min(bw / a.w, bh / a.h); return { w: Math.round(a.w * s), h: Math.round(a.h * s) }; };
  // a picture in a white frame; tap to enlarge
  const framed = (k, i, cx, cy, bw, bh) => {
    const { w, h } = fitImg(i, bw, bh);
    return [rect('pf' + k, cx, cy + 4, w + 16, h + 16, { fill: '#000000', alpha: 0.05, radius: 14 }), rect('pc' + k, cx, cy, w + 16, h + 16, { fill: C.card, stroke: C.line, strokeWidth: 1, radius: 14 }),
      image('pi' + k, 'img' + i, cx, cy, w, h, { onClick: `vars.lb(${i});` })];
  };

  // "our-stuff" + a red ".ca", left edge at x
  const wordmark = (x, y, fs) => { const w1 = strW('our-stuff', fs, 'head'), w2 = strW('.ca', fs, 'head'), go = "getURL('https://our-stuff.ca/articles', '_top');";
    return [text('wm1', 'our-stuff', x + w1 / 2, y, { font: HEAD, weight: 700, fontSize: fs, onClick: go }), text('wm2', '.ca', x + w1 + w2 / 2, y, { font: HEAD, weight: 700, fontSize: fs, fill: C.red, onClick: go })]; };

  // ── the screens ──
  const screens = [{ type: 'cover' }], toc = [{ label: 'Cover', screen: 0 }];
  const coverIdx = L.cover;
  L.sections.forEach((s, si) => {
    const end = si + 1 < L.sections.length ? L.sections[si + 1].start : pText.length;
    const queue = pText.slice(s.start, end).slice();
    const side = s.images.find(x => x.place !== 'full' && x.i !== coverIdx), fulls = s.images.filter(x => x !== side && x.i !== coverIdx);
    const first = screens.length;
    toc.push({ label: s.heading || (si === 0 ? 'Start' : 'Part ' + (si + 1)), screen: first });
    let firstScreen = true, guard = 0;
    while (queue.length && guard++ < 200) {
      const img = firstScreen && side ? side : null;
      const width = img && wide ? G.sideText : wide ? G.textW : G.textW;
      const headH = firstScreen && s.heading ? (wide ? 30 : 24) + textH(s.heading, G.h, width, 1.1, 0.58) + (wide ? 36 : 26) : (wide ? 34 : 26);
      const imgH = img && !wide ? Math.min(200, fitImg(img.i, G.sideImg - 16, 200).h + 16) + 14 : 0;
      const room = G.cB - G.cT - headH - imgH;
      const take = []; let used = 0;
      while (queue.length) {
        const p = queue[0], h = textH(p, G.body, width, G.lh, 0.56) + (take.length ? G.body * G.lh : 0);
        if (used + h <= room) { take.push(queue.shift()); used += h; continue; }
        if (!take.length || room - used > G.body * G.lh * 3) { // split a long paragraph by sentences (or words)
          const parts = sentences(p).length > 1 ? sentences(p) : p.split(/(?<=\s)/);
          let piece = '';
          for (const part of parts) { const tryP = piece + part, h2 = textH(tryP.trim(), G.body, width, G.lh, 0.56) + (take.length ? G.body * G.lh : 0); if (used + h2 > room && piece) break; piece = tryP; }
          if (piece.trim()) { take.push(piece.trim()); queue[0] = p.slice(piece.length).trim(); if (!queue[0]) queue.shift(); }
        }
        break;
      }
      if (!take.length) take.push(queue.shift()); // never stall
      screens.push({ type: 'text', heading: firstScreen ? s.heading : '', part: L.sections.length > 1 ? si + 1 : 0, cont: firstScreen ? '' : s.heading, paras: take, img, width });
      firstScreen = false;
    }
    if (!queue.length && firstScreen && side) screens.push({ type: 'image', i: side.i }); // a section with a picture but no words
    if (s.quote) screens.push({ type: 'quote', text: s.quote });
    fulls.forEach(f => screens.push({ type: 'image', i: f.i }));
  });
  // the sources, below the article: numbered, tap to open (two columns on wide screens)
  const CITES = (article.citations || []).slice(0, 60), PER = wide ? 10 : 6;
  for (let i = 0; i < CITES.length; i += PER) {
    if (!i) toc.push({ label: 'Sources', screen: screens.length });
    screens.push({ type: 'sources', items: CITES.slice(i, i + PER), page: i / PER, pages: Math.ceil(CITES.length / PER), total: CITES.length });
  }
  screens.push({ type: 'end' }); toc.push({ label: 'The end', screen: screens.length - 1 });
  const N = screens.length, F = i => i * 20, END = F(N - 1) + 19;

  // ── each screen's objects ──
  const by = article.author ? article.author.name : '', mins = readMinutes(article.text);
  const meta = [by && 'By ' + by, article.date, mins + ' min read'].filter(Boolean).join('  ·  ');
  function screenObjs(sc, k) {
    const o = [];
    if (sc.type === 'cover') {
      if (wide) {
        const colL = G.left + 8, colW = coverIdx != null ? 560 : 900, colX = coverIdx != null ? colL : CX - colW / 2;
        let y = 150;
        o.push(ltext('cKick', 'ARTICLE', colX, y, colW, { fontSize: 13, weight: 800, letterSpacing: 3, fill: C.red })); y += 34;
        const tf = fitSize(article.title, colW, 230, 58, 30, 1.08, 0.58), t = ltext('cTitle', article.title, colX, y, colW, head({ fontSize: tf, lineHeight: 1.08 })); o.push(t); y += t._h + 18;
        if (L.dek) { const d = ltext('cDek', L.dek, colX, y, colW, { fontSize: 20, lineHeight: 1.5, fill: C.dim }); o.push(d); y += d._h + 22; }
        if (pic) { o.push(image('cAv', 'author', colX + 18, y + 18, 36, 36)); o.push(ltext('cMeta', meta, colX + 46, y + 8, colW - 46, { fontSize: 15, weight: 700, fill: C.dim })); }
        else o.push(ltext('cMeta', meta, colX, y + 8, colW, { fontSize: 15, weight: 700, fill: C.dim }));
        y += 64;
        o.push(...btn('cGo', 'Start reading  →', colX + 110, Math.min(y + 10, 570), 220, 54, true, 'vars.go(1);', 17));
        if (coverIdx != null) o.push(...framed('cv', coverIdx, 930, 364, 470, 470));
        else o.push(image('cLogo', 'logo', 1000, 340, 220, 220, { rotation: -4, alpha: 0.95 }));
      } else {
        let y = G.cT;
        if (coverIdx != null) { const f = fitImg(coverIdx, CW - 16, 210); o.push(...framed('cv', coverIdx, CX, y + f.h / 2 + 8, CW - 16, 210)); y += f.h + 34; }
        else y += 10;
        o.push(ltext('cKick', 'ARTICLE', G.left, y, CW, { fontSize: 11, weight: 800, letterSpacing: 2.5, fill: C.red })); y += 24;
        const tf = fitSize(article.title, CW, 130, 34, 20, 1.08, 0.58), t = ltext('cTitle', article.title, G.left, y, CW, head({ fontSize: tf, lineHeight: 1.08 })); o.push(t); y += t._h + 12;
        if (L.dek) { const df = fitSize(L.dek, CW, Math.max(40, 560 - y - 110), 15.5, 12.5, 1.45, 0.56), d = ltext('cDek', L.dek, G.left, y, CW, { fontSize: df, lineHeight: 1.45, fill: C.dim }); o.push(d); y += d._h + 12; }
        o.push(ltext('cMeta', meta, G.left, y, CW, { fontSize: 12.5, weight: 700, fill: C.dim, lineHeight: 1.4 })); y += 36;
        o.push(...btn('cGo', 'Start reading  →', CX, Math.min(y + 24, 600), CW, 50, true, 'vars.go(1);', 16));
      }
    } else if (sc.type === 'text') {
      const img = sc.img, w = sc.width;
      const left = wide ? (img ? (img.place === 'left' ? G.right - w : G.left + 8) : CX - w / 2) : G.left;
      let y = G.cT;
      if (!wide && img) { const f = fitImg(img.i, CW - 16, 200 - 16); o.push(...framed('si' + k, img.i, CX, y + f.h / 2 + 8, CW - 16, 200 - 16)); y += f.h + 16 + 14; }
      if (sc.heading) {
        if (sc.part) { o.push(ltext('hk' + k, 'PART ' + sc.part, left, y, w, { fontSize: wide ? 13 : 11, weight: 800, letterSpacing: wide ? 3 : 2.5, fill: C.red })); y += wide ? 30 : 24; }
        const hd = ltext('h' + k, sc.heading, left, y, w, head({ fontSize: G.h, lineHeight: 1.1 })); o.push(hd); y += hd._h + (wide ? 12 : 9);
        o.push(rect('hb' + k, left + (wide ? 32 : 24), y + 2.5, wide ? 64 : 48, 5, { fill: C.red, radius: 3 })); y += wide ? 24 : 17;
      }
      else if (sc.cont) { o.push(ltext('hc' + k, sc.cont.toUpperCase() + '  ·  CONTINUED', left, y, w, { fontSize: wide ? 12 : 10.5, weight: 800, letterSpacing: 2, fill: C.red })); y += wide ? 34 : 26; }
      else y += wide ? 10 : 6;
      o.push(ltext('b' + k, sc.paras.join('\n\n'), left, y, w, { fontSize: G.body, lineHeight: G.lh, fill: C.ink }));
      if (wide && img) { const cx = img.place === 'left' ? G.left + 8 + G.sideImg / 2 : G.right - G.sideImg / 2, c = cap(img.i), bh = c ? 400 : 440, ih = fitImg(img.i, G.sideImg, bh).h;
        const cy = 365 - (c ? 20 : 0);
        o.push(...framed('si' + k, img.i, cx, cy, G.sideImg, bh));
        if (c) o.push(text('sc' + k, c, cx, cy + ih / 2 + 34, { fontSize: 14.5, fill: C.dim, wrap: G.sideImg, lineHeight: 1.35 })); }
    } else if (sc.type === 'image') {
      const c = cap(sc.i), bh = wide ? (c ? 440 : 480) : (c ? 400 : 450), cy = wide ? 340 - (c ? 10 : 0) : 340 - (c ? 20 : 0);
      o.push(...framed('fi' + k, sc.i, CX, cy, wide ? 1040 : CW - 16, bh));
      if (c) o.push(text('fc' + k, c, CX, cy + fitImg(sc.i, wide ? 1040 : CW - 16, bh).h / 2 + (wide ? 40 : 34), { fontSize: wide ? 16 : 13.5, fill: C.dim, wrap: wide ? 900 : CW, lineHeight: 1.35 }));
      o.push(text('fh' + k, (wide ? 'CLICK' : 'TAP') + ' THE PICTURE TO ENLARGE', CX, wide ? 608 : 618, { fontSize: wide ? 11 : 9.5, weight: 800, letterSpacing: 2, fill: C.faint }));
    } else if (sc.type === 'quote') {
      const qw = wide ? 940 : CW - 10, qf = fitSize('“' + sc.text + '”', qw, wide ? 300 : 340, wide ? 46 : 28, wide ? 26 : 18, 1.22, 0.58);
      o.push(text('qm' + k, '“', CX, wide ? 170 : 150, { font: HEAD, weight: 700, fontSize: wide ? 120 : 84, fill: C.red, alpha: 0.25 }));
      o.push(text('q' + k, sc.text, CX, 360, head({ fontSize: qf, lineHeight: 1.22, fill: C.ink, wrap: qw })));
      o.push(rect('qr' + k, CX, wide ? 540 : 560, 60, 4, { fill: C.red, radius: 2 }));
      o.push(text('qb' + k, by ? '— ' + by : '', CX, wide ? 574 : 590, { fontSize: wide ? 16 : 13.5, weight: 700, fill: C.dim }));
    } else if (sc.type === 'sources') {
      const L0 = G.left + (wide ? 8 : 0);
      o.push(ltext('se' + k, 'SOURCES & CITATIONS', L0, G.cT, CW, { fontSize: wide ? 12 : 10.5, weight: 800, letterSpacing: 2, fill: C.red }));
      o.push(ltext('sh' + k, (sc.total === 1 ? '1 source' : sc.total + ' sources') + (sc.pages > 1 ? '  ·  ' + (sc.page + 1) + ' of ' + sc.pages : ''), L0, G.cT + (wide ? 24 : 20), CW, head({ fontSize: wide ? 32 : 22, lineHeight: 1.1 })));
      const rows = wide ? 5 : 6, top0 = G.cT + (wide ? 84 : 60), gap = 40, colW = wide ? (CW - 16 - gap) / 2 : CW, rowH = ((wide ? 612 : 626) - top0) / rows;
      const tf = wide ? 15.5 : 13.5, sf = wide ? 13.5 : 12, tw = colW - (wide ? 44 : 36);
      const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
      sc.items.forEach((c, j) => {
        const x = L0 + Math.floor(j / rows) * (colW + gap), y = top0 + (j % rows) * rowH, tx = x + (wide ? 44 : 36);
        let title = String(c.title || c.label || c.source || c.url || '').replace(/\s+/g, ' ').trim();
        while (title.length > 12 && lines(title, tf, tw, 'bold') > 2) title = title.replace(/\s*\S+\s*…?$/, '') + '…'; // at most two lines
        const sub = c.kind === 'mention' ? '“' + clip(c.quote, wide ? 90 : 60) + '”'
          : c.url ? (c.site || hostOf(c.url)) + (c.type ? ' · ' + c.type : '') + (c.broken ? ' · this link may be broken' : '') + '  ↗' : 'From the writer’s source list';
        const t = ltext('st' + k + '_' + j, title, tx, y, tw, { fontSize: tf, weight: 800, lineHeight: 1.25, fill: C.ink });
        o.push(text('sn' + k + '_' + j, String(c.n), x + 14, y + tf * 0.62, head({ fontSize: wide ? 20 : 17, fill: C.red })));
        o.push(t, ltext('ss' + k + '_' + j, clip(sub, wide ? 110 : 70), tx, y + t._h + 3, tw, { fontSize: sf, fill: c.broken ? C.faint : C.dim, lineHeight: 1.3 }));
        if (c.url) o.push(rect('sx' + k + '_' + j, x + colW / 2, y + rowH / 2 - 6, colW, rowH - 6, Object.assign({ fill: null, onClick: `getURL(${J(c.url)});` },
          hov(`obj('st${k}_${j}').fill = '${C.red}';`, `obj('st${k}_${j}').fill = '${C.ink}';`))));
      });
      if (sc.page === sc.pages - 1) o.push(ltext('sf' + k, (wide ? 'Click' : 'Tap') + ' a source to open it. Links were checked when the article was published.', L0, wide ? 618 : 632, CW, { fontSize: wide ? 12.5 : 10.5, fill: C.faint }));
    } else { // end
      o.push(image('eLogo', 'logo', CX, wide ? 170 : 168, wide ? 84 : 70, wide ? 84 : 70, { rotation: -6 }));
      o.push(text('eT', 'Thanks for reading', CX, wide ? 260 : 248, head({ fontSize: wide ? 44 : 30 })));
      o.push(text('eN', article.title, CX, wide ? 316 : 300, { fontSize: wide ? 19 : 15, weight: 700, fill: C.dim, wrap: wide ? 900 : CW, lineHeight: 1.35 }));
      o.push(text('eB', by ? 'by ' + by : '', CX, wide ? 352 : 350, { fontSize: wide ? 16 : 13.5, fill: C.dim }));
      const profile = article.author && article.author.username ? `getURL('https://our-stuff.ca/${article.author.username}', '_top');` : '';
      if (wide) {
        o.push(...btn('e1', '↺  Read it again', CX - 250, 450, 220, 52, false, 'vars.go(0);'));
        o.push(...btn('e2', 'More articles  ↗', CX, 450, 220, 52, true, "getURL('https://our-stuff.ca/articles', '_top');"));
        if (profile) o.push(...btn('e3', '@' + article.author.username + '  ↗', CX + 250, 450, 220, 52, false, profile, article.author.username.length > 14 ? 13 : 16));
      } else {
        o.push(...btn('e2', 'More articles  ↗', CX, 430, CW, 50, true, "getURL('https://our-stuff.ca/articles', '_top');"));
        if (profile) o.push(...btn('e3', '@' + article.author.username + '  ↗', CX, 492, CW, 50, false, profile));
        o.push(...btn('e1', '↺  Read it again', CX, 554, CW, 50, false, 'vars.go(0);'));
      }
    }
    o.forEach(x => { delete x._h; delete x.cw; });
    return o;
  }
  const scrKeys = { }, scrNames = [];
  screens.forEach((sc, k) => {
    const objs = screenObjs(sc, k);
    scrNames[k] = objs.map(o => o.name); // faded out before the next screen fades in
    scrKeys[F(k)] = key(objs.map(o => Object.assign(clone(o), { alpha: 0, y: o.y + (wide ? 16 : 12) })), { tween: true });
    scrKeys[F(k) + 10] = key(objs);
  });

  // ── what stays on screen: the card, the top bar, progress, Back / Next ──
  const bgObjs = [rect('shadow', CX, (G.cardT + G.cardB) / 2 + 3, W - (wide ? 72 : 16), G.cardB - G.cardT, { fill: '#000000', alpha: 0.04, radius: wide ? 22 : 18 }),
    rect('card', CX, (G.cardT + G.cardB) / 2, W - (wide ? 80 : 20), G.cardB - G.cardT, { fill: C.card, stroke: C.line, strokeWidth: 1, radius: wide ? 22 : 18 })];
  const shortTitle = article.title.length > (wide ? 64 : 0) ? article.title.slice(0, 62) + '…' : article.title;
  const topObjs = [rect('bar', CX, G.top / 2, W, G.top, { fill: C.card }), rect('barLine', CX, G.top, W, 1, { fill: C.line }),
    rect('track', CX, G.top + 2, W, 3, { fill: C.track }), rect('prog', 0, G.top + 2, 0, 3, { fill: C.red }),
    image('tLogo', 'logo', wide ? 48 : 32, G.top / 2, wide ? 50 : 42, wide ? 50 : 42, { onClick: "getURL('https://our-stuff.ca/articles', '_top');" }),
    ...wordmark(wide ? 80 : 58, G.top / 2, wide ? 20 : 16.5),
    text('pg', '', wide ? 1046 : 296, G.top / 2, { fontSize: wide ? 14 : 12.5, weight: 800, fill: C.dim }),
    ...(wide ? [text('tTitle', shortTitle, 610, G.top / 2, { fontSize: 14.5, weight: 700, fill: C.faint })] : []),
    ...btn('toc', wide ? '☰  Contents' : '☰', wide ? 1172 : 368, G.top / 2, wide ? 128 : 40, wide ? 38 : 34, false, 'vars.toc(true);', wide ? 14.5 : 15)];
  const navObjs = [...btn('back', '←  Back', wide ? 150 : 62, G.navY, wide ? 150 : 100, wide ? 46 : 42, false, 'vars.prev();', wide ? 16 : 14),
    ...btn('next', 'Next  →', wide ? 1130 : 330, G.navY, wide ? 170 : 120, wide ? 46 : 42, true, 'vars.next();', wide ? 16 : 14.5),
    text('navHint', wide ? '← → keys work too' : 'or swipe', CX, G.navY, { fontSize: wide ? 13 : 11.5, fill: C.faint, weight: 700 })];

  // ── Contents (hidden until ☰) ──
  const tcObjs = [rect('tcBg', CX, H / 2, W, H, { fill: '#111111', alpha: 0.35, visible: false, onClick: 'vars.toc(false);' })];
  const pw = wide ? 440 : W, px = wide ? W - pw / 2 : CX;
  tcObjs.push(rect('tcPanel', px, H / 2, pw, H, { fill: C.card, visible: false }), ltext('tcHead', 'Contents', px - pw / 2 + (wide ? 40 : 26), 34, 200, head({ fontSize: wide ? 26 : 22, visible: false })),
    ...btn('tcX', '✕', px + pw / 2 - (wide ? 44 : 34), 50, 40, 40, false, 'vars.toc(false);', 15).map(o => Object.assign(o, { visible: false })));
  const tcStep = Math.min(wide ? 46 : 42, (H - 130) / toc.length), tcFs = Math.min(wide ? 18 : 16, tcStep * 0.42);
  // one line each: a long heading is shortened with … (bold text runs a little wider than the measure)
  const oneLine = (str, fs, w) => { if (strW(str, fs * 1.06, 'body') <= w) return str; while (str.length > 4 && strW(str + '…', fs * 1.06, 'body') > w) str = str.slice(0, -1); return str.trimEnd() + '…'; };
  toc.forEach((t, k) => tcObjs.push(ltext('tc' + k, oneLine((k && k < toc.length - 1 ? t.screen + '   ' : '') + t.label, tcFs, pw - (wide ? 80 : 52)), px - pw / 2 + (wide ? 40 : 26), 100 + k * tcStep, pw - (wide ? 80 : 52),
    { fontSize: tcFs, weight: 700, fill: k === 0 || k === toc.length - 1 ? C.dim : C.ink, visible: false, lineHeight: 1.2, onClick: `vars.go(${t.screen}); vars.toc(false);`,
      ...hov(`this.fill = '${C.red}';`, `this.fill = '${k === 0 || k === toc.length - 1 ? C.dim : C.ink}';`) })));
  tcObjs.forEach(o => { delete o._h; });

  // ── the big picture view ──
  const lbObjs = [rect('lbBg', CX, H / 2, W, H, { fill: '#111111', alpha: 0.94, visible: false, onClick: 'vars.lb(-1);' })];
  imgs.forEach((im, i) => { const f = fitImg(i, W - (wide ? 120 : 20), H - (wide ? 150 : 170)); lbObjs.push(image('lb' + i, 'img' + i, CX, H / 2 - 20, f.w, f.h, { visible: false, onClick: 'vars.lb(-1);' })); });
  lbObjs.push(text('lbCap', '', CX, H - (wide ? 54 : 62), { fontSize: wide ? 16 : 13.5, fill: '#ffffff', wrap: W - 60, visible: false }),
    text('lbX', '✕  ' + (wide ? 'CLICK' : 'TAP') + ' TO CLOSE', CX, H - (wide ? 24 : 26), { fontSize: wide ? 11 : 10, weight: 800, letterSpacing: 2, fill: '#bbbbbb', visible: false }));

  const CFG = { names: scrNames, N, W, wide, toc: toc.length, imgs: imgs.length, caps: imgs.map((_, i) => cap(i)), title: article.title };
  const SETUP = `// Runs once: navigation (buttons, keys, swipe), Contents and the picture view
if (!vars.ready) {
var C = ${J(CFG)};
vars.C = C; vars.at = 0; vars.ready = true;
// changing screens: the one showing fades out, then the next fades in (its keyframes)
vars.go = function (i) { i = Math.max(0, Math.min(C.N - 1, i));
  if (vars.out) { vars.out.to = i; return; }                       // already fading: just aim at the latest choice
  if (i === vars.at && vars.started) return;
  if (!vars.started) { vars.started = true; gotoAndPlay('s' + i); return; }
  var objs = [];
  (C.names[vars.at] || []).forEach(function (n) { var o = obj(n); if (o && o.exists()) objs.push({ o: o, a: o.alpha, y: o.y }); });
  vars.out = { to: i, t: 0, objs: objs };
};
vars.next = function () { vars.go((vars.out ? vars.out.to : vars.at) + 1); }; // quick presses count from where it's heading
vars.prev = function () { vars.go((vars.out ? vars.out.to : vars.at) - 1); };
vars.show = function (i) {
  vars.at = i;
  obj('pg').text = i === 0 ? '' : i === C.N - 1 ? 'The end' : i + ' / ' + (C.N - 2);
  var p = obj('prog'); p.w = C.W * (i / (C.N - 1)); p.x = p.w / 2;
  ['back', 'backL'].forEach(function (n) { obj(n).visible = i > 0; });
  ['next', 'nextL'].forEach(function (n) { obj(n).visible = i > 0 && i < C.N - 1; });
  obj('navHint').visible = i === 1;
};
vars.toc = function (on) {
  vars.tocOn = on;
  ['tcBg', 'tcPanel', 'tcHead', 'tcX', 'tcXL'].forEach(function (n) { obj(n).visible = on; });
  for (var k = 0; k < C.toc; k++) obj('tc' + k).visible = on;
};
vars.lb = function (i) {
  vars.lbOn = i >= 0;
  obj('lbBg').visible = i >= 0; obj('lbX').visible = i >= 0;
  for (var k = 0; k < C.imgs; k++) obj('lb' + k).visible = k === i;
  obj('lbCap').visible = i >= 0 && !!C.caps[i]; obj('lbCap').text = i >= 0 ? C.caps[i] : '';
};
// keys: → / space / page down = next, ← / page up = back, escape closes (every press counts, however quick)
window.addEventListener('keydown', function (e) {
  if (e.repeat) return;
  if (e.key === 'Escape' && (vars.tocOn || vars.lbOn)) { vars.toc(false); vars.lb(-1); return; }
  if (vars.tocOn || vars.lbOn) return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') vars.next();
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') vars.prev();
});
onEnterFrame(function () {
  // fade-out of the screen being left (8 frames), then on to the next
  if (vars.out) { var f = vars.out; f.t++;
    var p = Math.min(1, f.t / 8), e = p * p;
    f.objs.forEach(function (x) { x.o.alpha = x.a * (1 - e); x.o.y = x.y - e * (C.wide ? 12 : 9); });
    // script-set values stick to an object, so clear them: the screen fades in normally if it's shown again
    if (p >= 1) { var to = f.to; vars.out = null; f.objs.forEach(function (x) { x.o.reset(); }); if (to !== vars.at) gotoAndPlay('s' + to); }
  }
  // swipe left / right
  if (mouse.down && !vars.md) { vars.md = true; vars.sx = mouseX; vars.sy = mouseY; }
  if (!mouse.down && vars.md) { vars.md = false; var dx = mouseX - vars.sx, dy = mouseY - vars.sy;
    if (!vars.tocOn && !vars.lbOn && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { if (dx < 0) vars.next(); else vars.prev(); } }
});
}
vars.show(0);`;
  const actions = { 0: SETUP, 10: 'stop();' }, labels = {};
  for (let k = 0; k < N; k++) { labels[F(k)] = 's' + k; if (k) actions[F(k)] = `vars.show(${k});`; actions[F(k) + 10] = 'stop();'; }
  const layer = (name, keys) => ({ id: id('L'), name, visible: true, locked: false, length: END + 1, keys });
  return {
    name: ctx.title + (wide ? '' : ' (phone)'), width: W, height: H, fps: 30, bg: C.bg, loop: false,
    webfonts: [{ family: 'Fredoka', weights: [600, 700] }, { family: 'Nunito', weights: [400, 700, 800] }],
    design: { kind: 'article', screens: N, layout: L.by }, labels, actions, symbols: {}, assets,
    layers: [layer('Picture view', { 0: key(lbObjs) }), layer('Contents', { 0: key(tcObjs) }), layer('Top bar', { 0: key(topObjs) }), layer('Back / Next', { 0: key(navObjs) }),
      layer('Screens', scrKeys), layer('Card', { 0: key(bgObjs) })],
  };
}

// Plain text (and pictures) of an article, for the page around the movie: screen readers, search engines
function plainHTML(article, esc) {
  const L = article.layout || { sections: [], captions: {} }, imgs = article.images || [], blocks = blocksOf(extractCitations(article.text).body);
  const at = new Map(); L.sections.forEach(s => s.images.forEach(x => { if (!at.has(s.start)) at.set(s.start, []); at.get(s.start).push(x.i); }));
  const starts = new Map(L.sections.map(s => [s.start, s.heading]));
  let pn = 0; const out = [];
  if (L.cover != null && imgs[L.cover]) out.push(fig(L.cover));
  blocks.forEach(b => {
    if (b.h) return out.push(`<h2>${esc(b.h)}</h2>`);
    if (starts.get(pn) && !blocks.some(x => x.h === starts.get(pn))) out.push(`<h2>${esc(starts.get(pn))}</h2>`);
    out.push(`<p>${esc(b.p).replace(/\n/g, '<br>')}</p>`);
    (at.get(pn) || []).forEach(i => { if (i !== L.cover && imgs[i]) out.push(fig(i)); });
    pn++;
  });
  function fig(i) { let c = imgs[i].caption || (L.captions || {})[i] || ''; if (imgs[i].ai) c = c ? c + ' · ✨ AI illustration' : '✨ AI illustration'; return `<figure><img src="${esc(imgs[i].url)}" alt="${esc(c || imgs[i].name || '')}" loading="lazy">${c ? `<figcaption>${esc(c)}</figcaption>` : ''}</figure>`; }
  const cites = article.citations || [];
  if (cites.length) out.push(`<h2 id="sources">Sources</h2>\n${sourcesHTML(cites, esc)}`);
  return out.join('\n');
}
// The numbered source list (article page and plain text)
function sourcesHTML(cites, esc) {
  return '<ol class="artsrc">' + cites.map(c => {
    const title = esc(c.title || c.label || c.source || c.url || ''), host = (() => { try { return new URL(c.url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } })();
    const what = c.kind === 'mention' ? `<span>Named in the article: “${esc(c.quote || '')}”</span>`
      : c.url ? `<span>${esc(c.site || host)}${c.type ? ' · ' + esc(c.type) : ''}${c.broken ? ' · <i>this link may be broken</i>' : ''}</span>` : '<span>From the writer’s source list</span>';
    return `<li value="${Number(c.n) || ''}">${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener nofollow ugc">${title} ↗</a>` : `<b>${title}</b>`}${what}</li>`;
  }).join('') + '</ol>';
}

module.exports = { extractCitations, sourcesHTML, blocksOf, wordsOf, readMinutes, autoLayout, cleanLayout, askLayout, buildArticleMovie, plainHTML, MAX_TEXT, MAX_IMAGES };
