// Games on our-stuff.ca (our-stuff.ca/games/<slug>): Claude designs a Flash2 game from a member's prompt
// (and changes it on request). It answers with a game SPEC — named objects (shapes, text, emoji sprites,
// pools of bullets / enemies…) and one game script written against the Flash2 player's scripting API —
// and buildMovie() turns that into a real Flash2 movie, played like every other on the site.
//
// Before a game is published its script is actually run here, in a simulated Flash2 player, for ten
// seconds of pretend play (keys, clicks, taps). A crash, a runaway loop or a missing object goes back to
// Claude to fix (up to two rounds) — in the real player, an error in onEnterFrame would freeze the game.
const { practice } = require('./practiceRun');
let Anthropic; try { Anthropic = require('@anthropic-ai/sdk'); } catch (e) {}

const GENRES = ['Arcade', 'Action', 'Puzzle', 'Platformer', 'Shooter', 'Racing', 'Sports', 'Strategy', 'Word', 'Music', 'Casual', 'Other'];
const SOUNDS = ['blip', 'coin', 'jump', 'shoot', 'explode', 'hit', 'powerup', 'bonus', 'win', 'lose', 'tick', 'flap'];
const W = 1280, H = 720, FPS = 60, MAX_OBJECTS = 400, MAX_SCRIPT = 80000;
const MODEL = () => process.env.GAME_AI_MODEL || process.env.AI_MODEL || 'claude-sonnet-4-6';

const RULES = `You are a game designer-developer for our-stuff.ca, a Canadian social site. Members describe a game; you make it as a Flash2 movie — Flash2 is the site's own Flash-style player. Make it genuinely fun, polished and good-looking.

Answer in EXACTLY this format — two blocks, nothing else (no markdown fences):
<game-json>
{
  "title": "short catchy title, max 40 chars",
  "genre": "one of: ${GENRES.join(', ')}",
  "description": "one sentence that makes people want to play, max 140 chars",
  "howToPlay": "controls and goal in 1–3 short sentences — keyboard AND touch",
  "background": "#hex stage colour",
  "objects": [ ...every thing on stage, see below... ]
}
</game-json>
<game-script>
...the game's JavaScript, as plain code (not a string), see below...
</game-script>

THE STAGE is ${W}×${H} (x right, y down). It scales to fit any screen, including phones held sideways.

OBJECTS — each needs a unique "name" (letters, digits, _). x/y is the CENTRE. Objects later in the list are drawn on top.
- {"name","type":"rect","x","y","w","h","fill","stroke","strokeWidth","radius","rotation","alpha","visible"}
- {"name","type":"ellipse","x","y","w","h","fill","stroke","strokeWidth","alpha","visible"}
- {"name","type":"shape","x","y","points":[[x,y],...] around (0,0),"fill","stroke","strokeWidth","closed":true} — polygons: ships, stars, arrows, spikes…
- {"name","type":"text","x","y","text","fontSize","fill","font":"Fredoka|Nunito","weight":400-900,"align":"center|left|right","wrap": max width or 0,"alpha","visible"} — also great for EMOJI sprites ("text":"🐸")
- POOLS: add "count": N to make N copies named name0…name(N-1) (e.g. "bullet" with count 30 → bullet0…bullet29). Things that appear and disappear (bullets, enemies, coins, particles) MUST be pools, hidden ("visible": false) or off-stage until used — objects can't be created or destroyed while playing.
- Optional "onClick": "code" runs when that object is clicked or tapped (same API as the script).
- At most ${MAX_OBJECTS} objects in total after pools are counted. Colours as "#rrggbb" (or "rgba(...)").

THE SCRIPT runs once when the game opens, then drives everything from onEnterFrame. The Flash2 API (globals):
- obj("name") -> the object: read/write x, y, w, h, rotation (degrees), alpha (0–1), visible, fill, stroke, strokeWidth, text, fontSize; obj("name").hitTestPoint(px, py) -> true if that point is inside it.
- hitTest("nameA", "nameB") -> true if the two objects' bounding boxes overlap (hidden objects never hit).
- onEnterFrame(function () { ... }) — called ${FPS} times a second (fixed step: move things a fixed amount per frame). If this function ever throws, the game freezes, so guard everything.
- isKeyDown(key) — key names like a browser's KeyboardEvent.key: "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " " (space), "Enter", "a", "d", "w", "s" (check "A" too — Shift changes it).
- mouseX, mouseY (stage coordinates), mouse.down (true while the mouse/finger is pressed). There is ONE pointer: for on-screen touch buttons check mouse.down && obj("btnLeft").hitTestPoint(mouseX, mouseY) every frame (hold-to-move), and detect a fresh tap as mouse.down becoming true.
- random(a, b) -> number between a and b. Math is available.
- playSound(name, { volume: 0..1 }) with name one of: ${SOUNDS.join(', ')}. stopAllSounds().
- vars — an object for state if you like (plain local variables and functions in the script work too).
- No DOM, no alert/prompt, no timers (count frames instead), no network, no storage (keep the high score in a variable).

THE GAME MUST HAVE: a title screen (title, how to play, "Press SPACE or TAP to start"), the game, a game-over/win screen with the score and "SPACE or TAP to play again" (reset everything properly), a score and best score on screen, a difficulty curve, juicy feedback (particle pools, flashes, small shakes, sounds). Fully playable with keyboard AND with touch only — if it needs directions, add big semi-transparent on-screen buttons near the bottom corners (shown on the title screen too, so phone players see them). Keep text readable (fontSize ≥ 24 for anything important). Use a coherent, attractive palette.

Write clean, careful JavaScript: declare every variable, keep pool bookkeeping in arrays, never index past a pool's size, no infinite loops.

KEEP IT COMPACT — this matters: the whole answer must stay under about 7,000 tokens. Script under 18,000 characters; describe repeated things ONCE as pools ("count"), never list copies one by one; position pool members from the script; no comments beyond a few short ones; no unused code.

Make it ORIGINAL: give the game its own title, characters and look — never use the names, characters or exact designs of existing commercial games (if a member names one, make an original game inspired by the idea, with a different title).

Content: keep it suitable for a general audience (cartoon action is fine). If the request asks for hateful, sexual, graphically violent, harassing or real-person-targeting content, answer only <game-json>{"refused": "a short, kind reason"}</game-json>.`;

