// Live video, made in the broadcaster's browser, away from the page so nothing stutters and it keeps going while they
// look at another tab. Camera and screen pictures come in, are put together at one size, and are encoded with the sound
// (H.264 and AAC, which every phone and browser plays). Every 2 seconds that becomes a small piece of MP4, which is sent
// to our-stuff.ca (lib/streams.js) again and again until it arrives. Used by the studio in streams.js.
'use strict';
const now = () => performance.timeOrigin + performance.now(), tell = o => postMessage(o), sleep = ms => new Promise(r => setTimeout(r, ms));

// ── Writing MP4 ──
const u8 = (...v) => new Uint8Array(v), u16 = v => u8(v >> 8 & 255, v & 255), u32 = v => u8(v >>> 24, v >>> 16 & 255, v >>> 8 & 255, v & 255), zeros = n => new Uint8Array(n), str = s => Uint8Array.from(s, c => c.charCodeAt(0));
const u64 = v => join(u32(Math.floor(v / 4294967296)), u32(v >>> 0 === v ? v : v % 4294967296));
function join(...p) { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; }
const box = (type, ...p) => { const b = join(...p); return join(u32(b.length + 8), str(type), b); }, full = (type, v, flags, ...p) => box(type, u32(v << 24 | flags), ...p);
const MATRIX = join(u32(0x10000), zeros(12), u32(0x10000), zeros(12), u32(0x40000000)), VT = 90000, AAC = 1024;

// what the pieces are made of. v: { width, height, avcc }, a: { rate, channels, asc }
function writeInit(v, a) {
  const tkhd = (id, w, h, vol) => full('tkhd', 0, 3, zeros(8), u32(id), zeros(4), zeros(4), zeros(8), zeros(4), u16(vol), zeros(2), MATRIX, u32(w << 16), u32(h << 16));
  const trak = (id, w, h, vol, scale, kind, name, head, entry) => box('trak', tkhd(id, w, h, vol), box('mdia', full('mdhd', 0, 0, zeros(8), u32(scale), zeros(4), u16(0x55c4), zeros(2)), full('hdlr', 0, 0, zeros(4), str(kind), zeros(12), str(name + '\0')),
    box('minf', head, box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), box('stbl', full('stsd', 0, 0, u32(1), entry), full('stts', 0, 0, u32(0)), full('stsc', 0, 0, u32(0)), full('stsz', 0, 0, u32(0), u32(0)), full('stco', 0, 0, u32(0))))));
  const avc1 = box('avc1', zeros(6), u16(1), zeros(16), u16(v.width), u16(v.height), u32(0x480000), u32(0x480000), zeros(4), u16(1), zeros(32), u16(24), u16(0xffff), box('avcC', v.avcc));
  const part = (tag, b) => join(u8(tag, b.length), b), esds = full('esds', 0, 0, part(3, join(u16(2), u8(0), part(4, join(u8(0x40, 0x15), zeros(3), u32(128000), u32(128000), part(5, a.asc))), part(6, u8(2)))));
  const mp4a = box('mp4a', zeros(6), u16(1), zeros(8), u16(a.channels), u16(16), zeros(4), u32(a.rate * 65536 % 4294967296), esds);
  const trex = id => full('trex', 0, 0, u32(id), u32(1), zeros(12));
  return join(box('ftyp', str('iso5'), u32(512), str('iso5iso6mp41')), box('moov', full('mvhd', 0, 0, zeros(8), u32(1000), zeros(4), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(3)),
    trak(1, v.width, v.height, 0, VT, 'vide', 'Video', full('vmhd', 0, 1, zeros(8)), avc1), trak(2, 0, 0, 0x100, a.rate, 'soun', 'Sound', full('smhd', 0, 0, zeros(4)), mp4a), box('mvex', trex(1), trex(2))));
}
// one piece. video: [{ data, key, dur }], audio: [Uint8Array]; vAt, aAt: when each starts, in its own units
function writePiece(n, video, vAt, audio, aAt) {
  const make = off => {
    const size = video.reduce((s, x) => s + x.data.length, 0);
    const vt = box('traf', full('tfhd', 0, 0x20000, u32(1)), full('tfdt', 1, 0, u64(vAt)), full('trun', 0, 0x701, u32(video.length), u32(off), ...video.map(x => join(u32(x.dur), u32(x.data.length), u32(x.key ? 0x2000000 : 0x1010000)))));
    const at = audio.length ? [box('traf', full('tfhd', 0, 0x20028, u32(2), u32(AAC), u32(0x2000000)), full('tfdt', 1, 0, u64(aAt)), full('trun', 0, 0x201, u32(audio.length), u32(off + size), ...audio.map(x => u32(x.length))))] : [];
    return box('moof', full('mfhd', 0, 0, u32(n)), vt, ...at);
  };
  const head = make(make(0).length + 8); return join(head, box('mdat', ...video.map(x => x.data), ...audio));
}

