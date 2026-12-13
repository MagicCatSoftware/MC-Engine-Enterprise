// Flash2 movies from a prompt (our-stuff.ca/movies): Claude storyboards a short animated movie, and
// buildMovie() turns the storyboard into a real Flash2 movie — layers, keyframes, motion tweens and
// looping movie clips — so it can be opened and edited in the Flash2 studio like a hand-made one.
// The AI writes no code: a storyboard is only shapes, words, positions and times, all checked here.
let Anthropic; try { Anthropic = require('@anthropic-ai/sdk'); } catch (e) {}
const Game = require('./gameBuilder'); // its sound effects

const W = 1280, H = 720, FPS = 30;
const LENGTHS = { short: 10, medium: 20, long: 35 }; // seconds, roughly
const MAX_SECONDS = 60, MAX_SCENES = 8, MAX_OBJECTS = 600, MAX_COPIES = 60;
const MOODS = ['happy', 'calm', 'dreamy', 'epic', 'spooky', 'funky'];
const MODEL = () => process.env.MOVIE_AI_MODEL || 'claude-sonnet-5-5';

const RULES = `You are an award-winning Flash animator for our-stuff.ca, a Canadian social site. Members describe a short movie; you storyboard it as a Flash2 movie — Flash2 is the site's own Flash-style player. Make it charming, polished and full of movement, like the best Flash cartoons: characters with personality, clear staging, squash and stretch, anticipation, layered backgrounds, a beginning, a middle and an ending that lands.

Answer with ONE JSON object and nothing else (no markdown fences, no comments):
{
  "title": "short title, max 60 chars",
  "description": "one sentence about it, max 160 chars",
  "music": one of ${MOODS.map(m => '"' + m + '"').join(', ')}, or null for silence,
  "clips": { "bird": { "length": 0.6, "objects": [ ... ] }, ... },
  "scenes": [ { "name": "Opening", "seconds": 5, "background": ["#top", "#bottom"], "transition": "fade", "objects": [ ... ], "sounds": [ { "t": 1.2, "sound": "jump", "volume": 0.5 } ] }, ... ]
}

THE STAGE is ${W}×${H} (x right, y down; the middle is 640,360).

SCENES play one after another. "background": one "#hex", or 2–3 colours for a smooth top-to-bottom gradient. "transition": "fade" or "cut" (how the scene starts). All times inside a scene are SECONDS FROM THE START OF THAT SCENE.

OBJECTS — x/y is the CENTRE. Later in the list = drawn in front.
- {"type":"rect","x","y","w","h","fill","stroke","strokeWidth","radius"}
- {"type":"ellipse","x","y","w","h","fill","stroke","strokeWidth"}
- {"type":"shape","x","y","points":[[x,y],...],"fill","stroke","strokeWidth","closed":true,"smooth":true} — points are around (0,0): wings, stars, boats, trees, hair, flames… "smooth": true runs a flowing curve through the points (use it for anything organic: bodies, tails, leaves, clouds, ribbons of light); leave it out for straight edges. "closed": false with "fill": null makes a line (a smile, a rope).
- {"type":"land","y","rise","bumps","fill","drift","jagged"} — a strip of ground or water right across the stage, filled from its top edge down to the bottom: "y" = where its top edge sits, "rise" = how high its bumps are, "bumps" = how many across, "drift" = pixels per second it slides sideways (waves, a moving landscape; may be negative), "jagged": true for mountains, "rise": 0 for flat. ALWAYS use land for hills, snow, sea, waves, mountains and floors. Stack 2–4 in related colours, far to near, with characters BETWEEN them (a boat after the far wave and before the near one). Works with keys too (y only).
- {"type":"text","x","y","text","fontSize","fill","font":"Fredoka|Nunito","weight":400-900,"wrap": max width} — emoji are welcome as props (text "🍁"), but draw your main characters from shapes.
- {"type":"clip","clip":"bird","x","y","scale"} — an instance of one of your "clips".
Every object may also have: "rotation" (degrees), "alpha" (0–1), "scale", "in" and "out" (seconds it appears / disappears; leave out = the whole scene).

MOTION: give an object "keys": [ {"t": seconds, ...what changes..., "ease": "in|out|inOut|linear"} ]. A key can set x, y, scale, scaleX, scaleY, rotation, alpha, fill. The object starts at its own x/y/etc. and glides smoothly to each key in turn; "ease" is how it moves INTO that key; "hold": true jumps there instead of gliding. Anything a key doesn't mention stays as it was. Example — a ball that drops and squashes:
{"type":"ellipse","x":640,"y":-60,"w":90,"h":90,"fill":"#ff5a5f","keys":[{"t":0.6,"y":560,"ease":"in"},{"t":0.7,"y":575,"scaleX":1.3,"scaleY":0.7},{"t":1.1,"y":380,"scaleX":1,"scaleY":1,"ease":"out"}]}

CLIPS are little looping animations of their own, centred on (0,0): build characters and living props as clips (a bird that flaps, a cat whose tail swings, legs that run, a flickering candle, falling snow). "length" is the loop in seconds; times in a clip are from its start, and for a smooth loop the last key must bring everything back to where it began at t = length. Then place and move the whole clip on the stage with keys. Clips can't contain other clips. To turn a character around use a negative "scaleX" (e.g. "scaleX": -1).

COPIES: any object can have "count": N (up to ${MAX_COPIES}) with "spreadX": [min,max], "spreadY": [min,max] (random places added to x/y), "sizes": [0.5,1.3] (random scales). Copies of a clip loop out of step, so they look natural. Snow = a clip "flake" that drifts from y 0 to 760 over 5 seconds, then {"type":"clip","clip":"flake","x":640,"y":-20,"count":40,"spreadX":[-640,640],"sizes":[0.5,1.2]}. Use it for rain, stars, grass, crowds, confetti, bubbles.

SOUNDS (optional, a few, on the moments that matter): ${Game.SOUNDS.join(', ')}.

MAKE IT GOOD:
- Something is always moving: no dead time, every scene has a moving foreground, living background details and a clear action.
- Layer depth: sky, far shapes, middle, characters, foreground. Use one coherent, attractive palette.
- Staging: think about what covers what. Land covers everything listed before it, so list buildings, trees and characters that stand on it AFTER it, and put their feet on it (the bottom of the thing at or just below the land's top edge "y"). Nothing floats unless it flies.
- The star of the movie is BIG: at least a third of the stage's height (use "scale"), near the middle, never tiny in an empty picture. Vary it: a wide view, then a closer one with the same clips at a bigger scale.
- Draw characters in detail from 8–25 shapes inside their clip — body, belly, head, ears, eyes with highlights, mouth, limbs — at a good size (about 250–400 px tall), overlapping so no gaps show, with "smooth" shapes rather than bare rectangles.
- Keep the important action and all words within x 80–1200, y 60–660. Words at fontSize 34 or more, short, on screen long enough to read, with strong contrast, never covering a character's face and never overlapping other words.
- End on a satisfying final picture.

KEEP IT COMPACT: the whole answer must stay under about 9,000 tokens. Reuse clips, use "count" instead of listing copies, round numbers, leave out defaults.

Make it ORIGINAL: never use the names, characters or exact designs of existing films, shows, games or brands (if a member names one, make something original inspired by the idea).
Content: keep it suitable for a general audience (cartoon action is fine). If the request asks for hateful, sexual, graphically violent, harassing or real-person-targeting content, answer only {"refused": "a short, kind reason"}.`;

