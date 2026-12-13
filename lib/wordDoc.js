// A Microsoft Word document (.docx) -> an article for our-stuff.ca's editor: title, summary, text and pictures.
// Word files are ZIPs of XML, read here with nothing but Node's own zlib. Everything in the file is untrusted:
// sizes are capped while unzipping, the XML is only ever read as text, and no outside link is followed.
//
// What comes across, written the way lib/articleMovie.js reads it:
//   headings        "## Section" / "### Smaller heading"      lists    "- item" / "1. item", indented when nested
//   tables          "| a | b |" rows, "[Table: title]" above   charts   "[Chart: bar: title]" above the chart's numbers
//   pictures        "[Picture 2]" where it sat in the document, its caption from Word's caption or alt text
//   quotes, boxes   "> words"                                  bold / italic   **words** / *words*
//   links           [words](https://…)                         footnotes and endnotes   [3] + a Sources list at the end
// Left out: the table of contents, headers, footers and page numbers, comments, deleted (tracked) and hidden text.
const zlib = require('zlib');

const MAX_FILE = 25 * 1024 * 1024, MAX_XML = 25 * 1024 * 1024, MAX_TOTAL = 150 * 1024 * 1024, MAX_PICTURE = 15 * 1024 * 1024, MAX_PICTURES_TOTAL = 40 * 1024 * 1024;
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

