// Turns an AI-written spec (see lib/aiDesign.js) into two Flash2 movies — 1280×720 for wide screens
// and a 400×720 portrait twin for phones — plus the small Magic Cat Engine page that shows them
// full-screen at /<username> (the wide one, or the phone one under 760px).
//
// Every build rolls its own random DESIGN (pickDesign): fonts, art direction, home layout, intro
// animation, navigation, section transitions, corner shapes, card style and layout, heading style,
// background animation, decorations and one of five mini-games. The AI writes the words, picks the
// colours and themes the game; the layouts, animation and game logic come from tested templates here.
const fs = require('fs');

// ---------- the design dice ----------
// Google Fonts (loaded by the Flash2 player, see flashPlayerHTML in server.js). w = the weight to use,
// cw = average character width per pixel of font size (for laying text out before it's measured)
const HEAD_FONTS = {
  'Fredoka': { w: 700, cw: 0.58 }, 'Bungee': { w: 400, cw: 0.74 }, 'Pacifico': { w: 400, cw: 0.62 }, 'Abril Fatface': { w: 400, cw: 0.56 },
  'Bebas Neue': { w: 400, cw: 0.42 }, 'Righteous': { w: 400, cw: 0.62 }, 'Lobster': { w: 400, cw: 0.5 }, 'Playfair Display': { w: 900, cw: 0.6 },
  'Permanent Marker': { w: 400, cw: 0.64 }, 'Press Start 2P': { w: 400, cw: 1.0 }, 'Rubik Mono One': { w: 400, cw: 0.86 }, 'Space Grotesk': { w: 700, cw: 0.6 },
  'Archivo Black': { w: 400, cw: 0.68 }, 'Shrikhand': { w: 400, cw: 0.66 }, 'Monoton': { w: 400, cw: 0.95 }, 'Comfortaa': { w: 700, cw: 0.6 },
  'Caveat': { w: 700, cw: 0.46 }, 'Syne': { w: 800, cw: 0.68 }, 'DM Serif Display': { w: 400, cw: 0.55 }, 'Bricolage Grotesque': { w: 800, cw: 0.6 },
  'Sora': { w: 800, cw: 0.64 }, 'Baloo 2': { w: 800, cw: 0.58 }, 'Cinzel': { w: 700, cw: 0.7 }, 'Chakra Petch': { w: 700, cw: 0.6 },
};
const BODY_FONTS = {
  'Nunito': { cw: 0.55 }, 'Lato': { cw: 0.53 }, 'Work Sans': { cw: 0.56 }, 'Merriweather': { cw: 0.6 }, 'Karla': { cw: 0.54 }, 'Quicksand': { cw: 0.55 },
  'Lora': { cw: 0.55 }, 'Poppins': { cw: 0.6 }, 'DM Sans': { cw: 0.55 }, 'IBM Plex Mono': { cw: 0.62 }, 'Source Serif 4': { cw: 0.53 }, 'Rubik': { cw: 0.56 },
};
const BACKGROUNDS = ['stars', 'bubbles', 'snow', 'confetti', 'fireflies', 'rain', 'grid', 'rings', 'emoji', 'none'];
const VIBES = [
  'retro 80s neon arcade (hot pink, electric cyan, deep purple-black)', 'soft pastel kawaii (cream, baby pink, mint, lilac)', 'bold black-and-white brutalist with one loud accent',
  'vintage newspaper (off-white paper, ink black, a faded red)', 'tropical sunset (coral, mango, magenta, warm dusk)', 'deep space nebula (indigo, violet, starlight white)',
  'forest and moss (deep green, fern, bark brown, cream)', 'candy pop (bubblegum, lemon, sky blue on white)', 'ocean depths (teal, aqua, sea-foam, navy)',
  'desert terracotta (sand, clay orange, sage, sun-bleached cream)', 'midnight jazz club (black, brass gold, smoky burgundy)', 'botanical garden (sage, blush, ivory, olive)',
  'comic book pop-art (primary red, yellow, blue, thick black)', 'minimal Scandinavian (white, warm grey, one muted colour)', 'cyberpunk (magenta, cyan, acid yellow on near-black)',
  'autumn harvest (pumpkin, rust, mustard, chocolate)', 'ice and glacier (icy blue, white, silver, slate)', 'lavender dream (lavender, periwinkle, soft white)',
  'fire and ember (charcoal, flame orange, ember red, gold)', 'royal (royal blue, gold, ivory)', 'mint and coral on cream', 'groovy 70s (orange, brown, mustard, avocado)',
  'monochrome — every shade of one bold colour', 'Y2K chrome and bubblegum (silver, pink, iridescent blue)', 'earthy clay and sage', 'rainy city night (slate, neon reflections, wet asphalt)',
];
const GAMES = {
  catch:   { title: 'CATCH THE STARS', about: 'CATCH: things fall from the top; the player moves a catcher left and right to catch "good" (+1) and "bonus" (+5) and must dodge "bad" (loses a life).' },
  pop:     { title: 'POP THEM ALL', about: 'POP: things float up from the bottom; the player taps "good" (+1) and "bonus" (+5) before they escape, and must NOT tap "bad" (loses a life). 40 seconds.' },
  whack:   { title: 'WHACK-A-STAR', about: 'WHACK-A-MOLE: things pop out of holes for a moment; tap "good" (+1) and "bonus" (+5) quickly, never tap "bad" (loses a life). 40 seconds.' },
  memory:  { title: 'MEMORY MATCH', about: 'MEMORY MATCH: 12 face-down cards hide 6 pairs; flip two at a time to find all the pairs in as few moves as possible. Needs "set": 6 different emojis.' },
  flappy:  { title: 'FLAPPY FLIGHT', about: 'FLAPPY: the "catcher" emoji flies; tap / click / space to flap through gaps between pillars; "bonus" emojis in the gaps are +5.' },
};
const pick = a => a[Math.floor(Math.random() * a.length)];
const pickN = (a, n) => a.slice().sort(() => Math.random() - 0.5).slice(0, n);
// One random design per build (shared by the wide and phone movies)
function pickDesign() {
  return {
    vibe: pick(VIBES),
    headChoices: pickN(Object.keys(HEAD_FONTS), 5), bodyChoices: pickN(Object.keys(BODY_FONTS), 4), bgChoices: pickN(BACKGROUNDS, 4),
    game: pick(Object.keys(GAMES)),
    heroWide: pick(['left', 'right', 'center', 'poster']), heroPhone: pick(['stack', 'side', 'poster']),
    intro: pick(['zoom', 'slide', 'drop', 'type', 'curtain']), nav: pick(['right', 'center', 'pills']), menu: pick(['pill', 'burger']),
    trans: pick(['rise', 'slide', 'drop', 'fade', 'zoom']), shape: pick(['sharp', 'soft', 'round']), cards: pick(['filled', 'outline', 'solid', 'shadow']),
    cardLayout: pick(['grid', 'list', 'tiles']), titles: pick(['upper', 'title', 'slash', 'number']), decor: pick(['none', 'blobs', 'stripe', 'frame', 'corner']),
    trail: pick(['sparkle', 'sparkle', 'none']), tilt: pick([0, 0, -4, 3, -2]),
  };
}

// ---------- small helpers ----------
const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const clipPara = (v, n) => String(v == null ? '' : v).replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
const emoji = (v, d) => { const s = String(v || '').trim(); return s && s.length <= 12 && !/[A-Za-z0-9<>"'`\\]/.test(s) ? s : d; };
const isUrl = u => typeof u === 'string' && u.length < 400 && /^https?:\/\/[^\s"'<>\\]+$/i.test(u);
function hex(v, d) {
  let s = String(v || '').trim();
  if (/^#[0-9a-f]{3}$/i.test(s)) s = '#' + s.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : d;
}
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const toHex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); };
const lum = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const onColor = c => (lum(c) > 0.45 ? '#111111' : '#ffffff');
// estimated height of wrapped text (the runtime wraps by measuring, we only need a close guess)
function textHeight(str, fs, width, lh, cw) {
  const per = Math.max(4, Math.floor(width / (fs * cw)));
  const lines = String(str).split('\n').reduce((n, p) => n + Math.max(1, Math.ceil(p.length * 1.06 / per)), 0);
  return lines * fs * lh;
}
// largest font size (from max down to min) at which the text fits the box
function fitSize(str, width, height, max, min, lh, cw) {
  for (let fs = max; fs >= min; fs -= 0.5) if (textHeight(str, fs, width, lh, cw) <= height) return fs;
  return min;
}
// pixel size of a local image file (PNG / JPEG / GIF / WebP), or null
function imageSize(fp) {
  let b; try { b = fs.readFileSync(fp); } catch (e) { return null; }
  try {
    if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (b.length > 10 && b.toString('ascii', 0, 3) === 'GIF') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
    if (b[0] !== 0xff && /<svg[\s>]/i.test(b.slice(0, 2048).toString('utf8'))) { // vector art: its own width / height, or its viewBox
      const t = b.slice(0, 4096).toString('utf8'), tag = (t.match(/<svg\b[^>]*>/i) || [''])[0];
      const num = k => { const m = new RegExp('\\s' + k + '="([\\d.]+)(px)?"').exec(tag); return m ? +m[1] : 0; };
      const vb = /viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/.exec(tag), w = num('width') || (vb ? +vb[1] : 0), h = num('height') || (vb ? +vb[2] : 0);
      if (w > 0 && h > 0) return { w: Math.round(w), h: Math.round(h) };
    }
    if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
      const t = b.toString('ascii', 12, 16);
      if (t === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
      if (t === 'VP8L') { const n = b.readUInt32LE(21); return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 }; }
      if (t === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1], len = b.readUInt16BE(i + 2);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
        i += 2 + len;
      }
    }
  } catch (e) {}
  return null;
}

// ---------- sound effects (tiny WAVs kept inside the movie), made once ----------
function wav(seconds, fn, sr = 22050) {
  const len = Math.floor(seconds * sr), buf = Buffer.alloc(44 + len * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + len * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(len * 2, 40);
  for (let i = 0; i < len; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(fn(i / sr, i / len) * 32767))), 44 + i * 2);
  return 'data:audio/wav;base64,' + buf.toString('base64');
}
let SFX = null;
function sounds() {
  if (SFX) return SFX;
  let ph = 0, lp = 0, ph2 = 0;
  SFX = {
    blip: wav(0.09, (t, u) => { ph += 2 * Math.PI * (900 + 700 * u) / 22050; return Math.sin(ph) * 0.45 * Math.exp(-u * 4); }),
    bonus: wav(0.22, (t, u) => { const f = u < 0.4 ? 1318.5 : 1975.5; return Math.sin(2 * Math.PI * f * t) * 0.35 * Math.exp(-((u < 0.4 ? u : u - 0.4) * 6)); }),
    ouch: wav(0.35, (t, u) => { lp += (Math.random() * 2 - 1 - lp) * 0.3; return lp * 0.5 * Math.exp(-u * 4) + Math.sin(2 * Math.PI * 110 * t) * 0.2 * Math.exp(-u * 6); }),
    chime: wav(0.5, (t) => [1046.5, 1318.5, 1568, 2093].reduce((s, f, i) => s + (t > i * 0.06 ? Math.sin(2 * Math.PI * f * (t - i * 0.06)) * 0.12 * Math.exp(-(t - i * 0.06) * 7) : 0), 0)),
    flap: wav(0.12, (t, u) => { ph2 += 2 * Math.PI * (300 + 500 * u) / 22050; return Math.sin(ph2) * 0.35 * Math.exp(-u * 5); }),
  };
  return SFX;
}