// ── music: small loops made here, inside the movie ──
const SR = 11025, TUNES = {}; // [tempo, chords as semitones above the root, root Hz, arpeggio steps per beat, pad, pluck, beat]
const TUNE = {
  happy:  [112, [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], 261.6, 2, 0.05, 0.16, 0.5],
  calm:   [72,  [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]], 220.0, 1, 0.09, 0.12, 0],
  dreamy: [80,  [[0, 4, 11], [5, 9, 16], [2, 5, 12], [7, 11, 17]], 246.9, 2, 0.08, 0.1, 0],
  epic:   [96,  [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]], 196.0, 2, 0.1, 0.12, 0.8],
  spooky: [76,  [[0, 3, 6], [1, 4, 8], [0, 3, 7], [11, 14, 17]], 174.6, 1, 0.09, 0.12, 0],
  funky:  [104, [[0, 3, 10], [5, 9, 15], [0, 3, 10], [7, 10, 17]], 220.0, 2, 0.03, 0.17, 0.9],
};
function tune(mood) {
  if (TUNES[mood]) return TUNES[mood];
  const [bpm, chords, root, per, pad, pluck, kick] = TUNE[mood], beat = 60 / bpm, bar = beat * 4, n = Math.floor(chords.length * bar * SR), buf = new Float32Array(n);
  // everything wraps round the end of the loop, so it repeats without a click
  const note = (at, f, secs, vol, env) => { const s = Math.floor(at * SR), len = Math.floor(secs * SR); for (let i = 0; i < len; i++) { const t = i / SR; buf[(s + i) % n] += env(t, i / len) * vol * (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(4 * Math.PI * f * t)); } };
  const hz = semis => root * Math.pow(2, semis / 12), ring = t => Math.min(1, t * 200) * Math.exp(-t * 5), swell = (t, u) => Math.sin(Math.PI * u);
  chords.forEach((c, b) => {
    const at = b * bar;
    if (pad) c.forEach(s => note(at, hz(s), bar * 1.15, pad, swell));
    for (let q = 0; q < 4; q++) if (q % 2 === 0 || kick) note(at + q * beat, hz(c[0] - 24) * (q % 2 && kick > 0.85 ? 2 : 1), beat * 0.9, 0.16, ring);
    const steps = 4 * per, order = [0, 1, 2, 1, 3, 2, 1, 2];
    for (let i = 0; i < steps; i++) { const k = order[i % 8]; note(at + i * beat / per, hz(k === 3 ? c[0] + 12 : c[k]) * 2, 0.7, pluck, ring); }
    if (kick) for (let q = 0; q < 4; q++) { const s = Math.floor((at + q * beat) * SR); for (let i = 0; i < SR * 0.14; i++) { const t = i / SR; buf[(s + i) % n] += 0.3 * kick * Math.sin(2 * Math.PI * (50 + 90 * Math.exp(-t * 30)) * t) * Math.exp(-t * 22); } }
  });
  let top = 0; for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(buf[i]));
  return (TUNES[mood] = { src: Game.wav(n / SR, t => buf[Math.min(n - 1, Math.round(t * SR))] / top * 0.6, SR), duration: n / SR });
}