// ── the ZIP ──
function openZip(buf) {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw fail('That file isn’t a Word document we can read — it may be damaged. Open it in Word and save it again as .docx.');
  const files = new Map(), count = buf.readUInt16LE(end + 10); let p = buf.readUInt32LE(end + 16), total = 0;
  for (let i = 0; i < count && p + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const nameLen = buf.readUInt16LE(p + 28), extra = buf.readUInt16LE(p + 30), note = buf.readUInt16LE(p + 32);
    files.set(buf.toString('utf8', p + 46, p + 46 + nameLen).replace(/\\/g, '/').replace(/^\//, ''), { flags: buf.readUInt16LE(p + 8), method: buf.readUInt16LE(p + 10), size: buf.readUInt32LE(p + 20), at: buf.readUInt32LE(p + 42) });
    p += 46 + nameLen + extra + note;
  }
  return {
    names: [...files.keys()],
    has: n => files.has(n),
    read(name, max) {
      const f = files.get(name); if (!f) return null;
      if (f.flags & 1) throw fail('That document is locked with a password. Remove the password in Word, save it, and try again.');
      if (f.at + 30 > buf.length || buf.readUInt32LE(f.at) !== 0x04034b50) return null;
      const from = f.at + 30 + buf.readUInt16LE(f.at + 26) + buf.readUInt16LE(f.at + 28), raw = buf.subarray(from, from + f.size);
      let out;
      if (f.method === 0) out = raw;
      else if (f.method === 8) { try { out = zlib.inflateRawSync(raw, { maxOutputLength: max }); } catch (e) { if (e.code === 'ERR_BUFFER_TOO_LARGE') throw fail('Part of that document is too large to read.', 413); throw fail('That Word document is damaged — open it in Word and save it again.'); } }
      else return null;
      if (out.length > max) throw fail('Part of that document is too large to read.', 413);
      if ((total += out.length) > MAX_TOTAL) throw fail('That document is too large to read.', 413);
      return out;
    },
  };
}

// ── the XML -> { n: 'w:p', a: { attributes }, c: [children or text] } ──
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = s => (s.includes('&') ? s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => { if (n) return ENT[n] || m; const c = h ? parseInt(h, 16) : +d; return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; }) : s);
function parseXML(buf) {
  if (!buf) return null;
  const s = (buf[0] === 0xff && buf[1] === 0xfe ? buf.toString('utf16le') : buf.toString('utf8')).replace(/^\ufeff/, '');
  const root = { n: '', a: {}, c: [] }, stack = [root], re = /<(?:!--[\s\S]*?--|!\[CDATA\[([\s\S]*?)\]\]|[?!][^>]*|(\/?)([\w:.-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?))>/g;
  let last = 0, m;
  while ((m = re.exec(s))) {
    const top = stack[stack.length - 1];
    if (m.index > last) top.c.push(decode(s.slice(last, m.index)));
    last = re.lastIndex;
    if (m[1] != null) top.c.push(m[1]);
    else if (m[3]) {
      if (m[2]) { if (stack.length > 1) stack.pop(); }
      else {
        const a = {}; if (m[4]) for (const x of m[4].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) a[x[1]] = decode(x[2] != null ? x[2] : x[3]);
        const el = { n: m[3], a, c: [] }; top.c.push(el); if (!m[5]) { if (stack.length > 400) throw fail('That document is too complicated to read.'); stack.push(el); }
      }
    }
  }
  return root;
}
const kids = (el, n) => (el ? el.c.filter(x => x.n === n) : []), kid = (el, n) => (el ? el.c.find(x => x.n === n) : null);
const dig = (el, ...path) => path.reduce((e, n) => kid(e, n), el);
const val = (el, k = 'w:val') => (el ? el.a[k] : undefined);
const isOn = el => !!el && !/^(0|false|off|none)$/i.test(el.a['w:val'] == null ? '1' : el.a['w:val']);
function find(el, n, out = []) { if (el) for (const x of el.c) if (x.n) { if (x.n === n) out.push(x); find(x, n, out); } return out; }
const textIn = el => (typeof el === 'string' ? el : el.c.map(textIn).join(''));
const squash = s => String(s || '').replace(/\s+/g, ' ').trim();

// ── the document ──
function read(buf, fileName) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw fail('No document received');
  if (buf.length > MAX_FILE) throw fail('That document is too large (25 MB max).', 413);
  if (buf.length > 8 && buf.readUInt32BE(0) === 0xd0cf11e0) throw fail('That’s an older Word file (.doc), or one locked with a password. Open it in Word, choose Save As → Word Document (.docx), and add that instead.', 415);
  if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50) throw fail('Please choose a Word document (.docx).', 415);
  const zip = openZip(buf), xml = n => parseXML(zip.read(n, MAX_XML));
  const relsOf = part => { const i = part.lastIndexOf('/'), r = xml(part.slice(0, i + 1) + '_rels/' + part.slice(i + 1) + '.rels'), out = new Map();
    if (r) find(r, 'Relationship').forEach(x => { const t = x.a.Target || '', ext = x.a.TargetMode === 'External';
      const full = []; if (!ext) (t[0] === '/' ? t.slice(1) : part.slice(0, i + 1) + t).split('/').forEach(s => { if (s === '..') full.pop(); else if (s !== '.') full.push(s); });
      out.set(x.a.Id, { type: (x.a.Type || '').split('/').pop(), target: ext ? t : full.join('/'), ext }); });
    return out; };
  const main = [...relsOf('/').values()].find(r => r.type === 'officeDocument'), part = main && zip.has(main.target) ? main.target : 'word/document.xml';
  const doc = zip.has(part) && xml(part), body = find(doc, 'w:body')[0];
  if (!body) throw fail('Please choose a Word document (.docx).', 415);
  const rels = relsOf(part), byType = t => { const r = [...rels.values()].find(x => x.type === t && !x.ext); return r && zip.has(r.target) ? r.target : ''; };

  // styles: what each one is called, and what it passes on
  const styles = new Map(); if (byType('styles')) find(xml(byType('styles')), 'w:style').forEach(s => styles.set(s.a['w:styleId'], { name: (val(kid(s, 'w:name')) || '').toLowerCase(), based: val(kid(s, 'w:basedOn')), p: kid(s, 'w:pPr'), r: kid(s, 'w:rPr') }));
  const chain = id => { const out = []; let s = styles.get(id); while (s && out.length < 12) { out.push(s); s = styles.get(s.based); } return out; };
  const fromStyle = (id, pr, name) => { for (const s of chain(id)) { const x = kid(s[pr], name); if (x) return x; } return null; };
  const headingLevel = pPr => {
    const id = val(kid(pPr, 'w:pStyle')); let lvl = kid(pPr, 'w:outlineLvl');
    for (const s of chain(id)) { const m = /^heading ([1-9])$/.exec(s.name); if (m) return +m[1]; }
    lvl = lvl || fromStyle(id, 'p', 'w:outlineLvl');
    return lvl && +val(lvl) < 9 ? +val(lvl) + 1 : 0;
  };
  const styleIs = (pPr, re) => chain(val(kid(pPr, 'w:pStyle'))).some(s => re.test(s.name));

  // lists: bullets or numbers, and how deep
  const nums = new Map(); if (byType('numbering')) { const n = xml(byType('numbering')), abs = new Map(find(n, 'w:abstractNum').map(a => [a.a['w:abstractNumId'], new Map(kids(a, 'w:lvl').map(l => [+l.a['w:ilvl'], { fmt: val(kid(l, 'w:numFmt')) || 'bullet', start: +val(kid(l, 'w:start')) || 1 }]))]));
    find(n, 'w:num').forEach(x => nums.set(x.a['w:numId'], abs.get(val(kid(x, 'w:abstractNumId'))) || new Map())); }
  const counters = new Map();
  function listOf(pPr) {
    const np = kid(pPr, 'w:numPr') || fromStyle(val(kid(pPr, 'w:pStyle')), 'p', 'w:numPr'); if (!np) return null;
    const id = val(kid(np, 'w:numId')), deep = chain(val(kid(pPr, 'w:pStyle'))).map(x => /^list (?:bullet|number) ([2-5])$/.exec(x.name)).find(Boolean), lvl = Math.min(5, +val(kid(np, 'w:ilvl')) || (deep ? +deep[1] - 1 : 0)); if (!id || id === '0') return null;
    const def = (nums.get(id) || new Map()).get(lvl) || { fmt: 'bullet', start: 1 };
    if (def.fmt === 'none') return null;
    if (def.fmt === 'bullet') return { lvl, mark: '-' };
    const c = counters.get(id) || []; counters.set(id, c); c[lvl] = c[lvl] == null ? def.start : c[lvl] + 1; c.length = lvl + 1;
    return { lvl, mark: c[lvl] + '.' };
  }

  // pictures (and what Word says about them)
  const pictures = [], skipped = { count: 0 }; let picBytes = 0, changes = false, dropped = 0;
  const TYPES = [[b => b[0] === 0xff && b[1] === 0xd8, 'image/jpeg'], [b => b.readUInt32BE(0) === 0x89504e47, 'image/png'], [b => b.toString('latin1', 0, 4) === 'GIF8', 'image/gif'], [b => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP', 'image/webp'], [b => b.toString('latin1', 0, 2) === 'BM', 'image/bmp'], [b => /<svg[\s>]/i.test(b.toString('latin1', 0, 2000)), 'image/svg+xml']];
  function picture(rid, map, o) {
    const r = map.get(rid); if (!r || r.ext || !zip.has(r.target)) { skipped.count++; return 0; }
    const b = zip.read(r.target, MAX_PICTURE), t = b && b.length > 16 && TYPES.find(x => x[0](b));
    if (!t || picBytes + b.length > MAX_PICTURES_TOTAL) { skipped.count++; return 0; } // (old drawing formats like EMF can't be shown in a browser)
    picBytes += b.length; const alt = squash(o.alt);
    pictures.push({ type: t[1], data: b, crop: o.crop || null, caption: /^(a |an )?(picture|image|photo|graphic|chart)?\s*\d*$|\.(png|jpe?g|gif|bmp|tiff?)$|description automatically generated|ai-generated content/i.test(alt) ? '' : alt.slice(0, 100), name: r.target.split('/').pop() });
    return pictures.length;
  }
  // a chart's own saved numbers -> { type, title, cols, rows }
  function chart(rid, map) {
    const r = map.get(rid); if (!r || !zip.has(r.target)) return null;
    const x = xml(r.target), plot = find(x, 'c:plotArea')[0]; if (!plot) return null;
    const g = plot.c.find(e => /Chart$/.test(e.n || '')); if (!g) return null;
    const type = /pie|doughnut/i.test(g.n) ? 'pie' : /line|area|radar|scatter/i.test(g.n) ? 'line' : 'bar';
    const pts = el => { const out = []; find(el, 'c:pt').forEach(p => { const i = +p.a.idx; if (i >= 0 && i < 500) out[i] = squash(textIn(kid(p, 'c:v') || { c: [] })); }); return out; };
    const sers = find(plot, 'c:ser').slice(0, 6); if (!sers.length) return null;
    const cats = pts(kid(sers[0], 'c:cat') || kid(sers[0], 'c:xVal') || { c: [] }), data = sers.map(s => pts(kid(s, 'c:val') || kid(s, 'c:yVal') || { c: [] }));
    const n = Math.min(60, Math.max(cats.length, ...data.map(d => d.length))); if (!n) return null;
    const num = v => (v == null || v === '' ? '' : isFinite(+v) ? String(+(+v).toPrecision(10)) : v), title = kid(find(x, 'c:chart')[0], 'c:title');
    return { type, title: title ? squash(find(title, 'a:t').map(textIn).join('')) : '', cols: [''].concat(sers.map((s, i) => squash(textIn(find(kid(s, 'c:tx') || { c: [] }, 'c:v')[0] || { c: [] })) || 'Series ' + (i + 1))),
      rows: Array.from({ length: n }, (_, i) => [cats[i] || String(i + 1)].concat(data.map(d => num(d[i])))) };
  }

  // footnotes and endnotes
  const noteXml = { footnote: byType('footnotes'), endnote: byType('endnotes') }, notes = new Map(), noteList = [];
  for (const k of ['footnote', 'endnote']) if (noteXml[k]) { const r = relsOf(noteXml[k]); find(xml(noteXml[k]), 'w:' + k).forEach(n => { if (!n.a['w:type'] || n.a['w:type'] === 'normal') notes.set(k + n.a['w:id'], { el: n, rels: r }); }); }

  // ── runs -> text with light marks ──
  const links = u => (/^https?:\/\/[^\s()<>"]+$/i.test(u || '') ? u : '');
  function inline(el, map, ctx) {
    const segs = []; let field = null;
    const push = (t, b, i, u) => { if (!t) return; const l = segs[segs.length - 1]; if (l && l.b === b && l.i === i && l.u === u) l.t += t; else segs.push({ t, b, i, u }); };
    const walk = (node, o) => { for (const x of node.c) { if (!x.n) continue; switch (x.n) {
      case 'w:r': run(x, o); break;
      case 'w:hyperlink': { const r = map.get(x.a['r:id']); walk(x, Object.assign({}, o, { u: r && r.ext ? links(r.target + (x.a['w:anchor'] && !r.target.includes('#') ? '#' + x.a['w:anchor'] : '')) : '' })); break; }
      case 'w:fldSimple': if (!/^\s*(PAGE|NUMPAGES|TOC|SECTIONPAGES)\b/i.test(x.a['w:instr'] || '')) walk(x, o); break;
      case 'w:ins': case 'w:moveTo': changes = true; walk(x, o); break;
      case 'w:del': case 'w:moveFrom': changes = true; break;
      case 'w:sdt': walk(kid(x, 'w:sdtContent') || { c: [] }, o); break;
      case 'w:smartTag': case 'w:customXml': case 'w:dir': case 'w:bdo': walk(x, o); break;
      case 'm:oMath': push(' ' + math(x) + ' ', false, false, ''); break;
      case 'm:oMathPara': find(x, 'm:oMath').forEach(m => push(' ' + math(m) + ' ', false, false, '')); break;
      case 'mc:AlternateContent': walk(kid(x, 'mc:Choice') || kid(x, 'mc:Fallback') || { c: [] }, o); break;
    } } };
    function run(r, o) {
      const pr = kid(r, 'w:rPr'), rs = val(kid(pr, 'w:rStyle')), has = n => { const d = kid(pr, n); return d ? isOn(d) : rs ? isOn(fromStyle(rs, 'r', n)) : false; };
      if (has('w:vanish')) return;
      const b = has('w:b'), i = has('w:i');
      const each = node => { for (const x of node.c) { if (!x.n) continue; switch (x.n) {
        case 'w:fldChar': { const t = x.a['w:fldCharType']; if (t === 'begin') field = { up: field, instr: '', show: false, u: '' }; else if (t === 'separate' && field) { field.show = !/^\s*(PAGE|NUMPAGES|TOC|SECTIONPAGES)\b/i.test(field.instr); const m = /HYPERLINK\s+"([^"]+)"/i.exec(field.instr); field.u = m ? links(m[1]) : ''; } else if (t === 'end' && field) field = field.up; break; }
        case 'w:instrText': if (field) field.instr += textIn(x); break;
        case 'w:t': if (!field || field.show) push(textIn(x), b, i, (field && field.u) || o.u || ''); break;
        case 'w:tab': case 'w:ptab': push(' ', b, i, o.u || ''); break;
        case 'w:br': case 'w:cr': if (!/page|column/.test(x.a['w:type'] || '')) push('\n', b, i, o.u || ''); break;
        case 'w:noBreakHyphen': push('-', b, i, o.u || ''); break;
        case 'w:sym': { const c = parseInt(x.a['w:char'], 16); if (c && c < 0xf000) push(String.fromCharCode(c), b, i, ''); break; }
        case 'w:footnoteReference': case 'w:endnoteReference': { const k = x.n.slice(2).replace('Reference', '') + x.a['w:id'], n = notes.get(k); if (n && !ctx.inNote) { if (!n.no) { noteList.push(n); n.no = noteList.length; } push(`\u0003${n.no}\u0003`, false, false, ''); } break; }
        case 'mc:AlternateContent': each(kid(x, 'mc:Choice') || kid(x, 'mc:Fallback') || { c: [] }); break;
        case 'w:drawing': case 'w:pict': case 'w:object': drawing(x, map, ctx); break;
      } } };
      each(r);
    }
    walk(el, { u: '' });
    return segs;
  }
  // anything drawn: pictures, charts, text boxes and SmartArt go after the paragraph they sit in
  function drawing(el, map, ctx) {
    const alt = (find(el, 'wp:docPr')[0] || { a: {} }).a.descr || '';
    find(el, 'w:txbxContent').forEach(t => { const inner = blocks(t, map, ctx).filter(b => b.t); ctx.after.push(...inner.map(b => (b.k === 'p' && b.t.length > 1 ? Object.assign(b, { k: 'quote', box: true }) : b))); });
    find(el, 'pic:pic').forEach(p => { const blip = find(p, 'a:blip')[0], sr = find(p, 'a:srcRect')[0]; if (!blip) return;
      const svg = find(blip, 'asvg:svgBlip')[0], q = k => Math.max(0, Math.min(0.95, (+((sr && sr.a[k]) || 0) || 0) / 100000)), crop = sr ? { l: q('l'), t: q('t'), r: q('r'), b: q('b') } : null;
      const before = skipped.count; let no = picture(blip.a['r:embed'], map, { alt: alt || (find(p, 'pic:cNvPr')[0] || { a: {} }).a.descr, crop: crop && (crop.l || crop.t || crop.r || crop.b) && crop.l + crop.r < 0.95 && crop.t + crop.b < 0.95 ? crop : null });
      if (!no && svg) { skipped.count = before; no = picture(svg.a['r:embed'], map, { alt }); }
      if (no) ctx.after.push({ k: 'pic', no }); });
    find(el, 'v:imagedata').forEach(v => { const no = picture(v.a['r:id'], map, { alt: v.a['o:title'] }); if (no) ctx.after.push({ k: 'pic', no }); });
    find(el, 'c:chart').forEach(c => { const ch = chart(c.a['r:id'], map); if (ch) ctx.after.push(Object.assign({ k: 'chart' }, ch)); else skipped.count++; });
    find(el, 'dgm:relIds').forEach(d => { const r = map.get(d.a['r:dm']), x = r && zip.has(r.target) && xml(r.target); // SmartArt: its words, as a list
      if (x) find(x, 'dgm:pt').map(p => squash(find(p, 'a:t').map(textIn).join(''))).filter(Boolean).forEach(t => ctx.after.push({ k: 'li', lvl: 0, mark: '-', t })); });
  }
  // equations, written on one line
  function math(el) {
    const part = (x, n) => math(kid(x, n) || { c: [] }), wrap = s => (/^[\w.α-ωΑ-Ω]+$/.test(s) ? s : '(' + s + ')');
    return el.c.map(x => (!x.n ? '' : x.n === 'm:t' ? textIn(x) : x.n === 'm:f' ? wrap(part(x, 'm:num')) + '/' + wrap(part(x, 'm:den')) : x.n === 'm:sSup' ? part(x, 'm:e') + '^' + wrap(part(x, 'm:sup')) : x.n === 'm:sSub' ? part(x, 'm:e') + '_' + wrap(part(x, 'm:sub'))
      : x.n === 'm:rad' ? '√' + wrap(part(x, 'm:e')) : x.n === 'm:d' ? '(' + kids(x, 'm:e').map(math).join(', ') + ')' : x.n === 'm:nary' ? (val(dig(x, 'm:naryPr', 'm:chr'), 'm:val') || '∫') + ' ' + part(x, 'm:e') : /Pr$/.test(x.n) ? '' : math(x))).join('');
  }
  // the runs as one line of text: spaces sit outside the ** and * marks
  function marked(segs, plain) {
    return segs.map(s => {
      let t = s.t.replace(/[\u0000-\u0002\u0004-\u0008\u000b-\u001f\u00ad\u200b-\u200d\u2060\ufeff]/g, '').replace(/\u00a0/g, ' ');
      if (s.u && t.trim()) { const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(t), words = m[2].replace(/[[\]\n]/g, ' '); return m[1] + (/^https?:\/\//i.test(words) ? s.u : `[${words.slice(0, 300)}](${s.u})`) + m[3]; }
      if (plain || !(s.b || s.i) || !t.trim()) return t;
      const mk = s.b ? '**' : '*'; return t.split('\n').map(l => { const m = /^(\s*)(.*?)(\s*)$/.exec(l); return m[2] ? m[1] + mk + m[2].replace(/\*+/g, '') + mk + m[3] : l; }).join('\n');
    }).join('').replace(/\*\*\*\*/g, '').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
  }

  // ── paragraphs, lists and tables -> blocks ──
  function blocks(parent, map, up) {
    const out = [];
    for (const x of parent.c) {
      if (!x.n) continue;
      if (x.n === 'w:sdt') { if (!/table of contents/i.test(val(find(x, 'w:docPartGallery')[0]) || '')) out.push(...blocks(kid(x, 'w:sdtContent') || { c: [] }, map, up)); else dropped++; }
      else if (x.n === 'w:ins' || x.n === 'w:customXml' || x.n === 'w:smartTag') out.push(...blocks(x, map, up));
      else if (x.n === 'mc:AlternateContent') out.push(...blocks(kid(x, 'mc:Choice') || kid(x, 'mc:Fallback') || { c: [] }, map, up));
      else if (x.n === 'w:tbl') out.push(...table(x, map, up));
      else if (x.n === 'w:p') {
        const pPr = kid(x, 'w:pPr'); if (styleIs(pPr, /^(toc \d|toc heading|header|footer|table of figures)$/)) { dropped++; continue; }
        const ctx = { after: [], inNote: up && up.inNote }, segs = inline(x, map, ctx), level = headingLevel(pPr), plain = marked(segs, true), t = level ? plain : marked(segs), real = segs.filter(s => s.t.trim());
        const b = { t };
        if (t) {
          const li = level ? null : listOf(pPr);
          if (styleIs(pPr, /^title$/)) b.k = 'title';
          else if (styleIs(pPr, /^subtitle$/)) b.k = 'subtitle';
          else if (styleIs(pPr, /^caption$/)) { b.k = 'caption'; b.t = plain; }
          else if (level) { b.k = 'h'; b.lvl = level; b.t = squash(plain); }
          else if (li) Object.assign(b, { k: 'li' }, li, { t: t.replace(/\n/g, ' ') });
          else if (styleIs(pPr, /quote|block text/)) { b.k = 'quote'; b.t = plain; }
          else { b.k = 'p'; const bullet = /^[•●▪◦·‣–-]\s+(?=\S)/.exec(plain); if (bullet && !/^[–-]/.test(plain)) Object.assign(b, { k: 'li', lvl: 0, mark: '-', t: t.replace(/^(\**)[•●▪◦·‣]\s+/, '$1') });
            // typed headings: a short line all in bold
            else if (real.length && real.every(s => s.b) && plain.length <= 80 && !/\n/.test(plain) && !/[.,;:!]$/.test(plain)) { b.fake = true; b.plain = squash(plain); } }
          out.push(b);
        } else if (!ctx.after.length) out.push({ k: 'gap' });
        out.push(...ctx.after);
      }
    }
    return out;
  }
  function table(tbl, map, up) {
    const rows = [], after = []; let head = 0;
    const trs = []; (function rowsIn(el) { el.c.forEach(x => { if (x.n === 'w:tr') trs.push(x); else if (x.n === 'w:sdt') rowsIn(kid(x, 'w:sdtContent') || { c: [] }); else if (x.n === 'w:ins' || x.n === 'w:customXml') rowsIn(x); }); })(tbl);
    trs.slice(0, 400).forEach((tr, ri) => {
      const row = []; if (kid(kid(tr, 'w:trPr'), 'w:del')) return;
      const tcs = []; (function cellsIn(el) { el.c.forEach(x => { if (x.n === 'w:tc') tcs.push(x); else if (x.n === 'w:sdt') cellsIn(kid(x, 'w:sdtContent') || { c: [] }); else if (x.n === 'w:customXml' || x.n === 'w:ins') cellsIn(x); }); })(tr);
      for (let g = +val(dig(tr, 'w:trPr', 'w:gridBefore')) || 0; g > 0 && row.length < 12; g--) row.push('');
      tcs.forEach(tc => {
        const pr = kid(tc, 'w:tcPr'), vm = kid(pr, 'w:vMerge'), span = Math.min(12, +val(kid(pr, 'w:gridSpan')) || 1);
        const inner = blocks(tc, map, up), words = inner.filter(b => b.t && b.k !== 'gap').map(b => (b.k === 'li' ? (b.mark === '-' ? '• ' : b.mark + ' ') + b.t : b.t)).join('\n');
        inner.forEach(b => { if (b.k === 'pic' || b.k === 'chart' || b.k === 'table') after.push(b); });
        row.push(vm && val(vm) !== 'restart' ? '\u0004' : words.replace(/\s*\n\s*/g, '\n').trim()); // \u0004: merged with the cell above
        for (let s = 1; s < span; s++) row.push('');
      });
      if (isOn(dig(tr, 'w:trPr', 'w:tblHeader')) && rows.length === head) head++;
      rows.push(row.slice(0, 12));
    });
    const w = Math.max(0, ...rows.map(r => r.length)); rows.forEach(r => { while (r.length < w) r.push(''); });
    for (let c = w - 1; c >= 0; c--) if (rows.every(r => !r[c] || r[c] === '\u0004')) rows.forEach(r => r.splice(c, 1)); // empty columns
    const full = rows.filter(r => r.some(x => x && x !== '\u0004'));
    if (!full.length) return after;
    const cols = full[0].length, cells = full.flat().filter(x => x && x !== '\u0004');
    if (cells.length === 1 || (full.length === 1 && cols === 1)) return [{ k: 'quote', box: true, t: cells[0] }, ...after]; // a one-cell table is a box around some words
    if (cols === 1) return [...cells.map(t => ({ k: 'li', lvl: 0, mark: '-', t: t.replace(/\n/g, ' ') })), ...after];
    const bare = s => s.replace(/\*+/g, '');
    return [{ k: 'table', t: '', head: head || (full.length > 1 && full[0].filter(Boolean).length > 0 ? 1 : 0), rows: full.map((r, i) => r.map(c => (c === '\u0004' ? '' : i < Math.max(1, head) ? bare(c) : c))) }, ...after];
  }

  let list = blocks(body, rels, null);

  // ── title, summary, headings ──
  const core = xml('docProps/core.xml'), coreTitle = squash(textIn(find(core, 'dc:title')[0] || { c: [] }));
  const bare = s => squash(String(s).replace(/\*+/g, '').replace(/\u0003\d+\u0003/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'));
  let title = '', dek = '';
  const ti = list.findIndex(b => b.k === 'title'); if (ti >= 0) { title = bare(list[ti].t); list.splice(ti, 1); list.forEach(b => { if (b.k === 'title') { b.k = 'h'; b.lvl = 1; b.t = bare(b.t); } }); }
  const si = list.findIndex(b => b.k === 'subtitle'); if (si >= 0) { const s = bare(list[si].t); if (s.length <= 200) { dek = s; list.splice(si, 1); } } list.forEach(b => { if (b.k === 'subtitle') b.k = 'p'; });
  const realHeads = list.some(b => b.k === 'h'), firstAt = list.findIndex(b => b.t);
  list.forEach((b, i) => { if (!b.fake) return; if (!title && i === firstAt && !realHeads) { title = b.plain; b.k = 'gap'; b.t = ''; } else { b.k = 'h'; b.lvl = realHeads ? 9 : 1; b.t = b.plain; } });
  const heads = list.filter(b => b.k === 'h'), top = Math.min(9, ...heads.map(b => b.lvl));
  if (!title && heads.length && list.find(b => b.t) === heads[0] && heads[0].lvl === top && heads.filter(b => b.lvl === top).length === 1) { title = heads[0].t; list.splice(list.indexOf(heads[0]), 1); }
  if (!title && coreTitle.length > 3 && !/^(microsoft word|document\d*|untitled|doc\d+)/i.test(coreTitle)) title = coreTitle;
  if (!title) title = squash(String(fileName || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' '));
  const t0 = list.find(b => b.t); if (t0 && title && bare(t0.t).toLowerCase() === title.toLowerCase()) list.splice(list.indexOf(t0), 1); // the title typed again at the top
  const min = Math.min(9, ...list.filter(b => b.k === 'h').map(b => b.lvl));

  // captions go with their picture, chart or table
  const isShow = b => b && ['pic', 'chart', 'table'].includes(b.k); list = list.filter((b, i) => b.k !== 'gap' || list[i - 1] && list[i - 1].k === 'li');
  list = list.filter((b, i) => {
    if (b.k !== 'caption') return true;
    const c = bare(b.t), near = /^table\b/i.test(c) ? [list[i + 1], list[i - 1]] : [list[i - 1], list[i + 1]], x = near.find(isShow); if (!x) { b.k = 'p'; return true; }
    const s = c.replace(/^(figure|fig\.?|table|chart|picture|image|photo|graph)\s*\d+(\.\d+)?\s*[-–—:.]?\s*/i, '');
    if (!s) return false;
    if (x.k === 'pic') pictures[x.no - 1].caption = s.slice(0, 100); else x.title = s.slice(0, 120);
    return false;
  });

  // ── the article's text ──
  const cell = s => String(s).replace(/\\/g, '/').replace(/\|/g, '\\|').replace(/\n/g, '<br>'), row = r => '| ' + r.map(cell).join(' | ') + ' |';
  const out = []; let prev = '';
  list.forEach(b => {
    const gap = b.k === 'li' && prev === 'li' ? '\n' : '\n\n'; let s = '';
    if (b.k === 'h') s = (b.lvl === min ? '## ' : '### ') + b.t.slice(0, 120);
    else if (b.k === 'li') s = '  '.repeat(b.lvl) + b.mark + ' ' + b.t;
    else if (b.k === 'quote') s = b.t.split('\n').filter(Boolean).map(l => '> ' + l).join('\n');
    else if (b.k === 'pic') s = `[Picture ${b.no}]`;
    else if (b.k === 'table') s = (b.title ? `[Table: ${b.title.replace(/[[\]]/g, '')}]\n` : '') + (b.head ? '' : row(b.rows[0].map(() => '')) + '\n' + row(b.rows[0].map(() => '---')) + '\n') + b.rows.map((r, i) => row(r) + (b.head && i === 0 ? '\n' + row(r.map(() => '---')) : '')).join('\n');
    else if (b.k === 'chart') s = `[Chart: ${b.type}: ${(b.title || '').replace(/[[\]]/g, '')}]\n` + [b.cols, b.cols.map(() => '---'), ...b.rows].map(row).join('\n');
    else if (b.k === 'p') s = b.t;
    prev = b.k; if (s) out.push((out.length ? gap : '') + s);
  });
  let text = out.join('');

  // the notes become the Sources list (after the document's own, if it has one)
  const NOTE_HEAD = /^#{0,3}\s*(sources?|references?|works cited|bibliography|footnotes|endnotes|notes)\s*:?\s*$/im;
  if (noteList.length) {
    const lines = text.split('\n'); let at = -1; for (let i = lines.length - 1; i > lines.length * 0.4; i--) if (NOTE_HEAD.test(lines[i])) { at = i; break; }
    let base = 0;
    if (at > 0) lines.slice(at + 1).filter(l => l.trim()).forEach(l => { const m = /^\s*(?:\[(\d{1,3})\]|(\d{1,3})[.)])/.exec(l); base = Math.max(base + 1, m ? +(m[1] || m[2]) : 0); });
    text = text.replace(/\s*\u0003(\d+)\u0003/g, (m, n) => ' [' + (base + +n) + ']');
    const said = noteList.slice(0, 60).map((n, i) => { const ctx = { after: [], inNote: true }; return `[${base + i + 1}] ` + kids(n.el, 'w:p').map(p => marked(inline(p, n.rels, ctx), true)).join(' ').replace(/\s+/g, ' ').trim().slice(0, 600); });
    text += (at > 0 ? '\n' : '\n\nSources\n') + said.join('\n');
  }
  text = text.replace(/\u0003\d+\u0003/g, '').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  if (text.replace(/\[Picture \d+\]/g, '').trim().length < 2 && !pictures.length) throw fail('We couldn’t find any words in that document.');

  const count = k => list.filter(b => b.k === k).length;
  return { title: title.slice(0, 120), dek, text, pictures,
    found: { headings: count('h'), tables: count('table'), charts: count('chart'), pictures: pictures.length, lists: list.filter((b, i) => b.k === 'li' && (!list[i - 1] || list[i - 1].k !== 'li')).length, notes: noteList.length },
    skippedPictures: skipped.count, trackedChanges: changes, contentsRemoved: dropped > 0 };
}

module.exports = { read, MAX_FILE };