// ── Reading AAC out of the MP4 some browsers record (Safari before version 26 can't encode it any other way) ──
class RecordedSound {
  constructor(onAsc, onFrame) { this.buf = zeros(0); this.onAsc = onAsc; this.onFrame = onFrame; this.sizes = null; this.size0 = 0; }
  add(b) {
    this.buf = join(this.buf, b); const rd = (a, i) => (a[i] << 24 | a[i + 1] << 16 | a[i + 2] << 8 | a[i + 3]) >>> 0;
    for (;;) {
      const a = this.buf; if (a.length < 8) return; let n = rd(a, 0), h = 8; if (n === 1) { if (a.length < 16) return; n = rd(a, 8) * 4294967296 + rd(a, 12); h = 16; } if (n < 8 || a.length < n) return;
      const type = String.fromCharCode(a[4], a[5], a[6], a[7]), body = a.subarray(h, n);
      if (type === 'moov') this.moov(body); if (type === 'moof') this.moof(body);
      if (type === 'mdat' && this.sizes) { let i = 0; for (const s of this.sizes) { if (i + s > body.length) break; this.onFrame(body.slice(i, i + s)); i += s; } this.sizes = null; }
      this.buf = a.slice(n);
    }
  }
  find(b, type) { for (let i = 0; i + 4 <= b.length; i++) if (b[i] === type.charCodeAt(0) && b[i + 1] === type.charCodeAt(1) && b[i + 2] === type.charCodeAt(2) && b[i + 3] === type.charCodeAt(3)) return i + 4; return -1; }
  moov(b) { let i = this.find(b, 'esds'); if (i < 0) return; i += 4; const end = Math.min(b.length, i + 80); for (; i < end; i++) if (b[i] === 5) { let j = i + 1, n = 0; do n = n << 7 | b[j] & 127; while (b[j++] & 128); if (n >= 2 && n < 20 && b[j] >> 3 === 2) return this.onAsc(b.slice(j, j + n)); } }
  moof(b) {
    const rd = i => (b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0; let i = this.find(b, 'tfhd'), def = 0;
    if (i > 0) { const f = rd(i) & 0xffffff; i += 8; if (f & 1) i += 8; if (f & 2) i += 4; if (f & 8) i += 4; if (f & 16) def = rd(i); }
    this.sizes = []; for (let at = 0; ;) { const j = this.find(b.subarray(at), 'trun'); if (j < 0) break; let k = at + j; const f = rd(k) & 0xffffff, n = rd(k + 4); k += 8; if (f & 1) k += 4; if (f & 4) k += 4; for (let x = 0; x < n; x++) { if (f & 256) k += 4; if (f & 512) { this.sizes.push(rd(k)); k += 4; } else this.sizes.push(def); if (f & 1024) k += 4; if (f & 2048) k += 4; } at = k; }
  }
}

// ── The picture ──
const FPS = 30, KEY = 2000; // a piece starts every 2 seconds
const P = { mode: 'camera', corner: 'br', frames: { camera: null, screen: null }, label: '', last: 0, drawn: 0 };
let out = null, ctx = null, view = null, vctx = null, live = null;
const main = () => (P.mode === 'both' ? 'screen' : P.mode);

function size(big) { // wide, or tall when a phone is held upright
  const f = P.frames[main()], tall = P.mode === 'camera' && f && f.displayHeight > f.displayWidth * 1.1, [w, h] = big ? [1280, 720] : [854, 480]; return tall ? [h, w] : [w, h];
}
function draw() {
  const W = out.width, H = out.height; ctx.fillStyle = '#111'; ctx.fillRect(0, 0, W, H);
  const fit = (f, x, y, w, h, cover) => { const k = (cover ? Math.max : Math.min)(w / f.displayWidth, h / f.displayHeight), a = f.displayWidth * k, b = f.displayHeight * k; ctx.drawImage(f, x + (w - a) / 2, y + (h - b) / 2, a, b); };
  const f = P.frames[main()];
  if (f) fit(f, 0, 0, W, H); else { ctx.fillStyle = '#fff'; ctx.font = '600 ' + Math.round(Math.min(W, H) / 14) + 'px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(P.label || 'Camera is off', W / 2, H / 2, W * 0.9); }
  if (P.mode === 'both' && P.frames.camera) {
    const w = Math.round(W * 0.24), h = Math.round(w * 9 / 16), m = Math.round(W * 0.018), x = P.corner[1] === 'r' ? W - w - m : m, y = P.corner[0] === 'b' ? H - h - m : m;
    ctx.save(); ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, m * 0.6); else ctx.rect(x, y, w, h); ctx.clip(); fit(P.frames.camera, x, y, w, h, true); ctx.restore();
  }
}
function setSize(w, h) { if (out && out.width === w && out.height === h) return; out = new OffscreenCanvas(w, h); ctx = out.getContext('2d', { alpha: false, desynchronized: true }); if (view) { view.width = Math.min(960, w); view.height = Math.round(view.width * h / w); } }
function picture(why) { // a new frame of whatever leads the picture (or the clock, if nothing is moving)
  const t = now(); if (why !== 'clock' && t - P.last < 1000 / FPS - 6) return; P.last = t;
  if (!live) setSize(...size(P.big !== false)); draw(); if (view && t - P.drawn > 60) { P.drawn = t; vctx.drawImage(out, 0, 0, view.width, view.height); }
  if (live) live.film(t);
}
function frame(src, f) { const old = P.frames[src]; P.frames[src] = f; if (old) old.close(); if (src === main()) picture(src); }
const readers = {};
async function read(src, readable) {
  if (readers[src]) readers[src].cancel().catch(() => {}); const r = readers[src] = readable.getReader();
  for (;;) { const { value, done } = await r.read().catch(() => ({ done: true })); if (readers[src] !== r) { if (value) value.close(); return; } if (done) return dark(src); frame(src, value); }
}
function dark(src) { if (readers[src]) { const r = readers[src]; readers[src] = null; r.cancel().catch(() => {}); } if (P.frames[src]) { P.frames[src].close(); P.frames[src] = null; } if (out) picture('clock'); }
setInterval(() => { if (now() - P.last > 450 && (view || live)) picture('clock'); }, 150); // a still screen sends no frames: keep the picture going

// ── Encoding ──
const H264 = ['avc1.4D401F', 'avc1.42E01F', 'avc1.42001F', 'avc1.64001F'];
async function videoConfig(w, h, bitrate) {
  for (const hw of ['no-preference', 'prefer-software']) for (const codec of H264) { const c = { codec, width: w, height: h, bitrate, framerate: FPS, latencyMode: 'realtime', hardwareAcceleration: hw, avc: { format: 'avc' } }; try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch (e) {} } return null;
}
const soundConfig = rate => ({ codec: 'mp4a.40.2', sampleRate: rate, numberOfChannels: 2, bitrate: 128000 });
async function canDo(rate) { // -> 'direct', 'recorded' (the page records the sound for us), or ''
  if (typeof VideoEncoder === 'undefined' || typeof OffscreenCanvas === 'undefined' || !(await videoConfig(1280, 720, 1.5e6))) return '';
  try { if (typeof AudioEncoder !== 'undefined' && (await AudioEncoder.isConfigSupported(soundConfig(rate))).supported) return 'direct'; } catch (e) {} return 'recorded';
}
const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

class Live {
  constructor(o) { Object.assign(this, o); this.asc = null; this.kind = null; this.sent = null; this.cur = null; this.shut = []; this.wait = []; this.sound = []; this.soundTo = 0; this.lastKey = 0; this.session = ''; this.seq = 0; this.made = 0; this.at = 0; this.aNext = null; this.lastT = 0; this.t0 = null; this.n = 0; this.picAt = 0; }
  async begin() {
    this.bps = this.full = P.big !== false ? 1.5e6 : 6.5e5; this.cfg = await videoConfig(out.width, out.height, this.bps); if (!this.cfg) return finish('This browser can’t make video for streaming.');
    this.ve = new VideoEncoder({ output: (c, m) => this.gotVideo(c, m), error: e => { console.error(e); if (live === this) finish('Your device stopped making video. Try again, with the smaller picture if it keeps happening.'); } }); this.ve.configure(this.cfg);
    if (this.way === 'direct') { this.ae = new AudioEncoder({ output: (c, m) => { if (m && m.decoderConfig && m.decoderConfig.description) this.asc = bytes(m.decoderConfig.description); const b = zeros(c.byteLength); c.copyTo(b); this.gotSound(b, c.timestamp / 1000); }, error: e => { console.error(e); if (live === this) finish('Your device stopped making sound. Try again.'); } }); this.ae.configure(soundConfig(this.rate)); }
    else this.rec = new RecordedSound(a => { this.asc = a; }, b => { if (this.t0 == null) return; this.gotSound(b, this.t0 + this.n++ * AAC / this.rate * 1000); });
    this.clock = setInterval(() => this.close(), 250);
  }
  film(t) {
    if (this.ending || !this.ve || this.ve.state !== 'configured' || this.ve.encodeQueueSize > 4 || t <= this.lastT) return; this.lastT = t;
    const key = t - this.lastKey >= KEY - 8; if (key) this.lastKey = t; const f = new VideoFrame(out, { timestamp: Math.round(t * 1000) }); this.ve.encode(f, { keyFrame: key }); f.close();
    if (t - this.picAt > 30_000 && this.session && this.made) { this.picAt = t; this.photo(); }
  }
  gotVideo(c, m) {
    if (m && m.decoderConfig && m.decoderConfig.description) { const d = bytes(m.decoderConfig.description); if (!this.kind || !same(this.kind.avcc, d)) this.kind = { avcc: d, width: this.cfg.width, height: this.cfg.height }; }
    const data = zeros(c.byteLength), t = c.timestamp / 1000; c.copyTo(data);
    if (c.type === 'key' && (!this.cur || t - this.cur.from > 900)) { if (this.cur) { this.cur.to = t; this.shut.push(this.cur); } this.cur = { from: t, kind: this.kind, video: [], born: now() }; }
    if (this.cur) this.cur.video.push({ t, data, key: c.type === 'key' }); this.close();
  }
  // sound from the page: [left, right], just recorded
  pcm(l, r) {
    if (!this.ae || this.ae.state !== 'configured' || this.ending) return; const t = now() - l.length / this.rate * 1000;
    if (this.t0 == null || Math.abs(this.t0 + this.n / this.rate * 1000 - t) > 200) { this.t0 = t; this.n = 0; } // (start the count again if the two clocks drift apart)
    const d = new Float32Array(l.length * 2); d.set(l); d.set(r, l.length); const a = new AudioData({ format: 'f32-planar', sampleRate: this.rate, numberOfFrames: l.length, numberOfChannels: 2, timestamp: Math.round((this.t0 + this.n / this.rate * 1000) * 1000), data: d }); this.n += l.length; this.ae.encode(a); a.close();
  }
  gotSound(data, t) { this.sound.push({ t, data }); this.soundTo = t + AAC / this.rate * 1000; }
  // a finished stretch of video goes out once its sound has caught up
  close() {
    if (!this.asc && this.shut.length && now() - this.shut[0].to > 4000) this.asc = this.rate === 44100 ? u8(0x12, 0x10) : u8(0x11, 0x90); // (never described: plain stereo AAC)
    while (this.shut.length && this.asc) {
      const s = this.shut[0]; if (this.soundTo < s.to && now() - s.to < 3000 && !this.ending) break; this.shut.shift();
      s.audio = []; while (this.sound.length && this.sound[0].t < s.to - 1) { const x = this.sound.shift(); if (x.t > s.from - 60) s.audio.push(x); } this.wait.push(s);
    }
    if (this.wait.length > 2 && this.bps > 3e5 && now() - (this.slowed || 0) > 4000 && this.ve.state === 'configured') { this.slowed = now(); this.bps = Math.round(this.bps * 0.7); this.ve.configure({ ...this.cfg, bitrate: this.bps }); tell({ slow: true }); } // their connection can't keep up: less detail
    if (this.wait.length > 6) this.wait.splice(0, this.wait.length - 3); this.pump(); // cut off a while: skip to now
  }
  write(s) { // at the time it's sent, so what came before (and anything skipped) always joins up
    const d = Math.round(s.to - s.from), V = VT / 1000, v = s.video.map((x, i) => ({ data: x.data, key: x.key, a: i ? Math.round((x.t - s.from) * V) : 0 })); v.forEach((x, i) => { x.dur = Math.max(1, (i + 1 < v.length ? v[i + 1].a : d * V) - x.a); });
    let a = 0; if (s.audio.length) { a = Math.max(0, Math.round((this.at + s.audio[0].t - s.from) / 1000 * this.rate)); if (this.aNext != null && Math.abs(a - this.aNext) < this.rate * 0.03) a = this.aNext; this.aNext = a + s.audio.length * AAC; }
    return { d, body: writePiece(++this.made, v, Math.round(this.at * V), s.audio.map(x => x.data), a) };
  }
  async ask(path, body, raw) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 12000);
    try { const r = await fetch(this.api + path, { method: 'POST', credentials: 'same-origin', signal: stop.signal, headers: { 'X-OurStuff': '1', 'Content-Type': raw ? 'application/octet-stream' : 'application/json' }, body: raw || JSON.stringify(body || {}) }); return { s: r.status, j: await r.json().catch(() => ({})) }; }
    catch (e) { return { s: 0, j: {} }; } finally { clearTimeout(t); }
  }
  async start(take) { // -> true once the stream is ours
    for (let n = 0; live === this; n++) {
      const r = await this.ask('/start', { take }); if (live !== this) return false;
      if (r.s === 200) { this.session = r.j.session; this.seq = 0; this.at = r.j.at; this.aNext = null; this.sent = null; tell({ session: this.session }); return true; }
      if (r.j.elsewhere && !this.was) { live = null; this.put(); tell({ elsewhere: true }); return false; }
      if (this.ending || r.j.final || !passing(r.s) || (!this.was && n > 2)) { finish(this.ending ? '' : r.j.error || 'Couldn’t reach our-stuff.ca. Check your connection and try again.'); return false; }
      if (this.was) tell({ state: 'lost' }); await sleep(Math.min(5000, 700 * (n + 1)));
    }
    return false;
  }
  async pump() {
    if (live !== this || this.busy || !this.session) return; this.busy = true;
    try {
      while (live === this && this.wait.length) {
        const s = this.wait.shift(); let piece = this.write(s), seq = ++this.seq; const since = now();
        for (let n = 0; live === this; n++) {
          let r = { s: 200, j: {} };
          if (!this.sent || !same(this.sent.avcc, s.kind.avcc) || this.sent.width !== s.kind.width || this.sent.height !== s.kind.height) { r = await this.ask('/init?s=' + this.session + '&c=avc1.' + hex(s.kind.avcc.subarray(1, 4)) + ',mp4a.40.2', null, new Blob([writeInit(s.kind, { rate: this.rate, channels: 2, asc: this.asc })])); if (r.s === 200) this.sent = s.kind; }
          if (r.s === 200) r = await this.ask('/piece?s=' + this.session + '&n=' + seq + '&d=' + piece.d, null, new Blob([piece.body])); if (live !== this) return;
          if (r.s === 200) { this.was = true; this.at += piece.d; tell({ state: 'live', watching: r.j.watching, full: r.j.full }); if (!this.picAt) { this.picAt = now(); this.photo(); } break; }
          if (r.s === 410 && !r.j.final && !this.ending) { tell({ state: 'lost' }); this.session = ''; if (!(await this.start(false))) return; piece = this.write(s); seq = ++this.seq; continue; } // (the server restarted, or we were away too long)
          if (!passing(r.s) && r.s !== 410) return finish(r.j.error || 'The stream ended.'); if (r.s === 410) return finish(this.ending ? '' : r.j.error);
          tell({ state: 'lost' }); if (this.ending && n > 3 || now() - since > 12_000) { this.aNext = null; break; } await sleep(Math.min(3000, 400 * (n + 1)));
        }
      }
      if (live === this && this.ending && !this.shut.length) { for (let n = 0; n < 4; n++) if (!passing((await this.ask('/end')).s)) break; else await sleep(800); if (live === this) finish(); }
    } finally { this.busy = false; }
  }
  async photo() { const c = new OffscreenCanvas(640, Math.round(640 * out.height / out.width)); c.getContext('2d').drawImage(out, 0, 0, c.width, c.height); const b = await c.convertToBlob({ type: 'image/jpeg', quality: 0.75 }); if (live === this) this.ask('/thumb?s=' + this.session, null, b); }
  async stop() { // send what's left, then end it
    if (this.ending) return; try { await this.ve.flush(); if (this.ae) await this.ae.flush(); } catch (e) {} this.ending = true;
    if (this.cur && this.cur.video.length > 1) { this.cur.to = this.lastT + 1000 / FPS; if (this.cur.to - this.cur.from > 300) this.shut.push(this.cur); } this.cur = null; this.close(); this.pump();
  }
  put() { clearInterval(this.clock); for (const e of [this.ve, this.ae]) if (e && e.state !== 'closed') e.close(); }
}
const bytes = d => new Uint8Array(d.buffer ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0));
const passing = s => s === 0 || s === 429 || s >= 500; // worth another try
function finish(error) { const L = live; live = null; if (L) L.put(); tell({ state: 'off', error: error || '' }); }