// ── the storyboard -> checked (or throws { status, message, fixable }) ──
const bad = (message, fixable) => Object.assign(new Error(message), { status: 502, fixable: !!fixable });
const num = (v, d, lo = -8000, hi = 8000) => (v !== null && v !== '' && Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
const color = (v, d) => (typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) ? (v.length === 4 ? '#' + [...v.slice(1)].map(c => c + c).join('') : v) // (full #rrggbb: what the player can blend)
  : typeof v === 'string' && (/^#[0-9a-f]{8}$/i.test(v) || /^rgba?\([\d.,\s%]+\)$/i.test(v)) ? v : d);
const clip = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
const range = (v, lo, hi) => (Array.isArray(v) && v.length >= 2 ? [num(v[0], 0, lo, hi), num(v[1], 0, lo, hi)].sort((a, b) => a - b) : null);
const EASES = { in: 'easeIn', easein: 'easeIn', out: 'easeOut', easeout: 'easeOut', inout: 'easeInOut', easeinout: 'easeInOut' };

// a flowing curve through the points (Catmull-Rom), as more points
function smooth(pts, closed) {
  const n = pts.length; if (n < 3 || n > 80) return pts;
  const at = i => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]), out = [], k = n > 30 ? 3 : 6;
  for (let i = 0; i < (closed ? n : n - 1); i++) { const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    for (let j = 0; j < k; j++) { const t = j / k, f = q => Math.round(5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t)) / 10; out.push([f(0), f(1)]); } }
  if (!closed) out.push(pts[n - 1]);
  return out;
}
// "land": hills, sea, snow or mountains across the whole stage -> a shape that slides if it drifts
function land(o, secs) {
  const y = num(o.y, 520, -200, H + 100), rise = num(o.rise, 40, 0, 600), bumps = num(o.bumps, 4, 1, 40), go = num(o.drift, 0, -400, 400) * secs, far = Math.min(2600, Math.abs(go)), half = W / 2 + far / 2 + 40;
  const wide = half * 2, n = Math.max(1, Math.round(bumps * wide / W)), step = wide / n, ph = y * 0.013 + bumps, top = [], vary = i => 0.65 + 0.35 * Math.sin(i * 2.4 + ph); // (bumps of different heights, the same every time)
  for (let i = 0; i <= n; i++) { const x = -half + i * step; if (rise) top.push([x, -rise * vary(i) * (o.jagged ? 1 : 0.5)]); if (i < n && rise) top.push([x + step * (o.jagged ? 0.45 + 0.15 * Math.sin(i + ph) : 0.5), o.jagged ? 0 : rise * 0.5 * vary(i + 1)]); }
  if (!rise) top.push([-half, 0], [half, 0]);
  const edge = o.jagged || !rise ? top : smooth(top, false).map(p => [Math.round(p[0]), Math.round(p[1])]);
  const down = H + 260 - Math.min(y, H), keys = (Array.isArray(o.keys) ? o.keys : []).filter(k => k && k.y != null).map(k => ({ t: k.t, y: k.y, ease: k.ease, hold: k.hold }));
  if (go && !keys.length) keys.push({ t: secs, x: W / 2 + Math.sign(go) * far / 2, ease: 'linear' });
  return { type: 'shape', x: W / 2 - Math.sign(go) * far / 2, y, fill: o.fill, alpha: o.alpha, in: o.in, out: o.out, keys, points: edge.concat([[half, down], [-half, down]]), closed: true };
}

