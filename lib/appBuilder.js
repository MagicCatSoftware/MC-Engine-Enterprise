// Flash2 apps from a prompt (our-stuff.ca/apps/new): Claude designs a small working app — a tip splitter, a chore
// chart, a quiz, a drawing pad… — and buildApp() turns it into a real Flash2 project, so it plays on our-stuff.ca and
// can be opened in the Flash2 studio. Like a game (lib/gameBuilder.js) it's a list of named objects plus one script;
// unlike a game it's built around buttons, text boxes and remembering what people entered (saveData / loadData).
//
// Before anyone sees it, it's test-used: a pretend visitor taps every button, types in every box, closes it and opens
// it again (simulate(), run by lib/practiceRun.js). Anything that breaks goes back to Claude, up to three times.
// When it's played it's shut in its own sandbox (server.js /flash/play, ourstuff /apps/:id/run): no account, no network.
let Anthropic; try { Anthropic = require('@anthropic-ai/sdk'); } catch (e) {}
const Game = require('./gameBuilder');
const { practice } = require('./practiceRun');

const SHAPES = { tall: { w: 720, h: 1080, label: 'Phone shape' }, wide: { w: 1280, h: 720, label: 'Wide' } };
const FPS = 30, MAX_OBJECTS = 400, MAX_SCRIPT = 80000, ROUNDS = 3;
const SOUNDS = ['blip', 'tick', 'coin', 'powerup', 'bonus', 'win', 'lose', 'hit'];
const MODEL = () => process.env.APP_AI_MODEL || process.env.MOVIE_AI_MODEL || 'claude-sonnet-5-5';