// ---------- clean up what the AI returned ----------
// allowed: { photos: [{url, w, h}], audio: [{url, name}], picture: account photo URL or '' }
// allowed.pictureIsLogo: the portrait is a page's logo (often see-through), not a person's photo
// design: from pickDesign() (the AI was told about it); a fresh one is rolled when missing
function cleanSpec(raw, allowed, user, kind, design) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const D = Object.assign(pickDesign(), design || {});
  const person = !kind || kind === 'profile';
  const t = raw.theme || {};
  let bg = hex(t.bg, '#0b0f19'); const dark = lum(bg) < 0.35;
  let text = hex(t.text, dark ? '#ffffff' : '#141414'); if (contrast(text, bg) < 4.5) text = dark ? '#ffffff' : '#141414';
  const surface = hex(t.surface, mix(bg, text, 0.06));
  let accent = hex(t.accent, dark ? '#ffcf5a' : '#e4572e'); if (contrast(accent, bg) < 2.2) accent = mix(accent, text, 0.45);
  let accent2 = hex(t.accent2, dark ? '#a78bfa' : '#3a86ff'); if (contrast(accent2, bg) < 2) accent2 = mix(accent2, text, 0.4);
  let muted = hex(t.muted, mix(text, bg, 0.4)); if (contrast(muted, bg) < 3) muted = mix(text, bg, 0.35);
  // fonts and background: the AI picks from the ones this build offered it
  const headFont = HEAD_FONTS[t.headFont] && (!D.headChoices || D.headChoices.includes(t.headFont)) ? t.headFont : pick(D.headChoices || Object.keys(HEAD_FONTS));
  const bodyFont = BODY_FONTS[t.bodyFont] && (!D.bodyChoices || D.bodyChoices.includes(t.bodyFont)) ? t.bodyFont : pick(D.bodyChoices || Object.keys(BODY_FONTS));
  const background = BACKGROUNDS.includes(t.background) ? t.background : pick(D.bgChoices || BACKGROUNDS);
  const theme = { bg, surface, text, muted, accent, accent2, line: mix(surface, text, 0.14), deep: mix(bg, text, 0.035), dark, headFont, bodyFont, background };

  const name = clip(raw.name || user.name || user.username, 40) || user.username;
  const sections = (Array.isArray(raw.sections) ? raw.sections : []).slice(0, 2).map(s => ({
    nav: clip(s && s.nav, 10).toUpperCase() || 'MORE', title: clip(s && s.title, 26) || 'More', eyebrow: clip(s && s.eyebrow, 44),
    items: (Array.isArray(s && s.items) ? s.items : []).slice(0, 6).map(it => ({
      icon: emoji(it && it.icon, '✦'), title: clip(it && it.title, 30), text: clip(it && it.text, 170), url: isUrl(it && it.url) ? it.url : '' })).filter(it => it.title),
  })).filter(s => s.items.length);

  const capOf = new Map((Array.isArray(raw.photos) ? raw.photos : []).map(p => [String(p && p.url), clip(p && p.caption, 70)]));
  const photos = allowed.photos.map(p => Object.assign({}, p, { caption: capOf.get(p.url) || '' }));
  const titleOf = new Map((Array.isArray(raw.audio) ? raw.audio : []).map(a => [String(a && a.url), clip(a && a.title, 40)]));
  const audio = allowed.audio.map(a => ({ url: a.url, title: titleOf.get(a.url) || clip(a.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' '), 40) || 'Track' }));
  const vTitle = new Map((Array.isArray(raw.video) ? raw.video : []).map(v => [String(v && v.url), clip(v && v.title, 40)]));
  const video = (allowed.video || []).slice(0, 2).map(v => ({ url: v.url, w: v.w || 1280, h: v.h || 720,
    title: vTitle.get(v.url) || clip(String(v.name || '').replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' '), 40) || 'Video' }));
  const links = (Array.isArray(raw.links) ? raw.links : []).filter(l => l && isUrl(l.url)).slice(0, 5).map(l => ({ label: clip(l.label, 26) || l.url.replace(/^https?:\/\//, '').slice(0, 26), url: l.url }));
  const g = raw.game || {}, gtype = GAMES[D.game] ? D.game : 'catch';
  const set = [...new Set((Array.isArray(g.set) ? g.set : []).map(x => emoji(x, '')).filter(Boolean))].slice(0, 6);
  ['🍎', '🍋', '🍇', '🍒', '🥝', '🍑', '🌸', '⭐'].forEach(x => { if (set.length < 6 && !set.includes(x)) set.push(x); });
  return {
    name, theme, sections, photos, audio, video, links, picture: allowed.picture || '', pictureIsLogo: !!allowed.pictureIsLogo, design: D,
    eyebrow: clip(raw.eyebrow, 44).toUpperCase(), tagline: clip(raw.tagline, 80), intro: clip(raw.intro, 230),
    aboutTitle: clip(raw.aboutTitle, 20) || (person ? 'About me' : 'About us'),
    about: clipPara(raw.about, 1100) || clip(raw.intro, 230) || (person ? 'Hi, I’m ' + name + '.' : 'Welcome to ' + name + '.'),
    contactLine: clip(raw.contactLine, 150) || (person ? 'Send me a message — it goes straight to my inbox.' : 'Send us a message — it goes straight to our inbox.'),
    game: { type: gtype, title: clip(g.title, 20).toUpperCase() || GAMES[gtype].title, catcher: emoji(g.catcher, '😺'), good: emoji(g.good, '⭐'), bonus: emoji(g.bonus, '💎'), bad: emoji(g.bad, '💣'), set },
  };
}

// ---------- the movie ----------
// ctx: { title, username, kind: 'profile' | 'page' | 'business', contactPath, homeLink: { label, url }, info: [{ icon, text, url }] }
function buildMovie(spec, lay, ctx) {
  const D = spec.design || pickDesign();
  const KIND = ctx.kind || 'profile', PERSON = KIND === 'profile';
  const TXT = PERSON ? { more: 'ABOUT ME →', hello: 'SAY HELLO', know: 'GET TO KNOW ME', find: 'FIND ME ONLINE', f2: 'THIS PROFILE' }
    : { more: 'LEARN MORE →', hello: 'GET IN TOUCH', know: KIND === 'business' ? 'WHO WE ARE' : 'THE STORY', find: KIND === 'business' ? 'VISIT · CALL · FOLLOW' : 'FIND US', f2: KIND === 'business' ? 'THIS BUSINESS PAGE' : 'THIS PAGE' };
  const contactPath = ctx.contactPath || '/api/contact/' + ctx.username;
  const homeLink = ctx.homeLink || { label: 'our-stuff.ca/' + ctx.username, url: 'https://our-stuff.ca/' + ctx.username };
  const wide = lay === 'wide', W = wide ? 1280 : 400, H = 720, CX = W / 2, PAD = wide ? 60 : 20, CW = W - PAD * 2, k = wide ? 1 : 0.62;
  const T = spec.theme;
  const HF = HEAD_FONTS[T.headFont] || HEAD_FONTS['Fredoka'], BF = BODY_FONTS[T.bodyFont] || BODY_FONTS['Nunito'];
  const HEAD = `"${T.headFont || 'Fredoka'}", system-ui, sans-serif`, BODY = `"${T.bodyFont || 'Nunito'}", system-ui, sans-serif`;
  const HW = HF.w, CWH = HF.cw, CWB = BF.cw;
  const ON_ACCENT = onColor(T.accent), ON_ACCENT2 = onColor(T.accent2);
  // shapes: corner radius scale and button rounding
  const RF = D.shape === 'sharp' ? 0.15 : D.shape === 'round' ? 1.9 : 1, R = n => Math.round(n * RF), BR = h => (D.shape === 'sharp' ? 3 : D.shape === 'round' ? h / 2 : Math.min(12, h / 2));
  // card look
  const CARD = D.cards === 'outline' ? { fill: null, stroke: T.accent2, sw: 1.5, ink: T.text, sub: T.muted, sel: T.accent }
    : D.cards === 'solid' ? { fill: T.accent2, stroke: null, sw: 0, ink: ON_ACCENT2, sub: mix(ON_ACCENT2, T.accent2, 0.25), sel: T.text }
    : D.cards === 'shadow' ? { fill: T.surface, stroke: T.text, sw: 2, ink: T.text, sub: T.muted, sel: T.accent, shadow: T.accent }
    : { fill: T.surface, stroke: T.line, sw: 1, ink: T.text, sub: T.muted, sel: T.accent };
  let n = 0; const id = p => (p || 'o') + (++n).toString(36);
  const text = (name, str, x, y, o = {}) => Object.assign({ id: id('t'), type: 'text', name, x, y, w: 0, h: 0, rotation: 0, alpha: 1, text: str, fontSize: 12, font: BODY, bold: false, fill: T.text, align: 'center' }, o);
  const ltext = (name, str, left, y, width, o = {}) => text(name, str, left + width / 2, y, Object.assign({ align: 'left', wrap: width }, o));
  const rect = (name, x, y, w, h, o = {}) => Object.assign({ id: id('r'), type: 'rect', name, x, y, w, h, rotation: 0, alpha: 1, radius: 0, fill: T.text, stroke: null, strokeWidth: 0 }, o);
  const ellipse = (name, x, y, w, h, o = {}) => Object.assign({ id: id('e'), type: 'ellipse', name, x, y, w, h, rotation: 0, alpha: 1, fill: T.text, stroke: null, strokeWidth: 0 }, o);
  const image = (name, asset, x, y, w, h, o = {}) => Object.assign({ id: id('i'), type: 'image', asset, name, x, y, w, h, rotation: 0, alpha: 1 }, o);
  const key = (objects, o = {}) => Object.assign({ objects, tween: false, ease: 'linear' }, o);
  const clone = o => JSON.parse(JSON.stringify(o));
  const from = (o, d) => Object.assign(clone(o), d);
  const hov = (on, off) => (wide ? { onRollOver: on, onRollOut: off } : {});
  const J = v => JSON.stringify(v);
  const head = o => Object.assign({ font: HEAD, weight: HW }, o); // heading text
  const eyebrow = (name, str, y, o = {}) => ltext(name, str, PAD, y, CW, Object.assign({ fontSize: wide ? 10 : 8.5, weight: 700, letterSpacing: wide ? 4 : 2.5, fill: T.accent2 }, o));
  // heading style, e.g. "ABOUT ME." / "About me" / "/ about me" / "02 — About me"
  let secNo = 0;
  const fmtTitle = str => { secNo++; return D.titles === 'upper' ? str.toUpperCase() + '.' : D.titles === 'slash' ? '/ ' + str.toLowerCase() : D.titles === 'number' ? String(secNo).padStart(2, '0') + ' — ' + str : str; };
  const titleFs = str => Math.min(wide ? 60 : 34, (CW * 0.95) / (Math.max(4, str.length) * (CWH + 0.08)));
  const title = (name, str, y, o = {}) => ltext(name, str, PAD, y, CW, head(Object.assign({ fontSize: titleFs(str), letterSpacing: wide ? -1 : -0.5, lineHeight: 1 }, o)));
  // the nav takes a little more room when centred
  const TOP_E = wide ? (D.nav === 'center' ? 124 : 112) : 118, TOP_T = wide ? (D.nav === 'center' ? 176 : 160) : 150;
  const btn = (name, label, x, y, w, h, primary, onClick) => [
    rect(name, x, y, w, h, Object.assign({ radius: BR(h), fill: primary ? T.accent : null, stroke: primary ? null : T.text, strokeWidth: primary ? 0 : 1.5, onClick },
      hov(primary ? `this.fill = '${T.text}'; obj('${name}Label').fill = '${T.bg}';` : `this.stroke = '${T.accent}'; obj('${name}Label').fill = '${T.accent}';`,
        primary ? `this.fill = '${T.accent}'; obj('${name}Label').fill = '${ON_ACCENT}';` : `this.stroke = '${T.text}'; obj('${name}Label').fill = '${T.text}';`))),
    text(name + 'Label', label, x, y, { fontSize: wide ? 11 : 10.5, weight: 800, letterSpacing: wide ? 2.5 : 2, fill: primary ? ON_ACCENT : T.text }),
  ];

  // ---- which sections this person gets ----
  const SECS = [{ key: 'home', nav: 'HOME' }, { key: 'about', nav: 'ABOUT' }];
  spec.sections.forEach((s, i) => SECS.push({ key: 's' + i, nav: s.nav, sec: s }));
  if (spec.photos.length || spec.audio.length) SECS.push({ key: 'media', nav: spec.photos.length && spec.audio.length ? 'MEDIA' : spec.photos.length ? 'PHOTOS' : 'MUSIC' });
  const VIDS = spec.video || [];
  if (VIDS.length) SECS.push({ key: 'video', nav: VIDS.length > 1 ? 'VIDEOS' : 'VIDEO' });
  SECS.push({ key: 'play', nav: 'PLAY' }, { key: 'contact', nav: 'CONTACT' });
  SECS.forEach((s, i) => { s.start = 45 + i * 30; });
  const END = SECS[SECS.length - 1].start + 29;
  const layer = (name, keys) => ({ id: id('L'), name, visible: true, locked: false, length: END + 1, keys });
  // the section transition: how things arrive
  const arrive = (o, st) => {
    if (!st || D.trans === 'rise' || st.alpha !== 0 || st.h === 0) return st;
    if (D.trans === 'fade') return { alpha: 0 };
    if (D.trans === 'slide') return { alpha: 0, x: o.x + (wide ? 90 : 40) };
    if (D.trans === 'drop') return { alpha: 0, y: o.y - (wide ? 40 : 26) };
    return o.type === 'text' ? { alpha: 0 } : { alpha: 0, w: o.w * 0.7, h: o.h * 0.7 }; // zoom
  };
  function sectionLayer(keyName, objs, starts) {
    const i = SECS.findIndex(s => s.key === keyName), a = SECS[i].start, b = a + 17, until = i < SECS.length - 1 ? SECS[i + 1].start : END + 1;
    const keys = { 0: key([]) };
    keys[a] = key(objs.map((o, j) => { const st = arrive(o, starts[j]); return st ? from(o, st) : clone(o); }), { tween: true, ease: 'easeOut' });
    keys[b] = key(objs.map(clone));
    if (until <= END) keys[until] = key([]);
    return layer(keyName, keys);
  }

  // ---- assets ----
  const assets = {};
  const SX = sounds();
  [['sndBlip', 'blip'], ['sndBonus', 'bonus'], ['sndOuch', 'ouch'], ['sndChime', 'chime'], ['sndFlap', 'flap']].forEach(([aid, nm]) => { assets[aid] = { id: aid, kind: 'audio', name: nm, src: SX[nm], w: 0, h: 0, duration: 0.5 }; });
  spec.photos.forEach((p, i) => { assets['photo' + i] = { id: 'photo' + i, kind: 'image', name: 'Photo ' + (i + 1), src: p.url, w: p.w, h: p.h, duration: 0 }; });
  spec.audio.forEach((a, i) => { assets['track' + i] = { id: 'track' + i, kind: 'audio', name: 'track' + i, src: a.url, w: 0, h: 0, duration: 0 }; });
  VIDS.forEach((v, i) => { assets['video' + i] = { id: 'video' + i, kind: 'video', name: 'video' + i, src: v.url, w: v.w, h: v.h, duration: 0 }; });
  // the portrait: their account photo (square), else their first photo; none -> a monogram
  let hero = null;
  if (spec.picture) { assets.portrait = { id: 'portrait', kind: 'image', name: 'Profile photo', src: spec.picture, w: 400, h: 400, duration: 0 }; hero = { asset: 'portrait', w: 400, h: 400 }; }
  else if (spec.photos[0]) hero = { asset: 'photo0', w: spec.photos[0].w, h: spec.photos[0].h };
  const initials = spec.name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '★';
  function portrait(prefix, cx, cy, maxW, maxH, rot) { // -> objects (frame + photo, or a monogram)
    rot = rot || 0;
    if (hero) {
      const s = Math.min(maxW / hero.w, maxH / hero.h), w = Math.round(hero.w * s), h = Math.round(hero.h * s);
      return [rect(prefix + 'Back', cx + 12 * k + 4, cy + 12 * k + 4, w + 2, h + 2, { fill: D.cards === 'shadow' ? T.accent : null, stroke: T.accent2, strokeWidth: 1.5, rotation: rot, radius: R(6) }),
        // initials underneath, in case a photo can't load (the photo covers them when it does) — not under
        // logos, which are often see-through: they sit on a tile whose shade the movie picks (vars.logoTile)
        ...(spec.pictureIsLogo ? [rect(prefix + 'Tile', cx, cy, w, h, { fill: T.surface, rotation: rot })] : [rect(prefix + 'Under', cx, cy, w, h, { fill: T.surface, rotation: rot }),
          text(prefix + 'Init', initials, cx, cy, head({ fontSize: Math.min(w, h) * 0.36, fill: T.accent, rotation: rot }))]),
        image(prefix + 'Img', hero.asset, cx, cy, w, h, { rotation: rot }),
        rect(prefix + 'Frame', cx, cy, w + 2, h + 2, { fill: null, stroke: T.accent, strokeWidth: 2, rotation: rot, radius: R(6) })];
    }
    const d = Math.min(maxW, maxH);
    return [ellipse(prefix + 'Back', cx, cy, d * 1.08, d * 1.08, { fill: null, stroke: T.accent2, strokeWidth: 1.5 }),
      ellipse(prefix + 'Img', cx, cy, d, d, { fill: T.surface, stroke: T.accent, strokeWidth: 2 }),
      text(prefix + 'Frame', initials, cx, cy, head({ fontSize: d * 0.38, fill: T.accent }))];
  }

  // ---- background animation, decorations, pointer glow, sparkles ----
  const rnd = (a, b) => a + Math.random() * (b - a);
  const BGT = T.background, pal = [T.text, T.accent, T.accent2];
  const nBg = BGT === 'none' ? 0 : BGT === 'grid' ? (wide ? 22 : 14) : BGT === 'rings' ? 6 : BGT === 'emoji' ? (wide ? 14 : 9) : BGT === 'rain' ? (wide ? 50 : 28) : wide ? 40 : 24, nParts = 24;
  const bgObjs = [];
  for (let i = 0; i < nBg; i++) {
    const x = rnd(0, W), y = rnd(0, H);
    if (BGT === 'bubbles') { const s = rnd(6, 26) * (wide ? 1 : 0.8); bgObjs.push(ellipse('bg' + i, x, y, s, s, { fill: null, stroke: pal[i % 3], strokeWidth: 1, alpha: rnd(0.15, 0.4) })); }
    else if (BGT === 'confetti') bgObjs.push(rect('bg' + i, x, y, rnd(5, 10) * (wide ? 1 : 0.8), rnd(3, 5), { fill: pal[i % 3], alpha: rnd(0.35, 0.7), rotation: rnd(0, 180), radius: 1 }));
    else if (BGT === 'fireflies') { const s = rnd(3, 6); bgObjs.push(ellipse('bg' + i, x, y, s, s, { fill: i % 2 ? T.accent : T.accent2, alpha: rnd(0.3, 0.7) })); }
    else if (BGT === 'rain') bgObjs.push(rect('bg' + i, x, y, 1.5, rnd(10, 24) * (wide ? 1 : 0.8), { fill: i % 4 ? T.accent2 : T.text, alpha: rnd(0.15, 0.4), rotation: 12 }));
    else if (BGT === 'grid') { const vert = i < (wide ? 13 : 8), cols = wide ? 13 : 8, rows = (wide ? 22 : 14) - cols;
      bgObjs.push(vert ? rect('bg' + i, (i + 0.5) * W / cols, H / 2, 1, H * 1.2, { fill: T.text, alpha: 0.06 }) : rect('bg' + i, W / 2, (i - cols + 0.5) * H / rows, W * 1.2, 1, { fill: T.text, alpha: 0.06 })); }
    else if (BGT === 'rings') { const s = rnd(160, 520) * (wide ? 1 : 0.6); bgObjs.push(ellipse('bg' + i, x, y, s, s, { fill: null, stroke: pal[i % 3], strokeWidth: rnd(1, 3), alpha: rnd(0.08, 0.18) })); }
    else if (BGT === 'emoji') bgObjs.push(text('bg' + i, i % 3 ? spec.game.good : spec.game.bonus, x, y, { fontSize: rnd(16, 34) * (wide ? 1 : 0.75), alpha: rnd(0.15, 0.35), rotation: rnd(-20, 20) }));
    else { const s = (BGT === 'snow' ? rnd(2.5, 6) : rnd(1.5, 4)) * (wide ? 1 : 0.85); bgObjs.push(ellipse('bg' + i, x, y, s, s, { fill: Math.random() < 0.2 ? T.accent : Math.random() < 0.3 ? T.accent2 : T.text, alpha: rnd(0.15, 0.55) })); }
  }
  const decor = [];
  if (D.decor === 'blobs') [[0.15, 0.25, T.accent], [0.85, 0.7, T.accent2], [0.55, 1.0, T.text]].forEach(([fx, fy, c], i) => { const s = (wide ? 520 : 300) * rnd(0.8, 1.2); decor.push(ellipse('blob' + i, W * fx, H * fy, s, s, { fill: c, alpha: 0.07 })); });
  if (D.decor === 'stripe') decor.push(rect('stripe', CX, H * 0.62, W * 1.8, wide ? 150 : 110, { fill: T.accent, alpha: 0.07, rotation: -12 }));
  if (D.decor === 'frame') decor.push(rect('frameDeco', CX, H / 2, W - 20, H - 20, { fill: null, stroke: T.accent2, strokeWidth: 2, alpha: 0.5, radius: R(18) }));
  if (D.decor === 'corner') decor.push(ellipse('cornerDeco', W, 0, wide ? 620 : 360, wide ? 620 : 360, { fill: T.accent2, alpha: 0.1 }), ellipse('cornerDeco2', 0, H, wide ? 380 : 240, wide ? 380 : 240, { fill: T.accent, alpha: 0.08 }));
  const glows = (wide ? [520, 400, 300, 210, 130] : [300, 230, 170, 120, 76]).map((d, i) => ellipse('glow' + i, -900, -900, d, d, { alpha: 0.008, fill: T.accent2 }));
  const parts = []; for (let i = 0; i < nParts; i++) parts.push(ellipse('sp' + i, -100, -100, 4, 4, { visible: false, fill: T.accent }));

  // ---- intro (5 kinds) ----
  const IY = wide ? 290 : 290, IS = wide ? 210 : 160;
  const iPort = portrait('iPort', CX, IY, IS, IS);
  const nameFs = Math.min(wide ? 64 : 34, (CW * 0.9) / (Math.max(4, spec.name.length) * (CWH + 0.12)));
  const introName = spec.name.toUpperCase();
  const iName = text('iName', D.intro === 'type' ? '' : introName, CX, IY + IS / 2 + nameFs * 0.6 + (wide ? 30 : 22), head({ fontSize: nameFs, letterSpacing: wide ? 2 : 0.5, wrap: CW }));
  const iTag = text('iTag', spec.eyebrow || spec.tagline.toUpperCase(), CX, iName.y + nameFs * 0.6 + (wide ? 34 : 24), { fontSize: wide ? 11 : 8.5, weight: 700, letterSpacing: wide ? 5 : 2.5, fill: T.accent2, wrap: CW });
  const skip = text('skip', (wide ? 'CLICK' : 'TAP') + ' ANYWHERE TO SKIP', CX, wide ? 680 : 690, { fontSize: wide ? 9 : 8, weight: 700, letterSpacing: 4, fill: T.muted, alpha: 0.7 });
  const skipHit = rect('skipHit', CX, H / 2, W, H, { fill: null, onClick: "gotoAndPlay('home');" });
  const iAll = [...iPort, iName, iTag, skip, skipHit];
  const out = [...iPort.map(o => from(o, { alpha: 0, y: o.y - 30 })), from(iName, { alpha: 0, y: iName.y - 30 }), from(iTag, { alpha: 0 }), from(skip, { alpha: 0 }), skipHit];
  let introKeys;
  if (D.intro === 'slide') {
    const bar = rect('iBar', CX, iName.y + nameFs * 0.75, W * 0.5, wide ? 6 : 4, { fill: T.accent, radius: 3 });
    introKeys = { 0: key([...iPort.map(o => from(o, { alpha: 0, x: o.x + (wide ? 420 : 200) })), from(iName, { alpha: 0, x: iName.x - (wide ? 420 : 200) }), from(iTag, { alpha: 0 }), from(bar, { w: 0 }), skip, skipHit], { tween: true, ease: 'easeOut' }),
      20: key([...iPort, iName, from(iTag, { alpha: 0 }), bar, skip, skipHit], { tween: true, ease: 'easeOut' }), 30: key([...iAll, bar], { tween: true, ease: 'easeIn' }),
      38: key([...iAll, bar], { tween: true, ease: 'easeIn' }), 44: key([...out, from(bar, { w: 0, alpha: 0 })]), 45: key([]) };
  } else if (D.intro === 'drop') {
    introKeys = { 0: key([...iPort.map(o => from(o, { y: o.y - (wide ? 420 : 380) })), from(iName, { alpha: 0, letterSpacing: wide ? 30 : 10 }), from(iTag, { alpha: 0 }), skip, skipHit], { tween: true, ease: 'easeIn' }),
      12: key([...iPort.map(o => from(o, { y: o.y + 14, h: o.h * 0.92 })), from(iName, { alpha: 0 }), from(iTag, { alpha: 0 }), skip, skipHit], { tween: true, ease: 'easeOut' }),
      18: key([...iPort, from(iName, { alpha: 0.4 }), from(iTag, { alpha: 0 }), skip, skipHit], { tween: true, ease: 'easeOut' }), 30: key(iAll, { tween: true, ease: 'easeIn' }),
      38: key(iAll, { tween: true, ease: 'easeIn' }), 44: key(out), 45: key([]) };
  } else if (D.intro === 'curtain') {
    const cl = rect('curtL', W / 4, H / 2, W / 2 + 2, H, { fill: T.accent }), cr = rect('curtR', W * 0.75, H / 2, W / 2 + 2, H, { fill: T.accent2 });
    const mark = text('curtMark', initials, CX, H / 2, head({ fontSize: wide ? 120 : 70, fill: ON_ACCENT }));
    introKeys = { 0: key([...iPort, iName, iTag, skip, skipHit, cl, cr, mark]), 10: key([...iPort, iName, iTag, skip, skipHit, cl, cr, mark], { tween: true, ease: 'easeIn' }),
      24: key([...iPort, iName, iTag, skip, skipHit, from(cl, { x: -W / 4 }), from(cr, { x: W * 1.25 }), from(mark, { alpha: 0, fontSize: wide ? 260 : 150 })]),
      25: key(iAll, { tween: true, ease: 'easeIn' }), 38: key(iAll, { tween: true, ease: 'easeIn' }), 44: key(out), 45: key([]) };
  } else { // 'zoom' and 'type' (the name types itself in, see the frame script)
    introKeys = { 0: key([...iPort.map(o => from(o, { alpha: 0, w: o.w * 0.3, h: o.h * 0.3, rotation: -12 })), D.intro === 'type' ? iName : from(iName, { alpha: 0, letterSpacing: wide ? 36 : 12 }), from(iTag, { alpha: 0 }), skip, skipHit], { tween: true, ease: 'easeOut' }),
      18: key([...iPort, D.intro === 'type' ? iName : from(iName, { alpha: 0.3 }), from(iTag, { alpha: 0 }), skip, skipHit], { tween: true, ease: 'easeOut' }),
      30: key(iAll, { tween: true, ease: 'easeIn' }), 38: key(iAll, { tween: true, ease: 'easeIn' }), 44: key(out), 45: key([]) };
  }
  const intro = layer('Intro', introKeys);

  // ---- nav (wide: links on the right, centred, or pills; phone: a MENU button and a full-screen menu) ----
  const NAV = {}, navObjs = [];
  const brandName = spec.name.toUpperCase().slice(0, 24);
  const idle = s => (s === 'play' ? T.accent : T.muted);
  if (wide) {
    let fsN = 11, ls = 4, cw = 10.6, gap = D.nav === 'pills' ? 10 : 30;
    const pad = D.nav === 'pills' ? 26 : 0;
    const total = () => SECS.reduce((a, s) => a + s.nav.length * cw - ls + pad + gap, -gap);
    const room = D.nav === 'center' ? 1100 : 1160 - 340;
    if (total() > room) { fsN = 10; ls = 2; cw = 8.6; }
    if (total() > room) { fsN = 9; ls = 1; cw = 7.4; }
    const navY = D.nav === 'center' ? 70 : 48;
    if (D.nav === 'center') {
      let x = CX - total() / 2;
      SECS.forEach(s => { const w = s.nav.length * cw - ls + pad; NAV[s.key] = [x + w / 2, w - pad]; x += w + gap; });
      navObjs.push(rect('navRule', CX, 96, W, 1, { fill: T.line }),
        text('brand', brandName, CX, 32, head({ fontSize: 15, letterSpacing: 3, lineHeight: 2.4, onClick: "gotoAndPlay('home');", onRollOver: `this.fill = '${T.accent}';`, onRollOut: `this.fill = '${T.text}';` })));
    } else {
      let x = 1220;
      for (let i = SECS.length - 1; i >= 0; i--) { const w = SECS[i].nav.length * cw - ls + pad; NAV[SECS[i].key] = [x - w / 2, w - pad]; x -= w + gap; }
      navObjs.push(rect('navRule', CX, 84, W, 1, { fill: T.line }),
        ltext('brand', brandName, PAD, 48, 300, head({ fontSize: 13, letterSpacing: 2, lineHeight: 2.6, onClick: "gotoAndPlay('home');", onRollOver: `this.fill = '${T.accent}';`, onRollOut: `this.fill = '${T.text}';` })));
    }
    SECS.forEach(s => {
      const [x, w] = NAV[s.key];
      if (D.nav === 'pills') navObjs.push(rect('navp_' + s.key, x, navY, w + pad, 30, { radius: BR(30), fill: null, stroke: T.line, strokeWidth: 1, onClick: `gotoAndPlay('${s.key}');`,
        onRollOver: `this.stroke = '${T.accent}';`, onRollOut: `this.stroke = vars.section === '${s.key}' ? '${T.accent}' : '${T.line}';` }));
      navObjs.push(text('nav_' + s.key, s.nav, x, navY, { fontSize: fsN, weight: 700, letterSpacing: ls, fill: idle(s.key), lineHeight: 3,
        onClick: `gotoAndPlay('${s.key}');`, onRollOver: `this.fill = vars.section === '${s.key}' && vars.C.pills ? vars.C.onAccent : '${T.text}';`, onRollOut: `vars.setNavColors();` }));
    });
    if (D.nav !== 'pills') navObjs.push(rect('navLine', -200, navY + 18, 0, 2, { fill: T.accent, radius: 1 }));
  } else {
    navObjs.push(rect('navRule', CX, 60, W, 1, { fill: T.line }),
      ltext('brand', brandName, PAD, 30, 260, head({ fontSize: 12, letterSpacing: 1.5, lineHeight: 2.6, onClick: "gotoAndPlay('home');" })),
      ...(D.menu === 'burger' ? [rect('menuBtn', W - PAD - 18, 30, 36, 30, { radius: BR(30), fill: T.accent, onClick: 'vars.menu(true);' }), text('menuLabel', '☰', W - PAD - 18, 30, { fontSize: 15, fill: ON_ACCENT })]
        : [rect('menuBtn', W - PAD - 38, 30, 76, 30, { radius: BR(30), fill: null, stroke: T.line, strokeWidth: 1, onClick: 'vars.menu(true);' }), text('menuLabel', '☰ MENU', W - PAD - 38, 30, { fontSize: 9, weight: 800, letterSpacing: 1.5 })]),
      ltext('navHere', '', PAD, 82, 260, { fontSize: 8, weight: 700, letterSpacing: 3, fill: T.accent }));
  }
  const nav = layer('Nav', { 0: key([]), 45: key(navObjs.map(o => o.name === 'navLine' ? clone(o) : from(o, { alpha: 0 })), { tween: true, ease: 'easeOut' }), 58: key(navObjs.map(clone)) });
  // phone menu overlay (hidden until MENU is tapped)
  const menuObjs = [];
  if (!wide) {
    menuObjs.push(rect('mnBg', CX, H / 2, W, H, { fill: T.bg, alpha: 0.97, visible: false, onClick: 'vars.menu(false);' }),
      text('mnClose', '✕  CLOSE', W - PAD - 40, 30, { fontSize: 9, weight: 800, letterSpacing: 1.5, visible: false, lineHeight: 3.4, onClick: 'vars.menu(false);' }));
    const top = 150, step = Math.min(66, 460 / SECS.length);
    SECS.forEach((s, i) => menuObjs.push(text('mn_' + s.key, s.nav, CX, top + i * step, head({ fontSize: Math.min(26, 300 / (s.nav.length * (CWH + 0.1))), letterSpacing: 1, fill: s.key === 'play' ? T.accent : T.text, visible: false, lineHeight: 2.2,
      onClick: `vars.menu(false); gotoAndPlay('${s.key}');` }))));
  }
  const menu = layer('Menu', { 0: key([]), 45: key(menuObjs) });
  const f2msg = '⚡ ' + TXT.f2 + ' IS A FLASH2 MOVIE — MAKE YOUR OWN ↗';
  const footObjs = wide ? [
    ltext('footL', '© ' + new Date().getFullYear() + ' ' + brandName, PAD, 694, 500, { fontSize: 9, weight: 700, letterSpacing: 3, fill: T.muted, alpha: 0.8 }),
    text('footR', f2msg, 1220 - 260, 694, { fontSize: 9, weight: 700, letterSpacing: 3, fill: T.muted, align: 'right', wrap: 520, lineHeight: 3, alpha: 0.8,
      onClick: "getURL('https://our-stuff.ca/get-started', '_top');", onRollOver: `this.fill = '${T.accent}';`, onRollOut: `this.fill = '${T.muted}';` }),
  ] : [text('foot', f2msg, CX, 704, { fontSize: 7, weight: 700, letterSpacing: 1.5, fill: T.muted, alpha: 0.8, lineHeight: 3, onClick: "getURL('https://our-stuff.ca/get-started', '_top');" })];
  const footer = layer('Footer', { 0: key([]), 45: key(footObjs.map(o => from(o, { alpha: 0 })), { tween: true }), 58: key(footObjs) });

  const layers = [];
  // ---- home (wide: photo left / photo right / centred / poster; phone: stacked / side by side / poster) ----
  {
    const objs = [], starts = [];
    const add = (o, st) => { objs.push(o); starts.push(st); };
    const goAbout = "gotoAndPlay('about');", goContact = "gotoAndPlay('contact');";
    const PSTART = o => ({ alpha: 0, w: o.w * 0.7, h: o.h * 0.7 });
    // a column of text blocks, vertically centred on midY; returns the y after the last one
    const column = (L, LW, midY, centred, nameMax, minTop) => {
      const blocks = [];
      if (spec.eyebrow) blocks.push(['hEye', spec.eyebrow, { fontSize: 11, weight: 700, letterSpacing: 3, fill: T.accent2 }, 1.4, 16]);
      const nfs = Math.min(nameMax, LW / (Math.max(4, spec.name.length) * (CWH + 0.06)));
      blocks.push(['hName', spec.name, head({ fontSize: nfs, letterSpacing: -1, lineHeight: 1.05 }), 1.05, 16]);
      if (spec.tagline) blocks.push(['hTag', spec.tagline, { fontSize: 23, weight: 700, fill: T.accent, lineHeight: 1.3 }, 1.3, 18]);
      if (spec.intro) blocks.push(['hIntro', spec.intro, { fontSize: 16, fill: T.muted, lineHeight: 1.65 }, 1.65, 30]);
      // the name is sized to fit one line, so count its lines exactly rather than with textHeight's margin
      const heights = blocks.map(b => b[0] === 'hName' ? Math.max(1, Math.ceil(b[1].length * nfs * CWH / LW)) * nfs * b[3] : textHeight(b[1], b[2].fontSize, LW, b[3], CWB));
      const total = heights.reduce((a, h, i) => a + h + blocks[i][4], 0) + 52;
      let y = Math.max(minTop || TOP_E + 10, midY - total / 2);
      blocks.forEach((b, i) => {
        const o = centred ? text(b[0], b[1], L + LW / 2, y + heights[i] / 2, Object.assign({ wrap: LW }, b[2])) : ltext(b[0], b[1], L, y + heights[i] / 2, LW, b[2]);
        add(o, { alpha: 0, x: o.x + (centred ? 0 : 40 + i * 20), y: o.y + (centred ? 20 : 0) }); y += heights[i] + b[4];
      });
      return y;
    };
    const buttons = (x1, x2, by, w1, w2, h) => {
      btn('hBtn1', TXT.more, x1, by, w1, h, true, goAbout).forEach(o => add(o, { alpha: 0, y: by + 30 }));
      btn('hBtn2', TXT.hello, x2, by, w2, h, false, goContact).forEach(o => add(o, { alpha: 0, y: by + 30 }));
    };
    if (wide) {
      const hv = D.heroWide;
      if (hv === 'left' || hv === 'right') {
        const px = hv === 'left' ? 330 : 950, L = hv === 'left' ? 600 : PAD, LW = 620;
        portrait('hPort', px, 392, 330, 400, D.tilt).forEach(o => add(o, PSTART(o)));
        const y = column(L, LW, 392, false, 76), by = Math.min(600, y + 26);
        buttons(L + 100, L + 316, by, 200, 200, 52);
      } else if (hv === 'center') {
        const py = D.nav === 'center' ? 226 : 214, ps = 170;
        portrait('hPort', CX, py, ps, ps, D.tilt).forEach(o => add(o, PSTART(o)));
        const y = column(CX - 400, 800, 470, true, 60, py + ps / 2 + 32), by = Math.min(636, y + 18);
        buttons(CX - 108, CX + 108, by, 200, 200, 50);
      } else { // poster: a huge name, the photo tilted on the right
        portrait('hPort', 1040, 410, 300, 380, D.tilt || -4).forEach(o => add(o, PSTART(o)));
        const y = column(PAD, 800, 380, false, 124), by = Math.min(610, y + 20);
        buttons(PAD + 100, PAD + 316, by, 200, 200, 52);
      }
    } else {
      const hv = D.heroPhone;
      const put = (nm, str, o, lh, gap, left, width, cw) => { const h = textHeight(str, o.fontSize, width, lh, cw); const ob = left == null ? text(nm, str, CX, y + h / 2, Object.assign({ wrap: width, lineHeight: lh }, o)) : ltext(nm, str, left, y + h / 2, width, Object.assign({ lineHeight: lh }, o)); add(ob, { alpha: 0, y: y + h / 2 + 20 }); y += h + gap; };
      let y;
      if (hv === 'side') { // small photo on the left, name beside it
        portrait('hPort', PAD + 52, 168, 104, 104, D.tilt).forEach(o => add(o, PSTART(o)));
        y = 128;
        const L = PAD + 120, LW = CW - 120;
        if (spec.eyebrow) put('hEye', spec.eyebrow, { fontSize: 8, weight: 700, letterSpacing: 1.5, fill: T.accent2 }, 1.4, 6, L, LW, CWB);
        put('hName', spec.name, head({ fontSize: Math.min(30, LW / (Math.max(4, spec.name.length) * (CWH + 0.04))), letterSpacing: -0.5 }), 1.05, 6, L, LW, CWH);
        y = Math.max(y + 14, 238);
        if (spec.tagline) put('hTag', spec.tagline, { fontSize: 17, weight: 700, fill: T.accent }, 1.3, 12, PAD, CW, CWB);
        if (spec.intro) put('hIntro', spec.intro, { fontSize: fitSize(spec.intro, CW, Math.max(40, 560 - y), 14, 11, 1.55, CWB), fill: T.muted }, 1.55, 16, PAD, CW, CWB);
      } else if (hv === 'poster') { // big name first, photo under it
        y = 112;
        if (spec.eyebrow) put('hEye', spec.eyebrow, { fontSize: 8.5, weight: 700, letterSpacing: 2, fill: T.accent2 }, 1.5, 8, PAD, CW, CWB);
        put('hName', spec.name, head({ fontSize: Math.min(54, CW / (Math.max(4, spec.name.length) * (CWH + 0.02))), letterSpacing: -1 }), 1.0, 14, PAD, CW, CWH);
        portrait('hPort', CX, y + 72, 150, 140, D.tilt || 3).forEach(o => add(o, PSTART(o)));
        y += 160;
        if (spec.tagline) put('hTag', spec.tagline, { fontSize: 16, weight: 700, fill: T.accent }, 1.3, 10, null, CW, CWB);
        if (spec.intro) put('hIntro', spec.intro, { fontSize: fitSize(spec.intro, CW, Math.max(40, 560 - y), 13.5, 10.5, 1.55, CWB), fill: T.muted }, 1.55, 14, null, CW, CWB);
      } else { // stacked: photo on top
        portrait('hPort', CX, 175, 170, 160, D.tilt).forEach(o => add(o, PSTART(o)));
        y = 280;
        if (spec.eyebrow) put('hEye', spec.eyebrow, { fontSize: 8.5, weight: 700, letterSpacing: 2, fill: T.accent2 }, 1.5, 10, null, CW, CWB);
        put('hName', spec.name, head({ fontSize: Math.min(38, CW / (Math.max(4, spec.name.length) * (CWH + 0.06))), letterSpacing: -0.6 }), 1.05, 10, null, CW, CWH);
        if (spec.tagline) put('hTag', spec.tagline, { fontSize: 16, weight: 700, fill: T.accent }, 1.3, 12, null, CW, CWB);
        if (spec.intro) put('hIntro', spec.intro, { fontSize: fitSize(spec.intro, CW, Math.max(40, 560 - y), 13.5, 11, 1.55, CWB), fill: T.muted }, 1.55, 16, null, CW, CWB);
      }
      const by = Math.min(600, y + 30);
      btn('hBtn1', TXT.more, CX, by, CW, 44, true, goAbout).forEach(o => add(o, { alpha: 0, y: o.y + 24 }));
      btn('hBtn2', TXT.hello, CX, by + 54, CW, 44, false, goContact).forEach(o => add(o, { alpha: 0, y: o.y + 24 }));
    }
    layers.push(sectionLayer('home', objs, starts));
  }

  // ---- about ----
  {
    const eye = eyebrow('aEye', TXT.know, TOP_E), ttl = title('aTitle', fmtTitle(spec.aboutTitle), TOP_T);
    const objs = [eye, ttl], starts = [{ alpha: 0 }, { alpha: 0, x: ttl.x - 50 }];
    const side = spec.photos.length > (hero && hero.asset === 'photo0' ? 1 : 0) ? (hero && hero.asset === 'photo0' ? 1 : 0) : -1; // a photo not used as the portrait
    const atop = TOP_T + (wide ? 54 : 50);
    if (wide) {
      let L = PAD, LW = CW;
      if (side >= 0) {
        const p = spec.photos[side], s = Math.min(380 / p.w, 420 / p.h), w = Math.round(p.w * s), h = Math.round(p.h * s), rot = -D.tilt;
        objs.push(rect('aBack', 1220 - 190 + 12, 420 + 12, w + 2, h + 2, { fill: D.cards === 'shadow' ? T.accent : null, stroke: T.accent2, strokeWidth: 1.5, rotation: rot }), image('aImg', 'photo' + side, 1220 - 190, 420, w, h, { rotation: rot }),
          rect('aFrame', 1220 - 190, 420, w + 2, h + 2, { fill: null, stroke: T.accent, strokeWidth: 2, rotation: rot }));
        starts.push({ alpha: 0, x: 1220 - 190 + 40 + 12 }, { alpha: 0, x: 1220 - 190 + 40 }, { alpha: 0, x: 1220 - 190 + 40 });
        LW = 1220 - 190 - 380 / 2 - 50 - PAD;
      } else {
        const deco = pick(['quote', 'initial', 'none']);
        if (deco === 'quote') { objs.push(text('aQuote', '“', 1120, 330, { fontSize: 260, weight: 900, fill: T.accent, alpha: 0.18, font: 'Georgia, serif' })); starts.push({ alpha: 0 }); }
        if (deco === 'initial') { objs.push(text('aQuote', initials[0], 1100, 400, head({ fontSize: 300, fill: T.accent2, alpha: 0.12 }))); starts.push({ alpha: 0 }); }
        LW = deco === 'none' ? 1000 : 900;
      }
      const room = 660 - atop, fsA = fitSize(spec.about, LW, room, 19, 12.5, 1.65, CWB), h = Math.min(room + 10, textHeight(spec.about, fsA, LW, 1.65, CWB));
      objs.push(ltext('aText', spec.about, L, atop + h / 2, LW, { fontSize: fsA, lineHeight: 1.65, fill: T.text })); starts.push({ alpha: 0, y: atop + h / 2 + 26 });
    } else {
      const room = 670 - atop, fsA = fitSize(spec.about, CW, room, 15, 10.5, 1.55, CWB), h = textHeight(spec.about, fsA, CW, 1.55, CWB);
      objs.push(ltext('aText', spec.about, PAD, atop + Math.min(room, h) / 2, CW, { fontSize: fsA, lineHeight: 1.55, fill: T.text })); starts.push({ alpha: 0, y: atop + 20 + h / 2 });
    }
    layers.push(sectionLayer('about', objs, starts));
  }

  // ---- their own sections: grid of cards + detail panel, a list with the text showing, or big tiles ----
  const secCfg = {};
  spec.sections.forEach((s, si) => {
    const P = 's' + si + '_';
    const eye = eyebrow(P + 'eye', (s.eyebrow || '').toUpperCase(), TOP_E), ttl = title(P + 'title', fmtTitle(s.title), TOP_T);
    const objs = [eye, ttl], starts = [{ alpha: 0 }, { alpha: 0, x: ttl.x - 50 }];
    const nI = s.items.length, lay2 = D.cardLayout, top = TOP_T + (wide ? 56 : 46);
    const cardRect = (nm, x, y, w, h, i, click) => {
      const r = [];
      if (CARD.shadow) r.push(rect(nm + 'sh', x + 6, y + 6, w, h, { fill: CARD.shadow, radius: R(14) }));
      r.push(rect(nm, x, y, w, h, Object.assign({ fill: CARD.fill, stroke: CARD.stroke, strokeWidth: CARD.sw, radius: R(14), onClick: click },
        hov(`this.stroke = '${CARD.sel}'; this.strokeWidth = 2;`, `if (vars.sel${si} !== ${i}) { this.stroke = ${J(CARD.stroke)}; this.strokeWidth = ${CARD.sw}; }`))));
      return r;
    };
    s.items.forEach((it, i) => {
      let group;
      const click = it.url && lay2 !== 'grid' ? `getURL(${J(it.url)});` : `vars.pickItem(${si}, ${i});`;
      if (wide && lay2 === 'list') { // full-width rows with the text showing
        const rowH = Math.min(78, (650 - top) / nI - 8), cy = top + rowH / 2 + i * (rowH + 8);
        group = [...cardRect(P + 'card' + i, CX, cy, CW, rowH, i, click),
          text(P + 'icon' + i, it.icon, PAD + 36, cy, { fontSize: 26 }),
          ltext(P + 'ct' + i, it.title, PAD + 72, cy - (rowH > 60 ? 12 : 0), 300, head({ fontSize: 18, fill: CARD.ink })),
          ltext(P + 'cx' + i, it.text, rowH > 60 ? PAD + 72 : PAD + 390, rowH > 60 ? cy + 14 : cy, rowH > 60 ? CW - 140 : CW - 420, { fontSize: 13.5, fill: CARD.sub, lineHeight: 1.35 })];
        if (it.url) group.push(text(P + 'go' + i, '↗', 1220 - 30, cy, { fontSize: 16, fill: CARD.ink }));
      } else if (wide && lay2 === 'tiles') { // big tiles, text showing
        const cols = nI <= 2 ? nI : nI === 4 ? 2 : 3, rows = Math.ceil(nI / cols), cw = (1160 - (cols - 1) * 22) / cols, th = Math.min(220, (660 - top - (rows - 1) * 18) / rows);
        const row = Math.floor(i / cols), col = i % cols, rowN = Math.min(cols, nI - row * cols), x0 = CX - (rowN * cw + (rowN - 1) * 22) / 2 + cw / 2;
        const cx = x0 + col * (cw + 22), cy = top + th / 2 + row * (th + 18);
        group = [...cardRect(P + 'card' + i, cx, cy, cw, th, i, click),
          text(P + 'icon' + i, it.icon, cx, cy - th * 0.26, { fontSize: Math.min(44, th * 0.22) }),
          text(P + 'ct' + i, it.title, cx, cy + th * 0.02, head({ fontSize: 19, fill: CARD.ink, wrap: cw - 30 })),
          text(P + 'cx' + i, it.text, cx, cy + th * 0.27, { fontSize: 13, fill: CARD.sub, wrap: cw - 40, lineHeight: 1.4 })];
      } else if (wide) { // grid + detail panel
        const cols = nI <= 3 ? nI : nI === 4 ? 4 : 3, cw = (1160 - (cols - 1) * 20) / cols, row = Math.floor(i / cols), col = i % cols;
        const rowN = Math.min(cols, nI - row * cols), rowW = rowN * cw + (rowN - 1) * 20, x0 = CX - rowW / 2 + cw / 2;
        const cx = x0 + col * (cw + 20), cy = top + 54 + row * 122;
        group = [...cardRect(P + 'card' + i, cx, cy, cw, 108, i, click),
          text(P + 'icon' + i, it.icon, cx - cw / 2 + 34, cy - 20, { fontSize: 24 }),
          ltext(P + 'ct' + i, it.title, cx - cw / 2 + 20, cy + 24, cw - 64, head({ fontSize: it.title.length * 17 * CWH > cw - 64 ? 14 : 17, fill: CARD.ink })),
          text(P + 'go' + i, '→', cx + cw / 2 - 24, cy + 24, { fontSize: 15, fill: CARD.sub })];
      } else if (lay2 === 'grid') { // phone: rows + detail panel
        const cy = 196 + i * 48;
        group = [...cardRect(P + 'card' + i, CX, cy, CW, 42, i, click),
          text(P + 'icon' + i, it.icon, PAD + 22, cy, { fontSize: 16 }),
          ltext(P + 'ct' + i, it.title, PAD + 44, cy, CW - 80, head({ fontSize: it.title.length > 26 ? 12 : 14, fill: CARD.ink })),
          text(P + 'go' + i, '→', W - PAD - 18, cy, { fontSize: 13, fill: CARD.sub })];
      } else { // phone: cards with the text showing
        const ch = Math.min(84, (668 - 190) / nI - 8), cy = 190 + ch / 2 + i * (ch + 8);
        group = [...cardRect(P + 'card' + i, CX, cy, CW, ch, i, click),
          text(P + 'icon' + i, it.icon, PAD + 24, cy, { fontSize: 18 }),
          ltext(P + 'ct' + i, it.title, PAD + 48, cy - ch * 0.22, CW - 70, head({ fontSize: 13.5, fill: CARD.ink })),
          ltext(P + 'cx' + i, it.text, PAD + 48, cy + ch * 0.16, CW - 70, { fontSize: ch > 70 ? 11 : 10, fill: CARD.sub, lineHeight: 1.3 })];
      }
      group.forEach(o => { objs.push(o); starts.push({ alpha: 0, y: o.y + (wide ? 40 + i * 10 : 24 + i * 8) }); });
    });
    if (lay2 === 'grid') {
      if (wide) {
        const py = nI > (nI === 4 ? 4 : 3) ? 572 : 470, ph = nI > 3 && nI !== 4 ? 132 : 150;
        objs.push(rect(P + 'panel', 640, py, 1160, ph, { fill: T.deep, stroke: T.line, strokeWidth: 1, radius: R(16) }),
          text(P + 'dIcon', '', 130, py, { fontSize: 46 }),
          ltext(P + 'dTitle', '', 190, py - 34, 860, head({ fontSize: 24, letterSpacing: -0.4 })),
          ltext(P + 'dText', '', 190, py + 18, 860, { fontSize: 15.5, fill: T.muted, lineHeight: 1.55 }),
          text(P + 'dLink', 'VISIT ↗', 1160, py - 34, { fontSize: 11, weight: 800, letterSpacing: 2, fill: T.accent, lineHeight: 2.6, visible: false, onClick: `vars.openItem(${si});` }));
      } else {
        const ptop = 196 + nI * 48 + 8, bottom = 672, py = (ptop + bottom) / 2;
        objs.push(rect(P + 'panel', CX, py, CW, bottom - ptop, { fill: T.deep, stroke: T.line, strokeWidth: 1, radius: R(12) }),
          text(P + 'dIcon', '', PAD + 28, ptop + 30, { fontSize: 22 }),
          ltext(P + 'dTitle', '', PAD + 52, ptop + 30, CW - 70, head({ fontSize: 16 })),
          ltext(P + 'dText', '', PAD + 16, ptop + 94, CW - 32, { fontSize: 12, fill: T.muted, lineHeight: 1.5 }),
          text(P + 'dLink', 'VISIT ↗', W - PAD - 40, bottom - 22, { fontSize: 10, weight: 800, letterSpacing: 2, fill: T.accent, lineHeight: 3, visible: false, onClick: `vars.openItem(${si});` }));
      }
      starts.push({ alpha: 0 }, { alpha: 0 }, { alpha: 0 }, { alpha: 0 }, null);
    }
    secCfg[si] = s.items.map(it => ({ icon: it.icon, title: it.title, text: it.text, url: it.url }));
    layers.push(sectionLayer('s' + si, objs, starts));
  });

  // ---- photos & music ----
  const mediaCfg = { photos: spec.photos.map(p => p.caption), tracks: spec.audio.map(a => a.title) };
  if (spec.photos.length || spec.audio.length) {
    const lbl = SECS.find(s => s.key === 'media').nav;
    const eye = eyebrow('mEye', spec.photos.length && spec.audio.length ? 'PHOTOS & MUSIC' : spec.photos.length ? 'A FEW PICTURES' : 'HAVE A LISTEN', TOP_E), ttl = title('mTitle', fmtTitle(lbl.charAt(0) + lbl.slice(1).toLowerCase()), TOP_T);
    const objs = [eye, ttl], starts = [{ alpha: 0 }, { alpha: 0, x: ttl.x - 50 }];
    const np = spec.photos.length, na = spec.audio.length;
    const mtop = TOP_T + (wide ? 52 : 46);
    let area;
    if (wide) area = na ? { x: PAD, y: mtop, w: 760, h: 652 - mtop } : { x: PAD, y: mtop, w: 1160, h: 652 - mtop };
    else area = { x: PAD, y: mtop, w: CW, h: na ? 300 : 460 };
    const cols = wide ? (np <= 2 ? np : np <= 4 && !na ? np : 4) : (np <= 2 ? np : np === 4 ? 2 : 3), rows = Math.ceil(np / Math.max(1, cols));
    const gap = wide ? 16 : 10, tw = np ? (area.w - (cols - 1) * gap) / cols : 0, th = np ? Math.min(wide ? 300 : 170, (area.h - (rows - 1) * gap) / rows) : 0;
    spec.photos.forEach((p, i) => {
      const r = Math.floor(i / cols), c = i % cols, cx = area.x + c * (tw + gap) + tw / 2, cy = area.y + r * (th + gap) + th / 2;
      const s = Math.min((tw - 8) / p.w, (th - 8) / p.h), w = p.w * s, h = p.h * s, rot = D.tilt ? (i % 2 ? 1.5 : -1.5) : 0;
      objs.push(rect('thBox' + i, cx, cy, tw, th, { fill: T.surface, stroke: T.line, strokeWidth: 1, radius: R(10), rotation: rot, onClick: `vars.lightbox(${i});`, ...hov(`this.stroke = '${T.accent}';`, `this.stroke = '${T.line}';`) }),
        image('th' + i, 'photo' + i, cx, cy, w, h, { rotation: rot, onClick: `vars.lightbox(${i});` }));
      starts.push({ alpha: 0, y: cy + 30 + i * 6 }, { alpha: 0, y: cy + 30 + i * 6 });
    });
    if (np) { objs.push(text('thHint', wide ? 'CLICK A PHOTO TO SEE IT BIG' : 'TAP A PHOTO TO SEE IT BIG', wide ? 1220 - 130 : W - PAD - 80, wide ? TOP_T + 6 : TOP_T, { fontSize: wide ? 9 : 7, weight: 700, letterSpacing: 2.5, fill: T.muted, align: 'right', wrap: wide ? 260 : 160 })); starts.push({ alpha: 0 }); }
    if (na) {
      const lx = wide ? (np ? 860 : 340) : PAD, lw = wide ? (np ? 360 : 600) : CW, y0 = wide ? mtop + 24 : (np ? area.y + rows * (th + gap) + 30 : 220);
      spec.audio.forEach((a, i) => {
        const cy = y0 + i * (wide ? 70 : 56), hgt = wide ? 58 : 46;
        objs.push(rect('trk' + i, lx + lw / 2, cy, lw, hgt, { fill: T.surface, stroke: T.line, strokeWidth: 1, radius: BR(hgt), onClick: `vars.track(${i});`, ...hov(`this.stroke = '${T.accent}';`, `this.stroke = vars.playing === ${i} ? '${T.accent}' : '${T.line}';`) }),
          ellipse('trkDot' + i, lx + hgt / 2 + 2, cy, hgt - 14, hgt - 14, { fill: T.accent, onClick: `vars.track(${i});` }),
          text('trkIcon' + i, '▶', lx + hgt / 2 + 3, cy, { fontSize: wide ? 14 : 12, fill: ON_ACCENT }),
          ltext('trkName' + i, a.title, lx + hgt + 8, cy, lw - hgt - 24, { fontSize: wide ? 15 : 13, weight: 700 }));
        starts.push({ alpha: 0, x: lx + lw / 2 + 40 }, { alpha: 0 }, { alpha: 0 }, { alpha: 0 });
      });
    }
    objs.push(rect('lbBg', CX, H / 2, W, H, { fill: T.bg, alpha: 0.96, visible: false, onClick: 'vars.lightbox(-1);' })); starts.push(null);
    spec.photos.forEach((p, i) => {
      const s = Math.min((W - (wide ? 160 : 30)) / p.w, (H - (wide ? 190 : 200)) / p.h);
      objs.push(image('lb' + i, 'photo' + i, CX, H / 2 - 16, p.w * s, p.h * s, { visible: false, onClick: 'vars.lightbox(-1);' })); starts.push(null);
    });
    objs.push(text('lbCap', '', CX, H - (wide ? 62 : 70), { fontSize: wide ? 15 : 12.5, fill: T.text, wrap: CW, visible: false }),
      text('lbClose', '✕  ' + (wide ? 'CLICK' : 'TAP') + ' TO CLOSE', CX, H - (wide ? 30 : 36), { fontSize: wide ? 9 : 8, weight: 700, letterSpacing: 3, fill: T.muted, visible: false }));
    starts.push(null, null);
    layers.push(sectionLayer('media', objs, starts));
  }

  // ---- videos: one big, or two side by side (stacked on phones); tap to play / pause ----
  if (VIDS.length) {
    const eye = eyebrow('vEye', VIDS.length > 1 ? 'WATCH THESE' : 'WATCH THIS', TOP_E), ttl = title('vTitle', fmtTitle(VIDS.length > 1 ? 'Videos' : 'Video'), TOP_T);
    const objs = [eye, ttl], starts = [{ alpha: 0 }, { alpha: 0, x: ttl.x - 50 }];
    const top = TOP_T + (wide ? 50 : 44), bottom = wide ? 652 : 670, capH = wide ? 40 : 32, gap = wide ? 28 : 16, n = VIDS.length;
    const cells = wide
      ? VIDS.map((v, i) => ({ x: n === 1 ? CX : PAD + (CW - gap) / 4 + i * ((CW - gap) / 2 + gap), y: top, w: n === 1 ? CW : (CW - gap) / 2, h: bottom - top - capH }))
      : VIDS.map((v, i) => { const h = (bottom - top - n * capH - (n - 1) * gap) / n; return { x: CX, y: top + i * (h + capH + gap), w: CW, h }; });
    VIDS.forEach((v, i) => {
      const c = cells[i], s = Math.min(c.w / v.w, c.h / v.h), w = Math.round(v.w * s), h = Math.round(v.h * s), cy = c.y + c.h / 2, cx = c.x;
      const btnD = Math.min(wide ? 92 : 64, Math.min(w, h) * 0.4);
      const group = [
        // square-cornered frames: a video can't be clipped round, so rounded corners would show its edges
        rect('vBack' + i, cx + (wide ? 10 : 6), cy + (wide ? 10 : 6), w + 2, h + 2, { fill: D.cards === 'shadow' ? T.accent : null, stroke: T.accent2, strokeWidth: 1.5 }),
        rect('vUnder' + i, cx, cy, w, h, { fill: '#000000' }),
        Object.assign({ id: id('v'), type: 'video', asset: 'video' + i, name: 'vid' + i, x: cx, y: cy, w, h, rotation: 0, alpha: 1, sync: 'free', start: 0, volume: 1, muted: false, loop: false }),
        rect('vFrame' + i, cx, cy, w + 2, h + 2, { fill: null, stroke: T.accent, strokeWidth: 2 }),
        ellipse('vpBtn' + i, cx, cy, btnD, btnD, { fill: T.accent, alpha: 0.92 }),
        text('vpIcon' + i, '▶', cx + btnD * 0.05, cy, { fontSize: btnD * 0.42, fill: ON_ACCENT }),
        rect('vHit' + i, cx, cy, w, h, Object.assign({ fill: null, onClick: `vars.vid(${i});` }, hov(`obj('vpBtn${i}').fill = '${T.text}'; obj('vpIcon${i}').fill = '${T.bg}';`, `obj('vpBtn${i}').fill = '${T.accent}'; obj('vpIcon${i}').fill = '${ON_ACCENT}';`))),
        text('vCap' + i, v.title, cx, cy + h / 2 + (wide ? 12 : 7) + capH / 2, head({ fontSize: wide ? 17 : 13.5, wrap: w })),
      ];
      group.forEach(o => { objs.push(o); starts.push(o.name.startsWith('vHit') ? null : { alpha: 0, y: o.y + (wide ? 36 : 22) + i * 10 }); });
    });
    objs.push(text('vHint', (wide ? 'CLICK' : 'TAP') + ' A VIDEO TO PLAY OR PAUSE', wide ? 1220 - 130 : W - PAD - 80, wide ? TOP_T + 6 : TOP_T, { fontSize: wide ? 9 : 7, weight: 700, letterSpacing: 2.5, fill: T.muted, align: 'right', wrap: wide ? 260 : 160 }));
    starts.push({ alpha: 0 });
    layers.push(sectionLayer('video', objs, starts));
  }

  // ---- play: one of five games ----
  const G = spec.game, GT = G.type || 'catch';
  const A = wide ? { L: 60, R: 1220, T: TOP_T + 52, B: 648 } : { L: 16, R: W - 16, T: 196, B: 664 };
  const AW = A.R - A.L, AH = A.B - A.T, ACX = (A.L + A.R) / 2, ACY = (A.T + A.B) / 2;
  const PY = A.B - 34;
  const GSET = {};
  {
    const eye = eyebrow('pEye', 'A LITTLE GAME · MADE IN FLASH2', TOP_E);
    const ttl = title('pTitle', D.titles === 'upper' ? G.title + '.' : D.titles === 'slash' ? '/ ' + G.title.toLowerCase() : G.title.charAt(0) + G.title.slice(1).toLowerCase(), TOP_T);
    const HINTS = {
      catch: [(wide ? 'MOUSE OR ← →' : 'TAP OR DRAG') + `   ·   ${G.good} +1   ·   ${G.bonus} +5   ·   ${G.bad} COSTS A LIFE`, (wide ? 'Move with the mouse or the ← → keys.' : 'Tap or drag where to go.') + ` Catch ${G.good} for 1 point and ${G.bonus} for 5 — dodge ${G.bad}.`],
      pop: [`TAP ${G.good} +1   ·   ${G.bonus} +5   ·   NOT ${G.bad}`, `They float up from the bottom — ${wide ? 'click' : 'tap'} ${G.good} and ${G.bonus} before they escape, but never ${G.bad}. 40 seconds!`],
      whack: [`WHACK ${G.good} +1   ·   ${G.bonus} +5   ·   NOT ${G.bad}`, `They pop out of the holes for a moment — ${wide ? 'click' : 'tap'} ${G.good} and ${G.bonus} fast, never ${G.bad}. 40 seconds!`],
      memory: ['FIND ALL 6 PAIRS IN AS FEW MOVES AS YOU CAN', `Flip two cards at a time. Remember where everything is and match all six pairs.`],
      flappy: [`${wide ? 'CLICK / SPACE' : 'TAP'} TO FLAP   ·   ${G.bonus} +5`, `${wide ? 'Click or press space' : 'Tap'} to keep ${G.catcher} in the air and fly through the gaps. Grab ${G.bonus} for 5.`],
    };
    const hint = wide ? text('pHint', HINTS[GT][0], 1220 - 270, TOP_T + 6, { fontSize: 9, weight: 700, letterSpacing: 3, fill: T.muted, align: 'right', wrap: 540 })
      : text('pHint', HINTS[GT][0], CX, A.B + 16, { fontSize: 7.5, weight: 700, letterSpacing: 1.2, fill: T.muted, wrap: CW });
    const arena = rect('arena', ACX, ACY, AW, AH, Object.assign({ fill: T.deep, stroke: T.line, strokeWidth: 1, radius: R(wide ? 16 : 12) }, GT === 'flappy' ? { onClick: 'vars.flap();' } : {}));
    const score = ltext('score', GT === 'memory' ? 'MOVES 0' : 'SCORE 0', A.L + (wide ? 20 : 12), A.T + 22, 160, { fontSize: wide ? 13 : 11.5, weight: 900, letterSpacing: 2 });
    const best = text('best', 'BEST —', A.R - (wide ? 20 : 12) - 80, A.T + 22, { fontSize: wide ? 13 : 11.5, weight: 900, letterSpacing: 2, fill: T.muted, align: 'right', wrap: 160 });
    const lives = (GT === 'memory' || GT === 'flappy' ? [] : [0, 1, 2]).map(i => text('life' + i, '♥', ACX - 22 + i * 22, A.T + 22, { fontSize: wide ? 18 : 15, fill: T.accent }));
    const timer = GT === 'pop' || GT === 'whack' ? [text('gtime', '0:40', ACX + (wide ? 90 : 64), A.T + 22, { fontSize: wide ? 13 : 11, weight: 900, letterSpacing: 2, fill: T.accent2 })] : [];
    const pop = text('pop', '', -200, -200, { fontSize: wide ? 15 : 13, weight: 900, letterSpacing: 1, alpha: 0 });
    const gobjs = [];
    if (GT === 'catch') {
      for (let i = 0; i < 8; i++) gobjs.push(text('fall' + i, G.good, CX, -80, { fontSize: wide ? 30 : 22, visible: false }));
      gobjs.push(rect('paddle', CX, PY, wide ? 120 : 84, wide ? 14 : 11, { radius: R(7), fill: T.accent2 }), text('rider', G.catcher, CX, PY - (wide ? 26 : 20), { fontSize: wide ? 34 : 26 }));
      Object.assign(GSET, { paddleHalf: wide ? 60 : 42, rideDy: wide ? 26 : 20 });
    } else if (GT === 'pop') {
      for (let i = 0; i < 10; i++) gobjs.push(text('pt' + i, G.good, -200, -200, { fontSize: wide ? 38 : 30, visible: false, onClick: `vars.hit(${i});` }));
    } else if (GT === 'whack') {
      const cols = wide ? 4 : 3, rows = wide ? 3 : 4, cw = AW / cols, ch = (AH - 50) / rows;
      GSET.holes = [];
      for (let i = 0; i < cols * rows; i++) {
        const cx = A.L + cw * (i % cols + 0.5), cy = A.T + 50 + ch * (Math.floor(i / cols) + 0.62);
        GSET.holes.push([cx, cy]);
        gobjs.push(ellipse('wh' + i, cx, cy + (wide ? 20 : 14), wide ? 120 : 80, wide ? 30 : 22, { fill: T.surface, stroke: T.line, strokeWidth: 1, onClick: `vars.hit(${i});` }),
          text('wt' + i, G.good, cx, cy - (wide ? 6 : 4), { fontSize: wide ? 46 : 34, visible: false, onClick: `vars.hit(${i});` }));
      }
    } else if (GT === 'memory') {
      const cols = wide ? 6 : 3, rows = wide ? 2 : 4, gap = wide ? 16 : 10, cw = (AW - 40 - (cols - 1) * gap) / cols, ch = Math.min(wide ? 170 : 96, (AH - 70 - (rows - 1) * gap) / rows);
      for (let i = 0; i < 12; i++) {
        const cx = A.L + 20 + cw / 2 + (i % cols) * (cw + gap), cy = A.T + 56 + ch / 2 + Math.floor(i / cols) * (ch + gap);
        gobjs.push(rect('mc' + i, cx, cy, cw, ch, { fill: T.accent2, stroke: null, strokeWidth: 2, radius: R(12), onClick: `vars.flip(${i});`, ...hov(`this.strokeWidth = 3; this.stroke = '${T.accent}';`, 'this.stroke = null;') }),
          text('mq' + i, '?', cx, cy, head({ fontSize: wide ? 40 : 28, fill: ON_ACCENT2, onClick: `vars.flip(${i});` })),
          text('mt' + i, '', cx, cy, { fontSize: wide ? 54 : 34, visible: false, onClick: `vars.flip(${i});` }));
      }
    } else if (GT === 'flappy') {
      const pw = wide ? 70 : 46;
      for (let i = 0; i < 3; i++) gobjs.push(rect('pT' + i, -200, A.T, pw, 100, { fill: T.accent2, radius: R(8) }), rect('pB' + i, -200, A.B, pw, 100, { fill: T.accent2, radius: R(8) }),
        text('pc' + i, G.bonus, -200, -200, { fontSize: wide ? 30 : 22, visible: false }));
      gobjs.push(text('fl', G.catcher, A.L + AW * 0.25, ACY, { fontSize: wide ? 42 : 32 }));
      Object.assign(GSET, { pw, gap: wide ? 200 : 170, flyX: A.L + AW * 0.25 });
    }
    const msg = text('gameMsg', G.title, ACX, ACY - 40, head({ fontSize: Math.min(wide ? 46 : 28, (wide ? 900 : 340) / (Math.max(4, G.title.length) * (CWH + 0.06))), letterSpacing: -0.5, wrap: wide ? 900 : 340 }));
    const msub = text('gameSub', HINTS[GT][1], ACX, ACY + 14, { fontSize: wide ? 14 : 12, fill: T.muted, wrap: wide ? 620 : 300, lineHeight: 1.5 });
    const overBg = rect('gameOver', ACX, ACY + 22, wide ? 700 : 340, wide ? 260 : 250, { fill: T.deep, alpha: 0.94, radius: R(16) });
    const [sb, sl] = btn('startBtn', 'START →', ACX, ACY + (wide ? 86 : 92), wide ? 190 : 180, wide ? 50 : 48, true, 'vars.startGame();');
    sl.name = 'startLabel'; if (wide) { sb.onRollOver = `this.fill = '${T.text}'; obj('startLabel').fill = '${T.bg}';`; sb.onRollOut = `this.fill = '${T.accent}'; obj('startLabel').fill = '${ON_ACCENT}';`; }
    const objs = [eye, ttl, hint, arena, score, best, ...lives, ...timer, ...gobjs, pop, overBg, msg, msub, sb, sl];
    layers.push(sectionLayer('play', objs, objs.map(o => o === ttl ? { x: o.x - 50, alpha: 0 } : o === arena ? { h: 0, alpha: 0 } : gobjs.includes(o) || o === pop ? null : { alpha: 0 })));
  }

  // ---- contact ----
  {
    const eye = eyebrow('cEye', 'GET IN TOUCH', TOP_E), ttl = title('cTitle', fmtTitle('Contact'), TOP_T);
    const SEND = `var n = obj('inName').text.trim(), e = obj('inEmail').text.trim(), m = obj('inMsg').text.trim();
if (!n || !e || !m) { obj('status').text = 'Please fill in all fields.'; return; }
if (vars.sending) return;
vars.sending = true; obj('status').text = 'Sending…';
post(${J(contactPath)}, { name: n, email: e, message: m }).then(function (r) {
  vars.sending = false;
  if (r.ok) { obj('status').text = 'Message sent — thank you! ✨'; obj('inName').text = ''; obj('inEmail').text = ''; obj('inMsg').text = ''; playSound('chime', { volume: 0.5 }); vars.burst(obj('sendBtn').x, obj('sendBtn').y, 22); }
  else obj('status').text = (r.data && r.data.error) || 'Something went wrong — please try again.';
});`;
    // business details (address, phone, hours…) first, then their links, then their our-stuff.ca page
    const LINKS = (ctx.info || []).map(r => ({ icon: r.icon, label: r.text, url: r.url || '' }))
      .concat(spec.links.filter(l => !(ctx.info || []).some(r => r.url && r.url.replace(/\/$/, '') === l.url.replace(/\/$/, ''))).map(l => ({ icon: '↗', label: l.label, url: l.url })))
      .concat([{ icon: '🍁', label: homeLink.label, url: homeLink.url, top: true }]).slice(-8);
    const go = l => (l.url ? `getURL(${J(l.url)}${l.top ? ", '_top'" : ''});` : undefined);
    let objs, starts;
    if (wide) {
      const fy = TOP_T - 160; // nudges everything down a little when the nav is centred
      const field = (name, y, o = {}) => Object.assign(text(name, '', 300, y + fy, { input: true, wrap: 480, rows: 1, fontSize: 15, fill: T.text, boxFill: T.deep, boxStroke: T.line, align: 'left' }), o);
      const sub = ltext('cSub', spec.contactLine, PAD, 222 + fy, 520, { fontSize: 15, fill: T.muted, lineHeight: 1.6 });
      const [sb, sl] = btn('sendBtn', 'SEND →', 140, 540 + fy, 160, 48, true, SEND);
      objs = [eye, ttl, sub, field('inName', 292, { placeholder: 'Your name', maxLength: 100 }), field('inEmail', 344, { placeholder: 'Your email', inputType: 'email', maxLength: 200 }),
        field('inMsg', 440, { placeholder: 'Your message', rows: 5, maxLength: 4000 }), sb, sl, ltext('status', '', 240, 540 + fy, 300, { fontSize: 12.5, fill: T.muted })];
      const IX = 958, IW = 524, IL = IX - IW / 2 + 30, STEP = LINKS.length > 5 ? 43 : 50, rowsH = LINKS.length * STEP, cardH = 130 + rowsH, cy = 186 + fy + cardH / 2;
      if (CARD.shadow) objs.push(rect('infoShadow', IX + 8, cy + 8, IW, cardH, { fill: CARD.shadow, radius: R(18) }));
      objs.push(rect('infoCard', IX, cy, IW, cardH, { fill: T.surface, stroke: CARD.shadow ? T.text : T.line, strokeWidth: CARD.shadow ? 2 : 1, radius: R(18) }),
        ltext('infoTag', TXT.find, IL, 222 + fy, IW - 60, { fontSize: 9.5, weight: 700, letterSpacing: 3, fill: T.accent2 }),
        ltext('infoName', spec.name, IL, 260 + fy, IW - 60, head({ fontSize: 22, letterSpacing: -0.3 })),
        ltext('infoSub', spec.tagline, IL, 288 + fy, IW - 60, { fontSize: 13, fill: T.muted }));
      LINKS.forEach((l, i) => {
        const y = 340 + fy + i * STEP, last = !!l.top, base = last ? T.accent : T.text;
        objs.push(rect('lnkRule' + i, IX, y - STEP / 2, IW - 60, 1, { fill: T.line }),
          text('lnkIcon' + i, l.icon, IL + 10, y, { fontSize: 15, fill: base }),
          ltext('lnk' + i, l.label + (l.url && !/^(tel|mailto):/.test(l.url) ? ' ↗' : ''), IL + 30, y, IW - 90, Object.assign({ fontSize: l.label.length > 44 ? 12.5 : 15, weight: 700, fill: base, lineHeight: 1.35 },
            l.url ? { onClick: go(l), onRollOver: `this.fill = '${last ? T.text : T.accent}';`, onRollOut: `this.fill = '${base}';` } : {})));
      });
      starts = objs.map((o, i) => o === ttl ? { alpha: 0, x: o.x - 50 } : o.name === 'status' ? null : i >= 9 ? { alpha: 0, x: o.x + 40 } : { alpha: 0, y: o.y + 24 });
    } else {
      const field = (name, y, o = {}) => Object.assign(text(name, '', CX, y, { input: true, wrap: CW, rows: 1, fontSize: 17, fill: T.text, boxFill: T.deep, boxStroke: T.line, align: 'left' }), o);
      const sub = ltext('cSub', spec.contactLine, PAD, 200, CW, { fontSize: 12.5, fill: T.muted, lineHeight: 1.55 });
      // with business details to list, the message box is a row shorter to make room
      const compact = !!(ctx.info && ctx.info.length), d = compact ? 24 : 0;
      const [sb, sl] = btn('sendBtn', 'SEND →', CX, 496 - d, CW, 46, true, SEND);
      objs = [eye, ttl, sub, field('inName', 262, { placeholder: 'Your name', maxLength: 100 }), field('inEmail', 312, { placeholder: 'Your email', inputType: 'email', maxLength: 200 }),
        field('inMsg', 402 - d / 2, { placeholder: 'Your message', rows: compact ? 3 : 4, maxLength: 4000 }), sb, sl, text('status', '', CX, 536 - d, { fontSize: 12, fill: T.muted, wrap: CW }),
        rect('lnkRule', CX, 558 - d, CW, 1, { fill: T.line })];
      // details get a full-width row each; links (and email / website) share rows two by two.
      // On a page or business the our-stuff.ca link is the page they're already on, so it's left out here.
      let y = 580 - d; const pend = [];
      const flush = () => { pend.splice(0).forEach((l, i, arr) => objs.push(ltext('lnk' + objs.length, (l.top ? '🍁' : l.icon) + ' ' + l.label, PAD + i * (CW / 2), y, arr.length > 1 ? CW / 2 - 8 : CW,
        { fontSize: 11, weight: 800, fill: l.top ? T.accent : T.text, lineHeight: 2.6, onClick: go(l) }))); y += 28; };
      LINKS.filter(l => !(l.top && compact)).forEach(l => {
        if (y > 676) return;
        if (l.icon === '↗' || l.top || l.icon === '✉' || l.icon === '🌐') { pend.push(l); if (pend.length === 2) flush(); return; }
        objs.push(ltext('lnk' + objs.length, l.icon + '  ' + l.label, PAD, y, CW, Object.assign({ fontSize: l.label.length > 50 ? 9.5 : 11, weight: 700, fill: T.text, lineHeight: 1.4 }, l.url ? { onClick: go(l) } : {})));
        y += l.label.length > 50 ? 30 : 24;
      });
      if (pend.length && y <= 676) flush();
      starts = objs.map(o => o === ttl ? { alpha: 0, x: o.x - 40 } : o.name === 'status' ? null : { alpha: 0, y: o.y + 20 });
    }
    layers.push(sectionLayer('contact', objs, starts));
  }

  // ---- frame scripts ----
  const C = { W, H, k, wide, nBg, bg: BGT, nParts, accent: T.accent, accent2: T.accent2, text: T.text, muted: T.muted, line: T.line, onAccent: ON_ACCENT, onAccent2: ON_ACCENT2, surface2: T.surface,
    nav: NAV, pills: D.nav === 'pills', secs: SECS.map(s => [s.key, s.nav]), items: secCfg, media: mediaCfg, vids: VIDS.length, cardStroke: CARD.stroke, cardSw: CARD.sw, cardSel: CARD.sel,
    A, PY, G: Object.assign({ type: GT, good: G.good, bonus: G.bonus, bad: G.bad, catcher: G.catcher, set: G.set, title: G.title }, GSET),
    intro: { x: CX, y: IY, type: D.intro === 'type', name: introName }, trail: D.trail !== 'none', decor: D.decor,
    logo: spec.pictureIsLogo && hero && hero.asset === 'portrait' ? spec.picture : '', dark: T.dark, surface: T.surface, bgc: T.bg, best: 'f2p-best-' + GT + '-' + (ctx.key || ctx.username) };

  // the game scripts — only the chosen one goes into the movie
  const GAME_JS = {
    catch: `
vars.resetGame = function () { vars.game = { running: false }; for (var i = 0; i < 8; i++) obj('fall' + i).visible = false; vars.hud(); overlay(true, G.title, null); };
vars.startGame = function () {
  var g = vars.game = { running: true, score: 0, lives: 3, spawn: 14, items: [], target: C.W / 2, flash: 0, lastMX: mouseX };
  for (var i = 0; i < 8; i++) { g.items.push({ on: false }); obj('fall' + i).visible = false; }
  obj('paddle').x = C.W / 2; vars.hud(); overlay(false); playSound('blip', { volume: 0.3 });
};
vars.tick = function () {
  var g = vars.game; if (!g || !g.running) return;
  var pd = obj('paddle');
  if (mouseX !== g.lastMX && mouseX > A.L && mouseX < A.R) g.target = mouseX;
  g.lastMX = mouseX;
  if (isKeyDown('ArrowLeft') || isKeyDown('a')) g.target = pd.x - 18 * C.k;
  if (isKeyDown('ArrowRight') || isKeyDown('d')) g.target = pd.x + 18 * C.k;
  g.target = Math.max(A.L + G.paddleHalf, Math.min(A.R - G.paddleHalf, g.target));
  pd.x += (g.target - pd.x) * 0.4;
  var rd = obj('rider'); rd.x = pd.x; rd.y = C.PY - G.rideDy;
  if (--g.spawn <= 0) {
    for (var i = 0; i < 8; i++) if (!g.items[i].on) {
      var kind = vars.kind(g.score);
      g.items[i] = { on: true, kind: kind, vy: Math.min(10, random(3, 4.4) + g.score / 30) * (C.wide ? 1 : 0.9), vx: random(-1, 1) * C.k, spin: random(-3, 3) };
      var o = obj('fall' + i); o.x = random(A.L + 30, A.R - 30); o.y = A.T + 46; o.visible = true; o.alpha = 1; o.rotation = 0; o.text = G[kind];
      break;
    }
    g.spawn = Math.max(9, 30 - Math.floor(g.score / 5));
  }
  for (var j = 0; j < 8; j++) {
    var it = g.items[j]; if (!it.on) continue;
    var f = obj('fall' + j); f.y += it.vy; f.x += it.vx; f.rotation += it.spin;
    if (f.x < A.L + 16 || f.x > A.R - 16) it.vx = -it.vx;
    if (f.y > C.PY - 30 * C.k && f.y < C.PY + 16 * C.k && hitTest('paddle', 'fall' + j)) { it.on = false; f.visible = false; vars.scoreHit(it.kind, f.x, f.y); }
    else if (f.y > A.B - 10) { it.on = false; f.visible = false; }
  }
  vars.after();
};`,
    pop: `
vars.resetGame = function () { vars.game = { running: false }; for (var i = 0; i < 10; i++) obj('pt' + i).visible = false; obj('gtime').text = '0:40'; vars.hud(); overlay(true, G.title, null); };
vars.startGame = function () {
  var g = vars.game = { running: true, score: 0, lives: 3, spawn: 10, items: [], time: 40 * 30, flash: 0 };
  for (var i = 0; i < 10; i++) { g.items.push({ on: false }); obj('pt' + i).visible = false; }
  vars.hud(); overlay(false); playSound('blip', { volume: 0.3 });
};
vars.hit = function (i) {
  var g = vars.game; if (!g || !g.running || !g.items[i] || !g.items[i].on) return;
  var it = g.items[i], o = obj('pt' + i); it.on = false; o.visible = false; vars.scoreHit(it.kind, o.x, o.y);
};
vars.tick = function () {
  var g = vars.game; if (!g || !g.running) return;
  if (--g.spawn <= 0) {
    for (var i = 0; i < 10; i++) if (!g.items[i].on) {
      var kind = vars.kind(g.score);
      g.items[i] = { on: true, kind: kind, vy: -(random(1.4, 2.6) + g.score / 40) * C.k * 1.4, ph: random(0, 6.28), x0: random(A.L + 40, A.R - 40) };
      var o = obj('pt' + i); o.x = g.items[i].x0; o.y = A.B - 20; o.visible = true; o.alpha = 1; o.text = G[kind]; o.rotation = random(-15, 15);
      break;
    }
    g.spawn = Math.max(8, 26 - Math.floor(g.score / 4));
  }
  for (var j = 0; j < 10; j++) {
    var it = g.items[j]; if (!it.on) continue;
    var o = obj('pt' + j); o.y += it.vy; o.x = it.x0 + Math.sin(vars.t * 0.05 + it.ph) * 24 * C.k;
    if (o.y < A.T + 50) { it.on = false; o.visible = false; }
  }
  if (--g.time <= 0) { vars.endGame(); return; }
  obj('gtime').text = '0:' + String(Math.ceil(g.time / 30)).padStart(2, '0');
  vars.after();
};`,
    whack: `
vars.resetGame = function () { vars.game = { running: false }; for (var i = 0; i < G.holes.length; i++) obj('wt' + i).visible = false; obj('gtime').text = '0:40'; vars.hud(); overlay(true, G.title, null); };
vars.startGame = function () {
  var g = vars.game = { running: true, score: 0, lives: 3, time: 40 * 30, flash: 0, items: [] };
  for (var i = 0; i < G.holes.length; i++) { g.items.push({ on: false }); obj('wt' + i).visible = false; }
  vars.hud(); overlay(false); playSound('blip', { volume: 0.3 });
};
vars.hit = function (i) {
  var g = vars.game; if (!g || !g.running || !g.items[i].on) return;
  var it = g.items[i], o = obj('wt' + i); it.on = false; o.visible = false; vars.scoreHit(it.kind, o.x, o.y);
};
vars.tick = function () {
  var g = vars.game; if (!g || !g.running) return;
  var up = 0; for (var i = 0; i < g.items.length; i++) if (g.items[i].on) up++;
  if (up < 2 + Math.floor(g.score / 12) && random(0, 1) < (up ? 0.07 : 0.3)) { // an empty board fills quickly
    var free = []; for (var f = 0; f < g.items.length; f++) if (!g.items[f].on) free.push(f);
    if (free.length) { var h = free[Math.floor(random(0, free.length))], kind = vars.kind(g.score);
      g.items[h] = { on: true, kind: kind, life: Math.max(24, 62 - g.score) };
      var o = obj('wt' + h); o.text = G[kind]; o.visible = true; o.alpha = 1; o.y = G.holes[h][1] + 30 * C.k; }
  }
  for (var j = 0; j < g.items.length; j++) {
    var it = g.items[j]; if (!it.on) continue;
    var o = obj('wt' + j), ty = G.holes[j][1] - 6 * C.k; o.y += (ty - o.y) * 0.35;
    if (--it.life <= 0) { it.on = false; o.visible = false; }
  }
  if (--g.time <= 0) { vars.endGame(); return; }
  obj('gtime').text = '0:' + String(Math.ceil(g.time / 30)).padStart(2, '0');
  vars.after();
};`,
    memory: `
vars.resetGame = function () {
  vars.game = { running: false };
  for (var i = 0; i < 12; i++) { obj('mc' + i).fill = C.accent2; obj('mq' + i).visible = true; obj('mt' + i).visible = false; }
  obj('score').text = 'MOVES 0'; obj('best').text = vars.best ? 'BEST ' + vars.best + ' MOVES' : 'BEST —'; overlay(true, G.title, null);
};
vars.startGame = function () {
  var deck = G.set.slice(0, 6).concat(G.set.slice(0, 6));
  for (var i = deck.length - 1; i > 0; i--) { var j = Math.floor(random(0, i + 1)), t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
  vars.game = { running: true, deck: deck, open: [], done: [], moves: 0, wait: 0, matched: 0 };
  for (var c = 0; c < 12; c++) { obj('mc' + c).fill = C.accent2; obj('mq' + c).visible = true; obj('mt' + c).visible = false; obj('mt' + c).text = deck[c]; }
  obj('score').text = 'MOVES 0'; overlay(false); playSound('blip', { volume: 0.3 });
};
vars.flip = function (i) {
  var g = vars.game; if (!g || !g.running || g.wait > 0 || g.done[i] || g.open.indexOf(i) !== -1 || g.open.length >= 2) return;
  g.open.push(i); obj('mc' + i).fill = C.surface2; obj('mq' + i).visible = false; obj('mt' + i).visible = true; playSound('blip', { volume: 0.25 });
  if (g.open.length === 2) {
    g.moves++; obj('score').text = 'MOVES ' + g.moves;
    var a = g.open[0], b = g.open[1];
    if (g.deck[a] === g.deck[b]) { g.done[a] = g.done[b] = true; g.open = []; g.matched++; playSound('bonus', { volume: 0.4 }); vars.burst(obj('mc' + b).x, obj('mc' + b).y, 10);
      if (g.matched === 6) { g.score = g.moves; setTimeout(function () { vars.endGame(); }, 600); } }
    else g.wait = 34;
  }
};
vars.tick = function () {
  var g = vars.game; if (!g || !g.running) return;
  if (g.wait > 0 && --g.wait === 0) { g.open.forEach(function (c) { obj('mc' + c).fill = C.accent2; obj('mq' + c).visible = true; obj('mt' + c).visible = false; }); g.open = []; }
};`,
    flappy: `
vars.resetGame = function () {
  vars.game = { running: false };
  for (var i = 0; i < 3; i++) { obj('pT' + i).x = -200; obj('pB' + i).x = -200; obj('pc' + i).visible = false; }
  var fl = obj('fl'); fl.y = (A.T + A.B) / 2; fl.rotation = 0; vars.hud(); overlay(true, G.title, null);
};
vars.flap = function () { var g = vars.game; if (g && g.running) { g.vy = -6.6 * C.k * (C.wide ? 1 : 1.25); playSound('flap', { volume: 0.25 }); } };
vars.startGame = function () {
  var g = vars.game = { running: true, score: 0, lives: 1, vy: 0, y: (A.T + A.B) / 2, pipes: [], speed: 3.2 * C.k * (C.wide ? 1 : 1.25), wasDown: false };
  var span = (A.R - A.L + G.pw) / 3;
  for (var i = 0; i < 3; i++) g.pipes.push({ x: A.R + 60 + i * span, gapY: random(A.T + 70 + G.gap / 2, A.B - 30 - G.gap / 2), passed: false, coin: random(0, 1) < 0.4 });
  vars.hud(); overlay(false); vars.flap();
};
vars.tick = function () {
  var g = vars.game; if (!g || !g.running) return;
  var down = isKeyDown(' ') || isKeyDown('ArrowUp'); if (down && !g.wasDown) vars.flap(); g.wasDown = down;
  g.vy += 0.38 * C.k * (C.wide ? 1 : 1.25); g.y += g.vy;
  var fl = obj('fl'); fl.y = g.y; fl.x = G.flyX; fl.rotation = Math.max(-25, Math.min(60, g.vy * 5));
  var span = (A.R - A.L + G.pw) / 3;
  for (var i = 0; i < 3; i++) {
    var p = g.pipes[i]; p.x -= g.speed;
    if (p.x < A.L - G.pw) { p.x += span * 3; p.gapY = random(A.T + 70 + G.gap / 2, A.B - 30 - G.gap / 2); p.passed = false; p.coin = random(0, 1) < 0.4; }
    var top = obj('pT' + i), bot = obj('pB' + i), topH = p.gapY - G.gap / 2 - A.T, botH = A.B - (p.gapY + G.gap / 2);
    top.x = p.x; top.h = Math.max(1, topH); top.y = A.T + topH / 2; bot.x = p.x; bot.h = Math.max(1, botH); bot.y = A.B - botH / 2;
    var vis = p.x > A.L + G.pw / 2 && p.x < A.R - G.pw / 2; top.visible = vis; bot.visible = vis;
    var cn = obj('pc' + i); cn.visible = p.coin && vis; cn.x = p.x; cn.y = p.gapY;
    if (p.coin && vis && hitTest('fl', 'pc' + i)) { p.coin = false; cn.visible = false; vars.scoreHit('bonus', p.x, p.gapY); }
    if (!p.passed && p.x < G.flyX) { p.passed = true; g.score++; playSound('blip', { volume: 0.3 }); }
    if (vis && (hitTest('fl', 'pT' + i) || hitTest('fl', 'pB' + i))) { vars.crash(); return; }
  }
  if (g.y < A.T + 16) { g.y = A.T + 16; g.vy = Math.max(0, g.vy); } // the ceiling stops you; the floor doesn't
  if (g.y > A.B - 14) { vars.crash(); return; }
  g.speed = Math.min(7 * C.k, 3.2 * C.k * (C.wide ? 1 : 1.25) + g.score * 0.06);
  obj('score').text = 'SCORE ' + g.score;
};
vars.crash = function () { var g = vars.game; playSound('ouch', { volume: 0.6 }); vars.burst(G.flyX, g.y, 14); g.lives = 0; vars.endGame(); };`,
  };

  const FRAME1 = `// Runs once: background, sparkles, navigation, cards, photos, music and the game
var C = ${J(C)};
vars.C = C; vars.section = 'intro'; vars.t = 0;
vars.bgp = [];
for (var i = 0; i < C.nBg; i++) { var o = obj('bg' + i);
  var v = C.bg === 'snow' ? [random(-0.3, 0.3), random(0.4, 1.2)] : C.bg === 'bubbles' || C.bg === 'emoji' ? [random(-0.1, 0.1), -random(0.3, 0.9)] : C.bg === 'confetti' ? [random(-0.4, 0.4), random(0.6, 1.5)]
    : C.bg === 'rain' ? [1.2, random(5, 9)] : C.bg === 'grid' || C.bg === 'rings' ? [0, 0] : [random(-0.2, 0.2), random(-0.15, 0.15)];
  vars.bgp.push({ x: o.x, y: o.y, w: o.w, vx: v[0] * C.k, vy: v[1] * C.k, z: random(0.3, 1), a: o.alpha, ph: random(0, 6.28), sp: random(0.02, 0.07), rot: random(-4, 4) }); }
vars.parts = []; for (var j = 0; j < C.nParts; j++) vars.parts.push({ on: false });
vars.spark = function (x, y, vx, vy, life, color, size) {
  for (var i = 0; i < C.nParts; i++) if (!vars.parts[i].on) {
    vars.parts[i] = { on: true, x: x, y: y, vx: vx, vy: vy, life: life, max: life };
    var o = obj('sp' + i); o.x = x; o.y = y; o.fill = color; o.w = o.h = size; o.alpha = 1; o.visible = true; return;
  }
};
vars.burst = function (x, y, n) {
  for (var i = 0; i < n; i++) { var a = random(0, 6.283), s = random(1.5, 5.5) * C.k;
    vars.spark(x, y, Math.cos(a) * s, Math.sin(a) * s - 1.2 * C.k, random(24, 44), random(0, 1) < 0.55 ? C.accent : C.accent2, random(3, 7) * C.k); }
};
vars.navTarget = { x: -200, w: 0 };
// A logo's colours aren't known in advance: measure how light it is, then put it on a tile it stands out on
vars.logoTile = null;
if (C.logo) { var lg = new Image(); lg.onload = function () {
  try { var cv = document.createElement('canvas'); cv.width = cv.height = 48; var cx = cv.getContext('2d'); cx.drawImage(lg, 0, 0, 48, 48);
    var px = cx.getImageData(0, 0, 48, 48).data, sum = 0, n = 0;
    for (var i = 0; i < px.length; i += 4) if (px[i + 3] > 128) { sum += (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255; n++; }
    var light = n ? sum / n : 0.5, solid = n > 48 * 48 * 0.9; // a solid (non see-through) logo needs no tile
    vars.logoTile = solid ? C.bgc : light > 0.65 && !C.dark ? '#1f1f24' : light < 0.35 && C.dark ? '#f4f1ea' : C.surface;
  } catch (e) {} }; lg.src = C.logo; }
vars.setNavColors = function () {
  var s = vars.section;
  for (var key in C.nav) {
    var o = obj('nav_' + key), on = key === s; if (!o.exists()) continue;
    o.fill = C.pills && on ? C.onAccent : on ? C.text : key === 'play' ? C.accent : C.muted;
    var p = obj('navp_' + key); if (p.exists()) { p.fill = on ? C.accent : null; p.stroke = on ? C.accent : C.line; }
  }
};
vars.setSection = function (s) {
  vars.section = s; vars.setNavColors();
  var X = C.nav[s]; if (X && !C.pills) vars.navTarget = { x: X[0], w: X[1] };
  var here = obj('navHere'); if (here.exists()) { var lbl = ''; C.secs.forEach(function (p) { if (p[0] === s) lbl = p[1]; }); here.text = lbl ? '— ' + lbl : ''; }
  if (vars.playing != null && s !== 'media') vars.track(vars.playing);
  if (s !== 'video') vars.vidWant = {}; // coming back, videos wait to be tapped again
};
// videos: Flash2 starts a "free" video when it appears; these wait for a tap instead (see the frame loop)
vars.vidWant = {};
vars.vid = function (i) {
  var v = video('vid' + i); if (!v) return;
  if (v.paused) {
    for (var k = 0; k < C.vids; k++) if (k !== i) { vars.vidWant[k] = false; var o = video('vid' + k); if (o) o.pause(); }
    if (vars.playing != null) vars.track(vars.playing); // music off while a video plays
    vars.vidWant[i] = true; if (v.ended) v.currentTime = 0;
    var p = v.play(); if (p && p.catch) p.catch(function () {});
  } else { vars.vidWant[i] = false; v.pause(); }
};
// phone menu
vars.menu = function (on) {
  obj('mnBg').visible = on; obj('mnClose').visible = on;
  C.secs.forEach(function (p) { var o = obj('mn_' + p[0]); o.visible = on; o.fill = p[0] === vars.section ? C.accent2 : p[0] === 'play' ? C.accent : C.text; });
  ['menuBtn', 'menuLabel'].forEach(function (n) { obj(n).visible = !on; });
};
// cards
vars.pickItem = function (si, i, quiet) {
  var items = C.items[si]; if (!items || !items[i]) return;
  for (var k = 0; k < items.length; k++) { var c = obj('s' + si + '_card' + k); if (c.exists()) { c.stroke = k === i ? C.cardSel : C.cardStroke; c.strokeWidth = k === i ? 2 : C.cardSw; } }
  vars['sel' + si] = i;
  var it = items[i], P = 's' + si + '_';
  if (obj(P + 'dTitle').exists()) { obj(P + 'dIcon').text = it.icon; obj(P + 'dTitle').text = it.title; obj(P + 'dText').text = it.text; obj(P + 'dLink').visible = !!it.url; }
  if (!quiet) playSound('blip', { volume: 0.25 });
};
vars.openItem = function (si) { var it = C.items[si] && C.items[si][vars['sel' + si]]; if (it && it.url) getURL(it.url); };
// photos
vars.lightbox = function (i) {
  var on = i >= 0;
  obj('lbBg').visible = on; obj('lbCap').visible = on && !!C.media.photos[i]; obj('lbClose').visible = on;
  for (var p = 0; p < C.media.photos.length; p++) obj('lb' + p).visible = p === i;
  if (on) { obj('lbCap').text = C.media.photos[i] || ''; playSound('blip', { volume: 0.25 }); }
};
// music
vars.playing = null;
vars.track = function (i) {
  var was = vars.playing; stopAllSounds(); vars.playing = null;
  for (var t = 0; t < C.media.tracks.length; t++) { obj('trkIcon' + t).text = '▶'; obj('trk' + t).stroke = C.line; }
  if (was === i) return;
  vars.playing = i; playSound('track' + i, { volume: 0.9 });
  obj('trkIcon' + i).text = '■'; obj('trk' + i).stroke = C.accent;
};
// ---- the game: ${GT} ----
var A = C.A, G = C.G;
vars.best = 0; try { vars.best = +localStorage.getItem(C.best) || 0; } catch (e) {}
function overlay(on, title, sub) {
  ['gameOver', 'gameMsg', 'gameSub', 'startBtn', 'startLabel'].forEach(function (n) { obj(n).visible = on; });
  if (title) obj('gameMsg').text = title; if (sub) obj('gameSub').text = sub;
  if (on && !sub && !vars.game.ended) obj('startLabel').text = 'START →';
}
vars.hud = function () {
  var g = vars.game || {};
  if (G.type !== 'memory') { obj('score').text = 'SCORE ' + (g.score || 0); obj('best').text = 'BEST ' + vars.best; }
  for (var k = 0; k < 3; k++) { var l = obj('life' + k); if (l.exists()) l.alpha = k < (g.running ? g.lives : 3) ? 1 : 0.15; }
};
// what comes next: bad gets likelier as the score climbs
vars.kind = function (score) { var r = random(0, 1), bad = r < Math.min(0.38, 0.2 + score / 300); return bad ? 'bad' : r > 0.9 ? 'bonus' : 'good'; };
vars.scoreHit = function (kind, x, y) {
  var g = vars.game, pop = obj('pop'); pop.x = x; pop.y = y - 26 * C.k; pop.alpha = 1;
  if (kind === 'bad') { g.lives--; g.flash = 12; pop.text = 'OUCH!'; pop.fill = C.accent; playSound('ouch', { volume: 0.6 }); }
  else { var pts = kind === 'bonus' ? 5 : 1; g.score += pts; pop.text = '+' + pts; pop.fill = kind === 'bonus' ? C.accent : C.text; playSound(kind === 'bonus' ? 'bonus' : 'blip', { volume: 0.45 });
    if (kind === 'bonus') vars.burst(x, y, 10); }
  vars.hud();
};
vars.after = function () {
  var g = vars.game, pp = obj('pop'); if (pp.alpha > 0) { pp.alpha = Math.max(0, pp.alpha - 0.035); pp.y -= 1; }
  if (g.flash > 0) { g.flash--; obj('arena').stroke = g.flash % 4 < 2 ? C.accent : C.line; } else obj('arena').stroke = C.line;
  if (g.lives <= 0) vars.endGame();
};
vars.endGame = function () {
  var g = vars.game; if (!g.running) return; g.running = false; g.ended = true;
  var memory = G.type === 'memory', newBest = memory ? (!vars.best || g.score < vars.best) : g.score > vars.best;
  if (newBest && (memory || g.score)) { vars.best = g.score; try { localStorage.setItem(C.best, String(g.score)); } catch (e) {} }
  if (memory) obj('best').text = 'BEST ' + vars.best + ' MOVES'; else obj('best').text = 'BEST ' + vars.best;
  obj('startLabel').text = 'PLAY AGAIN →';
  overlay(true, memory ? (newBest ? 'NEW BEST!' : 'ALL PAIRS FOUND!') : newBest && g.score ? 'NEW BEST: ' + g.score : 'GAME OVER',
    memory ? 'You matched all six pairs in ' + g.score + ' moves.' : 'You scored ' + g.score + '. Thanks for playing!');
  playSound('chime', { volume: 0.4 });
};
${GAME_JS[GT]}
onEnterFrame(function () {
  var t = ++vars.t, mx = mouseX, my = mouseY, inside = mx > -1000 && (mx !== 0 || my !== 0);
  if (vars.section === 'play' && vars.tick) vars.tick();
  if (vars.section === 'video') for (var vi = 0; vi < C.vids; vi++) {
    var ve = video('vid' + vi); if (!ve) continue;
    if (!vars.vidWant[vi] && !ve.paused) ve.pause();
    var showBtn = ve.paused; obj('vpBtn' + vi).visible = showBtn; obj('vpIcon' + vi).visible = showBtn;
  }
  // the intro name typing itself out
  if (C.intro.type && vars.section === 'intro') { var nn = Math.min(C.intro.name.length, Math.floor(t / 1.4)); obj('iName').text = C.intro.name.slice(0, nn) + (nn < C.intro.name.length || t % 16 < 8 ? '▌' : ''); }
  var px = inside ? (mx - C.W / 2) / (C.W / 2) : 0, py = inside ? (my - C.H / 2) / (C.H / 2) : 0;
  for (var i = 0; i < vars.bgp.length; i++) {
    var d = vars.bgp[i], o = obj('bg' + i);
    if (C.bg === 'grid') { o.x = d.x - px * 14 * C.k; o.y = d.y - py * 10 * C.k; continue; }
    if (C.bg === 'rings') { var sc = 1 + Math.sin(t * d.sp * 0.5 + d.ph) * 0.12; o.w = o.h = d.w * sc; o.x = d.x - px * 22 * C.k * d.z; o.y = d.y - py * 16 * C.k * d.z; continue; }
    d.x += d.vx + (C.bg === 'bubbles' || C.bg === 'snow' || C.bg === 'emoji' ? Math.sin(t * 0.02 + d.ph) * 0.3 * C.k : 0); d.y += d.vy;
    if (C.bg === 'fireflies') { d.vx += random(-0.04, 0.04) * C.k; d.vy += random(-0.04, 0.04) * C.k; d.vx *= 0.98; d.vy *= 0.98; }
    if (inside && C.bg !== 'rain') { var dx = d.x - mx, dy = d.y - my, dist = Math.sqrt(dx * dx + dy * dy); if (dist < 120 * C.k && dist > 0) { d.x += dx / dist * 1.8 * d.z; d.y += dy / dist * 1.8 * d.z; } }
    if (d.x < -30) d.x = C.W + 30; if (d.x > C.W + 30) d.x = -30; if (d.y < -30) d.y = C.H + 30; if (d.y > C.H + 30) d.y = -30;
    o.x = d.x - px * 18 * C.k * d.z; o.y = d.y - py * 12 * C.k * d.z;
    if (C.bg === 'stars' || C.bg === 'fireflies') o.alpha = d.a * (0.4 + 0.6 * Math.abs(Math.sin(t * d.sp + d.ph)));
    if (C.bg === 'confetti' || C.bg === 'emoji') o.rotation += d.rot * (C.bg === 'emoji' ? 0.1 : 1);
  }
  if (C.decor === 'blobs') for (var b = 0; b < 3; b++) { var bl = obj('blob' + b); if (bl.exists()) { bl.x += Math.sin(t * 0.004 + b * 2) * 0.35; bl.y += Math.cos(t * 0.005 + b) * 0.3; } }
  if (C.trail && inside && vars.section !== 'play' && vars.section !== 'intro') {
    var lx = vars.lastX == null ? mx : vars.lastX, ly = vars.lastY == null ? my : vars.lastY;
    if (Math.abs(mx - lx) + Math.abs(my - ly) > 6 * C.k && t % 2 === 0)
      vars.spark(mx, my, random(-0.6, 0.6) * C.k, random(-0.2, 0.9) * C.k, 26, random(0, 1) < 0.6 ? C.accent : C.accent2, random(2, 4.5) * C.k);
  }
  vars.lastX = mx; vars.lastY = my;
  for (var p = 0; p < vars.parts.length; p++) {
    var q = vars.parts[p]; if (!q.on) continue;
    var so = obj('sp' + p); q.x += q.vx; q.y += q.vy; q.vy += 0.07 * C.k; q.vx *= 0.97; q.life--;
    so.x = q.x; so.y = q.y; so.alpha = Math.max(0, q.life / q.max);
    if (q.life <= 0) { q.on = false; so.visible = false; }
  }
  var gx = inside ? mx : -900, gy = inside ? my : -900;
  for (var g = 0; g < 5; g++) { var gl = obj('glow' + g), e = 0.1 + g * 0.03; gl.x += (gx - gl.x) * e; gl.y += (gy - gl.y) * e; }
  var nl = obj('navLine'); if (nl.exists()) { nl.x += (vars.navTarget.x - nl.x) * 0.22; nl.w += (vars.navTarget.w - nl.w) * 0.22; }
  if (vars.logoTile) { var t1 = obj('iPortTile'), t2 = obj('hPortTile'); if (t1.exists()) t1.fill = vars.logoTile; if (t2.exists()) t2.fill = vars.logoTile; }
});`;

  const actions = { 0: FRAME1, 10: 'vars.burst(vars.C.intro.x, vars.C.intro.y, 24);', 44: "gotoAndPlay('home');" };
  const labels = { 0: 'intro' };
  SECS.forEach(s => {
    labels[s.start] = s.key;
    let extra = '';
    if (/^s\d$/.test(s.key)) extra = ` vars.pickItem(${s.key.slice(1)}, ${D.cardLayout === 'grid' ? 0 : -1}, true);`;
    if (s.key === 'media') extra = ' vars.lightbox(-1);';
    if (s.key === 'play') extra = ' vars.game = vars.game || {}; vars.game.ended = false; vars.resetGame();';
    if (s.key === 'contact') extra = " obj('status').text = '';";
    actions[s.start] = `vars.setSection('${s.key}');` + extra;
    actions[s.start + 17] = 'stop();';
  });
  const order = ['contact', 'play', 'video', 'media', 's1', 's0', 'about', 'home'];
  layers.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  return {
    name: ctx.title + (wide ? '' : ' (phone)'), width: W, height: H, fps: 30, bg: T.bg, loop: false,
    // the Google Fonts the player loads for this movie
    webfonts: [{ family: T.headFont || 'Fredoka', weights: [HW] }, { family: T.bodyFont || 'Nunito', weights: [400, 700, 800, 900] }],
    design: { vibe: D.vibe, heroWide: D.heroWide, heroPhone: D.heroPhone, intro: D.intro, nav: D.nav, trans: D.trans, shape: D.shape, cards: D.cards, cardLayout: D.cardLayout, titles: D.titles, decor: D.decor, background: BGT, game: GT, headFont: T.headFont, bodyFont: T.bodyFont },
    labels, actions, symbols: {}, assets,
    layers: [menu, nav, footer, layer('Sparkles', { 0: key(parts) }), intro, ...layers, layer('Glow', { 0: key(glows) }), layer('Background', { 0: key([...decor, ...bgObjs]) })],
  };
}

// The Magic Cat Engine page that shows the movies full-screen (wide, or the phone one under 760px)
function hostProject(wideId, phoneId, spec, base) {
  const frame = (mid, idName, cls, t) => ({ id: idName, tag: 'iframe', name: t, text: '', css: {}, children: [], parentId: null,
    attrs: { src: base + '/flash/play/' + mid, title: spec.name + ' — ' + t, class: 'f2-stage ' + cls, allow: 'autoplay; fullscreen', 'data-flash2': 'events pipes vars' },
    wires: [], varWires: [], pipeBindings: [], viewBinding: null, emitOnInput: '', emitOnClick: '', code: '', domEvents: [], validation: [] });
  return {
    rootId: 'ai_f2_wide', rootOrder: ['ai_f2_wide', 'ai_f2_phone'],
    machines: { ai_f2_wide: frame(wideId, 'ai_f2_wide', 'f2-wide', 'Flash2 profile'), ai_f2_phone: frame(phoneId, 'ai_f2_phone', 'f2-phone', 'Flash2 profile (phone)') },
    css: `/* flash2-profile */.f2-stage{position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;border:0;display:block;background:${spec.theme.bg}}.f2-phone{display:none}@media (max-width:760px){.f2-wide{display:none!important}.f2-phone{display:block!important}}/* /flash2-profile */`,
  };
}

module.exports = { cleanSpec, buildMovie, hostProject, imageSize, pickDesign, HEAD_FONTS, BODY_FONTS, BACKGROUNDS, VIBES, GAMES };
