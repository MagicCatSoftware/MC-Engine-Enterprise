// Turns an AI-written profile spec (see PROFILE_SPEC_RULES in routes/ai.js) into two Flash2
// movies — 1280×720 for wide screens and a 400×720 portrait twin for phones — plus the small
// Magic Cat Engine page that shows them full-screen at /<username> (the wide one, or the phone
// one under 760px). Layout, animation, the mini-game and the contact form come from tested
// templates here; the AI only chooses the words, colours, fonts and moods.
const fs = require('fs');

const FONTS = {
  modern:  { stack: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif', head: 900, cw: 0.56 },
  rounded: { stack: '"Trebuchet MS", "Segoe UI", system-ui, sans-serif', head: 800, cw: 0.56 },
  classic: { stack: 'Georgia, "Times New Roman", Times, serif', head: 700, cw: 0.55 },
  elegant: { stack: '"Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif', head: 700, cw: 0.55 },
  mono:    { stack: '"Courier New", Courier, ui-monospace, monospace', head: 700, cw: 0.62 },
};
const BACKGROUNDS = ['stars', 'bubbles', 'snow', 'confetti', 'fireflies', 'none'];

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
const readable = (fg, bg, alt) => (contrast(fg, bg) >= 3 ? fg : alt);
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
  let ph = 0, lp = 0;
  SFX = {
    blip: wav(0.09, (t, u) => { ph += 2 * Math.PI * (900 + 700 * u) / 22050; return Math.sin(ph) * 0.45 * Math.exp(-u * 4); }),
    bonus: wav(0.22, (t, u) => { const f = u < 0.4 ? 1318.5 : 1975.5; return Math.sin(2 * Math.PI * f * t) * 0.35 * Math.exp(-((u < 0.4 ? u : u - 0.4) * 6)); }),
    ouch: wav(0.35, (t, u) => { lp += (Math.random() * 2 - 1 - lp) * 0.3; return lp * 0.5 * Math.exp(-u * 4) + Math.sin(2 * Math.PI * 110 * t) * 0.2 * Math.exp(-u * 6); }),
    chime: wav(0.5, (t) => [1046.5, 1318.5, 1568, 2093].reduce((s, f, i) => s + (t > i * 0.06 ? Math.sin(2 * Math.PI * f * (t - i * 0.06)) * 0.12 * Math.exp(-(t - i * 0.06) * 7) : 0), 0)),
  };
  return SFX;
}