function cleanObject(o, secs, clips, problems, where) {
  if (!o || !['rect', 'ellipse', 'shape', 'text', 'clip', 'land'].includes(o.type)) return null;
  if (o.type === 'land') return clips ? cleanObject(land(o, secs), secs, clips, problems, where) : null;
  const r = { type: o.type, x: num(o.x, 0), y: num(o.y, 0), rotation: num(o.rotation, 0, -36000, 36000), alpha: num(o.alpha, 1, 0, 1),
    sx: num(o.scale, 1, -40, 40) * num(o.scaleX, 1, -40, 40), sy: Math.abs(num(o.scale, 1, -40, 40)) * num(o.scaleY, 1, -40, 40) };
  if (o.type === 'clip') {
    if (!clips || !Object.prototype.hasOwnProperty.call(clips, o.clip)) { problems.push(clips ? `${where} uses the clip "${clip(o.clip, 40)}", which isn’t in "clips"` : `${where}: a clip can’t contain another clip`); return null; }
    r.clip = o.clip;
  } else {
    r.fill = o.fill === null || o.fill === 'none' ? null : color(o.fill, o.type === 'shape' && o.closed === false ? null : o.type === 'text' ? '#ffffff' : '#888888');
    r.stroke = color(o.stroke, null); r.strokeWidth = r.stroke ? num(o.strokeWidth, 3, 0, 80) : 0;
  }
  if (o.type === 'rect' || o.type === 'ellipse') { r.w = num(o.w, 40, 1); r.h = num(o.h, 40, 1); if (o.type === 'rect') r.radius = num(o.radius, 0, 0, 2000); }
  if (o.type === 'shape') {
    r.points = (Array.isArray(o.points) ? o.points : []).slice(0, 400).filter(p => Array.isArray(p)).map(p => [num(p[0], 0), num(p[1], 0)]);
    if (r.points.length < 2) return null;
    r.closed = o.closed !== false; if (o.smooth) r.points = smooth(r.points, r.closed);
  }
  if (o.type === 'text') {
    r.text = String(o.text == null ? '' : o.text).slice(0, 400); if (!r.text.trim()) return null;
    r.fontSize = num(o.fontSize, 44, 8, 500); r.font = o.font === 'Nunito' ? 'Nunito' : 'Fredoka'; r.weight = num(o.weight, r.font === 'Nunito' ? 800 : 600, 400, 900); r.wrap = num(o.wrap, 0, 0, W);
    // words that would run off the stage wrap, then shrink (about 0.56 of the font size per letter)
    if (clips) {
      const wide = () => Math.max(...r.text.split('\n').map(l => [...l].length)) * r.fontSize * 0.56;
      if (!r.wrap && wide() > W - 100) r.wrap = W - 140;
      while (r.fontSize > 20 && r.wrap && Math.ceil(wide() / r.wrap) * r.fontSize * 1.2 > H - 120) r.fontSize *= 0.9;
      r.fontSize = Math.round(r.fontSize);
    }
  }
  r.in = num(o.in, 0, 0, secs); r.out = num(o.out, secs, 0, secs); if (r.out <= r.in) { r.in = 0; r.out = secs; }
  r.keys = (Array.isArray(o.keys) ? o.keys : []).filter(k => k && Number.isFinite(+k.t)).slice(0, 60).map(k => {
    const c = { t: num(k.t, 0, 0, secs), ease: EASES[String(k.ease || 'inOut').toLowerCase()] || 'linear', hold: !!k.hold };
    ['x', 'y'].forEach(p => { if (k[p] != null) c[p] = num(k[p], r[p]); });
    if (k.rotation != null) c.rotation = num(k.rotation, 0, -36000, 36000);
    if (k.alpha != null) c.alpha = num(k.alpha, 1, 0, 1);
    if (k.fill != null && r.fill) c.fill = color(k.fill, r.fill);
    if (k.scale != null) { c.sx = num(k.scale, 1, -40, 40); c.sy = Math.abs(c.sx); }
    if (k.scaleX != null) c.sx = num(k.scaleX, 1, -40, 40) * (k.scale != null ? Math.abs(num(k.scale, 1)) : 1);
    if (k.scaleY != null) c.sy = num(k.scaleY, 1, -40, 40) * (k.scale != null ? Math.abs(num(k.scale, 1)) : 1);
    return c;
  }).sort((a, b) => a.t - b.t);
  const n = Math.floor(num(o.count, 1, 1, MAX_COPIES));
  if (n > 1) Object.assign(r, { count: n, spreadX: range(o.spreadX, -4000, 4000), spreadY: range(o.spreadY, -4000, 4000), sizes: range(o.sizes, 0.05, 10) });
  return r;
}
// is any of it on the stage at some point?
const onStage = o => { const s = o.count ? 800 : 500, at = [o].concat(o.keys.map((k, i) => ({ x: k.x != null ? k.x : (o.keys.slice(0, i).reverse().find(q => q.x != null) || o).x, y: k.y != null ? k.y : (o.keys.slice(0, i).reverse().find(q => q.y != null) || o).y })));
  const xs = at.map(p => p.x), ys = at.map(p => p.y); return Math.max(...xs) > -s && Math.min(...xs) < W + s && Math.max(...ys) > -s && Math.min(...ys) < H + s; };