const RULES = `You are a senior app designer and developer for our-stuff.ca, a Canadian social site. Members describe an app; you build it as a Flash2 app — Flash2 is the site's own Flash-style player. Build a REAL, WORKING, USEFUL app that people tap, type in and come back to. It is never a movie, an animation or a mock-up: every button does what it says, every result is really worked out.

Answer in EXACTLY this format — two blocks, nothing else (no markdown fences):
<app-json>
{
  "title": "short name, max 40 chars",
  "description": "one sentence that says what it does for you, max 150 chars",
  "howToUse": "how to use it, 1–2 short sentences",
  "background": "#hex colour of the stage",
  "drag": true ONLY if people drag a finger in it (drawing, sliders, moving things); otherwise false,
  "objects": [ ...everything on the stage, see below... ]
}
</app-json>
<app-script>
...the app's JavaScript, as plain code (not a string), see below...
</app-script>

THE STAGE: the member's message gives its size (x right, y down). It scales to fit the screen; nothing outside it is seen and it does not scroll.

OBJECTS — each needs a unique "name" (letters, digits, _). x/y is the CENTRE. Objects later in the list are drawn on top.
- {"name","type":"rect","x","y","w","h","fill","stroke","strokeWidth","radius","alpha","visible"} — cards, buttons, bars
- {"name","type":"ellipse","x","y","w","h","fill","stroke","strokeWidth","alpha","visible"}
- {"name","type":"shape","x","y","points":[[x,y],...] around (0,0),"fill","stroke","strokeWidth","closed":true} — ticks, arrows, icons
- {"name","type":"text","x","y","text","fontSize","fill","font":"Fredoka|Nunito","weight":400-900,"align":"left|center|right","wrap": box width,"visible"} — headings in Fredoka, everything else in Nunito; emoji work well as icons. Text with "wrap" is a box of that width centred on x, and "align" places the words inside it: for left-aligned text ALWAYS give "wrap", with x = left edge + wrap / 2. Without "wrap" it is centred on x.
- {"name","type":"input","x","y","w","rows":1,"fontSize","fill": text colour,"boxFill","boxStroke","placeholder","maxLength","text","onEnter":"code"} — a real text box people type in. Its height is rows × fontSize × 1.4 + 16. "rows" over 1 makes a many-line box (no onEnter). It always sits above everything else, so hide it (visible = false) whenever something covers it.
- "onClick": "code" on any object except an input makes it a button (it runs when it's tapped). Put onClick on the rect AND give it a separate text label on top with no onClick (taps go through the label to the rect).
- "count": N makes N copies named name0…name(N-1), all in the same place until the script moves them. Use it for list rows, grid cells, keys, bars — each copy's onClick may use INDEX, which becomes its number: {"name":"rowDel","count":8,"onClick":"removeRow(INDEX)"}. Objects can't be created or destroyed while it runs, so make enough and hide what's not in use.
- At most ${MAX_OBJECTS} objects after copies are counted. Colours "#rrggbb" or "rgba(...)".

THE SCRIPT runs once when the app opens. Globals:
- obj("name") -> read/write x, y, w, h, rotation, alpha, visible, fill, stroke, strokeWidth, text, fontSize. For an input, .text is what's been typed, always a STRING; setting it changes what's in the box. .hitTestPoint(px, py) too.
- DRAWING LINES: a "shape" also has .points, which the script can set at any time: obj("stroke3").points = [[x,y],...] (a new array, or push to it). For a drawing pad or a signature make strokes as {"name":"stroke","type":"shape","x":0,"y":0,"points":[[0,0],[0,0]],"fill":null,"stroke":"#222222","strokeWidth":10,"closed":false,"count":120,"visible":false}: each finger-down uses the next one, so its points are simply stage coordinates; add a point when the finger has moved 4 or more. Never draw with dots. A line chart is one such shape. An eraser is a stroke in the paper's colour. To save drawings, round the points and stop saving past about 45,000 characters.
- Functions called from onClick / onEnter must be put on vars: vars.addItem = function () {...}; and the onClick is "vars.addItem()". Plain local variables and functions are fine inside the script, but onClick code can only see vars and the globals here.
- saveData("key", value) remembers any JSON value on this person's own device; loadData("key", fallback) gives it back next time. Save after every change worth keeping, and ALWAYS check that what loadData returns has the shape you expect. About 50,000 characters in all.
- onEnterFrame(function () {...}) runs ${FPS} times a second: use it for timers, small animations and dragging. For real time use Date.now(), not frame counts (frames pause in the background). An error in it stops it for good, so guard it.
- mouseX, mouseY, mouse.down (the finger or mouse: one pointer), isKeyDown("ArrowLeft"), random(a, b), Math, Date, JSON.
- playSound(name, { volume: 0.3 }) with: ${SOUNDS.join(', ')}. Use sparingly: a soft tap, a little win.
- There is NO network, DOM, alert, prompt, setTimeout, localStorage, login, camera or file access. Everyone who opens the app has their own private copy of the data: people cannot see each other's entries. If the idea needs live data, other people, payments or accounts, build the best version that works alone on one device (for example the member types the prices in), and never pretend otherwise or show made-up live data. The description must not promise what it can't do.

MAKE IT A GOOD APP
- Start on the useful screen, not a splash. Use separate screens (with clear tabs or a Back button) only if it needs them; show one by setting visible on its objects, with one function that updates everything from your state: vars.render().
- It must make sense when it's empty: say what to do first. Sensible starting values where that helps.
- Handle what people really do: empty boxes, letters where a number goes, "$1,200.50", zero, a full list, very long words (cut with …), tapping twice. Show a short friendly message in the app; never NaN, undefined or Infinity on screen.
- If a list can be longer than fits, add ▲ ▼ or page buttons. Anything that deletes everything asks first (with a small panel of your own).
- Numbers: Canadian style ($1,234.50). Dates like "Mon, Jan 5".
- Design like a top phone app: a calm background, cards, one accent colour, generous even spacing on a grid, strong contrast. Left and right margins at least 40. Line things up. Nothing overlaps unless it's meant to, and no words run out of their box: leave room (a letter is about 0.55 × fontSize wide).
- BIG ENOUGH FOR A PHONE: text at least 26 (main numbers 60+), buttons and inputs at least 72 high and 12 apart, input fontSize at least 30.
- The objects as you list them must already look like the first screen (that picture is the app's preview): give labels their real starting text, put copies where they go from the script, and hide what isn't on the first screen with "visible": false.
- Small touches: a button that dips or changes colour, a bar that glides, a cheerful finish. Function first.

Write clean, careful JavaScript: declare every variable, keep state in one object, never go past the end of your copies, no endless loops.
KEEP IT COMPACT: the whole answer under about 9,000 tokens, the script under 20,000 characters. Describe repeated things once with "count"; few comments; no unused code.

Make it ORIGINAL: its own name and look, never an existing app's or brand's. Keep it suitable for a general audience. Never ask for passwords, card numbers, SINs or other secrets. Health, money or legal apps do simple sums and say they're a guide, not advice. If the request asks for hateful, sexual, graphically violent, harassing, deceptive or real-person-targeting content, or a way to trick people out of information, answer only <app-json>{"refused": "a short, kind reason"}</app-json>.`;