// ── sound effects, made here (tiny WAVs inside the movie) ──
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
  const sweep = (secs, f0, f1, vol, decay, shape) => { let ph = 0; return wav(secs, (t, u) => { ph += 2 * Math.PI * (f0 + (f1 - f0) * u) / 22050; const s = shape === 'sq' ? Math.sign(Math.sin(ph)) * 0.6 : Math.sin(ph); return s * vol * Math.exp(-u * decay); }); };
  const noise = (secs, vol, decay, lpK) => { let lp = 0; return wav(secs, (t, u) => { lp += (Math.random() * 2 - 1 - lp) * lpK; return lp * vol * Math.exp(-u * decay); }); };
  const notes = (list, step, vol) => wav(list.length * step + 0.25, t => list.reduce((s, f, i) => s + (t > i * step ? Math.sin(2 * Math.PI * f * (t - i * step)) * vol * Math.exp(-(t - i * step) * 6) : 0), 0));
  SFX = {
    blip: sweep(0.08, 900, 1500, 0.4, 4), coin: notes([988, 1319], 0.07, 0.3), jump: sweep(0.18, 300, 750, 0.4, 3, 'sq'),
    shoot: sweep(0.12, 1400, 300, 0.3, 5, 'sq'), explode: noise(0.5, 0.8, 4, 0.12), hit: noise(0.18, 0.6, 7, 0.35),
    powerup: notes([523, 659, 784, 1047], 0.06, 0.25), bonus: notes([1319, 1976], 0.09, 0.3), win: notes([523, 659, 784, 1047, 1319], 0.11, 0.25),
    lose: sweep(0.7, 440, 110, 0.4, 2.5, 'sq'), tick: sweep(0.03, 2000, 2000, 0.3, 8), flap: sweep(0.12, 300, 800, 0.35, 5),
  };
  return SFX;
}

