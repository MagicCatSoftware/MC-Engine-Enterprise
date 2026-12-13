// Makes MP3s in the browser for radio stations, away from the page so nothing stutters: files a member adds that aren't
// MP3s already, and live shows, which it also sends to the server (so they keep going while the tab is in the background).
// The encoder is LAME, https://lame.sourceforge.net, in lame.js: see lame.LICENSE.txt. Used by radio.js (studio).
/* global lamejs */
'use strict';
importScripts('/lame.js' + self.location.search);
const FRAME = 1152;

// sound in (-1 to 1, any amount) -> MP3 frames out
class Encoder {
  constructor(channels, rate, kbps) { this.mp3 = new lamejs.Mp3Encoder(channels, rate, kbps); this.channels = channels; this.l = new Int16Array(FRAME); this.r = new Int16Array(FRAME); this.n = 0; }
  add(L, R, out) {
    for (let i = 0; i < L.length; i++) {
      let a = L[i]; const b = R[i]; if (this.channels === 1) a = (a + b) / 2;
      this.l[this.n] = a > 1 ? 32767 : a < -1 ? -32767 : a * 32767; this.r[this.n] = b > 1 ? 32767 : b < -1 ? -32767 : b * 32767;
      if (++this.n === FRAME) { this.n = 0; this.push(this.channels === 1 ? this.mp3.encodeBuffer(this.l) : this.mp3.encodeBuffer(this.l, this.r), out); }
    }
  }
  push(b, out) { if (b.length) out.push(new Uint8Array(b)); }
  end(out) { if (this.n) { const z = new Float32Array(FRAME - this.n); this.add(z, z, out); } this.push(this.mp3.flush(), out); }
}

// microphones run at their own speed (often 48,000 a second); stations at theirs
class Resampler {
  constructor(from, to) {
    this.step = from / to; this.half = 16; this.pos = this.half; this.kept = [new Float32Array(this.half), new Float32Array(this.half)]; if (from === to) return;
    const cut = Math.min(1, to / from) * 0.94, N = this.half; this.table = [];
    for (let p = 0; p <= 512; p++) {
      const t = new Float32Array(N * 2); let sum = 0;
      for (let k = 0; k < N * 2; k++) { const x = k - N + 1 - p / 512, s = x === 0 ? cut : Math.sin(Math.PI * x * cut) / (Math.PI * x), w = Math.abs(x) >= N ? 0 : 0.42 + 0.5 * Math.cos(Math.PI * x / N) + 0.08 * Math.cos(2 * Math.PI * x / N); t[k] = s * w; sum += t[k]; }
      for (let k = 0; k < N * 2; k++) t[k] /= sum; this.table.push(t);
    }
  }
  run(L, R) {
    if (!this.table) return [L, R]; const N = this.half;
    const [a, b] = [L, R].map((x, c) => { const y = new Float32Array(this.kept[c].length + x.length); y.set(this.kept[c]); y.set(x, this.kept[c].length); return y; });
    const n = Math.max(0, Math.ceil((a.length - N - this.pos) / this.step)), l = new Float32Array(n), r = new Float32Array(n); let pos = this.pos;
    for (let j = 0; j < n; j++, pos += this.step) {
      const i = Math.floor(pos), t = this.table[Math.round((pos - i) * 512)]; let x = 0, y = 0;
      for (let k = 0, at = i - N + 1; k < N * 2; k++, at++) { x += t[k] * a[at]; y += t[k] * b[at]; }
      l[j] = x; r[j] = y;
    }
    const cut = Math.max(0, Math.min(a.length, Math.floor(pos) - N + 1)); this.kept = [a.slice(cut), b.slice(cut)]; this.pos = pos - cut; return [l, r];
  }
}

// ── a file ──
let file = null;
function convert(m) {
  if (m.start) file = { enc: new Encoder(m.start.channels, m.start.rate, m.start.channels === 1 ? 96 : 160), out: [] };
  if (m.l) file.enc.add(m.l, m.r, file.out);
  if (m.end) { file.enc.end(file.out); postMessage({ mp3: new Blob(file.out, { type: 'audio/mpeg' }) }); file = null; } else postMessage({ next: true });
}

