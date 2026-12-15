// Articles (our-stuff.ca/articles/<slug>): a writer's own words and pictures, turned into an interactive
// Flash2 movie in our-stuff.ca's own look — no random designs, no game. The AI only LAYS IT OUT
// (section breaks, headings where the writer gave none, which picture goes where, the cover, a few
// pull quotes copied word for word, captions); it never rewrites the text (lib/articleTidy.js clears out
// leftovers and repeats first; lib/wordDoc.js reads Word documents). If the AI can't help,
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
const MAX_TEXT = 80000, MAX_IMAGES = 20;
const SERIES = ['#d52b1e', '#2a78d6', '#1baf7a', '#eda100', '#4a3aa7', '#e87ba4']; // chart colours, in this order (checked for colour-blind readers)

const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
// a heading too long to keep is cut at a whole word and ends with …, never mid-sentence
const clipWords = (v, n) => { const s = clip(v, 10000); if (s.length <= n) return s; const c = s.slice(0, n - 1), sp = c.lastIndexOf(' '); return (sp > n * 0.6 ? c.slice(0, sp) : c).replace(/[\s,;:—–-]+$/, '') + '…'; };
const norm = s => String(s || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();

// ── the writer's text -> blocks: paragraphs, and the headings they wrote ──
// A heading is a "# heading" / "**heading**" line, or a short line on its own that reads like a title:
// no sentence punctuation at the end, not a list item, and followed by longer prose.
const LIST_ITEM = /^\s*(?:[-*•>]|\d+[.)]|\(?[a-z0-9]\))\s/i;
function headingOf(line, next) {
  const md = /^\s*(?:#{1,3}\s+(.+?)|\*\*(.+?)\*\*|__(.+?)__)\s*#*\s*$/.exec(line);
  if (md) return clipWords(md[1] || md[2] || md[3], 160); // the writer marked it: keep it whole
  const t = line.trim(), words = t.split(/\s+/).length;
  if (t.length < 2 || t.length > 80 || words > 12 || !next) return '';
  if (/[.,;:!…"”'’)\]]$/.test(t) || (/\?$/.test(t) && words > 10)) return '';        // ends like a sentence
  if (LIST_ITEM.test(t) || /https?:\/\/|www\./i.test(t) || !/^[\p{Lu}\p{N}"“‘'¿¡]/u.test(t)) return '';
  const n = next.trim(); if (n.length < Math.max(40, t.length * 1.5) || LIST_ITEM.test(n)) return ''; // prose follows it
  return clip(t, 80);
}
// Version 2 (every article made since the format filter; layout.v says which) also reads tables, charts, lists,
// quotes, "### smaller headings" and [Picture 2] markers. Everything but a heading is one numbered block with `p`,
// its plain words, and a `kind`: { p, kind: 'list', items } / 'table' / 'chart' / 'quote' / 'sub' / 'pic'.
const ITEM = /^(\s*)(?:[-*•●▪◦–]|(\d{1,3}[.)]|\(?[a-z]\)))\s+(\S.*)$/i, PIC = /^\[Picture (\d{1,2})\]$/i, TAG = /^\[(Table|Chart):\s*(?:(bar|line|pie)\s*:\s*)?(.*?)\s*\]$/i, PIPE = /^\|.*\|$/;
const cellsOf = l => l.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n').replace(/ *\n */g, '\n').trim());
const unmark = s => String(s || '').replace(/\*\*(?=\S)(.+?)\*\*/g, '$1').replace(/(^|[^\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w*])/g, '$1$2').replace(/\*\*/g, '');
const numOf = s => { const t = String(s == null ? '' : s).replace(/[\s,$€£%~]/g, '').replace(/−/g, '-'); return t && isFinite(+t) ? +t : null; };
function tableOf(rows, tag) {
  let r = rows.map(cellsOf), head = null;
  const rule = x => x.length && x.every(c => /^:?-{2,}:?$/.test(c));
  if (r[1] && rule(r[1])) { head = r[0]; r = r.slice(2); } r = r.filter(x => !rule(x) && x.some(Boolean));
  const w = Math.min(12, Math.max(head ? head.length : 0, ...r.map(x => x.length))), pad = x => Array.from({ length: w }, (_, i) => x[i] || '');
  if (head) head = head.some(Boolean) ? pad(head) : null; r = r.map(pad); if (!r.length && !head) return null;
  const title = tag ? clip(tag[3], 120) : '', p = [head, ...r].filter(Boolean).map(x => x.filter(Boolean).map(unmark).join(' — ').replace(/\n/g, ' ')).join('\n');
  if (tag && tag[1].toLowerCase() === 'chart' && head && w >= 2 && r.length && r.every(x => x.slice(1).some(c => numOf(c) != null) && x.slice(1).every(c => !c || numOf(c) != null)))
    return { p, kind: 'chart', type: (tag[2] || 'bar').toLowerCase(), title, cols: head, rows: r };
  return { p, kind: 'table', title, head, rows: r };
}
function blocks2(text) {
  const out = [], T = String(text || '').replace(/\r/g, '').slice(0, MAX_TEXT), chunks = T.split(/\n[ \t]*\n+/).map(c => c.replace(/\t/g, '  ').replace(/[ ]+$/gm, '').replace(/^\n+|\n+$/g, '')).filter(c => c.trim());
  const marks = (T.match(/^#{1,2}\s+\S/gm) || []).length; // the writer marks their own headings: no guessing
  const addH = h => { const l = out[out.length - 1]; if (l && l.h) l.h = clipWords(l.h + (/[?!:.]$/.test(l.h) ? ' ' : ': ') + h, 160); else out.push({ h }); }; // "Part One" straight above "The harbour"
  chunks.forEach((c, ci) => {
    const ls = c.split('\n'), next = i => (ls[i + 1] != null ? ls[i + 1] : (chunks[ci + 1] || '').split('\n')[0]).trim();
    const plain = ls.filter(l => !ITEM.test(l) && !PIPE.test(l.trim())), prose = plain.length >= 3 && plain.reduce((s, l) => s + l.length, 0) / plain.length > 60;
    let para = []; const flush = () => { if (para.length) out.push({ p: para.join('\n') }); para = []; };
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i].replace(/(\S) {2,}/g, '$1 '), t = l.trim(); let m;
      if (!t || /^([-*_—–] ?){3,}$/.test(t)) { flush(); continue; }
      if ((m = PIC.exec(t))) { flush(); out.push({ p: '', kind: 'pic', i: +m[1] - 1 }); continue; }
      const tag = TAG.exec(t);
      if (PIPE.test(t) || (tag && PIPE.test((ls[i + 1] || '').trim()))) {
        flush(); const rows = []; if (tag) i++;
        while (i < ls.length && PIPE.test(ls[i].trim())) rows.push(ls[i++].trim()); i--;
        const b = tableOf(rows, tag); if (b) out.push(b); continue;
      }
      if ((m = /^###+\s+(.+?)\s*#*$/.exec(t)) && marks) { flush(); out.push({ p: clip(unmark(m[1]), 140), kind: 'sub' }); continue; }
      const h = marks && !/^#{1,3}\s/.test(t) ? '' : headingOf(t, next(i)); if (h) { flush(); addH(unmark(h)); continue; }
      if (/^>\s*\S/.test(t)) { flush(); const q = []; while (i < ls.length && /^\s*>/.test(ls[i])) q.push(ls[i++].replace(/^\s*>\s?/, '')); i--; out.push({ p: q.join('\n').trim(), kind: 'quote' }); continue; }
      if (ITEM.test(l) && (!/^\s*\(?[a-z]\)/i.test(l) || (ls[i + 1] && ITEM.test(ls[i + 1])))) {
        flush(); const items = [];
        for (; i < ls.length && (m = ITEM.exec(ls[i])); i++) items.push({ lvl: Math.min(3, Math.floor(m[1].length / 2)), mark: m[2] || '•', t: m[3].replace(/ {2,}/g, ' ').trim() }); i--;
        const last = out[out.length - 1];
        if (last && last.kind === 'list' && !para.length && i + 1 - items.length === 0 && (items[0].mark === '•') === (last.items[0].mark === '•') && items[0].mark !== '1.') last.items.push(...items); // a list typed with blank lines in it
        else out.push({ p: '', kind: 'list', items });
        const L = out[out.length - 1]; L.p = L.items.map(x => x.mark + ' ' + x.t).join('\n'); continue;
      }
      if (prose) { flush(); para.push(t); flush(); } else para.push(t);
    }
    flush();
  });
  // a picture above the very first heading belongs with that heading
  const h0 = out.findIndex(b => b.kind !== 'pic'); if (h0 > 0 && out[h0].h) out.unshift(out.splice(h0, 1)[0]);
  return out.slice(0, 1500);
}
function blocksOf(text, v) {
  if (v === 2) return blocks2(text);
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
const REF_HEAD = /^\s*(?:#{1,3}\s*)?(sources?|references?|citations?|works cited|bibliography|(?:further|recommended|suggested) reading|notes(?: and sources)?|footnotes)\s*:?\s*$/i;
const URL_RE = /\bhttps?:\/\/[^\s<>"'`]+[^\s<>"'`.,;:!?)\]]/gi;
function extractCitations(text) {
  let t = String(text || '').replace(/\r/g, '').slice(0, MAX_TEXT);
  const cites = [], byUrl = new Map();
  // the list at the end: its heading starts a line in the last part of the text
  const lines = t.split('\n'); let at = -1;
  for (let i = lines.length - 1; i >= Math.floor(lines.length * 0.4); i--) if (REF_HEAD.test(lines[i])) { at = i; break; }
  if (at > 0) {
    const entries = lines.slice(at + 1).map(l => l.trim()).filter(Boolean);
    let next = 1; const MARK = /^(?:\[(\d{1,3})\]|(\d{1,3})[.)]|[-*•·–])\s*(.+)$/, mostly = entries.filter(l => MARK.test(l)).length > entries.length * 0.6;
    entries.forEach(l => {
      const m = MARK.exec(l); if (!m && mostly && l.length < 60 && !/https?:/.test(l)) return; // a label inside the list ("Journalism")
      n = m && +(m[1] || m[2]) || next, body = (m ? m[3] : l).trim();
      const md = /\[([^\]]{1,300})\]\((https?:\/\/[^\s)]+)\)/.exec(body), url = md ? md[2] : (body.match(URL_RE) || [])[0] || '';
      const label = (md ? body.replace(/\[([^\]]{1,300})\]\((https?:\/\/[^\s)]+)\)/g, '$1') : body.replace(URL_RE, ''))
        .replace(/[\s,;]*[-–—:,;]\s*$/, '').replace(/\s+/g, ' ').trim();
      if (!label && !url) return;
      cites.push({ n, url, label: label.slice(0, 240), kind: 'list' }); if (url) byUrl.set(url, n); next = Math.max(next, n) + 1;
    });
    if (cites.length) t = lines.slice(0, at).join('\n').trim();
  }
  let next = cites.reduce((m, c) => Math.max(m, c.n), 0) + 1;
  const numberFor = (url, label) => { if (byUrl.has(url)) return byUrl.get(url); const n = next++; byUrl.set(url, n); cites.push({ n, url, label: (label || '').slice(0, 240), kind: 'link' }); return n; };
  t = t.replace(/\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)]+)\)/g, (m, label, url) => label + ' [' + numberFor(url, label) + ']'); // [words](link)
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
// pictures the writer (or their Word document) put at an exact spot with [Picture 2]: they stay there
const placedIn = blocks => new Set(blocks.filter(b => b.kind === 'pic').map(b => b.i));
function autoLayout(blocks, nImg, dek, coverPick) {
  const { starts, paras } = forcedStarts(blocks), sections = [];
  const pText = blocks.filter(b => !b.h).map(b => b.p), placed = placedIn(blocks);
  let chars = 0;
  for (let i = 0; i < paras; i++) {
    const startHere = i === 0 || starts.has(i) || (!starts.size && chars > 1400);
    if (startHere) { sections.push({ start: i, heading: starts.get(i) || '', images: [], quote: '' }); chars = 0; }
    chars += pText[i].length;
  }
  if (!sections.length) sections.push({ start: 0, heading: '', images: [], quote: '' });
  const cover = coverPick != null && coverPick < nImg ? coverPick : nImg ? 0 : null;
  const rest = []; for (let i = 0; i < nImg; i++) if (i !== cover && !placed.has(i)) rest.push(i);
  rest.forEach((img, k) => { const s = sections[k % sections.length]; s.images.push({ i: img, place: s.images.length ? 'full' : (k % 2 ? 'left' : 'right') }); });
  const first = unmark((blocks.find(b => b.p && !b.kind) || {}).p || ''), sentence = (first.match(/^[^.!?]{20,180}[.!?]/) || [''])[0];
  return { dek: dek || sentence, cover, sections, captions: {}, by: 'auto', v: 2 };
}
// Keep only what's valid from the AI's layout; anything missing is filled in by rule
function cleanLayout(raw, blocks, nImg, dek) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const { starts, paras } = forcedStarts(blocks), pText = blocks.filter(b => !b.h).map(b => b.p), placed = placedIn(blocks);
  const int = (v, max) => (Number.isInteger(+v) && +v >= 0 && +v < max ? +v : null);
  const given = new Map();
  (Array.isArray(raw.sections) ? raw.sections : []).forEach(s => { const st = int(s && s.start, paras); if (st != null && !given.has(st)) given.set(st, s); });
  const all = [...new Set([0, ...starts.keys(), ...given.keys()])].sort((a, b) => a - b);
  const usedImg = new Set(placed), cover = int(raw.cover, nImg);
  if (cover != null) usedImg.add(cover);
  let quotes = 0;
  const sections = all.map((st, k) => {
    const s = given.get(st) || {}, end = k + 1 < all.length ? all[k + 1] : paras, body = norm(unmark(pText.slice(st, end).join(' ')));
    const images = (Array.isArray(s.images) ? s.images : []).map(x => ({ i: int(x && x.image, nImg), place: ['left', 'right', 'full'].includes(x && x.place) ? x.place : 'right' }))
      .filter(x => x.i != null && !usedImg.has(x.i) && usedImg.add(x.i));
    let quote = clip(s.quote, 240);
    if (quote && (quotes >= 3 || !body.includes(norm(quote).replace(/^["“]|["”]$/g, '')) || quote.length < 25)) quote = ''; // must be the writer's own words
    if (quote) quotes++;
    return { start: st, heading: starts.get(st) || clipWords(s.heading, 60), images, quote };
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
    if (pi == null || source.length < 3 || quote.length < 6 || !norm(unmark(pText[pi])).includes(norm(quote))) return;
    const k = norm(source); if (seen.has(k) || mentions.length >= 25) return; seen.add(k);
    mentions.push({ source, quote, paragraph: pi });
  });
  return { dek: dek || clip(raw.dek, 200), cover: cover != null ? cover : (nImg ? 0 : null), sections, captions, mentions, by: 'ai', v: 2 };
}