// ---------- clean up what the AI returned ----------
// allowed: { photos: [{url, w, h}], audio: [{url, name}], picture: account photo URL or '' }
// allowed.pictureIsLogo: the portrait is a page's logo (often see-through), not a person's photo
function cleanSpec(raw, allowed, user, kind) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const person = !kind || kind === 'profile';
  const t = raw.theme || {};
  let bg = hex(t.bg, '#0b0f19'); const dark = lum(bg) < 0.35;
  let text = hex(t.text, dark ? '#ffffff' : '#141414'); if (contrast(text, bg) < 4.5) text = dark ? '#ffffff' : '#141414';
  const surface = hex(t.surface, mix(bg, text, 0.06));
  let accent = hex(t.accent, dark ? '#ffcf5a' : '#e4572e'); if (contrast(accent, bg) < 2.2) accent = mix(accent, text, 0.45);
  let accent2 = hex(t.accent2, dark ? '#a78bfa' : '#3a86ff'); if (contrast(accent2, bg) < 2) accent2 = mix(accent2, text, 0.4);
  let muted = hex(t.muted, mix(text, bg, 0.4)); if (contrast(muted, bg) < 3) muted = mix(text, bg, 0.35);
  const theme = { bg, surface, text, muted, accent, accent2, line: mix(surface, text, 0.14), deep: mix(bg, text, 0.035), dark,
    font: FONTS[t.font] ? t.font : 'modern', background: BACKGROUNDS.includes(t.background) ? t.background : 'stars' };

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
  const links = (Array.isArray(raw.links) ? raw.links : []).filter(l => l && isUrl(l.url)).slice(0, 5).map(l => ({ label: clip(l.label, 26) || l.url.replace(/^https?:\/\//, '').slice(0, 26), url: l.url }));
  const g = raw.game || {};
  return {
    name, theme, sections, photos, audio, links, picture: allowed.picture || '', pictureIsLogo: !!allowed.pictureIsLogo,
    eyebrow: clip(raw.eyebrow, 44).toUpperCase(), tagline: clip(raw.tagline, 80), intro: clip(raw.intro, 230),
    aboutTitle: clip(raw.aboutTitle, 20) || (person ? 'About me' : 'About us'),
    about: clipPara(raw.about, 1100) || clip(raw.intro, 230) || (person ? 'Hi, I’m ' + name + '.' : 'Welcome to ' + name + '.'),
    contactLine: clip(raw.contactLine, 150) || (person ? 'Send me a message — it goes straight to my inbox.' : 'Send us a message — it goes straight to our inbox.'),
    game: { title: clip(g.title, 20).toUpperCase() || 'CATCH THE STARS', catcher: emoji(g.catcher, '😺'), good: emoji(g.good, '⭐'), bonus: emoji(g.bonus, '💎'), bad: emoji(g.bad, '💣') },
  };
}

// ---------- the movie ----------
// ctx: { title, username, kind: 'profile' | 'page' | 'business', contactPath, homeLink: { label, url }, info: [{ icon, text, url }] }
function buildMovie(spec, lay, ctx) {
  const KIND = ctx.kind || 'profile', PERSON = KIND === 'profile';
  const TXT = PERSON ? { more: 'ABOUT ME →', hello: 'SAY HELLO', know: 'GET TO KNOW ME', find: 'FIND ME ONLINE', f2: 'THIS PROFILE' }
    : { more: 'LEARN MORE →', hello: 'GET IN TOUCH', know: KIND === 'business' ? 'WHO WE ARE' : 'THE STORY', find: KIND === 'business' ? 'VISIT · CALL · FOLLOW' : 'FIND US', f2: KIND === 'business' ? 'THIS BUSINESS PAGE' : 'THIS PAGE' };
  const contactPath = ctx.contactPath || '/api/contact/' + ctx.username;
  const homeLink = ctx.homeLink || { label: 'our-stuff.ca/' + ctx.username, url: 'https://our-stuff.ca/' + ctx.username };
  const wide = lay === 'wide', W = wide ? 1280 : 400, H = 720, CX = W / 2, PAD = wide ? 60 : 20, CW = W - PAD * 2, k = wide ? 1 : 0.62;
  const T = spec.theme, F = FONTS[T.font], FONT = F.stack, HW = F.head, CWF = F.cw;
  const ON_ACCENT = lum(T.accent) > 0.45 ? '#111111' : '#ffffff';
  let n = 0; const id = p => (p || 'o') + (++n).toString(36);
  const text = (name, str, x, y, o = {}) => Object.assign({ id: id('t'), type: 'text', name, x, y, w: 0, h: 0, rotation: 0, alpha: 1, text: str, fontSize: 12, font: FONT, bold: false, fill: T.text, align: 'center' }, o);
  const ltext = (name, str, left, y, width, o = {}) => text(name, str, left + width / 2, y, Object.assign({ align: 'left', wrap: width }, o));
  const rect = (name, x, y, w, h, o = {}) => Object.assign({ id: id('r'), type: 'rect', name, x, y, w, h, rotation: 0, alpha: 1, radius: 0, fill: T.text, stroke: null, strokeWidth: 0 }, o);
  const ellipse = (name, x, y, w, h, o = {}) => Object.assign({ id: id('e'), type: 'ellipse', name, x, y, w, h, rotation: 0, alpha: 1, fill: T.text, stroke: null, strokeWidth: 0 }, o);
  const image = (name, asset, x, y, w, h, o = {}) => Object.assign({ id: id('i'), type: 'image', asset, name, x, y, w, h, rotation: 0, alpha: 1 }, o);
  const key = (objects, o = {}) => Object.assign({ objects, tween: false, ease: 'linear' }, o);
  const clone = o => JSON.parse(JSON.stringify(o));
  const from = (o, d) => Object.assign(clone(o), d);
  const hov = (on, off) => (wide ? { onRollOver: on, onRollOut: off } : {});
  const J = v => JSON.stringify(v);
  const eyebrow = (name, str, y, o = {}) => ltext(name, str, PAD, y, CW, Object.assign({ fontSize: wide ? 10 : 8.5, weight: 700, letterSpacing: wide ? 4 : 2.5, fill: T.accent2 }, o));
  const titleFs = str => Math.min(wide ? 60 : 34, (CW * 0.95) / (Math.max(4, str.length) * (CWF + 0.1)));
  const title = (name, str, y, o = {}) => ltext(name, str, PAD, y, CW, Object.assign({ fontSize: titleFs(str), weight: HW, letterSpacing: wide ? -1.5 : -0.8, lineHeight: 1 }, o));
  const TOP_E = wide ? 112 : 118, TOP_T = wide ? 160 : 150;
  const btn = (name, label, x, y, w, h, primary, onClick) => [
    rect(name, x, y, w, h, Object.assign({ radius: h / 2, fill: primary ? T.accent : null, stroke: primary ? null : T.text, strokeWidth: primary ? 0 : 1.5, onClick },
      hov(primary ? `this.fill = '${T.text}'; obj('${name}Label').fill = '${T.bg}';` : `this.stroke = '${T.accent}'; obj('${name}Label').fill = '${T.accent}';`,
        primary ? `this.fill = '${T.accent}'; obj('${name}Label').fill = '${ON_ACCENT}';` : `this.stroke = '${T.text}'; obj('${name}Label').fill = '${T.text}';`))),
    text(name + 'Label', label, x, y, { fontSize: wide ? 11 : 10.5, weight: 800, letterSpacing: wide ? 2.5 : 2, fill: primary ? ON_ACCENT : T.text, font: FONT }),
  ];

  // ---- which sections this person gets ----
  const SECS = [{ key: 'home', nav: 'HOME' }, { key: 'about', nav: 'ABOUT' }];
  spec.sections.forEach((s, i) => SECS.push({ key: 's' + i, nav: s.nav, sec: s }));
  if (spec.photos.length || spec.audio.length) SECS.push({ key: 'media', nav: spec.photos.length && spec.audio.length ? 'MEDIA' : spec.photos.length ? 'PHOTOS' : 'MUSIC' });
  SECS.push({ key: 'play', nav: 'PLAY' }, { key: 'contact', nav: 'CONTACT' });
  SECS.forEach((s, i) => { s.start = 45 + i * 30; });
  const END = SECS[SECS.length - 1].start + 29;
  const layer = (name, keys) => ({ id: id('L'), name, visible: true, locked: false, length: END + 1, keys });
  function sectionLayer(keyName, objs, starts) {
    const i = SECS.findIndex(s => s.key === keyName), a = SECS[i].start, b = a + 17, until = i < SECS.length - 1 ? SECS[i + 1].start : END + 1;
    const keys = { 0: key([]) };
    keys[a] = key(objs.map((o, j) => starts[j] ? from(o, starts[j]) : clone(o)), { tween: true, ease: 'easeOut' });
    keys[b] = key(objs.map(clone));
    if (until <= END) keys[until] = key([]);
    return layer(keyName, keys);
  }
  const rise = (dy = 24) => o => ({ alpha: 0, y: o.y + dy });

  // ---- assets ----
  const assets = {};
  const SX = sounds();
  [['sndBlip', 'blip'], ['sndBonus', 'bonus'], ['sndOuch', 'ouch'], ['sndChime', 'chime']].forEach(([aid, nm]) => { assets[aid] = { id: aid, kind: 'audio', name: nm, src: SX[nm], w: 0, h: 0, duration: 0.5 }; });
  spec.photos.forEach((p, i) => { assets['photo' + i] = { id: 'photo' + i, kind: 'image', name: 'Photo ' + (i + 1), src: p.url, w: p.w, h: p.h, duration: 0 }; });
  spec.audio.forEach((a, i) => { assets['track' + i] = { id: 'track' + i, kind: 'audio', name: 'track' + i, src: a.url, w: 0, h: 0, duration: 0 }; });
  // the portrait: their account photo (square), else their first photo; none -> a monogram
  let hero = null;
  if (spec.picture) { assets.portrait = { id: 'portrait', kind: 'image', name: 'Profile photo', src: spec.picture, w: 400, h: 400, duration: 0 }; hero = { asset: 'portrait', w: 400, h: 400 }; }
  else if (spec.photos[0]) hero = { asset: 'photo0', w: spec.photos[0].w, h: spec.photos[0].h };
  const initials = spec.name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '★';
  function portrait(prefix, cx, cy, maxW, maxH) { // -> objects (frame + photo, or a monogram)
    if (hero) {
      const s = Math.min(maxW / hero.w, maxH / hero.h), w = Math.round(hero.w * s), h = Math.round(hero.h * s);
      return [rect(prefix + 'Back', cx + 12 * k + 4, cy + 12 * k + 4, w + 2, h + 2, { fill: null, stroke: T.accent2, strokeWidth: 1.5 }),
        // initials underneath, in case a photo can't load (the photo covers them when it does) —
        // not under logos, which are often see-through
        // logos sit on a tile whose shade the movie picks once it has measured the logo (see vars.logoTile)
        ...(spec.pictureIsLogo ? [rect(prefix + 'Tile', cx, cy, w, h, { fill: T.surface })] : [rect(prefix + 'Under', cx, cy, w, h, { fill: T.surface }),
          text(prefix + 'Init', initials, cx, cy, { fontSize: Math.min(w, h) * 0.36, weight: HW, fill: T.accent, letterSpacing: -1 })]),
        image(prefix + 'Img', hero.asset, cx, cy, w, h),
        rect(prefix + 'Frame', cx, cy, w + 2, h + 2, { fill: null, stroke: T.accent, strokeWidth: 2 })];
    }
    const d = Math.min(maxW, maxH);
    return [ellipse(prefix + 'Back', cx, cy, d * 1.08, d * 1.08, { fill: null, stroke: T.accent2, strokeWidth: 1.5 }),
      ellipse(prefix + 'Img', cx, cy, d, d, { fill: T.surface, stroke: T.accent, strokeWidth: 2 }),
      text(prefix + 'Frame', initials, cx, cy, { fontSize: d * 0.38, weight: HW, fill: T.accent, letterSpacing: -1 })];
  }

  // ---- background effect + pointer glow + sparkles ----
  const rnd = (a, b) => a + Math.random() * (b - a);
  const nBg = T.background === 'none' ? 0 : wide ? 40 : 24, nParts = 24;
  const bgObjs = [];
  for (let i = 0; i < nBg; i++) {
    const x = rnd(0, W), y = rnd(0, H), pal = [T.text, T.accent, T.accent2];
    if (T.background === 'bubbles') { const s = rnd(6, 26) * (wide ? 1 : 0.8); bgObjs.push(ellipse('bg' + i, x, y, s, s, { fill: null, stroke: pal[i % 3], strokeWidth: 1, alpha: rnd(0.15, 0.4) })); }
    else if (T.background === 'confetti') bgObjs.push(rect('bg' + i, x, y, rnd(5, 10) * (wide ? 1 : 0.8), rnd(3, 5), { fill: pal[i % 3], alpha: rnd(0.35, 0.7), rotation: rnd(0, 180), radius: 1 }));
    else if (T.background === 'fireflies') { const s = rnd(3, 6); bgObjs.push(ellipse('bg' + i, x, y, s, s, { fill: i % 2 ? T.accent : T.accent2, alpha: rnd(0.3, 0.7) })); }
    else { const s = (T.background === 'snow' ? rnd(2.5, 6) : rnd(1.5, 4)) * (wide ? 1 : 0.85); bgObjs.push(ellipse('bg' + i, x, y, s, s, { fill: Math.random() < 0.2 ? T.accent : Math.random() < 0.3 ? T.accent2 : T.text, alpha: rnd(0.15, 0.55) })); }
  }
  const glows = (wide ? [520, 400, 300, 210, 130] : [300, 230, 170, 120, 76]).map((d, i) => ellipse('glow' + i, -900, -900, d, d, { alpha: 0.008, fill: T.accent2 }));
  const parts = []; for (let i = 0; i < nParts; i++) parts.push(ellipse('sp' + i, -100, -100, 4, 4, { visible: false, fill: T.accent }));

  // ---- intro ----
  const IY = wide ? 290 : 290, IS = wide ? 210 : 160;
  const iPort = portrait('iPort', CX, IY, IS, IS);
  const nameFs = Math.min(wide ? 64 : 34, (CW * 0.9) / (Math.max(4, spec.name.length) * (CWF + 0.12)));
  const iName = text('iName', spec.name.toUpperCase(), CX, IY + IS / 2 + nameFs * 0.6 + (wide ? 30 : 22), { fontSize: nameFs, weight: HW, letterSpacing: wide ? 2 : 0.5 });
  const iTag = text('iTag', spec.eyebrow || spec.tagline.toUpperCase(), CX, iName.y + nameFs * 0.6 + (wide ? 34 : 24), { fontSize: wide ? 11 : 8.5, weight: 700, letterSpacing: wide ? 5 : 2.5, fill: T.accent2, wrap: CW });
  const skip = text('skip', (wide ? 'CLICK' : 'TAP') + ' ANYWHERE TO SKIP', CX, wide ? 680 : 690, { fontSize: wide ? 9 : 8, weight: 700, letterSpacing: 4, fill: T.muted, alpha: 0.7 });
  const skipHit = rect('skipHit', CX, H / 2, W, H, { fill: null, onClick: "gotoAndPlay('home');" });
  const iAll = [...iPort, iName, iTag, skip, skipHit];
  const intro = layer('Intro', {
    0: key([...iPort.map(o => from(o, { alpha: 0, w: o.w * 0.3, h: o.h * 0.3, rotation: -12 })), from(iName, { alpha: 0, letterSpacing: wide ? 36 : 12 }), from(iTag, { alpha: 0 }), skip, skipHit], { tween: true, ease: 'easeOut' }),
    18: key([...iPort, from(iName, { alpha: 0.3 }), from(iTag, { alpha: 0 }), skip, skipHit], { tween: true, ease: 'easeOut' }),
    30: key(iAll, { tween: true, ease: 'easeIn' }),
    38: key(iAll, { tween: true, ease: 'easeIn' }),
    44: key([...iPort.map(o => from(o, { alpha: 0, y: o.y - 30 })), from(iName, { alpha: 0, y: iName.y - 30 }), from(iTag, { alpha: 0 }), from(skip, { alpha: 0 }), skipHit]),
    45: key([]),
  });

  // ---- nav (wide: a row of links; phone: a MENU button and a full-screen menu) ----
  const NAV = {}, navObjs = [];
  const brandName = spec.name.toUpperCase().slice(0, 24);
  const idle = s => (s === 'play' ? T.accent : T.muted);
  if (wide) {
    let fsN = 11, ls = 4, cw = 10.6, gap = 30;
    const total = () => SECS.reduce((a, s) => a + s.nav.length * cw - ls + gap, -gap);
    if (total() > 1160 - 340) { fsN = 10; ls = 2.5; cw = 8.9; gap = 24; }
    let x = 1220;
    for (let i = SECS.length - 1; i >= 0; i--) { const w = SECS[i].nav.length * cw - ls; NAV[SECS[i].key] = [x - w / 2, w]; x -= w + gap; }
    navObjs.push(rect('navRule', CX, 84, W, 1, { fill: T.line }),
      ltext('brand', brandName, PAD, 48, 300, { fontSize: 11, weight: 900, letterSpacing: 3, lineHeight: 3, onClick: "gotoAndPlay('home');",
        onRollOver: `this.fill = '${T.accent}';`, onRollOut: `this.fill = '${T.text}';` }));
    SECS.forEach(s => navObjs.push(text('nav_' + s.key, s.nav, NAV[s.key][0], 48, { fontSize: fsN, weight: 700, letterSpacing: ls, fill: idle(s.key), lineHeight: 3,
      onClick: `gotoAndPlay('${s.key}');`, onRollOver: `this.fill = '${T.text}';`, onRollOut: `if (vars.section !== '${s.key}') this.fill = '${idle(s.key)}';` })));
    navObjs.push(rect('navLine', -200, 66, 0, 2, { fill: T.accent, radius: 1 }));
  } else {
    navObjs.push(rect('navRule', CX, 60, W, 1, { fill: T.line }),
      ltext('brand', brandName, PAD, 30, 260, { fontSize: 10, weight: 900, letterSpacing: 2.5, lineHeight: 3, onClick: "gotoAndPlay('home');" }),
      rect('menuBtn', W - PAD - 38, 30, 76, 30, { radius: 15, fill: null, stroke: T.line, strokeWidth: 1, onClick: 'vars.menu(true);' }),
      text('menuLabel', '☰ MENU', W - PAD - 38, 30, { fontSize: 9, weight: 800, letterSpacing: 1.5 }),
      ltext('navHere', '', PAD, 82, 260, { fontSize: 8, weight: 700, letterSpacing: 3, fill: T.accent }));
  }
  const nav = layer('Nav', { 0: key([]), 45: key(navObjs.map(o => o.name === 'navLine' ? clone(o) : from(o, { alpha: 0 })), { tween: true, ease: 'easeOut' }), 58: key(navObjs.map(clone)) });
  // phone menu overlay (hidden until MENU is tapped)
  const menuObjs = [];
  if (!wide) {
    menuObjs.push(rect('mnBg', CX, H / 2, W, H, { fill: T.bg, alpha: 0.97, visible: false, onClick: 'vars.menu(false);' }),
      text('mnClose', '✕  CLOSE', W - PAD - 40, 30, { fontSize: 9, weight: 800, letterSpacing: 1.5, visible: false, lineHeight: 3.4, onClick: 'vars.menu(false);' }));
    const top = 150, step = Math.min(66, 460 / SECS.length);
    SECS.forEach((s, i) => menuObjs.push(text('mn_' + s.key, s.nav, CX, top + i * step, { fontSize: 26, weight: HW, letterSpacing: 1, fill: s.key === 'play' ? T.accent : T.text, visible: false, lineHeight: 2.2,
      onClick: `vars.menu(false); gotoAndPlay('${s.key}');` })));
  }
  const menu = layer('Menu', { 0: key([]), 45: key(menuObjs) });
  const f2msg = '⚡ ' + TXT.f2 + ' IS A FLASH2 MOVIE — MAKE YOUR OWN ↗';
  const footObjs = wide ? [
    ltext('footL', '© ' + new Date().getFullYear() + ' ' + brandName, PAD, 694, 500, { fontSize: 9, weight: 700, letterSpacing: 3, fill: T.muted, alpha: 0.8 }),
    text('footR', f2msg, 1220 - 260, 694, { fontSize: 9, weight: 700, letterSpacing: 3, fill: T.muted, align: 'right', wrap: 520, lineHeight: 3, alpha: 0.8,
      onClick: "getURL('https://our-stuff.ca', '_top');", onRollOver: `this.fill = '${T.accent}';`, onRollOut: `this.fill = '${T.muted}';` }),
  ] : [text('foot', f2msg, CX, 704, { fontSize: 7, weight: 700, letterSpacing: 1.5, fill: T.muted, alpha: 0.8, lineHeight: 3, onClick: "getURL('https://our-stuff.ca', '_top');" })];
  const footer = layer('Footer', { 0: key([]), 45: key(footObjs.map(o => from(o, { alpha: 0 })), { tween: true }), 58: key(footObjs) });

  const layers = [];
  // ---- home ----
  {
    const objs = [], starts = [];
    const add = (o, st) => { objs.push(o); starts.push(st); };
    const goAbout = "gotoAndPlay('about');", goContact = "gotoAndPlay('contact');";
    if (wide) {
      portrait('hPort', 330, 392, 330, 400).forEach(o => add(o, { alpha: 0, w: o.w * 0.7, h: o.h * 0.7 }));
      const L = 600, LW = 620; let y = 0;
      const blocks = [];
      if (spec.eyebrow) blocks.push(['hEye', spec.eyebrow, { fontSize: 11, weight: 700, letterSpacing: 3, fill: T.accent2 }, 1.4, 18]);
      const nfs = Math.min(76, LW / (Math.max(4, spec.name.length) * (CWF + 0.08)));
      blocks.push(['hName', spec.name, { fontSize: nfs, weight: HW, letterSpacing: -1.2, lineHeight: 1.05 }, 1.05, 18]);
      if (spec.tagline) blocks.push(['hTag', spec.tagline, { fontSize: 24, weight: 700, fill: T.accent, lineHeight: 1.3 }, 1.3, 20]);
      if (spec.intro) blocks.push(['hIntro', spec.intro, { fontSize: 16, fill: T.muted, lineHeight: 1.65 }, 1.65, 34]);
      const heights = blocks.map(b => textHeight(b[1], b[2].fontSize, LW, b[3], CWF));
      const total = heights.reduce((a, h, i) => a + h + blocks[i][4], 0) + 52;
      y = Math.max(120, 392 - total / 2);
      blocks.forEach((b, i) => { add(ltext(b[0], b[1], L, y + heights[i] / 2, LW, b[2]), { alpha: 0, x: L + LW / 2 + 40 + i * 20 }); y += heights[i] + b[4]; });
      const by = Math.min(600, y + 26);
      btn('hBtn1', TXT.more, L + 100, by, 200, 52, true, goAbout).forEach(o => add(o, { alpha: 0, y: by + 30 }));
      btn('hBtn2', TXT.hello, L + 200 + 16 + 100, by, 200, 52, false, goContact).forEach(o => add(o, { alpha: 0, y: by + 30 }));
    } else {
      portrait('hPort', CX, 175, 170, 160).forEach(o => add(o, { alpha: 0, w: o.w * 0.7, h: o.h * 0.7 }));
      let y = 280;
      const put = (nm, str, o, lh, gap) => { const h = textHeight(str, o.fontSize, CW, lh, CWF); add(text(nm, str, CX, y + h / 2, Object.assign({ wrap: CW, lineHeight: lh }, o)), { alpha: 0, y: y + h / 2 + 20 }); y += h + gap; };
      if (spec.eyebrow) put('hEye', spec.eyebrow, { fontSize: 8.5, weight: 700, letterSpacing: 2, fill: T.accent2 }, 1.5, 10);
      put('hName', spec.name, { fontSize: Math.min(38, CW / (Math.max(4, spec.name.length) * (CWF + 0.06))), weight: HW, letterSpacing: -0.6 }, 1.05, 10);
      if (spec.tagline) put('hTag', spec.tagline, { fontSize: 16, weight: 700, fill: T.accent }, 1.3, 12);
      if (spec.intro) put('hIntro', spec.intro, { fontSize: fitSize(spec.intro, CW, Math.max(40, 560 - y), 13.5, 11, 1.55, CWF), fill: T.muted }, 1.55, 16);
      const by = Math.min(600, y + 30);
      btn('hBtn1', TXT.more, CX, by, CW, 44, true, goAbout).forEach(o => add(o, { alpha: 0, y: o.y + 24 }));
      btn('hBtn2', TXT.hello, CX, by + 54, CW, 44, false, goContact).forEach(o => add(o, { alpha: 0, y: o.y + 24 }));
    }
    layers.push(sectionLayer('home', objs, starts));
  }

  // ---- about ----
  {
    const eye = eyebrow('aEye', TXT.know, TOP_E), ttl = title('aTitle', spec.aboutTitle.toUpperCase() + '.', TOP_T);
    const objs = [eye, ttl], starts = [{ alpha: 0 }, { alpha: 0, x: ttl.x - 50 }];
    const side = spec.photos.length > (hero && hero.asset === 'photo0' ? 1 : 0) ? (hero && hero.asset === 'photo0' ? 1 : 0) : -1; // a photo not used as the portrait
    if (wide) {
      let L = PAD, LW = CW;
      if (side >= 0) {
        const p = spec.photos[side], s = Math.min(380 / p.w, 420 / p.h), w = Math.round(p.w * s), h = Math.round(p.h * s);
        objs.push(rect('aBack', 1220 - 190 + 12, 420 + 12, w + 2, h + 2, { fill: null, stroke: T.accent2, strokeWidth: 1.5 }), image('aImg', 'photo' + side, 1220 - 190, 420, w, h),
          rect('aFrame', 1220 - 190, 420, w + 2, h + 2, { fill: null, stroke: T.accent, strokeWidth: 2 }));
        starts.push({ alpha: 0, x: 1220 - 190 + 40 + 12 }, { alpha: 0, x: 1220 - 190 + 40 }, { alpha: 0, x: 1220 - 190 + 40 });
        LW = 1220 - 190 - 380 / 2 - 50 - PAD;
      } else {
        objs.push(text('aQuote', '“', 1120, 330, { fontSize: 260, weight: 900, fill: T.accent, alpha: 0.18, font: 'Georgia, serif' })); starts.push({ alpha: 0 });
        LW = 900;
      }
      const fsA = fitSize(spec.about, LW, 430, 19, 12.5, 1.65, CWF), h = Math.min(440, textHeight(spec.about, fsA, LW, 1.65, CWF));
      objs.push(ltext('aText', spec.about, L, 214 + h / 2, LW, { fontSize: fsA, lineHeight: 1.65, fill: T.text })); starts.push({ alpha: 0, y: 214 + h / 2 + 26 });
    } else {
      const fsA = fitSize(spec.about, CW, 470, 15, 10.5, 1.55, CWF), h = textHeight(spec.about, fsA, CW, 1.55, CWF);
      objs.push(ltext('aText', spec.about, PAD, 200 + Math.min(470, h) / 2, CW, { fontSize: fsA, lineHeight: 1.55, fill: T.text })); starts.push({ alpha: 0, y: 220 + h / 2 });
    }
    layers.push(sectionLayer('about', objs, starts));
  }

  // ---- their own sections: cards, click one for the details ----
  const secCfg = {};
  spec.sections.forEach((s, si) => {
    const P = 's' + si + '_';
    const eye = eyebrow(P + 'eye', (s.eyebrow || '').toUpperCase(), TOP_E), ttl = title(P + 'title', s.title.toUpperCase() + '.', TOP_T);
    const objs = [eye, ttl], starts = [{ alpha: 0 }, { alpha: 0, x: ttl.x - 50 }];
    const nI = s.items.length;
    s.items.forEach((it, i) => {
      let group;
      const click = `vars.pickItem(${si}, ${i});`;
      if (wide) {
        const cols = nI <= 3 ? nI : nI === 4 ? 4 : 3, cw = (1160 - (cols - 1) * 20) / cols, row = Math.floor(i / cols), col = i % cols;
        const rowN = Math.min(cols, nI - row * cols), rowW = rowN * cw + (rowN - 1) * 20, x0 = CX - rowW / 2 + cw / 2;
        const cx = x0 + col * (cw + 20), cy = 266 + row * 122;
        group = [rect(P + 'card' + i, cx, cy, cw, 108, Object.assign({ fill: T.surface, stroke: T.line, strokeWidth: 1, radius: 14, onClick: click },
            hov(`this.stroke = '${T.accent}';`, `if (vars.sel${si} !== ${i}) this.stroke = '${T.line}';`))),
          text(P + 'icon' + i, it.icon, cx - cw / 2 + 34, cy - 20, { fontSize: 24 }),
          ltext(P + 'ct' + i, it.title, cx - cw / 2 + 20, cy + 24, cw - 64, { fontSize: it.title.length * 17 * CWF > cw - 64 ? 14 : 17, weight: 800 }),
          text(P + 'go' + i, '→', cx + cw / 2 - 24, cy + 24, { fontSize: 15, fill: T.muted })];
      } else {
        const cy = 196 + i * 48;
        group = [rect(P + 'card' + i, CX, cy, CW, 42, { fill: T.surface, stroke: T.line, strokeWidth: 1, radius: 10, onClick: click }),
          text(P + 'icon' + i, it.icon, PAD + 22, cy, { fontSize: 16 }),
          ltext(P + 'ct' + i, it.title, PAD + 44, cy, CW - 80, { fontSize: it.title.length > 26 ? 12 : 14, weight: 800 }),
          text(P + 'go' + i, '→', W - PAD - 18, cy, { fontSize: 13, fill: T.muted })];
      }
      group.forEach(o => { objs.push(o); starts.push({ alpha: 0, y: o.y + (wide ? 40 + i * 10 : 24 + i * 8) }); });
    });
    if (wide) {
      const py = nI > (nI === 4 ? 4 : 3) ? 572 : 470, ph = nI > 3 && nI !== 4 ? 132 : 150;
      objs.push(rect(P + 'panel', 640, py, 1160, ph, { fill: T.deep, stroke: T.line, strokeWidth: 1, radius: 16 }),
        text(P + 'dIcon', '', 130, py, { fontSize: 46 }),
        ltext(P + 'dTitle', '', 190, py - 34, 860, { fontSize: 24, weight: HW, letterSpacing: -0.4 }),
        ltext(P + 'dText', '', 190, py + 18, 860, { fontSize: 15.5, fill: T.muted, lineHeight: 1.55 }),
        text(P + 'dLink', 'VISIT ↗', 1160, py - 34, { fontSize: 11, weight: 800, letterSpacing: 2, fill: T.accent, lineHeight: 2.6, visible: false, onClick: `vars.openItem(${si});` }));
    } else {
      const top = 196 + nI * 48 + 8, bottom = 672, py = (top + bottom) / 2;
      objs.push(rect(P + 'panel', CX, py, CW, bottom - top, { fill: T.deep, stroke: T.line, strokeWidth: 1, radius: 12 }),
        text(P + 'dIcon', '', PAD + 28, top + 30, { fontSize: 22 }),
        ltext(P + 'dTitle', '', PAD + 52, top + 30, CW - 70, { fontSize: 16, weight: HW }),
        ltext(P + 'dText', '', PAD + 16, top + 94, CW - 32, { fontSize: 12, fill: T.muted, lineHeight: 1.5 }),
        text(P + 'dLink', 'VISIT ↗', W - PAD - 40, bottom - 22, { fontSize: 10, weight: 800, letterSpacing: 2, fill: T.accent, lineHeight: 3, visible: false, onClick: `vars.openItem(${si});` }));
    }
    starts.push({ alpha: 0 }, { alpha: 0 }, { alpha: 0 }, { alpha: 0 }, null);
    secCfg[si] = s.items.map(it => ({ icon: it.icon, title: it.title, text: it.text, url: it.url }));
    layers.push(sectionLayer('s' + si, objs, starts));
  });

  // ---- photos & music ----
  const mediaCfg = { photos: spec.photos.map(p => p.caption), tracks: spec.audio.map(a => a.title) };
  if (spec.photos.length || spec.audio.length) {
    const lbl = SECS.find(s => s.key === 'media').nav;
    const eye = eyebrow('mEye', spec.photos.length && spec.audio.length ? 'PHOTOS & MUSIC' : spec.photos.length ? 'A FEW PICTURES' : 'HAVE A LISTEN', TOP_E), ttl = title('mTitle', lbl + '.', TOP_T);
    const objs = [eye, ttl], starts = [{ alpha: 0 }, { alpha: 0, x: ttl.x - 50 }];
    const np = spec.photos.length, na = spec.audio.length;
    // thumbnails
    let area;
    if (wide) area = na ? { x: PAD, y: 212, w: 760, h: 440 } : { x: PAD, y: 212, w: 1160, h: 440 };
    else area = { x: PAD, y: 196, w: CW, h: na ? 300 : 460 };
    const cols = wide ? (np <= 2 ? np : np <= 4 && !na ? np : 4) : (np <= 2 ? np : np === 4 ? 2 : 3), rows = Math.ceil(np / Math.max(1, cols));
    const gap = wide ? 16 : 10, tw = np ? (area.w - (cols - 1) * gap) / cols : 0, th = np ? Math.min(wide ? 300 : 170, (area.h - (rows - 1) * gap) / rows) : 0;
    spec.photos.forEach((p, i) => {
      const r = Math.floor(i / cols), c = i % cols, cx = area.x + c * (tw + gap) + tw / 2, cy = area.y + r * (th + gap) + th / 2;
      const s = Math.min((tw - 8) / p.w, (th - 8) / p.h), w = p.w * s, h = p.h * s;
      objs.push(rect('thBox' + i, cx, cy, tw, th, { fill: T.surface, stroke: T.line, strokeWidth: 1, radius: 10, onClick: `vars.lightbox(${i});`, ...hov(`this.stroke = '${T.accent}';`, `this.stroke = '${T.line}';`) }),
        image('th' + i, 'photo' + i, cx, cy, w, h, { onClick: `vars.lightbox(${i});` }));
      starts.push({ alpha: 0, y: cy + 30 + i * 6 }, { alpha: 0, y: cy + 30 + i * 6 });
    });
    if (np) { objs.push(text('thHint', wide ? 'CLICK A PHOTO TO SEE IT BIG' : 'TAP A PHOTO TO SEE IT BIG', wide ? 1220 - 130 : W - PAD - 80, wide ? 166 : TOP_T, { fontSize: wide ? 9 : 7, weight: 700, letterSpacing: 2.5, fill: T.muted, align: 'right', wrap: wide ? 260 : 160 })); starts.push({ alpha: 0 }); }
    // music
    if (na) {
      const lx = wide ? (np ? 860 : 340) : PAD, lw = wide ? (np ? 360 : 600) : CW, y0 = wide ? 236 : (np ? area.y + rows * (th + gap) + 30 : 220);
      spec.audio.forEach((a, i) => {
        const cy = y0 + i * (wide ? 70 : 56), hgt = wide ? 58 : 46;
        objs.push(rect('trk' + i, lx + lw / 2, cy, lw, hgt, { fill: T.surface, stroke: T.line, strokeWidth: 1, radius: hgt / 2, onClick: `vars.track(${i});`, ...hov(`this.stroke = '${T.accent}';`, `this.stroke = vars.playing === ${i} ? '${T.accent}' : '${T.line}';`) }),
          ellipse('trkDot' + i, lx + hgt / 2 + 2, cy, hgt - 14, hgt - 14, { fill: T.accent, onClick: `vars.track(${i});` }),
          text('trkIcon' + i, '▶', lx + hgt / 2 + 3, cy, { fontSize: wide ? 14 : 12, fill: ON_ACCENT }),
          ltext('trkName' + i, a.title, lx + hgt + 8, cy, lw - hgt - 24, { fontSize: wide ? 15 : 13, weight: 700 }));
        starts.push({ alpha: 0, x: lx + lw / 2 + 40 }, { alpha: 0 }, { alpha: 0 }, { alpha: 0 });
      });
    }
    // the big view of one photo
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

  // ---- play: catch the good things, dodge the bad one ----
  const A = wide ? { L: 60, R: 1220, T: 212, B: 640 } : { L: 16, R: W - 16, T: 196, B: 664 };
  const PY = A.B - 34, G = spec.game;
  {
    const eye = eyebrow('pEye', 'A LITTLE GAME · MADE IN FLASH2', TOP_E), ttl = title('pTitle', G.title + '.', TOP_T, { fontSize: Math.min(titleFs(G.title + '.'), wide ? 60 : 34) });
    const hint = wide ? text('pHint', `MOUSE OR ← →   ·   ${G.good} +1   ·   ${G.bonus} +5   ·   ${G.bad} COSTS A LIFE`, 1220 - 270, 166, { fontSize: 9, weight: 700, letterSpacing: 3, fill: T.muted, align: 'right', wrap: 540 })
      : text('pHint', `${G.good} +1  ·  ${G.bonus} +5  ·  ${G.bad} COSTS A LIFE`, CX, A.B + 16, { fontSize: 7.5, weight: 700, letterSpacing: 1.5, fill: T.muted });
    const arena = rect('arena', (A.L + A.R) / 2, (A.T + A.B) / 2, A.R - A.L, A.B - A.T, { fill: T.deep, stroke: T.line, strokeWidth: 1, radius: wide ? 16 : 12 });
    const score = ltext('score', 'SCORE 0', A.L + (wide ? 20 : 12), A.T + 22, 150, { fontSize: wide ? 13 : 11.5, weight: 900, letterSpacing: 2 });
    const best = text('best', 'BEST 0', A.R - (wide ? 20 : 12) - 75, A.T + 22, { fontSize: wide ? 13 : 11.5, weight: 900, letterSpacing: 2, fill: T.muted, align: 'right', wrap: 150 });
    const lives = [0, 1, 2].map(i => text('life' + i, '♥', (A.L + A.R) / 2 - 22 + i * 22, A.T + 22, { fontSize: wide ? 18 : 15, fill: T.accent }));
    const falls = [0, 1, 2, 3, 4, 5, 6, 7].map(i => text('fall' + i, G.good, CX, -80, { fontSize: wide ? 30 : 22, visible: false }));
    const bowl = rect('paddle', CX, PY, wide ? 120 : 84, wide ? 14 : 11, { radius: 7, fill: T.accent2 });
    const rider = text('rider', G.catcher, CX, PY - (wide ? 26 : 20), { fontSize: wide ? 34 : 26 });
    const pop = text('pop', '', -200, -200, { fontSize: wide ? 15 : 13, weight: 900, letterSpacing: 1, alpha: 0 });
    const sub = (wide ? 'Move with the mouse or the ← → keys.' : 'Tap or drag where to go.') + ` Catch ${G.good} for 1 point and ${G.bonus} for 5 — but dodge ${G.bad}.`;
    const msg = text('gameMsg', G.title, CX, (A.T + A.B) / 2 - 40, { fontSize: wide ? 46 : 28, weight: HW, letterSpacing: -1, wrap: wide ? 900 : 340 });
    const msub = text('gameSub', sub, CX, (A.T + A.B) / 2 + 14, { fontSize: wide ? 14 : 12, fill: T.muted, wrap: wide ? 620 : 300, lineHeight: 1.5 });
    const [sb, sl] = btn('startBtn', 'START →', CX, (A.T + A.B) / 2 + (wide ? 86 : 92), wide ? 190 : 180, wide ? 50 : 48, true, 'vars.startGame();');
    sl.name = 'startLabel'; if (wide) { sb.onRollOver = `this.fill = '${T.text}'; obj('startLabel').fill = '${T.bg}';`; sb.onRollOut = `this.fill = '${T.accent}'; obj('startLabel').fill = '${ON_ACCENT}';`; }
    const objs = [eye, ttl, hint, arena, score, best, ...lives, ...falls, bowl, rider, pop, msg, msub, sb, sl];
    layers.push(sectionLayer('play', objs, objs.map(o => o === ttl ? { x: o.x - 50, alpha: 0 } : o === arena ? { h: 0, alpha: 0 } : o.name.startsWith('fall') || o === pop ? null : { alpha: 0 })));
  }

  // ---- contact ----
  {
    const eye = eyebrow('cEye', 'GET IN TOUCH', TOP_E), ttl = title('cTitle', 'CONTACT.', TOP_T);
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
      const field = (name, y, o = {}) => Object.assign(text(name, '', 300, y, { input: true, wrap: 480, rows: 1, fontSize: 15, font: FONT, fill: T.text, boxFill: T.deep, boxStroke: T.line, align: 'left' }), o);
      const sub = ltext('cSub', spec.contactLine, PAD, 222, 520, { fontSize: 15, fill: T.muted, lineHeight: 1.6 });
      const [sb, sl] = btn('sendBtn', 'SEND →', 140, 540, 160, 48, true, SEND);
      objs = [eye, ttl, sub, field('inName', 292, { placeholder: 'Your name', maxLength: 100 }), field('inEmail', 344, { placeholder: 'Your email', inputType: 'email', maxLength: 200 }),
        field('inMsg', 440, { placeholder: 'Your message', rows: 5, maxLength: 4000 }), sb, sl, ltext('status', '', 240, 540, 300, { fontSize: 12.5, fill: T.muted })];
      const IX = 958, IW = 524, IL = IX - IW / 2 + 30, STEP = LINKS.length > 5 ? 43 : 50, rowsH = LINKS.length * STEP, cardH = 130 + rowsH, cy = 186 + cardH / 2;
      objs.push(rect('infoCard', IX, cy, IW, cardH, { fill: T.surface, stroke: T.line, strokeWidth: 1, radius: 18 }),
        ltext('infoTag', TXT.find, IL, 222, IW - 60, { fontSize: 9.5, weight: 700, letterSpacing: 3, fill: T.accent2 }),
        ltext('infoName', spec.name, IL, 260, IW - 60, { fontSize: 22, weight: HW, letterSpacing: -0.3 }),
        ltext('infoSub', spec.tagline, IL, 288, IW - 60, { fontSize: 13, fill: T.muted }));
      LINKS.forEach((l, i) => {
        const y = 340 + i * STEP, last = !!l.top, base = last ? T.accent : T.text;
        objs.push(rect('lnkRule' + i, IX, y - STEP / 2, IW - 60, 1, { fill: T.line }),
          text('lnkIcon' + i, l.icon, IL + 10, y, { fontSize: 15, fill: base }),
          ltext('lnk' + i, l.label + (l.url && !/^(tel|mailto):/.test(l.url) ? ' ↗' : ''), IL + 30, y, IW - 90, Object.assign({ fontSize: l.label.length > 44 ? 12.5 : 15, weight: 700, fill: base, lineHeight: 1.35 },
            l.url ? { onClick: go(l), onRollOver: `this.fill = '${last ? T.text : T.accent}';`, onRollOut: `this.fill = '${base}';` } : {})));
      });
      starts = objs.map((o, i) => o === ttl ? { alpha: 0, x: o.x - 50 } : o.name === 'status' ? null : i >= 9 ? { alpha: 0, x: o.x + 40 } : { alpha: 0, y: o.y + 24 });
    } else {
      const field = (name, y, o = {}) => Object.assign(text(name, '', CX, y, { input: true, wrap: CW, rows: 1, fontSize: 17, font: FONT, fill: T.text, boxFill: T.deep, boxStroke: T.line, align: 'left' }), o);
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
  const C = { W, H, k, wide, nBg, bg: T.background, nParts, accent: T.accent, accent2: T.accent2, text: T.text, muted: T.muted, line: T.line,
    nav: NAV, secs: SECS.map(s => [s.key, s.nav]), items: secCfg, media: mediaCfg, A, PY, rideDy: wide ? 26 : 20, paddleHalf: wide ? 60 : 42,
    game: { good: G.good, bonus: G.bonus, bad: G.bad, title: G.title }, intro: { x: CX, y: IY },
    logo: spec.pictureIsLogo && hero && hero.asset === 'portrait' ? spec.picture : '', dark: T.dark, surface: T.surface, bgc: T.bg, best: 'f2p-best-' + (ctx.key || ctx.username) };
  const FRAME1 = `// Runs once: background, sparkles, navigation, cards, photos, music and the game
var C = ${J(C)};
vars.C = C; vars.section = 'intro'; vars.t = 0;
vars.bgp = [];
for (var i = 0; i < C.nBg; i++) { var o = obj('bg' + i), v = C.bg === 'snow' ? [random(-0.3, 0.3), random(0.4, 1.2)] : C.bg === 'bubbles' ? [0, -random(0.3, 0.9)] : C.bg === 'confetti' ? [random(-0.4, 0.4), random(0.6, 1.5)] : [random(-0.2, 0.2), random(-0.15, 0.15)];
  vars.bgp.push({ x: o.x, y: o.y, vx: v[0] * C.k, vy: v[1] * C.k, z: random(0.3, 1), a: o.alpha, ph: random(0, 6.28), sp: random(0.02, 0.07), rot: random(-4, 4) }); }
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
vars.setSection = function (s) {
  vars.section = s;
  for (var key in C.nav) { var o = obj('nav_' + key); if (o.exists()) o.fill = key === s ? C.text : key === 'play' ? C.accent : C.muted; }
  var X = C.nav[s]; if (X) vars.navTarget = { x: X[0], w: X[1] };
  var here = obj('navHere'); if (here.exists()) { var lbl = ''; C.secs.forEach(function (p) { if (p[0] === s) lbl = p[1]; }); here.text = lbl ? '— ' + lbl : ''; }
  if (vars.playing != null && s !== 'media') vars.track(vars.playing);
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
  for (var k = 0; k < items.length; k++) { var c = obj('s' + si + '_card' + k); if (c.exists()) c.stroke = k === i ? C.accent : C.line; }
  vars['sel' + si] = i;
  var it = items[i], P = 's' + si + '_';
  obj(P + 'dIcon').text = it.icon; obj(P + 'dTitle').text = it.title; obj(P + 'dText').text = it.text; obj(P + 'dLink').visible = !!it.url;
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
// the game
var A = C.A;
vars.best = 0; try { vars.best = +localStorage.getItem(C.best) || 0; } catch (e) {}
function overlay(on) { ['gameMsg', 'gameSub', 'startBtn', 'startLabel'].forEach(function (n) { obj(n).visible = on; }); }
vars.resetGame = function () {
  vars.game = { running: false };
  for (var i = 0; i < 8; i++) obj('fall' + i).visible = false;
  obj('pop').alpha = 0; obj('arena').stroke = C.line;
  obj('gameMsg').text = C.game.title; obj('startLabel').text = 'START →';
  obj('score').text = 'SCORE 0'; obj('best').text = 'BEST ' + vars.best;
  for (var k = 0; k < 3; k++) obj('life' + k).alpha = 1;
  overlay(true);
};
vars.startGame = function () {
  var g = vars.game = { running: true, score: 0, lives: 3, spawn: 14, items: [], target: C.W / 2, flash: 0, lastMX: mouseX };
  for (var i = 0; i < 8; i++) { g.items.push({ on: false }); obj('fall' + i).visible = false; }
  obj('score').text = 'SCORE 0'; obj('paddle').x = C.W / 2;
  for (var k = 0; k < 3; k++) obj('life' + k).alpha = 1;
  overlay(false); playSound('blip', { volume: 0.3 });
};
vars.endGame = function () {
  var g = vars.game, newBest = g.score > vars.best; g.running = false;
  if (newBest) { vars.best = g.score; try { localStorage.setItem(C.best, String(g.score)); } catch (e) {} }
  for (var i = 0; i < 8; i++) obj('fall' + i).visible = false;
  obj('best').text = 'BEST ' + vars.best;
  obj('gameMsg').text = newBest && g.score ? 'NEW BEST: ' + g.score : 'GAME OVER';
  obj('gameSub').text = 'You scored ' + g.score + '. Thanks for playing!';
  obj('startLabel').text = 'PLAY AGAIN →';
  overlay(true);
};
vars.tick = function () {
  var g = vars.game; if (!g || !g.running) return;
  var pd = obj('paddle');
  if (mouseX !== g.lastMX && mouseX > A.L && mouseX < A.R) g.target = mouseX;
  g.lastMX = mouseX;
  if (isKeyDown('ArrowLeft') || isKeyDown('a')) g.target = pd.x - 18 * C.k;
  if (isKeyDown('ArrowRight') || isKeyDown('d')) g.target = pd.x + 18 * C.k;
  g.target = Math.max(A.L + C.paddleHalf, Math.min(A.R - C.paddleHalf, g.target));
  pd.x += (g.target - pd.x) * 0.4;
  var rd = obj('rider'); rd.x = pd.x; rd.y = C.PY - C.rideDy;
  if (--g.spawn <= 0) {
    for (var i = 0; i < 8; i++) if (!g.items[i].on) {
      var r = random(0, 1), bad = r < Math.min(0.38, 0.2 + g.score / 300), bonus = !bad && r > 0.9;
      g.items[i] = { on: true, kind: bad ? 'bad' : bonus ? 'bonus' : 'good', vy: Math.min(10, random(3, 4.4) + g.score / 30) * (C.wide ? 1 : 0.9), vx: random(-1, 1) * C.k, spin: random(-3, 3) };
      var o = obj('fall' + i); o.x = random(A.L + 30, A.R - 30); o.y = A.T + 46; o.visible = true; o.alpha = 1; o.rotation = 0;
      o.text = bad ? C.game.bad : bonus ? C.game.bonus : C.game.good;
      break;
    }
    g.spawn = Math.max(9, 30 - Math.floor(g.score / 5));
  }
  for (var j = 0; j < 8; j++) {
    var it = g.items[j]; if (!it.on) continue;
    var f = obj('fall' + j); f.y += it.vy; f.x += it.vx; f.rotation += it.spin;
    if (f.x < A.L + 16 || f.x > A.R - 16) it.vx = -it.vx;
    if (f.y > C.PY - 30 * C.k && f.y < C.PY + 16 * C.k && hitTest('paddle', 'fall' + j)) {
      it.on = false; f.visible = false;
      var pop = obj('pop'); pop.x = f.x; pop.y = f.y - 26 * C.k; pop.alpha = 1;
      if (it.kind === 'bad') { g.lives--; g.flash = 12; pop.text = 'OUCH!'; pop.fill = C.accent; playSound('ouch', { volume: 0.6 }); }
      else { var pts = it.kind === 'bonus' ? 5 : 1; g.score += pts; pop.text = '+' + pts; pop.fill = it.kind === 'bonus' ? C.accent : C.text; playSound(it.kind === 'bonus' ? 'bonus' : 'blip', { volume: 0.45 });
        if (it.kind === 'bonus') vars.burst(f.x, f.y, 10); }
    } else if (f.y > A.B - 10) { it.on = false; f.visible = false; }
  }
  var pp = obj('pop'); if (pp.alpha > 0) { pp.alpha = Math.max(0, pp.alpha - 0.035); pp.y -= 1; }
  if (g.flash > 0) { g.flash--; obj('arena').stroke = g.flash % 4 < 2 ? C.accent : C.line; } else obj('arena').stroke = C.line;
  obj('score').text = 'SCORE ' + g.score;
  for (var k = 0; k < 3; k++) obj('life' + k).alpha = k < g.lives ? 1 : 0.15;
  if (g.lives <= 0) vars.endGame();
};
onEnterFrame(function () {
  var t = ++vars.t, mx = mouseX, my = mouseY, inside = mx > -1000 && (mx !== 0 || my !== 0);
  if (vars.section === 'play') vars.tick();
  var px = inside ? (mx - C.W / 2) / (C.W / 2) : 0, py = inside ? (my - C.H / 2) / (C.H / 2) : 0;
  for (var i = 0; i < vars.bgp.length; i++) {
    var d = vars.bgp[i], o = obj('bg' + i);
    d.x += d.vx + (C.bg === 'bubbles' || C.bg === 'snow' ? Math.sin(t * 0.02 + d.ph) * 0.3 * C.k : 0); d.y += d.vy;
    if (C.bg === 'fireflies') { d.vx += random(-0.04, 0.04) * C.k; d.vy += random(-0.04, 0.04) * C.k; d.vx *= 0.98; d.vy *= 0.98; }
    if (inside) { var dx = d.x - mx, dy = d.y - my, dist = Math.sqrt(dx * dx + dy * dy); if (dist < 120 * C.k && dist > 0) { d.x += dx / dist * 1.8 * d.z; d.y += dy / dist * 1.8 * d.z; } }
    if (d.x < -30) d.x = C.W + 30; if (d.x > C.W + 30) d.x = -30; if (d.y < -30) d.y = C.H + 30; if (d.y > C.H + 30) d.y = -30;
    o.x = d.x - px * 18 * C.k * d.z; o.y = d.y - py * 12 * C.k * d.z;
    if (C.bg === 'stars' || C.bg === 'fireflies') o.alpha = d.a * (0.4 + 0.6 * Math.abs(Math.sin(t * d.sp + d.ph)));
    if (C.bg === 'confetti') o.rotation += d.rot;
  }
  if (inside && vars.section !== 'play' && vars.section !== 'intro') {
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
    if (/^s\d$/.test(s.key)) extra = ` vars.pickItem(${s.key.slice(1)}, 0, true);`;
    if (s.key === 'media') extra = ' vars.lightbox(-1);';
    if (s.key === 'play') extra = ' vars.resetGame();';
    if (s.key === 'contact') extra = " obj('status').text = '';";
    actions[s.start] = `vars.setSection('${s.key}');` + extra;
    actions[s.start + 17] = 'stop();';
  });
  const order = ['contact', 'play', 'media', 's1', 's0', 'about', 'home'];
  layers.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  return {
    name: ctx.title + (wide ? '' : ' (phone)'), width: W, height: H, fps: 30, bg: T.bg, loop: false,
    labels, actions, symbols: {}, assets,
    layers: [menu, nav, footer, layer('Sparkles', { 0: key(parts) }), intro, ...layers, layer('Glow', { 0: key(glows) }), layer('Background', { 0: key(bgObjs) })],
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

module.exports = { cleanSpec, buildMovie, hostProject, imageSize, FONTS, BACKGROUNDS };