// ── the design -> checked (or throws { status, message, fixable }) ──
const bad = (message, fixable) => Object.assign(new Error(message), { status: 502, fixable: !!fixable });
const num = (v, d, lo = -1e5, hi = 1e5) => (v !== null && v !== '' && Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
const color = (v, d) => (typeof v === 'string' && (/^#[0-9a-f]{3,8}$/i.test(v) || /^rgba?\([\d.,\s%]+\)$/i.test(v)) ? v : d);
const line = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,40}$/;

function cleanSpec(raw, shape) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw bad('the <app-json> block isn’t a JSON object', true);
  if (raw.refused) throw Object.assign(new Error('The AI won’t make that app: ' + line(raw.refused, 200)), { status: 400, refused: true });
  const script = String(raw.script || ''), source = (Array.isArray(raw.objects) ? raw.objects : []).slice(0, MAX_OBJECTS), objects = [], names = new Set();
  if (script.trim().length < 60) throw bad('the <app-script> block is missing', true);
  if (script.length > MAX_SCRIPT) throw bad('the script is far too long — make the app simpler', true);
  for (const o of source) {
    if (!o || !NAME_RE.test(o.name || '') || !['rect', 'ellipse', 'shape', 'text', 'input'].includes(o.type)) continue;
    const count = o.count != null ? Math.max(1, Math.min(200, Math.floor(num(o.count, 1)))) : 0;
    for (let i = 0; i < (count || 1); i++) {
      const name = count ? o.name + i : o.name; if (names.has(name)) throw bad(`two objects are called "${name}"`, true); names.add(name);
      const c = Object.assign({}, o, { name }); ['onClick', 'onEnter'].forEach(k => { if (c[k]) c[k] = String(c[k]).slice(0, 4000).replace(/\bINDEX\b/g, String(i)); });
      if (o.type === 'input') delete c.onClick;
      objects.push(c); if (objects.length > MAX_OBJECTS) throw bad(`there are more than ${MAX_OBJECTS} objects — make it simpler`, true);
    }
  }
  if (objects.length < 3) throw bad('there’s almost nothing on the stage', true);
  if (!objects.some(o => o.onClick || o.type === 'input') && !raw.drag) throw bad('there is nothing to tap or type in: it must be an app people use, not something they watch', true);
  return { title: line(raw.title, 40) || 'My app', description: line(raw.description, 150), howToUse: line(raw.howToUse, 300), background: color(raw.background, '#f4f5f7'), drag: raw.drag === true,
    shape: SHAPES[shape] ? shape : 'tall', objects, source, script };
}

// ── the Flash2 project ──
const inputObject = o => ({ input: true, wrap: num(o.w, 400, 60, 4000), rows: Math.round(num(o.rows, 1, 1, 12)), fontSize: num(o.fontSize, 32, 8, 200), fill: color(o.fill, '#1b1b1b'), boxFill: color(o.boxFill, '#ffffff'), boxStroke: color(o.boxStroke, '#c9ced6'),
  placeholder: line(o.placeholder, 80), maxLength: Math.round(num(o.maxLength, 200, 1, 5000)), align: 'left', font: o.font === 'Fredoka' ? '"Fredoka", system-ui, sans-serif' : '"Nunito", system-ui, sans-serif', weight: num(o.weight, 700, 400, 900), ...(o.onEnter ? { onEnter: String(o.onEnter) } : {}) });
function buildApp(spec, name) {
  const S = SHAPES[spec.shape], SX = Game.sfx(), assets = {};
  SOUNDS.filter(n => spec.script.includes(n) || spec.objects.some(o => (o.onClick || '').includes(n))).forEach(n => { assets['snd_' + n] = { id: 'snd_' + n, kind: 'audio', name: n, src: SX[n], w: 0, h: 0, duration: 0.5 }; });
  const objects = spec.objects.map(o => (o.type === 'input' ? Object.assign(Game.flashObject(Object.assign({}, o, { type: 'text', text: o.text || '' })), inputObject(o)) : Game.flashObject(o)));
  return {
    name, width: S.w, height: S.h, fps: FPS, bg: spec.background, loop: false, captureTouch: spec.drag, clickOnUp: true,
    webfonts: [{ family: 'Fredoka', weights: [500, 600, 700] }, { family: 'Nunito', weights: [400, 700, 800, 900] }],
    design: { kind: 'app', poster: 0 }, labels: { 0: 'app' }, actions: { 0: spec.script + '\n;stop();' }, symbols: {}, assets,
    layers: [{ id: 'app', name: 'App', visible: true, locked: false, length: 1, keys: { 0: { objects, tween: false, ease: 'linear' } } }],
  };
}

// ── the test use: a pretend visitor, in a pretend Flash2 player ──
const SIM = `
var __store = {}, __seed = 11; function __rnd() { __seed = (__seed * 16807) % 2147483647; return __seed / 2147483647; }
function __size(s) { if (s.type === 'input') return [s.w || 400, (s.rows || 1) * (s.fontSize || 32) * 1.4 + 16]; if (s.type === 'text') { var L = String(s.text == null ? '' : s.text).split('\\n'), f = s.fontSize || 28, w = Math.max.apply(null, L.map(function (l) { return l.length; })) * f * 0.5; return [s.wrap || w, (s.wrap ? L.reduce(function (n, l) { return n + Math.max(1, Math.ceil(l.length * f * 0.5 / s.wrap)); }, 0) : L.length) * f * 1.2]; } return [Math.abs(s.w || 0), Math.abs(s.h || 0)]; }
function __open() {
  var A = { state: {}, missing: {}, fn: null, names: [] }, px = {};
  __objs.forEach(function (o) { A.state[o.name] = JSON.parse(JSON.stringify(o)); A.names.push(o.name); });
  function obj(n) {
    n = String(n); if (px[n]) return px[n]; var has = Object.prototype.hasOwnProperty.call(A.state, n), p = { name: n };
    ['x', 'y', 'w', 'h', 'rotation', 'alpha', 'fill', 'stroke', 'strokeWidth', 'text', 'fontSize', 'visible', 'letterSpacing', 'points'].forEach(function (k) {
      Object.defineProperty(p, k, { enumerable: true, get: function () { if (!has) { A.missing[n] = 1; return undefined; } var v = A.state[n][k]; return k === 'visible' ? v !== false : v === undefined && k === 'text' ? '' : v; }, set: function (v) { if (!has) { A.missing[n] = 1; return; } A.state[n][k] = v; } }); });
    p.exists = function () { return has; }; p.reset = function () {};
    p.hitTestPoint = function (x, y) { if (!has) { A.missing[n] = 1; return false; } var s = A.state[n]; if (s.visible === false) return false; var z = __size(s); return Math.abs(x - s.x) <= z[0] / 2 && Math.abs(y - s.y) <= z[1] / 2; };
    ['play', 'stop', 'gotoAndPlay', 'gotoAndStop', 'nextFrame', 'prevFrame', 'onEnterFrame'].forEach(function (k) { p[k] = function () {}; });
    return (px[n] = p);
  }
  var none = function () {}, api = { obj: obj, vars: {}, locals: {}, keys: {}, mouse: { x: 0, y: 0, down: false }, width: __W, height: __H, currentFrame: 1, totalFrames: 1,
    hitTest: function (a, b) { var P = A.state[a], Q = A.state[b]; if (!P) A.missing[a] = 1; if (!Q) A.missing[b] = 1; if (!P || !Q || P.visible === false || Q.visible === false) return false; var z = __size(P), y = __size(Q); return Math.abs(P.x - Q.x) * 2 < z[0] + y[0] && Math.abs(P.y - Q.y) * 2 < z[1] + y[1]; },
    onEnterFrame: function (f) { A.fn = typeof f === 'function' ? f : null; }, isKeyDown: function () { return false; }, random: function (a, b) { if (b === undefined) { b = a; a = 0; } return a + Math.random() * (b - a); },
    saveData: function (k, v) { if (v === undefined) delete __store[k]; else __store[k] = JSON.stringify(v); return true; }, loadData: function (k, d) { return __store[k] === undefined ? d : JSON.parse(__store[k]); },
    playSound: function () { return { stop: none }; }, stopSound: none, stopAllSounds: none, trace: none, stop: none, play: none, gotoAndPlay: none, gotoAndStop: none, nextFrame: none, prevFrame: none };
  Object.defineProperty(api, 'mouseX', { get: function () { return api.mouse.x; } }); Object.defineProperty(api, 'mouseY', { get: function () { return api.mouse.y; } });
  A.api = api; A.run = function (code, where) { try { (new Function('__api', 'with(__api){\\n' + code + '\\n}')).call(api, api); } catch (e) { throw new Error(where + ': ' + (e && e.message)); } };
  A.frames = function (n) { for (var i = 0; i < n && A.fn; i++) try { A.fn.call(api); } catch (e) { throw new Error('in onEnterFrame: ' + (e && e.message)); } };
  A.shown = function () { return A.names.filter(function (n) { var s = A.state[n]; return s.visible !== false && s.alpha !== 0 && s.x > 0 && s.y > 0 && s.x < __W && s.y < __H; }); };
  A.look = function (when) { A.shown().forEach(function (n) { var s = A.state[n]; if (s.type !== 'text') return; var t = String(s.text); if (/\\b(NaN|undefined|Infinity)\\b|\\[object /.test(t)) throw new Error(when + ', "' + n + '" shows "' + t.slice(0, 60) + '"');
    if (!s.rotation) { var z = __size(s); if (!s.wrap && z[0] > __W * 1.15) throw new Error(when + ', the words in "' + n + '" ("' + t.slice(0, 40) + '…") are too long for the stage: give it "wrap" or a smaller fontSize'); } }); };
  return A;
}
(function () {
  var A, moves = 0, tapped = {}, start, changed = false;
  function snap() { return JSON.stringify(A.names.map(function (n) { var s = A.state[n]; return s.type === 'input' ? [s.visible, s.x, s.y] : s; })); }
  function tap(n) { var s = A.state[n], m = A.api.mouse; m.x = s.x; m.y = s.y; m.down = true; A.frames(2); m.down = false; if (s.onClick) A.run(s.onClick, 'when "' + n + '" is tapped'); tapped[n] = 1; A.frames(3); A.look('after "' + n + '" is tapped'); }
  function fill(words) { A.shown().forEach(function (n) { var s = A.state[n]; if (s.type === 'input') s.text = String(words[Math.floor(__rnd() * words.length)]).slice(0, s.maxLength || 200); }); }
  function enter() { A.shown().forEach(function (n) { var s = A.state[n]; if (s.type === 'input' && s.onEnter) { A.run(s.onEnter, 'when Enter is pressed in "' + n + '"'); A.frames(1); A.look('after Enter in "' + n + '"'); } }); }
  function buttons() { return A.shown().filter(function (n) { return A.state[n].onClick; }); }
  var SETS = [['', '  '], ['12.50', '4', '100'], ['Milk', 'Aunt Marie', 'abc'], ['0', '-3', '1,200.50', '$20'], ['Supercalifragilisticexpialidocious and then some more words', '99999999999'], ['7', 'Walk the dog', '2026-03-14']];
  function use(rounds) {
    for (var r = 0; r < rounds; r++) { fill(SETS[r % SETS.length]); enter(); var b = buttons(); if (!b.length) return;
      b.filter(function (n) { return !tapped[n]; }).slice(0, 30).forEach(function (n) { if (A.state[n].visible !== false) tap(n); });
      for (var i = 0; i < 12; i++) { b = buttons(); if (!b.length) break; fill(SETS[Math.floor(__rnd() * SETS.length)]); tap(b[Math.floor(__rnd() * b.length)]); } }
  }
  function go(when, rounds) { A = __open(); try { A.run(__script, 'when it opens'); } catch (e) { throw new Error(when + e.message); } A.frames(5); A.look(when + 'when it opens'); start = start || snap(); try { use(rounds); } catch (e) { throw new Error(when + e.message); }
    var m = A.api.mouse; for (var d = 0; d < 60; d++) { m.down = d % 20 < 14; m.x = __W * (0.1 + 0.8 * __rnd()); m.y = __H * (0.1 + 0.8 * __rnd()); A.frames(1); } m.down = false; A.frames(90); if (snap() !== start) changed = true; }
  try {
    go('', 10); go('opened a second time, with what was saved: ', 4); __store = {}; go('', 2);
    var miss = Object.keys(A.missing).slice(0, 12); if (miss.length) return JSON.stringify({ error: 'the script uses objects that don’t exist: ' + miss.map(function (n) { return '"' + n + '"'; }).join(', ') + ' (add them to "objects", or fix the names or counts)' });
    if (!changed) return JSON.stringify({ error: 'tapping the buttons and typing changes nothing on the screen' });
    return JSON.stringify({ error: null, tapped: Object.keys(tapped).length });
  } catch (e) { return JSON.stringify({ error: String(e && e.message).slice(0, 400) }); }
})()`;
async function simulate(spec) {
  const S = SHAPES[spec.shape], js = JSON.stringify;
  const objs = spec.objects.map(o => Object.assign({}, o, { x: num(o.x, S.w / 2), y: num(o.y, S.h / 2) }));
  try { return JSON.parse(await practice(`var __W = ${S.w}, __H = ${S.h}, __objs = ${js(objs)}, __script = ${js(spec.script)};${SIM}`, 5000)).error; }
  catch (e) { if (e.broken) throw Object.assign(new Error('The app tester isn’t working right now. Please try again later.'), { status: 503, cause: e }); return e.timedOut ? 'the app froze: a loop never ends' : 'the script could not run: ' + e.message; }
}

// ── asking Claude ──
async function ask(messages) {
  if (!Anthropic || !process.env.ANTHROPIC_API_KEY) throw Object.assign(new Error('AI generation is not available on this server.'), { status: 503 });
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const msg = await client.messages.stream({ model: MODEL(), max_tokens: 32000, system: RULES, messages }).finalMessage(); // streamed: a whole app is a long answer
  return (msg.content.find(c => c.type === 'text') || {}).text || '';
}
// <app-json>{…}</app-json> + <app-script>…</app-script> -> the raw design
function parse(text) {
  text = String(text || ''); const j = /<app-json>\s*([\s\S]*?)\s*<\/app-json>/i.exec(text), s = /<app-script>\s*([\s\S]*?)\s*(<\/app-script>|$)/i.exec(text); let raw;
  try { raw = JSON.parse(j ? j[1].replace(/^```(?:json)?\s*|\s*```$/g, '') : ''); } catch (e) { throw bad('the <app-json> block is missing or isn’t valid JSON (' + e.message + ')', true); }
  if (raw && !raw.refused && s) { if (!s[2]) throw bad('the answer was cut off before </app-script> — make it more compact', true); raw.script = s[1].replace(/^```(?:js|javascript)?\s*|\s*```$/g, ''); }
  return raw;
}
const asText = r => `<app-json>\n${JSON.stringify({ title: r.title, description: r.description, howToUse: r.howToUse, background: r.background, drag: r.drag, objects: r.objects })}\n</app-json>\n<app-script>\n${r.script}\n</app-script>`;
// design -> test use -> repairs; -> { spec, raw } (raw = as the AI wrote it, for "change it")
async function withRepair(messages, shape, onStep, test = simulate, askAI = ask) {
  let problem = null;
  for (let round = 0; round <= ROUNDS; round++) {
    const text = await askAI(messages); let raw, spec;
    try { raw = parse(text); spec = cleanSpec(raw, shape); problem = null; } catch (e) { if (!e.fixable) throw e; problem = e.message; }
    if (!problem) { onStep && onStep('Testing every button…'); problem = await test(spec); }
    if (!problem) return { spec, raw: { title: spec.title, description: spec.description, howToUse: spec.howToUse, background: spec.background, drag: spec.drag, objects: spec.source, script: spec.script } };
    console.warn('[apps] round', round + 1 + ':', problem.slice(0, 300));
    if (round === ROUNDS) break;
    onStep && onStep('Fixing something it found while testing…');
    messages = messages.concat([{ role: 'assistant', content: text.slice(0, 150000) || '…' },
      { role: 'user', content: `Testing that app found a problem: ${problem}\n\nFix it, check the rest of the app for the same mistake, and send the COMPLETE corrected app again in the same two-block format (<app-json> then <app-script>), nothing else.` }]);
  }
  throw Object.assign(new Error('The AI’s app had a bug it couldn’t fix. Please try again, or describe your app a little more simply.'), { status: 502 });
}
const stage = shape => { const S = SHAPES[shape]; return `The stage is ${S.w} wide × ${S.h} high${shape === 'tall' ? ' (a phone held upright)' : ' (a wide screen)'}.`; };
function createApp({ prompt, title, shape }, onStep) {
  return withRepair([{ role: 'user', content: `Build this app${title ? ' (the member called it "' + title + '")' : ''}. ${stage(shape)}\n\n${prompt}` }], shape, onStep);
}
function changeApp({ raw, request, shape }, onStep) {
  return withRepair([{ role: 'user', content: `Here is the current app. ${stage(shape)}\n\n${asText(raw)}\n\nThe member wants this change:\n${request}\n\nKeep everything else that works, and keep the same saveData keys so people don't lose what they entered. Send the COMPLETE updated app in the same two-block format, nothing else.` }], shape, onStep);
}

module.exports = { createApp, changeApp, buildApp, cleanSpec, simulate, parse, withRepair, SHAPES, RULES, MODEL };
