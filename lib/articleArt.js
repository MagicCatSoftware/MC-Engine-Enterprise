// "Let AI draw the pictures" for articles: Claude reads the article and plans a matching set of pictures in one
// shared style (subjects + captions), then each one is painted by OpenAI's image model (ai-art-*.jpg) — all at
// once. Without an OPENAI_API_KEY (or if OpenAI fails on one), Claude draws it as vector art instead (ai-art-*.svg).
// The pictures are saved in the writer's own media folder and used like any picture.
//
// An SVG is code, so every drawing is CLEANED before it's saved: only drawing elements and attributes
// on an allow-list survive (no scripts, event handlers, styles, external links, embedded pages or images),
// and /media serves SVGs with a no-script security policy as a second guard (server.js).
const fs = require('fs');
const path = require('path');
let Anthropic; try { Anthropic = require('@anthropic-ai/sdk'); } catch (e) {}
const { MEDIA_ROOT, PUBLIC_URL } = require('./avatar');

const W = 1200, H = 800, MAX_SVG = 120 * 1024;
const MODEL = () => process.env.ART_AI_MODEL || process.env.AI_MODEL || 'claude-sonnet-4-6';
const fail = (message, status = 502) => Object.assign(new Error(message), { status });
// OpenAI painting: 3:2 landscape, JPEG. Model / quality can be changed in .env without touching code.
const PAINT = { size: '1536x1024', w: 1536, h: 1024 };
const IMG_MODEL = () => process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2';
const IMG_QUALITY = () => process.env.OPENAI_IMAGE_QUALITY || 'medium';
const painting = () => !!process.env.OPENAI_API_KEY;

// ── cleaning ──
const ELEMENTS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'lineargradient', 'radialgradient', 'stop',
  'clippath', 'mask', 'pattern', 'use', 'title', 'desc', 'filter', 'fegaussianblur', 'feoffset', 'femerge', 'femergenode', 'fecolormatrix', 'feblend', 'feflood', 'fecomposite', 'fedropshadow', 'symbol']);
const DROP_WITH_CONTENT = /<(script|style|foreignObject|iframe|object|embed|image|audio|video|a|animate\w*|set|handler|listener)\b[\s\S]*?(<\/\1\s*>|\/>)/gi;
const ATTRS = new Set(['id', 'class', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy', 'width', 'height', 'd', 'points', 'transform', 'viewbox', 'preserveaspectratio',
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-miterlimit', 'opacity',
  'offset', 'stop-color', 'stop-opacity', 'gradientunits', 'gradienttransform', 'spreadmethod', 'patternunits', 'patterntransform', 'clip-path', 'clippathunits', 'clip-rule', 'mask', 'maskunits',
  'filter', 'filterunits', 'stddeviation', 'dx', 'dy', 'in', 'in2', 'result', 'mode', 'values', 'type', 'operator', 'k1', 'k2', 'k3', 'k4', 'flood-color', 'flood-opacity',
  'font-size', 'font-weight', 'font-family', 'text-anchor', 'dominant-baseline', 'letter-spacing', 'href', 'xlink:href', 'xmlns', 'xmlns:xlink', 'version', 'mix-blend-mode']);