// ── a live show: about a second at a time, each piece sent again until it arrives ──
const SEND = 0.9, MOST = 8; // seconds
let live = null;
const sleep = ms => new Promise(r => setTimeout(r, ms)), tell = o => postMessage(o);
async function ask(L, method, path, body, raw) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000);
  try {
    const r = await fetch(L.api + path, { method, credentials: 'same-origin', signal: stop.signal, headers: { 'X-OurStuff': '1', 'Content-Type': raw ? 'application/octet-stream' : 'application/json' }, body: raw || JSON.stringify(body) });
    return { s: r.status, j: await r.json().catch(() => ({})) };
  } catch (e) { return { s: 0, j: {} }; } finally { clearTimeout(t); }
}
const passing = s => s === 0 || s === 429 || s >= 500; // worth another try
function finish(error) { const L = live; live = null; if (L) { L.port.onmessage = null; L.port.close(); } tell({ state: 'off', error: error || '' }); }
const secs = L => L.wait.length * FRAME / L.rate;

// put the station on the air from here -> true once it's ours
async function begin(L, take) {
  for (let n = 0; live === L; n++) {
    const r = await ask(L, 'POST', '/live', { title: L.title, take }); if (live !== L) return false;
    if (r.s === 200) {
      L.session = r.j.session; L.seq = 0;
      if (L.rate !== r.j.rate || L.channels !== r.j.channels) { L.rate = r.j.rate; L.channels = r.j.channels; L.enc = new Encoder(L.channels, L.rate, L.channels === 1 ? 96 : 128); L.res = new Resampler(L.from, L.rate); L.wait = []; L.fresh = true; }
      tell({ session: L.session }); return true;
    }
    if (r.j.elsewhere && !L.was) { live = null; tell({ elsewhere: true }); return false; }
    if (L.ending) { finish(); return false; }
    if (!passing(r.s) || (!L.was && n > 2)) { finish(r.j.error || 'Couldn’t reach our-stuff.ca. Check your connection and try again.'); return false; }
    if (L.was) tell({ state: 'lost' }); await sleep(Math.min(5000, 700 * (n + 1)));
  }
  return false;
}
async function pump(L) {
  if (live !== L || L.busy || !L.session) return; L.busy = true;
  try {
    while (live === L && (secs(L) >= SEND || (L.ending && L.wait.length))) {
      const piece = new Blob(L.wait.splice(0)), made = Date.now(); L.seq++; L.fresh = false;
      for (let n = 0; live === L; n++) {
        const r = await ask(L, 'POST', '/live/audio?s=' + L.session + '&n=' + L.seq, null, piece); if (live !== L) return;
        if (r.s === 200) { if (r.j.on) L.was = true; tell({ state: r.j.on ? 'live' : 'starting', listening: r.j.listening }); break; }
        if (r.s === 410 && !r.j.final && !L.ending) { // the server restarted, or we were cut off too long: start the show again
          tell({ state: 'lost' }); L.session = ''; if (!(await begin(L, false))) return; if (L.fresh) break; L.seq = 1; continue;
        }
        if (!passing(r.s)) return finish(L.ending ? '' : r.j.error || 'The show ended.');
        tell({ state: 'lost' }); if (L.ending || Date.now() - made > MOST * 1000) break; await sleep(Math.min(3000, 400 * (n + 1)));
      }
    }
    if (live === L && L.ending) { await ask(L, 'DELETE', '/live', { session: L.session }); if (live === L) finish(); }
  } finally { L.busy = false; }
}
function goLive(m) {
  const L = live = { api: m.api, title: m.title, from: m.from, port: m.port, wait: [], seq: 0, session: '', busy: false };
  tell({ state: 'starting' });
  m.port.onmessage = e => {
    if (live !== L || !L.enc || L.ending) return; const [l, r] = L.res.run(e.data[0], e.data[1]); L.enc.add(l, r, L.wait);
    const most = Math.round(MOST * L.rate / FRAME); if (L.wait.length > most) L.wait.splice(0, L.wait.length - most); // cut off a while: skip to now
    if (!L.busy && secs(L) >= SEND) pump(L);
  };
  begin(L, !!m.take);
}

onmessage = e => {
  const m = e.data;
  if (m.live) return goLive(m.live);
  if (m.stop) { if (!live) return tell({ state: 'off', error: '' }); live.ending = true; if (!live.session && !live.was) return finish(); return pump(live); }
  try { convert(m); } catch (x) { file = null; postMessage({ error: 'That file couldn’t be turned into an MP3.' }); }
};