function cleanSpec(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw bad('the answer isn’t a JSON object', true);
  if (raw.refused) throw Object.assign(new Error('The AI won’t make that movie: ' + clip(raw.refused, 200)), { status: 400, refused: true });
  const problems = [], clips = {};
  for (const [name, c] of Object.entries(raw.clips && typeof raw.clips === 'object' ? raw.clips : {}).slice(0, 40)) {
    const secs = num(c && c.length, 1, 0.1, 20), objects = (Array.isArray(c && c.objects) ? c.objects : []).slice(0, 80).map(o => cleanObject(o, secs, null, problems, `the clip "${clip(name, 40)}"`)).filter(Boolean);
    if (objects.length) clips[name] = { secs, objects }; else problems.push(`the clip "${clip(name, 40)}" has nothing in it`);
  }
  let total = 0, drawn = 0, moving = 0;
  const scenes = (Array.isArray(raw.scenes) ? raw.scenes : []).slice(0, MAX_SCENES).map((s, i) => {
    const secs = Math.min(num(s && s.seconds, 5, 1, 30), MAX_SECONDS - total); if (secs < 1) return null;
    const where = 'scene ' + (i + 1), list = Array.isArray(s.objects) ? s.objects : [];
    const objects = list.slice(0, 200).map(o => cleanObject(o, secs, clips, problems, where)).filter(Boolean);
    if (objects.length < 2) problems.push(`${where} has almost nothing in it`);
    const off = objects.filter(o => !onStage(o)).length; if (off > 1 && off > objects.length / 3) problems.push(`${off} objects in ${where} are never on the ${W}×${H} stage`);
    objects.forEach(o => { drawn += (o.count || 1) * (o.clip ? clips[o.clip].objects.length : 1); if (o.keys.length || o.clip) moving++; });
    total += secs;
    const bg = (Array.isArray(s.background) ? s.background : [s.background]).map(c => color(c, null)).filter(c => c && c.length === 7).slice(0, 3);
    return { name: clip(s.name, 40) || 'Scene ' + (i + 1), secs, background: bg.length ? bg : ['#16213e'], fade: s.transition !== 'cut', objects,
      sounds: (Array.isArray(s.sounds) ? s.sounds : []).filter(x => x && Game.SOUNDS.includes(x.sound)).slice(0, 20).map(x => ({ t: num(x.t, 0, 0, secs), sound: x.sound, volume: num(x.volume, 0.5, 0, 1) })) };
  }).filter(Boolean);
  if (!scenes.length) throw bad('there are no scenes', true);
  if (!moving) problems.push('nothing moves — give objects "keys", or use clips');
  if (drawn > 6000) problems.push('there is far too much on the stage at once — use fewer copies and simpler clips');
  if (problems.length) throw bad(problems.slice(0, 6).join('; '), true);
  return { title: clip(raw.title, 60) || 'My movie', description: clip(raw.description, 160), music: MOODS.includes(raw.music) ? raw.music : null, clips, scenes, seconds: total };
}