// ── asking the AI for a layout ──
const RULES = `You lay out articles for our-stuff.ca. The writer's words are final: you NEVER rewrite, shorten or add to their text. You only decide how it is presented as a slide-by-slide interactive reading experience.

Return ONLY one JSON object — no markdown, no explanation:
{
  "dek": "a one-sentence summary in the writer's tone, max 130 chars (only used if they didn't write one)",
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
- Blocks marked [table], [chart], [list], [quote] or [sub] are shown as they are: keep them with the words that introduce them, and never pull a quote from them. A picture marked "already placed here" stays there — leave it out of "images" (you may still use it as the cover, and caption it).
- Captions: describe what you see; keep the writer's own caption when they gave one (just return it). Don't guess names of people.
- Citations: list every place the writer credits an outside source for a fact, number or quote ("according to Statistics Canada", "a 2023 CBC report found", "as Margaret Atwood wrote", "the Halifax Examiner reported"). Copy the crediting words exactly in "quote". Never invent or guess sources; if there are none, return []. Links and [n] markers are handled already — skip those.`;
async function askLayout({ title, dek, blocks, images, imageBlocks }) {
  if (!Anthropic || !process.env.ANTHROPIC_API_KEY) throw new Error('AI not available');
  let n = 0;
  const list = blocks.map(b => (b.h ? `[H] ${b.h}` : `P${n++}${b.kind ? ' [' + (b.kind === 'pic' ? `PICTURE ${b.i} is already placed here` : b.kind) + ']' : ''}: ${b.p}`)).join('\n\n');
  const msg = `TITLE: ${title}\n${dek ? 'THE WRITER’S SUMMARY: ' + dek + '\n' : ''}\nTHE ARTICLE (P = paragraph number, [H] = the writer's own heading):\n\n${list}\n\nPICTURES: ${images.length}` +
    images.map((im, i) => `\nPICTURE ${i}: file "${im.name}"${im.caption ? ', writer’s caption: "' + im.caption + '"' : ''}`).join('') +
    (images.length ? '\n\nThe pictures themselves are attached below in the same order (MY PHOTO 1 is PICTURE 0, MY PHOTO 2 is PICTURE 1, and so on).' : '');
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 45000, maxRetries: 0 }); // (the site answers within a minute; if this can't, autoLayout steps in)
  const r = await client.messages.create({ model: process.env.AI_MODEL || 'claude-sonnet-4-6', max_tokens: 6000, temperature: 0.3, system: RULES,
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
// (\u0001 in front of a word = bold, \u0002 = italic; see `rich` below and richRuns in the player)
const strW = (s, fs, face, ls) => { let w = 0, f = face; for (const ch of s) { const c = ch.codePointAt(0); if (c === 1) { f = 'bold'; continue; } if (c === 2) continue; if (c === 32) f = face; w += c >= 32 && c < 127 ? EM[f][c - 32] : c > 0x2e7f ? 1 : 0.55; } return w * fs + (ls || 0) * [...s].length; };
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
function sentences(p) { return p.split(/(?<=[.!?…]["”’)\]]*\s+)(?=\S)/).filter(Boolean); } // ($600.3 million stays whole)

// ── the movie ──
// article: { title, dek, text, images: [{ url, w, h, caption, name }], layout, author: { name, username, picture }, date }
function buildArticleMovie(article, lay, ctx) {
  const wide = lay === 'wide', W = wide ? 1280 : 400, H = 720, CX = W / 2;
  const L = article.layout, blocks = blocksOf(extractCitations(article.text).body, L.v), units = blocks.filter(b => !b.h); // (links as [n] markers; the source list becomes the Sources screens)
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

  // ── blocks inside a text screen: paragraphs, smaller headings, lists, quotes ──
  const SUB = wide ? 25 : 18, IND = wide ? 26 : 20;
  // **bold** and *italic* -> marks in front of every word, so text can wrap and split anywhere
  function rich(str) {
    const each = (w, m) => w.split(/(\s+)/).map(x => (x && !/^\s+$/.test(x) ? m + x : x)).join('');
    return String(str || '').replace(/[\u0001\u0002]/g, '').replace(/\*\*(?=\S)([^\n]+?)\*\*/g, (m, w) => each(w.replace(/\*/g, ''), '\u0001')).replace(/(^|[^\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w*])/g, (m, a, w) => a + each(w, '\u0002')).replace(/\*\*/g, '');
  }
  const richly = t => (/[\u0001\u0002]/.test(t) ? { rich: true } : {});
  const itemGap = G.body * 0.38;
  function unitH(u, width) {
    if (u.kind === 'sub') return textH(u.p, SUB, width, 1.2, 0.58);
    if (u.kind === 'list') return u.items.reduce((h, x, i) => h + textH(rich(x.t), G.body, width - IND * (x.lvl + 1), G.lh) + (i ? itemGap : 0), 0);
    if (u.kind === 'quote') return textH(u.t, G.body, width - (wide ? 44 : 32), G.lh) + (wide ? 28 : 22);
    return textH(u.t, G.body, width, G.lh);
  }
  const gapOf = (prev, u) => (!prev ? 0 : prev.kind === 'sub' ? G.body * 0.45 : u.kind === 'sub' ? G.body * 1.5 : u.kind === 'list' && !prev.kind ? G.body * 0.8 : G.body * G.lh * (wide ? 1 : 0.8));
  function unitObjs(k, j, u, left, y, w) {
    const id0 = k + '_' + j, o = [], body = { fontSize: G.body, lineHeight: G.lh, fill: C.ink };
    if (u.kind === 'sub') o.push(ltext('bh' + id0, u.p, left, y, w, head({ fontSize: SUB, lineHeight: 1.2 })));
    else if (u.kind === 'list') u.items.forEach((x, i) => {
      const t = rich(x.t), X = left + IND * x.lvl, h = textH(t, G.body, w - IND * (x.lvl + 1), G.lh), my = y + G.body * G.lh / 2;
      if (x.mark === '•') o.push(Object.assign(rect('bm' + id0 + '_' + i, X + IND * 0.36, my, wide ? 8 : 6, wide ? 8 : 6, { radius: 4, fill: x.lvl ? null : C.red, stroke: x.lvl ? C.red : null, strokeWidth: x.lvl ? 1.6 : 0 })));
      else o.push(text('bm' + id0 + '_' + i, x.mark, X + IND * 0.36, my, { fontSize: G.body * (x.mark.length > 2 ? 0.8 : 0.95), weight: 800, fill: C.red }));
      o.push(ltext('b' + id0 + '_' + i, t, X + IND, y, w - IND * (x.lvl + 1), Object.assign({}, body, richly(t)))); y += h + itemGap;
    });
    else if (u.kind === 'quote') { const h = unitH(u, w), p = wide ? 22 : 16; o.push(rect('qb' + id0, left + w / 2, y + h / 2, w, h, { fill: C.soft, radius: 10 }), rect('ql' + id0, left + 2.5, y + h / 2, 5, h, { fill: C.red, radius: 2 }), ltext('b' + id0, u.t, left + p, y + (wide ? 14 : 11), w - p * 2, Object.assign({}, body, richly(u.t)))); }
    else o.push(ltext('b' + id0, u.t, left, y, w, Object.assign({}, body, richly(u.t))));
    return o;
  }

  // ── tables: real columns where they fit, otherwise (phones) one card per row; long ones go on over more screens ──
  const TW = wide ? CW - 16 : CW, TOP = G.cT + (wide ? 92 : 70), TROOM = G.cB - TOP - (wide ? 4 : 0);
  const rowWords = (u, r) => r.map((c, i) => (c ? (i && u.head && u.head[i] ? `**${unmark(u.head[i]).replace(/\n/g, ' ')}:** ` : '') + (i ? c : `**${unmark(c)}**`).replace(/\n/g, '  ') : '')).filter(Boolean).join('\n');
  const isNum = c => !c || /^[\s$€£~<>≈+−-]*[\d][\d,. ]*\s?(%|[a-z]{1,3}|million|billion)?$/i.test(unmark(c));
  function tablePages(u) {
    const all = (u.head ? [u.head] : []).concat(u.rows), cols = all[0].length, right = all[0].map((_, c) => c > 0 && u.rows.every(r => isNum(r[c])) && u.rows.some(r => r[c]));
    const face = (r, c) => (r === u.head || c === 0 ? 'bold' : 'body'), px = wide ? 14 : 8;
    const wideRow = r => r !== u.head && cols > 2 && r[0] && !r.slice(1).some(Boolean), sized = all.filter(r => !wideRow(r)); if (!sized.length) sized.push(...all); // (a row merged right across)
    const fit = fs => {
      const lh = 1.35, py = fs * 0.55, most = all[0].map((_, c) => Math.max(...sized.map(r => Math.max(...rich(r[c]).split('\n').map(l => strW(l, fs, face(r, c)))))) + px * 2 + 4);
      const least = all[0].map((_, c) => Math.max(...sized.map(r => Math.max(...rich(r[c]).split(/\s/).map(l => strW(l, fs, face(r, c)))))) + px * 2 + 4);
      const sumL = least.reduce((a, b) => a + b, 0), sumM = most.reduce((a, b) => a + b, 0); if (sumL > TW) return null;
      const want = Math.min(TW, Math.max(sumM * 1.25, TW * (cols > 2 ? 1 : 0.72))), ws = sumM <= want ? most.map(m => m + (want - sumM) * (m / sumM)) : least.map((l, c) => l + (want - sumL) * ((most[c] - l) / Math.max(1, sumM - sumL)));
      const hs = all.map(r => wideRow(r) ? textH(rich(r[0]), fs, ws.reduce((a, b) => a + b, 0) - px * 2, lh, 0, 'bold') + py * 2 : Math.max(...r.map((t, c) => textH(rich(t), fs, ws[c] - px * 2, lh, 0, face(r, c)))) + py * 2);
      return { mode: 'grid', fs, lh, py, px, ws, right, head: u.head, headH: u.head ? hs[0] : 0, rows: u.rows, hs: u.head ? hs.slice(1) : hs };
    };
    let best = null;
    for (const fs of wide ? [18, 17, 16, 15, 14, 13] : [14, 13, 12]) { const f = fit(fs); if (!f) continue; const tall = f.headH + f.hs.reduce((a, b) => a + b, 0); if (tall <= TROOM) { best = f; break; } if (!best || (fs >= (wide ? 15 : 13))) best = f; }
    if (best && !wide && (cols > 3 || best.hs.some(h => h > best.fs * best.lh * 7))) best = null;
    if (best && (best.headH > TROOM / 2 || best.hs.some(h => h > TROOM - best.headH))) best = null;
    const out = []; let cur = null, used = 0;
    if (best) {
      const total = best.hs.reduce((a, b) => a + b, 0), target = best.headH + total <= TROOM ? Infinity : Math.max(best.headH + total / Math.ceil(total / (TROOM - best.headH)) * 1.06, TROOM * 0.6); // even pages, no lonely last row
      best.rows.forEach((r, i) => { if (!cur || used + best.hs[i] > TROOM || used >= target) { out.push(cur = Object.assign({}, best, { rows: [], hs: [], from: i })); used = best.headH; } cur.rows.push(r); cur.hs.push(best.hs[i]); used += best.hs[i]; });
      return out.length ? out : [Object.assign({}, best, { from: 0 })];
    }
    const cards = u.rows.map(r => { const t = rich(rowWords(u, r)); return { t, h: textH(t, wide ? 16 : 14, TW - 28, 1.45) + 20 }; });
    if (cards.some(c => c.h > TROOM)) return null;
    cards.forEach(c => { if (!cur || used + c.h + 10 > TROOM) { out.push(cur = { mode: 'cards', cards: [] }); used = 0; } cur.cards.push(c); used += c.h + 10; });
    return out;
  }
  // ── charts (from a Word document's own numbers), drawn with Flash2 shapes ──
  const evenly = (n, per) => Math.ceil(n / Math.ceil(n / per)); // no lonely last row
  const shown = v => (/^-?\d{5,}$/.test(v) ? (+v).toLocaleString('en-CA') : v);
  function chartPages(u) {
    const n = u.cols.length - 1, size = u.type === 'line' ? 60 : u.type === 'pie' && u.rows.length <= SERIES.length && n === 1 && u.rows.every(r => numOf(r[1]) >= 0) && u.rows.some(r => numOf(r[1]) > 0) ? 99 : evenly(u.rows.length, Math.max(2, Math.floor((TROOM - (n > 1 ? 50 : 0)) / (n * (wide ? 18 : 17) + 12))));
    const type = u.type === 'pie' && size !== 99 ? 'bar' : u.type, vals = u.rows.flatMap(r => r.slice(1).map(numOf)).filter(v => v != null); if (!vals.length || n > SERIES.length) return tablePages(u);
    const out = []; for (let i = 0; i < u.rows.length; i += size) out.push({ chart: type, cols: u.cols, rows: u.rows.slice(i, i + size), min: Math.min(0, ...vals), max: Math.max(0, ...vals) });
    return out;
  }
  const fmtN = v => (Math.abs(v) >= 1e9 ? +(v / 1e9).toFixed(1) + 'B' : Math.abs(v) >= 1e6 ? +(v / 1e6).toFixed(1) + 'M' : Math.abs(v) >= 1e5 ? +(v / 1e3).toFixed(0) + 'K' : Math.abs(v) >= 1e4 ? Math.round(v).toLocaleString('en-CA') : String(+v.toFixed(2)));
  const path = (name, pts, o = {}) => { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
    return Object.assign({ id: id('v'), type: 'path', name, x: cx, y: cy, w, h, w0: w, h0: h, rotation: 0, alpha: 1, closed: true, points: pts.map(p => [p[0] - cx, p[1] - cy]), fill: C.red, stroke: null, strokeWidth: 0 }, o); };
  function legend(k, names, x, y, w) { const o = [], fs = wide ? 14.5 : 12.5; let X = x; names.forEach((nm, i) => { const t = clip(nm, 40), tw = strW(t, fs, 'bold') + 34; if (X + tw > x + w && X > x) { X = x; y += fs * 1.7; } o.push(rect('lg' + k + '_' + i, X + 6, y + fs * 0.6, 12, 12, { radius: 3, fill: SERIES[i] }), ltext('lt' + k + '_' + i, t, X + 18, y, tw, { fontSize: fs, weight: 700, fill: C.dim, lineHeight: 1.2 })); X += tw; }); return { o, h: y + fs * 1.7 }; }
  function chartObjs(sc, k) {
    const o = [], L0 = G.left + (wide ? 8 : 0), names = sc.cols.slice(1), fs = wide ? 15 : 12.5; let y = TOP;
    if (sc.chart === 'pie') {
      const vs = sc.rows.map(r => numOf(r[1]) || 0), sum = vs.reduce((a, b) => a + b, 0) || 1, R = wide ? 190 : 110, cx = wide ? L0 + 270 : CX, cy = wide ? y + 210 : y + 120; let a = -Math.PI / 2;
      vs.forEach((v, i) => { if (!v) return; const b = a + v / sum * Math.PI * 2, n = Math.max(2, Math.ceil((b - a) / 0.06)), p = []; for (let j = 0; j <= n; j++) { const t = a + (b - a) * j / n; p.push([cx + R * Math.cos(t), cy + R * Math.sin(t)]); } for (let j = n; j >= 0; j--) { const t = a + (b - a) * j / n; p.push([cx + R * 0.56 * Math.cos(t), cy + R * 0.56 * Math.sin(t)]); }
        o.push(path('cw' + k + '_' + i, p, { fill: SERIES[i], stroke: '#ffffff', strokeWidth: 2 })); a = b; });
      const lx = wide ? L0 + 540 : L0, lw = wide ? TW - 540 : TW, step = wide ? Math.min(62, 400 / vs.length) : Math.min(40, (G.cB - cy - R - 24) / vs.length); let ly = wide ? cy - step * vs.length / 2 : cy + R + 24;
      sc.rows.forEach((r, i) => { const val = shown(r[1]) + '  (' + Math.round(vs[i] / sum * 100) + '%)'; o.push(rect('lg' + k + '_' + i, lx + 8, ly + fs * 0.65, 14, 14, { radius: 4, fill: SERIES[i] }), ltext('lt' + k + '_' + i, oneLine(unmark(r[0]), fs + 1, lw - 40 - strW(val, fs, 'bold')), lx + 26, ly, lw - 26, { fontSize: fs + 1, weight: 700, lineHeight: 1.25 }), ltext('lv' + k + '_' + i, val, lx + 26, ly, lw - 26, { fontSize: fs, fill: C.dim, weight: 700, align: 'right', lineHeight: 1.35 })); ly += step; });
      return o;
    }
    if (names.length > 1) { const g = legend(k, names, L0, y, TW); o.push(...g.o); y = g.h + 8; }
    const bot = G.cB - (wide ? 4 : 2);
    if (sc.chart === 'bar') {
      const lab = Math.min(TW * (wide ? 0.32 : 0.36), Math.max(...sc.rows.map(r => strW(unmark(r[0]), fs, 'bold'))) + 14), valW = wide ? 84 : 58, x0 = L0 + lab, full = TW - lab - valW, span = (sc.max - sc.min) || 1, zero = x0 + full * (-sc.min / span);
      const rowH = Math.min((bot - y) / sc.rows.length, (wide ? 46 : 40) * Math.max(1, names.length * 0.62)), bh = Math.min(wide ? 24 : 18, rowH * 0.78 / names.length - 2);
      sc.rows.forEach((r, i) => { const my = y + rowH * (i + 0.5), label = unmark(r[0]).replace(/\n/g, ' '), lf = textH(label, fs, lab - 12, 1.15, 0, 'bold') > rowH - 2 ? oneLine(label, fs, lab - 12) : label, lh = textH(lf, fs, lab - 12, 1.15, 0, 'bold');
        o.push(ltext('bl' + k + '_' + i, lf, L0, my - lh / 2, lab - 12, { fontSize: fs, weight: 700, lineHeight: 1.15 }));
        names.forEach((_, j) => { const v = numOf(r[j + 1]); if (v == null) return; const w = Math.max(2, Math.abs(v) / span * full), vs = shown(r[j + 1]), by0 = my + (j - (names.length - 1) / 2) * (bh + 2), neg = v < 0;
          o.push(Object.assign(rect('cb' + k + '_' + i + '_' + j, zero + (neg ? -w / 2 : w / 2), by0, w, bh, { fill: SERIES[j], radius: Math.min(4, bh / 2) }), { _grow: zero }), ltext('cv' + k + '_' + i + '_' + j, vs, zero + (neg ? 0 : w) + 7, by0 - Math.min(fs, bh + 4) * 0.6, valW + 40, { fontSize: Math.min(fs, bh + 4), weight: 700, fill: C.dim, lineHeight: 1.2 })); }); });
      o.push(rect('ax' + k, zero, y + rowH * sc.rows.length / 2, 1.5, rowH * sc.rows.length, { fill: '#cfcfcf' }));
      return o;
    }
    // a line chart: soft gridlines, one line per series, its last value written at the end
    let lo = Math.min(...sc.rows.flatMap(r => r.slice(1).map(numOf)).filter(v => v != null)), hi = sc.max; if (lo > 0 && lo < hi * 0.6) lo = 0;
    const raw = (hi - lo) / 4 || 1, mag = Math.pow(10, Math.floor(Math.log10(raw))), st = [1, 2, 2.5, 5, 10].map(m => m * mag).find(m => m >= raw), a = Math.floor(lo / st) * st, b = Math.max(a + st, Math.ceil(hi / st) * st), axW = Math.max(strW(fmtN(a), fs - 2, 'body'), strW(fmtN(b), fs - 2, 'body')) + 12;
    const px0 = L0 + axW, px1 = L0 + TW - (wide ? 76 : 44), py0 = y + 10, py1 = bot - (wide ? 34 : 28), N1 = Math.max(1, sc.rows.length - 1), X = i => px0 + (px1 - px0) * i / N1, Y = v => py1 - (py1 - py0) * (v - a) / (b - a);
    for (let v = a, i = 0; v <= b + st / 2; v += st, i++) o.push(rect('gl' + k + '_' + i, (px0 + px1) / 2, Y(v), px1 - px0, 1, { fill: i ? C.line : '#bdbdbd' }), ltext('gt' + k + '_' + i, fmtN(v), L0, Y(v) - fs * 0.6, axW - 10, { fontSize: fs - 2, fill: C.dim, align: 'right', lineHeight: 1.2 }));
    const labW = Math.max(...sc.rows.map(r => strW(unmark(r[0]), fs - 1.5, 'body'))) + 12, every = Math.max(1, Math.ceil(labW / ((px1 - px0) / N1)));
    sc.rows.forEach((r, i) => { if (i % every === 0 && (i === 0 || X(i) + labW / 2 < L0 + TW)) o.push(text('xl' + k + '_' + i, unmark(r[0]), Math.max(L0 + labW / 2, X(i)), py1 + fs * 1.3, { fontSize: fs - 1.5, fill: C.dim })); });
    const ends = [], endV = v => (strW(v, fs, 'bold') > (wide ? 64 : 36) ? (Math.abs(numOf(v)) >= 1e6 ? +(numOf(v) / 1e6).toFixed(2) + 'M' : fmtN(numOf(v))) : shown(v));
    names.forEach((_, j) => { const pts = sc.rows.map((r, i) => [X(i), numOf(r[j + 1]), i]).filter(p => p[1] != null).map(p => [p[0], Y(p[1]), p[2]]); if (!pts.length) return;
      if (pts.length > 1) o.push(path('cl' + k + '_' + j, pts.map(p => [p[0], p[1]]), { closed: false, fill: null, stroke: SERIES[j], strokeWidth: wide ? 3 : 2.5 }));
      if (pts.length <= 24) pts.forEach((p, i) => o.push(rect('cd' + k + '_' + j + '_' + i, p[0], p[1], wide ? 9 : 7, wide ? 9 : 7, { radius: 5, fill: SERIES[j], stroke: '#ffffff', strokeWidth: 1.5 })));
      const e = pts[pts.length - 1]; if (!ends.some(q => Math.abs(q - e[1]) < fs)) { ends.push(e[1]); o.push(ltext('ce' + k + '_' + j, endV(sc.rows[e[2]][j + 1]), e[0] + 9, e[1] - fs * 0.6, 80, { fontSize: fs, weight: 800, lineHeight: 1.2 })); } });
    return o;
  }
  function tableObjs(sc, k) {
    const o = [], L0 = G.left + (wide ? 8 : 0); let y = TOP;
    if (sc.mode === 'cards') { sc.cards.forEach((c, i) => { o.push(rect('tc' + k + 'c' + i, L0 + TW / 2, y + c.h / 2, TW, c.h, { fill: i % 2 ? '#fafafa' : C.soft, stroke: C.line, strokeWidth: 1, radius: 10 }), rect('tl' + k + '_' + i, L0 + 2, y + c.h / 2, 4, c.h - 12, { fill: C.red, radius: 2 }), ltext('tt' + k + '_' + i, c.t, L0 + 16, y + 10, TW - 28, Object.assign({ fontSize: wide ? 16 : 14, lineHeight: 1.45 }, richly(c.t)))); y += c.h + 10; }); return o; }
    const W0 = sc.ws.reduce((a, b) => a + b, 0), tall = sc.headH + sc.hs.reduce((a, b) => a + b, 0), line = (r, ri, h, hd) => { let x = L0;
      if (hd) o.push(rect('th' + k, L0 + W0 / 2, y + h / 2, W0, h, { fill: C.red, radius: 8 }));
      else { if ((ri + sc.from) % 2 === 0) o.push(rect('tr' + k + '_' + ri, L0 + W0 / 2, y + h / 2, W0, h, { fill: '#f7f7f7', radius: 6 })); if (ri) o.push(rect('tn' + k + '_' + ri, L0 + W0 / 2, y, W0, 1, { fill: C.line })); }
      r.forEach((c, ci) => { if (c) { const t = rich(hd ? unmark(c) : c); o.push(ltext('t' + (hd ? 'q' : 'd') + k + '_' + ri + '_' + ci, t, x + sc.px, y + sc.py, (!hd && sc.ws.length > 2 && !ci && !r.slice(1).some(Boolean) ? W0 : sc.ws[ci]) - sc.px * 2, Object.assign({ fontSize: sc.fs, lineHeight: sc.lh, weight: hd || ci === 0 ? 700 : 400, fill: hd ? '#ffffff' : C.ink, align: sc.right[ci] ? 'right' : 'left' }, richly(t)))); } x += sc.ws[ci]; });
      y += h; };
    if (sc.head) line(sc.head, 0, sc.headH, true); sc.rows.forEach((r, i) => line(r, i, sc.hs[i], false));
    if (sc.head === null) o.push(rect('tz' + k, L0 + W0 / 2, TOP, W0, 2, { fill: C.red }));
    return o;
  }

  // ── the screens ──
  const screens = [{ type: 'cover' }], toc = [{ label: 'Cover', screen: 0 }];
  const coverIdx = L.cover;
  L.sections.forEach((s, si) => {
    const end = si + 1 < L.sections.length ? L.sections[si + 1].start : units.length;
    const queue = units.slice(s.start, end).filter((u, i) => !(i + s.start === 0 && u.kind === 'pic' && u.i === coverIdx)).map(u => (u.p && (!u.kind || u.kind === 'quote') ? Object.assign({}, u, { t: rich(u.p) }) : u));
    const side = s.images.find(x => x.place !== 'full' && x.i !== coverIdx && imgs[x.i]), fulls = s.images.filter(x => x !== side && x.i !== coverIdx && imgs[x.i]);
    const first = screens.length;
    toc.push({ label: s.heading || (si === 0 ? 'Start' : 'Part ' + (si + 1)), screen: first });
    let firstScreen = true, guard = 0, flip = false, aside = side;
    const add = sc => { screens.push(Object.assign({ heading: firstScreen ? s.heading : '', part: L.sections.length > 1 ? si + 1 : 0, cont: firstScreen ? '' : s.heading }, sc)); firstScreen = false; };
    const runs = u => u && u.kind !== 'pic' && u.kind !== 'table' && u.kind !== 'chart';
    while (queue.length && guard++ < 400) {
      const q = queue[0];
      if (q.kind === 'table' || q.kind === 'chart') {
        queue.shift(); const pages = q.kind === 'chart' ? chartPages(q) : tablePages(q);
        if (pages) { // a few words after a short table go under it
          const pg = pages[pages.length - 1], n = queue.findIndex(x => !runs(x)), w = queue.slice(0, n < 0 ? queue.length : n);
          const h = pg.mode === 'grid' ? pg.headH + pg.hs.reduce((a, b) => a + b, 0) : pg.mode === 'cards' ? pg.cards.reduce((a, c) => a + c.h + 10, 0) : 1e9, gap = G.body * 1.4;
          if (w.length && h + gap + w.reduce((a, x, i) => a + unitH(x, G.textW) + gapOf(w[i - 1], x), 0) <= TROOM) { pg.under = w; pg.underY = TOP + h + gap; queue.splice(0, w.length); }
        }
        if (pages) pages.forEach((pg, i) => add(Object.assign({ type: q.kind, title: q.title + (pages.length > 1 && q.title ? '  ·  ' + (i + 1) + ' of ' + pages.length : ''), page: i }, pg)));
        else queue.unshift(...(q.title ? [{ p: q.title, kind: 'sub' }] : []), ...q.rows.map(r => ({ t: rich(rowWords(q, r)) }))); // a row too long for any screen: read it as text
        continue;
      }
      if (q.kind === 'pic' && !imgs[q.i]) { queue.shift(); continue; }
      if (q.kind === 'pic' && !runs(queue[1]) && !(firstScreen && s.heading)) { queue.shift(); add({ type: 'image', i: q.i }); continue; } // nothing to sit beside
      // the picture beside these words: one the writer placed here (at the top, or soon after), or the one the layout chose
      let img = null;
      if (q.kind === 'pic') img = queue.shift().i;
      else {
        const w0 = wide ? G.sideText : G.textW, hs = firstScreen && s.heading ? G.h * 2.6 : 0, lim = (G.cB - G.cT - hs - (wide ? 0 : 214)) * 0.85; let sum = 0;
        for (let i = 0; i < queue.length && sum <= lim; i++) { if (queue[i].kind === 'pic') { if (imgs[queue[i].i]) img = queue.splice(i, 1)[0].i; break; } if (!runs(queue[i])) break; sum += unitH(queue[i], w0) + G.body * G.lh; }
      }
      if (img != null) { const a = assets['img' + img]; if (a.w / a.h > 2.4 && wide && !(firstScreen && s.heading)) { add({ type: 'image', i: img }); continue; } img = { i: img, place: flip ? 'left' : 'right' }; flip = !flip; }
      else if (aside) { img = aside; aside = null; }
      const width = img && wide ? G.sideText : G.textW;
      const headH = firstScreen && s.heading ? (wide ? 30 : 24) + textH(s.heading, G.h, width, 1.1, 0.58) + (wide ? 36 : 26) : (wide ? 34 : 26);
      const imgH = img && !wide ? Math.min(200, fitImg(img.i, G.sideImg - 16, 200).h + 16) + 14 : 0;
      const room = G.cB - G.cT - headH - imgH;
      const take = []; let used = 0;
      while (queue.length && runs(queue[0])) {
        const u = queue[0], g = gapOf(take[take.length - 1], u), h = unitH(u, width) + g;
        if (used + h <= room + (take.length && !runs(queue[1]) ? G.body * 1.4 : 0)) { take.push(queue.shift()); used += h; continue; } // (the last one may dip into the margin)
        if (!take.length || room - used > G.body * G.lh * 3) { // split: a list between its items, long words by sentences
          if (u.kind === 'list' && u.items.length > 1) {
            let k = 0; while (k < u.items.length - 1 && used + g + unitH({ kind: 'list', items: u.items.slice(0, k + 1) }, width) <= room) k++;
            if (k) { take.push({ kind: 'list', items: u.items.slice(0, k) }); queue[0] = { kind: 'list', items: u.items.slice(k) }; } else if (!take.length) { take.push({ kind: 'list', items: u.items.slice(0, 1) }); queue[0] = { kind: 'list', items: u.items.slice(1) }; }
          } else if (!u.kind || u.kind === 'quote' || (u.kind === 'list' && !take.length)) {
            const p = u.kind === 'list' ? rich(u.items[0].t) : u.t, kind = u.kind === 'quote' ? 'quote' : undefined, parts = sentences(p).length > 1 ? sentences(p) : p.split(/(?<=\s)/);
            let piece = '';
            for (const part of parts) { const tryP = piece + part; if (used + g + unitH({ kind, t: tryP.trim() }, width) > room && (piece || take.length)) break; piece = tryP; }
            if (piece.trim() && (!take.length || piece.trim().length > 45)) { take.push({ kind, t: piece.trim() }); const rest = p.slice(piece.length).trim(); if (rest) queue[0] = { kind, t: rest }; else queue.shift(); }
          }
        }
        break;
      }
      if (take.length > 1 && take[take.length - 1].kind === 'sub' && queue.length) queue.unshift(take.pop()); // a small heading stays with its words
      if (!take.length && !img && queue.length && runs(queue[0])) take.push(queue.shift()); // never stall
      add({ type: 'text', units: take, img, width });
    }
    if (firstScreen && s.heading && aside) { add({ type: 'text', units: [], img: aside, width: wide ? G.sideText : G.textW }); aside = null; }
    if (aside) screens.push({ type: 'image', i: aside.i }); // a section with a picture but no words beside it
    if (s.quote) screens.push({ type: 'quote', text: unmark(s.quote) });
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
  // the summary on the cover: at most three lines (four on phones) and never more than the room left — a little
  // smaller first, then cut at a word with … (the article's page shows it in full)
  function coverDek(str, width, room, max, min, lh) {
    const most = wide ? 3 : 4; let t = clip(str, 400);
    for (let f = max; f >= min; f -= 0.5) { const n = lines(t, f * 1.02, width, 'body'); if (n <= most && n * f * lh <= room) return { t, f }; }
    const n = Math.min(most, Math.floor(room / (min * lh))); if (n < 1) return null;
    while (t.includes(' ') && lines(t + '…', min * 1.02, width, 'body') > n) t = t.replace(/[\s,;:–—-]*\s\S+$/, '');
    return { t: t.replace(/[\s,;:.–—-]+$/, '') + '…', f: min };
  }
  function screenObjs(sc, k) {
    const o = [];
    if (sc.type === 'cover') {
      if (wide) {
        const colL = G.left + 8, colW = coverIdx != null ? 560 : 680, colX = colL;
        let y = 150;
        o.push(ltext('cKick', 'ARTICLE', colX, y, colW, { fontSize: 13, weight: 800, letterSpacing: 3, fill: C.red })); y += 34;
        const tf = fitSize(article.title, colW, L.dek ? 200 : 250, 58, 26, 1.08, 0.58), t = ltext('cTitle', article.title, colX, y, colW, head({ fontSize: tf, lineHeight: 1.08 })); o.push(t); y += t._h + 18;
        const extra = textH(meta, 15, colW - (pic ? 46 : 0), 1.3, 0, 'bold') - 19.5, cd = L.dek && coverDek(L.dek, colW, 484 - y - extra, 20, 17, 1.5); if (cd) { const d = ltext('cDek', cd.t, colX, y, colW, { fontSize: cd.f, lineHeight: 1.5, fill: C.dim }); o.push(d); y += d._h + 22; } // (484 leaves room for the byline and the button)
        if (pic) { o.push(image('cAv', 'author', colX + 18, y + 18, 36, 36)); o.push(ltext('cMeta', meta, colX + 46, y + 8, colW - 46, { fontSize: 15, weight: 700, fill: C.dim })); }
        else o.push(ltext('cMeta', meta, colX, y + 8, colW, { fontSize: 15, weight: 700, fill: C.dim }));
        y += 64 + extra;
        o.push(...btn('cGo', 'Start reading  →', colX + 110, Math.min(y + 10, 584), 220, 54, true, 'vars.go(1);', 17));
        if (coverIdx != null) o.push(...framed('cv', coverIdx, 930, 364, 470, 470));
        else o.push(image('cLogo', 'logo', 1000, 340, 220, 220, { rotation: -4, alpha: 0.95 }));
      } else {
        let y = G.cT;
        const mh = textH(meta, 12.5, CW, 1.4, 0, 'bold'), tf = fitSize(article.title, CW, 130, 34, 20, 1.08, 0.58), th = textH(article.title, tf, CW, 1.08, 0.58);
        if (coverIdx != null) { // the picture gives up some height when the title and summary need it
          const want = L.dek ? Math.min(4, lines(clip(L.dek, 400), 14.5 * 1.02, CW, 'body')) * 14.5 * 1.45 + 2 : 0, ph = Math.max(120, Math.min(210, 626 - 50 - 14 - mh - 12 - want - th - 12 - 24 - 34 - y));
          const f = fitImg(coverIdx, CW - 16, ph); o.push(...framed('cv', coverIdx, CX, y + f.h / 2 + 8, CW - 16, ph)); y += f.h + 34; }
        else y += 10;
        o.push(ltext('cKick', 'ARTICLE', G.left, y, CW, { fontSize: 11, weight: 800, letterSpacing: 2.5, fill: C.red })); y += 24;
        const t = ltext('cTitle', article.title, G.left, y, CW, head({ fontSize: tf, lineHeight: 1.08 })); o.push(t); y += t._h + 12;
        const cd = L.dek && coverDek(L.dek, CW, 626 - 50 - 14 - mh - 12 - y, 15.5, 13.5, 1.45); if (cd) { const d = ltext('cDek', cd.t, G.left, y, CW, { fontSize: cd.f, lineHeight: 1.45, fill: C.dim }); o.push(d); y += d._h + 12; }
        o.push(ltext('cMeta', meta, G.left, y, CW, { fontSize: 12.5, weight: 700, fill: C.dim, lineHeight: 1.4 })); y += mh + 14;
        o.push(...btn('cGo', 'Start reading  →', CX, Math.min(y + 25, 601), CW, 50, true, 'vars.go(1);', 16));
      }
    } else if (sc.type === 'table' || sc.type === 'chart') {
      // the section's heading if it opens here, else where we are; then the table or chart's own title
      const L0 = G.left + (wide ? 8 : 0), h1 = sc.title || sc.heading || sc.cont || '', kick = (sc.title ? sc.heading || sc.cont : sc.heading ? (sc.part ? 'Part ' + sc.part : '') : 'Continued') || (sc.type === 'chart' ? 'Chart' : 'Table');
      o.push(ltext('tk' + k, oneLine(kick.toUpperCase(), wide ? 15 : 12.5, CW - 30), L0, G.cT, CW, { fontSize: wide ? 12 : 10.5, weight: 800, letterSpacing: 2, fill: C.red }));
      const tf = fitSize(h1, TW, wide ? 46 : 38, wide ? 30 : 20, wide ? 18 : 14, 1.12, 0.58); if (h1) o.push(ltext('tp' + k, h1, L0, G.cT + (wide ? 24 : 20), TW, head({ fontSize: tf, lineHeight: 1.12 })));
      o.push(...(sc.type === 'chart' && sc.chart ? chartObjs(sc, k) : tableObjs(sc, k)));
      if (sc.under) { let y = sc.underY; sc.under.forEach((u, j) => { y += gapOf(sc.under[j - 1], u); o.push(...unitObjs(k, j, u, L0, y, G.textW)); y += unitH(u, G.textW); }); }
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
      else if (sc.cont) { o.push(ltext('hc' + k, oneLine(sc.cont.toUpperCase(), wide ? 15.5 : 13, w - (wide ? 150 : 132)) + '  ·  CONTINUED', left, y, w, { fontSize: wide ? 12 : 10.5, weight: 800, letterSpacing: 2, fill: C.red })); y += wide ? 34 : 26; }
      else y += wide ? 10 : 6;
      sc.units.forEach((u, j) => { y += gapOf(sc.units[j - 1], u); o.push(...unitObjs(k, j, u, left, y, w)); y += unitH(u, w); });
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
        while (title.length > 12 && lines(title, tf * 1.05, tw, 'bold') > 2) title = title.replace(/\s*\S+\s*…?$/, '') + '…'; // at most two lines
        const sub = c.kind === 'mention' ? '“' + clip(c.quote, wide ? 90 : 60) + '”'
          : c.url ? (c.site || hostOf(c.url)) + (c.type ? ' · ' + c.type : '') + (c.broken ? ' · this link may be broken' : '') + '  ↗' : 'From the writer’s source list';
        const t = ltext('st' + k + '_' + j, title, tx, y, tw, { fontSize: tf, weight: 800, lineHeight: 1.25, fill: C.ink });
        o.push(text('sn' + k + '_' + j, String(c.n), x + 14, y + tf * 0.62, head({ fontSize: wide ? 20 : 17, fill: C.red })));
        o.push(t, ltext('ss' + k + '_' + j, clip(sub, wide ? 110 : 70), tx, y + t._h + 3, tw, { fontSize: sf, fill: c.broken ? C.faint : C.dim, lineHeight: 1.3 }));
        if (c.url) o.push(rect('sx' + k + '_' + j, x + colW / 2, y + rowH / 2 - 6, colW, rowH - 6, Object.assign({ fill: null, onClick: `getURL(${J(c.url)});` },
          hov(`obj('st${k}_${j}').fill = '${C.red}';`, `obj('st${k}_${j}').fill = '${C.ink}';`))));
      });
      if (sc.page === sc.pages - 1) o.push(ltext('sf' + k, (wide ? 'Click' : 'Tap') + ' a source to open it. Links were checked when the article was published.', L0, wide ? 618 : 624, CW, { fontSize: wide ? 12.5 : 10.5, fill: C.faint }));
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
    scrKeys[F(k)] = key(objs.map(o => { const c = Object.assign(clone(o), { alpha: 0, y: o.y + (wide ? 16 : 12) }); if (o._grow != null) { c.x = o._grow; c.w = 1; delete c._grow; } return c; }), { tween: true });
    objs.forEach(o => { delete o._grow; });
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
  function oneLine(str, fs, w) { if (strW(str, fs * 1.06, 'body') <= w) return str; while (str.length > 4 && strW(str + '…', fs * 1.06, 'body') > w) str = str.slice(0, -1); return str.trimEnd() + '…'; }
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
  const L = article.layout || { sections: [], captions: {} }, imgs = article.images || [], blocks = blocksOf(extractCitations(article.text).body, L.v);
  const at = new Map(); L.sections.forEach(s => s.images.forEach(x => { if (!at.has(s.start)) at.set(s.start, []); at.get(s.start).push(x.i); }));
  const starts = new Map(L.sections.map(s => [s.start, s.heading]));
  let pn = 0; const out = [], mk = t => esc(t).replace(/\*\*(?=\S)([^\n]+?)\*\*/g, '<b>$1</b>').replace(/(^|[^\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w*])/g, '$1<i>$2</i>').replace(/\*\*/g, '').replace(/\n/g, '<br>');
  const placed = placedIn(blocks);
  if (L.cover != null && imgs[L.cover] && !placed.has(L.cover)) out.push(fig(L.cover));
  blocks.forEach(b => {
    if (b.h) return out.push(`<h2>${esc(b.h)}</h2>`);
    if (starts.get(pn) && !blocks.some(x => x.h === starts.get(pn))) out.push(`<h2>${esc(starts.get(pn))}</h2>`);
    if (b.kind === 'pic') { if (imgs[b.i]) out.push(fig(b.i)); }
    else if (b.kind === 'sub') out.push(`<h3>${esc(b.p)}</h3>`);
    else if (b.kind === 'quote') out.push(`<blockquote>${mk(b.p)}</blockquote>`);
    else if (b.kind === 'list') { const o = b.items[0].mark !== '•'; out.push(`<${o ? 'ol' : 'ul'}>${b.items.map(x => { const n = /^(\d+)/.exec(x.mark); return `<li${n && o ? ` value="${+n[1]}"` : ''}${x.lvl ? ` style="margin-left:${x.lvl * 22}px"` : ''}>${mk(x.t)}</li>`; }).join('')}</${o ? 'ol' : 'ul'}>`); }
    else if (b.kind === 'table' || b.kind === 'chart') { const h = b.head || b.cols; out.push(`<div class="arttable"><table>${b.title ? `<caption>${esc(b.title)}</caption>` : ''}${h ? `<thead><tr>${h.map(c => `<th>${mk(c)}</th>`).join('')}</tr></thead>` : ''}<tbody>${b.rows.map(r => `<tr>${r.map(c => `<td>${mk(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`); }
    else out.push(`<p>${mk(b.p)}</p>`);
    (at.get(pn) || []).forEach(i => { if (i !== L.cover && imgs[i] && !placed.has(i)) out.push(fig(i)); });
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

module.exports = { headingOf, extractCitations, sourcesHTML, blocksOf, wordsOf, readMinutes, autoLayout, cleanLayout, askLayout, buildArticleMovie, plainHTML, unmark, _lines: lines, MAX_TEXT, MAX_IMAGES };