// ── the spec -> clean objects + script (or throws) ──
const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,40}$/;
const num = (v, d, lo = -1e5, hi = 1e5) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
const color = (v, d) => (typeof v === 'string' && (/^#[0-9a-f]{3,8}$/i.test(v) || /^rgba?\([\d.,\s%]+\)$/i.test(v)) ? v : d);
function cleanSpec(raw) {
  if (!raw || typeof raw !== 'object') throw bad('The AI’s game came back unreadable — please try again.');
  if (raw.refused) throw Object.assign(new Error('The AI won’t make that game: ' + String(raw.refused).slice(0, 200)), { status: 400, refused: true });
  const clip = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const script = String(raw.script || '');
  if (script.length < 200) throw bad('The AI’s game came back without its code — please try again.', true);
  if (script.length > MAX_SCRIPT) throw bad('That game came out too big — try asking for something a little simpler.');
  const objects = [], names = new Set();
  for (const o of (Array.isArray(raw.objects) ? raw.objects : [])) {
    if (!o || !NAME_RE.test(o.name || '') || !['rect', 'ellipse', 'shape', 'text'].includes(o.type)) continue;
    const count = o.count != null ? Math.max(1, Math.min(200, Math.floor(num(o.count, 1)))) : 0;
    for (let i = 0; i < (count || 1); i++) {
      const name = count ? o.name + i : o.name;
      if (names.has(name)) continue; names.add(name);
      objects.push(Object.assign({}, o, { name }));
      if (objects.length > MAX_OBJECTS) throw bad(`That game uses more than ${MAX_OBJECTS} objects — try something a little simpler.`, true);
    }
  }
  if (!objects.length) throw bad('The AI’s game came back without anything on stage — please try again.', true);
  return { title: clip(raw.title, 40), genre: GENRES.includes(raw.genre) ? raw.genre : 'Other', description: clip(raw.description, 140), howToPlay: clip(raw.howToPlay, 400),
    background: color(raw.background, '#101522'), objects, script,
    source: (Array.isArray(raw.objects) ? raw.objects : []).slice(0, MAX_OBJECTS) }; // as the AI wrote them (pools unexpanded) — for "change it"
}
function bad(message, fixable) { return Object.assign(new Error(message), { status: 502, fixable: !!fixable }); }

// ── the movie ──
let uid = 0; const nid = p => p + (++uid).toString(36) + Date.now().toString(36).slice(-3);
function flashObject(o) {
  const base = { id: nid('g'), name: o.name, x: num(o.x, W / 2), y: num(o.y, H / 2), rotation: num(o.rotation, 0), alpha: num(o.alpha, 1, 0, 1) };
  if (o.visible === false) base.visible = false;
  if (o.onClick) base.onClick = String(o.onClick).slice(0, 4000);
  const paint = { fill: o.fill === null ? null : color(o.fill, '#ffffff'), stroke: color(o.stroke, null), strokeWidth: num(o.strokeWidth, o.stroke ? 2 : 0, 0, 60) };
  if (o.type === 'text') return Object.assign(base, { type: 'text', w: 0, h: 0, text: String(o.text == null ? '' : o.text).slice(0, 600), fontSize: num(o.fontSize, 28, 4, 400),
    font: o.font === 'Nunito' ? '"Nunito", system-ui, sans-serif' : '"Fredoka", system-ui, sans-serif', weight: num(o.weight, o.font === 'Nunito' ? 700 : 600, 100, 900),
    fill: color(o.fill, '#ffffff'), align: ['left', 'right'].includes(o.align) ? o.align : 'center', ...(num(o.wrap, 0) > 0 ? { wrap: num(o.wrap, 0, 0, 4000) } : {}), bold: false });
  if (o.type === 'shape') {
    const pts = (Array.isArray(o.points) ? o.points : []).slice(0, 64).map(p => [num(p && p[0], 0, -4000, 4000), num(p && p[1], 0, -4000, 4000)]);
    if (pts.length < 2) pts.push([-10, -10], [10, 10]);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), w = Math.max(1, Math.max(...xs) - Math.min(...xs)), h = Math.max(1, Math.max(...ys) - Math.min(...ys));
    return Object.assign(base, paint, { type: 'path', w, h, w0: w, h0: h, closed: o.closed !== false, points: pts });
  }
  return Object.assign(base, paint, { type: o.type, w: num(o.w, 40, 0, 8000), h: num(o.h, 40, 0, 8000) }, o.type === 'rect' ? { radius: num(o.radius, 0, 0, 2000) } : {});
}
function buildMovie(spec, name) {
  const SX = sounds(), assets = {};
  SOUNDS.forEach(n => { assets['snd_' + n] = { id: 'snd_' + n, kind: 'audio', name: n, src: SX[n], w: 0, h: 0, duration: 0.5 }; });
  return {
    name, width: W, height: H, fps: FPS, bg: spec.background, loop: false, captureTouch: true,
    webfonts: [{ family: 'Fredoka', weights: [500, 600, 700] }, { family: 'Nunito', weights: [400, 700, 800, 900] }],
    design: { kind: 'game', genre: spec.genre }, labels: { 0: 'game' }, actions: { 0: spec.script + '\n;stop();' }, symbols: {}, assets,
    layers: [{ id: nid('L'), name: 'Game', visible: true, locked: false, length: 1, keys: { 0: { objects: spec.objects.map(flashObject), tween: false, ease: 'linear' } } }],
  };
}

// ── the practice run: the script in a simulated Flash2 player, ten seconds of pretend play ──
const SIM = `
var __names = new Set(__objs.map(function (o) { return o.name; })), __state = {}, __missing = new Set(), __frames = 0, __fn = null, __clickables = [];
__objs.forEach(function (o) { __state[o.name] = Object.assign({}, o); if (o.onClick) __clickables.push(o.name); });
function __size(s) { if (s.type === 'text') { var lines = String(s.text || '').split('\\n'); var w = s.wrap || Math.max.apply(null, lines.map(function (l) { return l.length; })) * (s.fontSize || 20) * 0.6; return [w, lines.length * (s.fontSize || 20) * 1.2]; } return [Math.abs(s.w || 0), Math.abs(s.h || 0)]; }
var __proxies = {};
function obj(n) {
  n = String(n);
  if (__proxies[n]) return __proxies[n];
  var px = { name: n }, has = __names.has(n);
  ['x', 'y', 'w', 'h', 'rotation', 'alpha', 'fill', 'stroke', 'strokeWidth', 'text', 'fontSize', 'visible', 'letterSpacing'].forEach(function (p) {
    Object.defineProperty(px, p, { get: function () { if (!has) { __missing.add(n); return undefined; } var v = __state[n][p]; return p === 'visible' ? v !== false : v; },
      set: function (v) { if (!has) { __missing.add(n); return; } __state[n][p] = v; }, enumerable: true });
  });
  px.exists = function () { return has; };
  px.hitTestPoint = function (x, y) { if (!has) { __missing.add(n); return false; } var s = __state[n]; if (s.visible === false) return false; var z = __size(s); return Math.abs(x - s.x) <= z[0] / 2 && Math.abs(y - s.y) <= z[1] / 2; };
  ['play', 'stop', 'gotoAndPlay', 'gotoAndStop', 'nextFrame', 'prevFrame', 'reset', 'onEnterFrame'].forEach(function (k) { px[k] = function () {}; });
  return (__proxies[n] = px);
}
function hitTest(a, b) {
  if (!__names.has(a)) __missing.add(a); if (!__names.has(b)) __missing.add(b);
  var A = __state[a], B = __state[b]; if (!A || !B || A.visible === false || B.visible === false) return false;
  var za = __size(A), zb = __size(B); return Math.abs(A.x - B.x) * 2 < za[0] + zb[0] && Math.abs(A.y - B.y) * 2 < za[1] + zb[1];
}
var __keys = {}, mouse = { x: 640, y: 360, down: false }, vars = {}, width = ${W}, height = ${H}, keys = __keys, locals = {};
Object.defineProperty(this, 'mouseX', { get: function () { return mouse.x; } });
Object.defineProperty(this, 'mouseY', { get: function () { return mouse.y; } });
function isKeyDown(k) { return !!__keys[k]; }
function onEnterFrame(fn) { __fn = typeof fn === 'function' ? fn : null; }
function random(a, b) { if (b === undefined) { b = a; a = 0; } return a + Math.random() * (b - a); }
function playSound() { return { stop: function () {} }; } function stopSound() {} function stopAllSounds() {} function trace() {}
function stop() {} function play() {} function gotoAndPlay() {} function gotoAndStop() {} function nextFrame() {} function prevFrame() {}
function getURL() {} function post() { return Promise.resolve({ ok: false, data: {} }); } function emit() {} function on() {}
var alert = function () {}, prompt = function () {}, confirm = function () {};
function __run(code, where) { try { (new Function(code)).call(this); } catch (e) { throw new Error(where + ': ' + (e && e.message)); } }
`;
async function simulate(spec) {
  const objs = spec.objects.map(o => Object.assign({}, o));
  const plan = [ // pretend play: [from frame, keys down, mouse {x,y,down}]
    [5, [' '], null], [12, [], null], [20, [' ', 'Enter'], { x: 640, y: 400, down: true }], [26, [], { x: 640, y: 400, down: false }],
    [40, ['ArrowRight', 'd'], null], [100, ['ArrowLeft', 'a'], null], [160, ['ArrowUp', 'w', ' '], null], [190, ['ArrowDown', 's'], null],
    [220, [], { x: 120, y: 640, down: true }], [260, [], { x: 1160, y: 640, down: true }], [300, [], { x: 640, y: 200, down: true }], [306, [], { x: 640, y: 200, down: false }],
    [320, ['ArrowRight', ' '], { x: 900, y: 500, down: false }], [380, ['ArrowLeft'], { x: 300, y: 300, down: true }], [440, [' ', 'ArrowUp'], { x: 300, y: 300, down: false }],
    [500, ['Enter', 'ArrowRight'], { x: 640, y: 360, down: true }], [520, [], { x: 640, y: 360, down: false }], [560, [' '], null], [600, [], null],
  ];
  const js = JSON.stringify;
  const code = `var __objs = ${js(objs)}, __script = ${js(spec.script)}, __plan = ${js(plan)};` + SIM + `
JSON.stringify((function () {
  try { (new Function('__api', 'with(__api){\\n' + __script + '\\n}'))(this); } catch (e) { return { error: 'when the game starts: ' + e.message }; }
  var plan = __plan, pi = 0, lastDown = false;
  for (var f = 0; f < 660; f++) {
    while (pi < plan.length && plan[pi][0] <= f) { var k = plan[pi][1]; for (var kk in __keys) __keys[kk] = false; k.forEach(function (x) { __keys[x] = true; }); if (plan[pi][2]) { mouse.x = plan[pi][2].x; mouse.y = plan[pi][2].y; mouse.down = plan[pi][2].down; } pi++; }
    if (mouse.down && !lastDown) for (var c = 0; c < __clickables.length; c++) { var n = __clickables[c]; if (obj(n).hitTestPoint(mouse.x, mouse.y)) { try { (new Function('__api', 'with(__api){\\n' + __state[n].onClick + '\\n}'))(this); } catch (e) { return { error: 'when "' + n + '" is clicked: ' + e.message }; } } }
    lastDown = mouse.down;
    if (__fn) { try { __fn.call(this); } catch (e) { return { error: 'in onEnterFrame (after ' + (f / 60).toFixed(1) + ' seconds of play): ' + e.message }; } }
  }
  return { error: null, ran: !!__fn, missing: Array.from(__missing).slice(0, 12) };
}).call(this))`;
  try {
    const r = JSON.parse(await practice(code, 4000)); // (in a process of its own: lib/practiceRun.js)
    if (r.error) return r.error;
    if (!r.ran) return 'the script never calls onEnterFrame, so nothing moves';
    if (r.missing.length) return 'the script uses objects that don’t exist: ' + r.missing.map(n => '"' + n + '"').join(', ') + ' (define them in "objects", or fix the names / pool sizes)';
    return null;
  } catch (e) {
    if (e.broken) throw Object.assign(new Error('The game tester isn’t working right now. Please try again later.'), { status: 503, cause: e });
    return /timed out/i.test(e.message) ? 'the game froze — a loop never ends (seconds of play took too long to run)' : 'the script could not run: ' + e.message;
  }
}

// ── asking Claude ──
async function ask(messages) {
  if (!Anthropic || !process.env.ANTHROPIC_API_KEY) throw Object.assign(new Error('AI generation is not available on this server.'), { status: 503 });
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const msg = await client.messages.stream({ model: MODEL(), max_tokens: 12000, temperature: 0.8, system: RULES, messages }).finalMessage(); // streamed: a whole game is a long answer
  return (msg.content.find(c => c.type === 'text') || {}).text || '';
}
// <game-json>{…}</game-json> + <game-script>…</game-script> -> the raw spec (script kept as plain code, so no escaping to get wrong)
function parseJSON(text) {
  text = String(text || '');
  const j = /<game-json>\s*([\s\S]*?)\s*<\/game-json>/i.exec(text), s = /<game-script>\s*([\s\S]*?)\s*(<\/game-script>|$)/i.exec(text);
  const body = j ? j[1].replace(/^```(?:json)?\s*|\s*```$/g, '') : (text.match(/\{[\s\S]*\}/) || [''])[0];
  let raw;
  try { raw = JSON.parse(body); } catch (e) { throw bad('the <game-json> block is not valid JSON (' + e.message + ')', true); }
  if (raw && !raw.refused && s) raw.script = s[1].replace(/^```(?:js|javascript)?\s*|\s*```$/g, '');
  if (raw && !raw.refused && s && !/<\/game-script>/i.test(text)) throw bad('the answer was cut off before </game-script>', true);
  return raw;
}
const asText = spec => `<game-json>\n${JSON.stringify({ title: spec.title, genre: spec.genre, description: spec.description, howToPlay: spec.howToPlay, background: spec.background, objects: spec.source || spec.objects })}\n</game-json>\n<game-script>\n${spec.script}\n</game-script>`;
// design -> practice run -> up to two repair rounds; onStep(text) reports progress
async function withRepair(messages, onStep) {
  let text = await ask(messages), spec = null, problem = null;
  for (let round = 0; round <= 2; round++) {
    try { spec = cleanSpec(parseJSON(text)); problem = null; } catch (e) { if (!e.fixable) throw e; problem = e.message; spec = null; }
    if (spec) { onStep && onStep('Test-playing it…'); problem = await simulate(spec); }
    if (!problem) return spec;
    if (round === 2) break;
    onStep && onStep('Fixing a bug it found while testing…');
    messages = messages.concat([{ role: 'assistant', content: text.slice(0, 150000) },
      { role: 'user', content: `Test-playing that game found a problem: ${problem}\n\nFix it and send the COMPLETE corrected game again in the same two-block format (<game-json> then <game-script>), nothing else.` }]);
    text = await ask(messages);
  }
  throw Object.assign(new Error('The AI’s game had a bug it couldn’t fix (' + problem + '). Please try again — or describe it a little differently.'), { status: 502 });
}
function createGame({ prompt, title }, onStep) {
  return withRepair([{ role: 'user', content: `Make this game${title ? ' (the member called it "' + title + '")' : ''}:\n\n${prompt}` }], onStep);
}
function changeGame({ spec, request }, onStep) {
  return withRepair([{ role: 'user', content: `Here is the current game:\n\n${asText(spec)}\n\nThe member wants this change:\n${request}\n\nKeep everything else that works. Send the COMPLETE updated game in the same two-block format, nothing else.` }], onStep);
}

module.exports = { sfx: sounds, wav, flashObject, createGame, changeGame, buildMovie, cleanSpec, simulate, parse: parseJSON, asText, GENRES, SOUNDS, RULES, W, H };