// ── the movie ──
function buildMovie(spec, name) {
  let uid = 0, seed = 7; const id = p => p + (++uid).toString(36);
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; // the same storyboard always gives the same movie
  const at = s => Math.round(s * FPS), symbols = {}, assets = {}, symOf = new Map(Object.keys(spec.clips).map((n, i) => [n, 'sym' + (i + 1)]));
  const total = spec.scenes.reduce((n, s) => n + at(s.secs), 0);

  // one drawn thing, with everything a key can change
  function thing(o, oid, s, ph) {
    const b = { id: oid, name: s.name, x: Math.round(s.x * 10) / 10, y: Math.round(s.y * 10) / 10, rotation: s.rotation, alpha: s.alpha };
    if (o.type === 'clip') { const c = spec.clips[o.clip], S = symOf.get(o.clip) + (ph == null ? '' : 'g'), k = size(c);
      return Object.assign(b, { type: 'clip', symbol: S, bw: k, bh: k, w: k * s.sx, h: k * s.sy }, ph == null ? {} : { gmode: 'loop', firstFrame: ph }); }
    const paint = { fill: s.fill, stroke: o.stroke, strokeWidth: o.strokeWidth };
    if (o.type === 'text') return Object.assign(b, { type: 'text', w: 0, h: 0, text: o.text, fontSize: Math.max(1, Math.round(o.fontSize * Math.abs(s.sy) * 10) / 10), font: `"${o.font}", system-ui, sans-serif`, weight: o.weight, fill: s.fill, align: 'center', bold: false }, o.wrap ? { wrap: Math.round(o.wrap * Math.abs(s.sy)) } : {});
    if (o.type === 'shape') { const xs = o.points.map(p => p[0]), ys = o.points.map(p => p[1]), w = Math.max(1, Math.max(...xs) - Math.min(...xs)), h = Math.max(1, Math.max(...ys) - Math.min(...ys));
      return Object.assign(b, paint, { type: 'path', w: w * s.sx, h: h * s.sy, w0: w, h0: h, closed: o.closed, points: o.points }); }
    return Object.assign(b, paint, { type: o.type, w: o.w * s.sx, h: o.h * s.sy }, o.type === 'rect' ? { radius: o.radius * Math.min(Math.abs(s.sx), Math.abs(s.sy)) } : {});
  }
  // how far a clip's drawing reaches (for selecting it in the studio)
  const size = c => Math.round(2 * Math.max(20, ...c.objects.map(o => Math.max(Math.abs(o.x), Math.abs(o.y)) + (o.type === 'shape' ? Math.max(...o.points.map(p => Math.max(Math.abs(p[0]), Math.abs(p[1])))) : o.type === 'text' ? o.fontSize : Math.max(o.w || 0, o.h || 0) / 2))));
  // one object (and its copies) -> layers; `from` = the frame its scene starts on
  function layersFor(o, from, secs, no, loop) {
    const label = (o.type === 'text' ? '“' + o.text.replace(/\s+/g, ' ').slice(0, 18) + '”' : o.clip || o.type), out = [];
    const start = from + at(o.in), end = Math.max(start + 1, from + (o.out >= secs ? at(secs) : at(o.out))), len = o.clip ? Math.max(1, at(spec.clips[o.clip].secs)) : 0;
    const copies = Array.from({ length: o.count || 1 }, (_, i) => { const r = q => (q ? q[0] + rnd() * (q[1] - q[0]) : 0); return { oid: id('o'), dx: r(o.spreadX), dy: r(o.spreadY), k: o.sizes ? r(o.sizes) : 1, ph: o.count && len ? 1 + Math.floor(rnd() * len) : null, name: label.replace(/\W+/g, '') + no + (o.count ? '_' + i : '') }; });
    const state = { x: o.x, y: o.y, rotation: o.rotation, alpha: o.alpha, sx: o.sx, sy: o.sy, fill: o.fill };
    const draw = (c, s) => thing(o, c.oid, Object.assign({}, s, { x: s.x + c.dx, y: s.y + c.dy, sx: s.sx * c.k, sy: s.sy * c.k, name: c.name }), c.ph);
    // its poses: [frame, state, ease into it, jump]
    const poses = [[start, Object.assign({}, state), 'linear', true]]; let s = Object.assign({}, state);
    for (const k of o.keys) {
      const f = from + at(k.t); s = Object.assign({}, s); ['x', 'y', 'rotation', 'alpha', 'sx', 'sy', 'fill'].forEach(p => { if (k[p] !== undefined) s[p] = k[p]; });
      let last = poses[poses.length - 1];
      if (s.sx * last[1].sx < 0 && f > last[0] + 1 && !k.hold) { last = [last[0] + 1, Object.assign({}, last[1], { sx: -last[1].sx }), 'linear', true]; poses.push(last); } // turning round: flip at once, rather than squeezing paper-thin on the way
      if (f <= last[0]) last[1] = s; // before it appears, or two poses on one frame: the later wins
      else if (f >= end) { if (f > end - 1 && last[0] < end - 1) poses.push([end - 1, s, k.ease, k.hold]); break; } // the last pose, on the last frame it's shown
      else poses.push([f, s, k.ease, k.hold]);
    }
    const keys = {}; if (start > 0) keys[0] = { objects: [], tween: false, ease: 'linear' };
    poses.forEach(([f, st], i) => { const nx = poses[i + 1]; keys[f] = { objects: copies.map(c => draw(c, st)), tween: !!(nx && !nx[3]), ease: nx ? nx[2] : 'linear' }; });
    out.push({ id: id('L'), name: label, visible: true, locked: false, length: end, keys });
    return out;
  }

  // clips -> movie-clip symbols that loop on their own, plus a version whose copies can start anywhere in the loop
  const copied = new Set(spec.scenes.flatMap(s => s.objects.filter(o => o.clip && o.count).map(o => o.clip)));
  const used = new Set(spec.scenes.flatMap(s => s.objects.filter(o => o.clip).map(o => o.clip)));
  for (const n of used) {
    const c = spec.clips[n], layers = c.objects.flatMap((o, i) => layersFor(o, 0, c.secs, i)).reverse();
    const S = symOf.get(n); symbols[S] = { id: S, kind: 'clip', name: n, layers, labels: {}, actions: {} };
    if (copied.has(n)) symbols[S + 'g'] = { id: S + 'g', kind: 'graphic', name: n + ' (copies)', layers, labels: {}, actions: {} };
  }

  const back = [], mid = [], labels = {}, cover = {}, sfx = {}; let from = 0, no = 0;
  const shade = (f, a, tween, fill) => { cover[f] = { objects: [{ id: 'fade', name: 'fade', type: 'rect', x: W / 2, y: H / 2, w: W + 40, h: H + 40, rotation: 0, alpha: a, fill, stroke: null, strokeWidth: 0, radius: 0 }], tween, ease: 'linear' }; };
  spec.scenes.forEach((s, i) => {
    const len = at(s.secs), bg = s.background, strips = [], N = bg.length > 1 ? 48 : 1;
    const mix = (a, b, t) => '#' + [1, 3, 5].map(q => Math.round(parseInt(a.slice(q, q + 2), 16) * (1 - t) + parseInt(b.slice(q, q + 2), 16) * t).toString(16).padStart(2, '0')).join('');
    for (let n = 0; n < N; n++) { const u = N > 1 ? n / (N - 1) * (bg.length - 1) : 0, a = Math.min(bg.length - 1, Math.floor(u)), top = n * H / N; // (a gradient is a stack of strips, each running to the bottom so no seams show)
      strips.push({ id: id('b'), name: 'sky' + i + '_' + n, type: 'rect', x: W / 2, y: (top + H) / 2, w: W + 4, h: H - top + 4, rotation: 0, alpha: 1, fill: mix(bg[a], bg[Math.min(bg.length - 1, a + 1)], u - a), stroke: null, strokeWidth: 0, radius: 0 }); }
    back.push({ id: id('L'), name: s.name + ' · background', visible: true, locked: true, length: from + len, keys: Object.assign(from ? { 0: { objects: [], tween: false, ease: 'linear' } } : {}, { [from]: { objects: strips, tween: false, ease: 'linear' } }) });
    s.objects.forEach(o => mid.push(...layersFor(o, from, s.secs, ++no)));
    if (s.fade && i) { const q = Math.min(12, Math.floor(len / 4)); shade(from - 9, 0, true, '#000000'); shade(from, 1, true, '#000000'); shade(from + q, 0, false, '#000000'); }
    s.sounds.forEach(x => { let f = Math.min(total - 1, from + at(x.t)); while (sfx[f] && f < total - 1) f++; sfx[f] = { objects: [], tween: false, ease: 'linear', sound: { asset: 'snd_' + x.sound, sync: 'event', volume: x.volume } }; assets['snd_' + x.sound] = { id: 'snd_' + x.sound, kind: 'audio', name: x.sound, src: Game.sfx()[x.sound], w: 0, h: 0, duration: 0.5 }; });
    labels[from] = s.name.replace(/[^\w -]/g, '') || 'Scene ' + (i + 1); from += len;
  });
  const top = [];
  if (Object.keys(cover).length) { if (!cover[0]) cover[0] = { objects: [], tween: false, ease: 'linear' }; top.push({ id: id('L'), name: 'Fades', visible: true, locked: true, length: total, keys: cover }); }
  if (Object.keys(sfx).length) { if (!sfx[0]) sfx[0] = { objects: [], tween: false, ease: 'linear' }; top.push({ id: id('L'), name: 'Sounds', visible: true, locked: false, length: total, keys: sfx }); }
  if (spec.music) { const m = tune(spec.music); assets.music = { id: 'music', kind: 'audio', name: 'music (' + spec.music + ')', src: m.src, w: 0, h: 0, duration: m.duration };
    top.push({ id: id('L'), name: 'Music', visible: true, locked: false, length: total, keys: { 0: { objects: [], tween: false, ease: 'linear', sound: { asset: 'music', sync: 'stream', loop: true, volume: 0.35 } } } }); }
  return {
    name, width: W, height: H, fps: FPS, bg: '#000000', loop: true,
    webfonts: [{ family: 'Fredoka', weights: [500, 600, 700] }, { family: 'Nunito', weights: [400, 700, 800, 900] }],
    design: { kind: 'movie', poster: poster(spec, total) }, labels, actions: {}, symbols, assets,
    layers: [...top, ...mid.reverse(), ...back],
  };
}
// the frame that stands for the movie in lists: the middle of its longest scene
function poster(spec, total) {
  let f = 0, best = 0, where = 0; for (const s of spec.scenes) { if (s.secs > best) { best = s.secs; where = f + Math.round(s.secs * FPS * 0.55); } f += Math.round(s.secs * FPS); }
  return Math.min(total - 1, where);
}