let sound = null; // the page's sound arrives here directly
onmessage = async e => {
  const m = e.data;
  if (m.view) { view = m.view; vctx = view.getContext('2d', { alpha: false }); setSize(...size(m.big !== false)); picture('clock'); }
  if (m.check) tell({ can: await canDo(m.check) });
  if (m.big != null) { P.big = m.big; if (out && !live) picture('clock'); }
  if (m.mode) { P.mode = m.mode; if (out) picture('clock'); }
  if (m.corner) P.corner = m.corner; if (m.label != null) P.label = m.label;
  if (m.read) read(m.src, m.read); if (m.frame) frame(m.src, m.frame); if (m.dark) dark(m.dark);
  if (m.sound) { if (sound) sound.close(); sound = m.sound; sound.onmessage = x => { if (live) live.pcm(x.data[0], x.data[1]); }; }
  if (m.recorded && live && live.rec) live.rec.add(new Uint8Array(m.recorded));
  if (m.recordedFrom && live) live.t0 = m.recordedFrom;
  if (m.go) { if (live) return; const L = live = new Live(m.go); tell({ state: 'starting' }); picture('clock'); await L.begin(); if (live === L) L.start(!!m.go.take).then(ok => { if (ok) L.pump(); }); }
  if (m.stop) { if (!live) tell({ state: 'off', error: '' }); else if (!live.was && !live.session) finish(); else live.stop(); }
};