// every opening tag closed, in order, with one <svg> around everything — what an XML parser (and so a browser) needs
function wellFormed(s) {
  const stack = [], re = /<(\/?)([A-Za-z][\w:-]*)(?:\s[^>]*?)?(\/?)>/g; let m, roots = 0;
  while ((m = re.exec(s))) {
    const name = m[2];
    if (m[3]) { if (!stack.length) roots++; continue; }                 // <rect … />
    if (m[1]) { if (stack.pop() !== name) return false; continue; }     // </g> must close the last <g>
    if (!stack.length) roots++; stack.push(name);
  }
  return !stack.length && roots === 1 && /<\/svg>\s*$/.test(s);
}
function clean(svg) {
  let s = String(svg || '').replace(/<\?xml[\s\S]*?\?>|<!DOCTYPE[\s\S]*?>|<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/gi, '');
  // the drawing itself: the last <svg …> tag that opens a real drawing (viewBox / size), not a mention in some notes
  const opens = [...s.matchAll(/<svg\b[^>]*>/gi)].filter(m => /viewBox|width=|xmlns/i.test(m[0]));
  const start = opens.length ? opens[opens.length - 1].index : -1, end = s.lastIndexOf('</svg>');
  if (start < 0 || end < start) throw fail('The drawing came back incomplete', 502);
  s = s.slice(start, end + 6).replace(DROP_WITH_CONTENT, '');
  let tags = 0;
  s = s.replace(/<(\/?)([A-Za-z][\w:-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g, (m, close, name, attrs, self) => {
    const el = name.toLowerCase();
    if (!ELEMENTS.has(el)) return ''; // unknown element: the tag goes (its drawing children stay)
    tags++;
    if (close) return `</${name}>`;
    const kept = [], seen = new Set(); // an attribute given twice breaks the whole picture in browsers — keep the first
    (attrs.match(/[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g) || []).forEach(a => {
      const mm = /^([^\s=]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|(\S+)))?$/.exec(a); if (!mm) return;
      const k = mm[1].toLowerCase(), v = (mm[3] != null ? mm[3] : mm[4] != null ? mm[4] : mm[5] || '').trim();
      if (!ATTRS.has(k) || /^on/.test(k) || seen.has(k)) return;
      seen.add(k);
      if ((k === 'href' || k === 'xlink:href') && !/^#[\w-]+$/.test(v)) return;            // links only to its own parts
      if (/url\(/i.test(v) && !/^url\(\s*['"]?#[\w-]+['"]?\s*\)$/i.test(v)) return;          // url(#gradient) only
      if (/javascript:|data:|expression\(|@import|<|>/i.test(v)) return;
      if (k.startsWith('xmlns') && !/^http:\/\/www\.w3\.org\//.test(v)) return;
      kept.push(`${mm[1]}="${v.replace(/"/g, '&quot;')}"`);
    });
    return `<${name}${kept.length ? ' ' + kept.join(' ') : ''}${self ? ' /' : ''}>`;
  });
  s = s.replace(/&(?!(?:[a-z]+|#\d+|#x[\da-f]+);)/gi, '&amp;');
  // a fixed size, so it draws the same everywhere (canvas, browsers)
  s = s.replace(/<svg\b[^>]*>/i, m => {
    let t = m.replace(/\s(width|height|xmlns(:xlink)?)="[^"]*"/gi, '');
    if (!/viewBox=/i.test(t)) t = t.replace(/<svg/i, `<svg viewBox="0 0 ${W} ${H}"`);
    return t.replace(/<svg/i, `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}"`);
  });
  if (tags < 12) throw fail('The drawing came back nearly empty', 502);
  if (!wellFormed(s)) throw fail('The drawing came back broken', 502); // every tag closed in order, so browsers will draw it
  if (Buffer.byteLength(s) > MAX_SVG) throw fail('The drawing came back too big', 502);
  return s;
}

// ── asking Claude ──
async function ask(system, content, maxTokens, temperature, stop) {
  if (!Anthropic || !process.env.ANTHROPIC_API_KEY) throw fail('AI is not available on this server right now.', 503);
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const msg = await client.messages.stream({ model: MODEL(), max_tokens: maxTokens, temperature, system, messages: [{ role: 'user', content }], ...(stop ? { stop_sequences: stop } : {}) }).finalMessage();
  // stopped at the end of the first finished drawing: put back the closing tag the stop swallowed
  if (msg.stop_reason === 'stop_sequence' && msg.stop_sequence) { const t = msg.content.find(c => c.type === 'text'); if (t) t.text += msg.stop_sequence; }
  const text = (msg.content.find(c => c.type === 'text') || {}).text || '';
  if (msg.stop_reason === 'max_tokens') throw fail('The drawing was cut off', 502); // never salvage half a drawing
  return text;
}
const PLAN_PAINT = `You are the art director for an article on our-stuff.ca. Plan a set of illustrations that an image AI will paint — one shared, cohesive style for the whole set (e.g. a painterly editorial illustration, a soft watercolour, or a warm photographic look — whatever suits the article).
Answer ONLY with JSON: {"style": "the shared look in 1–2 sentences: medium, palette, light, mood", "pictures": [{"brief": "what to draw: subject, composition, foreground/background, 2–3 sentences", "caption": "a short caption, max 80 chars", "about": "a few words of the article part it illustrates"}]}
Rules: the first picture is the cover (the whole article in one image). The rest follow the article in order, each illustrating a different part. No recognisable real people, no logos or brand names, no words inside the pictures. Suitable for a general audience.`;
const PLAN_SVG = PLAN_PAINT.replace('that an image AI will paint', 'that will be drawn as flat vector art (SVG)').replace(/ \(e\.g\.[^)]*\)/, '')
  .replace('medium, palette, light, mood', 'palette (4–6 named hex colours), shapes, mood').replace('No recognisable', 'Pick subjects that vector art does well (scenes, places, objects, nature, abstract ideas, simple diagrams) — no recognisable');
const DRAW = `You are an illustrator. Draw ONE picture as an SVG — flat vector editorial illustration, polished and rich: layered shapes, linear/radial gradients for depth, soft shadows, a clear focal point, a pleasing composition that fills the frame. Not photorealistic.
Your answer must START with <svg viewBox="0 0 ${W} ${H}"> and END with </svg> — nothing before or after it: no thinking out loud, no notes, no explanations, no markdown fences, ONE version only (never a revised second draft). Don't nest another <svg> inside it.
Use only: svg, g, path, rect, circle, ellipse, line, polyline, polygon, defs, linearGradient, radialGradient, stop, clipPath, mask, pattern, filter with feGaussianBlur/feOffset/feMerge/feDropShadow. Colours as presentation attributes (fill="#…", stroke="#…"), NOT style="" or <style>. No <text> (no words), no <image>, no scripts, no external links, no animation.
KEEP IT COMPACT — under 10 KB, about 60–120 shapes in total. Bold, clean shapes read better than lots of tiny details; reuse gradients; round numbers to whole pixels; no comments. Always finish with </svg>.`;

// -> { style, pictures: [{ brief, caption, about }] }
async function plan({ title, dek, text, count }) {
  const raw = await ask(painting() ? PLAN_PAINT : PLAN_SVG, `TITLE: ${title}\n${dek ? 'SUMMARY: ' + dek + '\n' : ''}PICTURES WANTED: ${count} (including the cover)\n\nTHE ARTICLE:\n${String(text).slice(0, 14000)}`, 2500, 0.7);
  let j; try { j = JSON.parse((raw.match(/\{[\s\S]*\}/) || ['{}'])[0]); } catch (e) { throw fail('The AI’s picture plan came back unreadable — please try again.'); }
  const pics = (Array.isArray(j.pictures) ? j.pictures : []).slice(0, count).map(p => ({ brief: String(p.brief || '').slice(0, 700), caption: String(p.caption || '').replace(/\s+/g, ' ').trim().slice(0, 90), about: String(p.about || '').slice(0, 80) })).filter(p => p.brief.length > 15);
  if (!pics.length) throw fail('The AI couldn’t plan pictures for this article — try writing a little more first.');
  return { style: String(j.style || 'warm flat illustration, soft gradients').slice(0, 400), pictures: pics };
}
// one picture painted by OpenAI -> { buf, ext: 'jpg', w, h }
async function paint({ style, brief, note }) {
  const prompt = `An illustration for an online article. Style for the whole set: ${style}\n\nThis picture: ${brief}${note ? '\n\nThe writer asked for this change: ' + String(note).slice(0, 300) : ''}\n\nNo words, letters, captions, signs with writing, logos or watermarks anywhere in the image. No recognisable real people.`;
  let r, j;
  try {
    r = await fetch('https://api.openai.com/v1/images/generations', { method: 'POST', signal: AbortSignal.timeout(240000),
      headers: { Authorization: 'Bearer ' + process.env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: IMG_MODEL(), prompt: prompt.slice(0, 3800), size: PAINT.size, quality: IMG_QUALITY(), output_format: 'jpeg', output_compression: 88, n: 1 }) });
    j = await r.json().catch(() => ({}));
  } catch (e) { throw fail('The image AI took too long — please try again.'); }
  if (!r.ok) {
    const err = (j && j.error) || {};
    console.error('[articleArt] OpenAI image', r.status, err.code || '', String(err.message || '').slice(0, 300));
    if (err.code === 'moderation_blocked' || err.code === 'content_policy_violation' || /safety system|moderation/i.test(err.message || '')) throw fail('The image AI’s safety filter refused this picture — try a different note, or reword that part of the article.', 422);
    throw fail('The image AI couldn’t paint this picture right now.', r.status === 429 ? 429 : 502);
  }
  const buf = Buffer.from(String((j.data && j.data[0] && j.data[0].b64_json) || ''), 'base64');
  if (buf.length < 2000 || buf[0] !== 0xff || buf[1] !== 0xd8) throw fail('The image AI sent back something that isn’t a picture.'); // must really be a JPEG
  return { buf, ext: 'jpg', w: PAINT.w, h: PAINT.h };
}
// one picture -> { buf, ext, w, h }: painted by OpenAI, or drawn as vector art by Claude when OpenAI isn't set up / fails
async function picture(args) {
  if (painting()) {
    try { return await paint(args); }
    catch (e) { if (e.status === 422) throw e; } // a safety refusal stands; anything else: Claude draws it instead
  }
  return { buf: Buffer.from(await draw(args)), ext: 'svg', w: W, h: H };
}
// one picture as vector art -> clean SVG text (one retry if the first comes back broken)
async function draw({ style, brief, note }) {
  const content = `SHARED STYLE FOR THE SET: ${style}\n\nDRAW THIS: ${brief}${note ? '\n\nTHE WRITER ASKED FOR THIS CHANGE: ' + String(note).slice(0, 300) : ''}`;
  try { return clean(await ask(DRAW, content, 8000, 0.9, ['</svg>'])); } // stop at the first finished drawing — no second drafts
  catch (e) { if (e.status === 503) throw e; return clean(await ask(DRAW, content + '\n\n(IMPORTANT: the last attempt was too long and got cut off. Make this one much simpler — under 7 KB, about 50 shapes — start straight with <svg and finish with </svg>.)', 6000, 0.6, ['</svg>'])); }
}
// save a drawing in the writer's media folder -> { url, name, w, h, ai: true }
function save(user, pic, caption) {
  const dir = path.join(MEDIA_ROOT, String(user._id)); fs.mkdirSync(dir, { recursive: true });
  const name = `ai-art-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}.${pic.ext}`;
  fs.writeFileSync(path.join(dir, name), pic.buf);
  return { url: `${PUBLIC_URL}/media/${user._id}/${name}`, name: caption || 'AI illustration', caption: caption || '', w: pic.w, h: pic.h, ai: true };
}
// the whole set: plan, then draw them all at once. onStep(text) reports progress.
async function illustrate(user, { title, dek, text, count }, onStep) {
  const p = await plan({ title, dek, text, count });
  let done = 0; onStep && onStep(`Drawing ${p.pictures.length} pictures…`);
  const out = await Promise.all(p.pictures.map(async pic => {
    try { const art = await picture({ style: p.style, brief: pic.brief }); onStep && onStep(`Drawn ${++done} of ${p.pictures.length}…`); return Object.assign(save(user, art, pic.caption), { brief: pic.brief }); }
    catch (e) { if (e.status === 503) throw e; return null; } // one failed drawing doesn't sink the set
  }));
  const pics = out.filter(Boolean);
  if (!pics.length) throw fail('The AI couldn’t finish the drawings — please try again.');
  return { style: p.style, pictures: pics };
}
async function redraw(user, { style, brief, note, caption }) {
  return Object.assign(save(user, await picture({ style, brief, note }), caption), { brief });
}
const isArt = url => /\/ai-art-[a-z0-9-]+\.(svg|jpg)$/i.test(String(url || ''));

module.exports = { illustrate, redraw, clean, isArt, paint, W, H, DRAW, PLAN_PAINT, PLAN_SVG };