// ── asking Claude ──
async function ask(messages) {
  if (!Anthropic || !process.env.ANTHROPIC_API_KEY) throw Object.assign(new Error('AI generation is not available on this server.'), { status: 503 });
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const msg = await client.messages.stream({ model: MODEL(), max_tokens: 32000, system: RULES, messages }).finalMessage(); // streamed: a storyboard is a long answer
  return { text: (msg.content.find(c => c.type === 'text') || {}).text || '', cut: msg.stop_reason === 'max_tokens' };
}
function parse(text, cut) {
  const t = String(text || ''), a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (cut) throw bad('the answer was too long and got cut off — make it more compact', true);
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { throw bad('the answer isn’t valid JSON (' + e.message + ')', true); }
}
// storyboard -> checks -> up to two repair rounds; -> { spec, raw } (raw = as the AI wrote it, for "change it")
async function withRepair(messages, onStep) {
  let problem = null;
  for (let round = 0; round <= 2; round++) {
    const { text, cut } = await ask(messages);
    try { const raw = parse(text, cut), spec = cleanSpec(raw); onStep && onStep('Animating it…'); return { spec, raw }; }
    catch (e) { if (!e.fixable) throw e; problem = e.message; console.warn('[movies] storyboard', round + 1 + ':', problem.slice(0, 300)); }
    if (round === 2) break;
    onStep && onStep('Fixing a few things in the storyboard…');
    messages = messages.concat([{ role: 'assistant', content: text.slice(0, 120000) || '{}' },
      { role: 'user', content: `That storyboard has a problem: ${problem}\n\nFix it and send the COMPLETE corrected JSON again, nothing else.` }]);
  }
  throw Object.assign(new Error('The AI’s storyboard didn’t work out. Please try again — or describe your movie a little differently.'), { status: 502 });
}
function createMovie({ prompt, title, length }, onStep) {
  return withRepair([{ role: 'user', content: `Make this movie${title ? ' (the member called it "' + title + '")' : ''}. It should run about ${LENGTHS[length] || LENGTHS.medium} seconds in total.\n\n${prompt}` }], onStep);
}
function changeMovie({ raw, request }, onStep) {
  return withRepair([{ role: 'user', content: `Here is the current movie:\n\n${JSON.stringify(raw)}\n\nThe member wants this change:\n${request}\n\nKeep everything else that works. Send the COMPLETE updated JSON, nothing else.` }], onStep);
}

module.exports = { createMovie, changeMovie, buildMovie, cleanSpec, parse, LENGTHS, MOODS, RULES, W, H, FPS };
