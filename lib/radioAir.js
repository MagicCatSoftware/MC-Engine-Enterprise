// Broadcasting: one endless MP3 stream per station, sent to everyone listening at the speed it plays.
// A station's channel runs only while someone listens; the playlist's clock (lib/radio.js onNow) says where to start.
// While its owner is live (lib/radioLive.js) that goes out instead, and the playlist carries on underneath by the clock.
// Kept in memory, so our-stuff.ca runs as one process. (Staff hiding a station reaches it here too.)
const Radio = require('./radio');
const Live = require('./radioLive');
const { Reader, SAMPLES } = require('./mp3');
const { RadioStation } = require('../models/Radio');
const User = require('../models/User');

const TICK = 250, HEAD = 4000, WAIT = 2500;                 // ms; new listeners get the last few seconds at once, so sound starts right away
const MAX_LAG = 1 << 19, CHECK = 30_000, STAY = 30_000;
const MAX_STATION = 300, MAX_ALL = 800, MAX_ONE_PLACE = 25; // listeners
const channels = new Map();                    // station id -> Channel
let total = 0; const places = new Map();       // listeners on every station, and from each network address
const counted = new Map();                     // who already counted toward "listens" lately

class Channel {
  constructor(s) { this.id = String(s._id); this.s = s; this.ears = new Map(); this.recent = []; this.cur = null; this.busy = false; this.owed = 0; this.bad = 0; }
  get frameMs() { const L = Live.onAir(this.id); return SAMPLES * 1000 / ((L && L.rate) || this.s.rate || 44100); }
  start() { const L = Live.onAir(this.id); this.t = Date.now() - (L ? Math.max(0, Math.min(HEAD, L.held - 1000)) : HEAD); this.checked = Date.now(); this.timer = setInterval(() => this.tick(), TICK); this.tick(); }
  stop() { clearInterval(this.timer); this.timer = null; this.letGo(); this.recent = []; if (channels.get(this.id) === this) channels.delete(this.id); }
  letGo() { const c = this.cur; this.cur = null; if (c) c.r.close(); }
  // move to what the clock says should be on (keeping on if that's this track already, near enough)
  async find(when) {
    const on = Radio.onNow(this.s, when); if (!on) { this.letGo(); return false; }
    if (this.cur && this.cur.id === String(on.track._id) && Math.abs(this.cur.r.frame * this.frameMs - on.at) < 3000) return true;
    return this.open(on.track, Math.floor(on.at / this.frameMs));
  }
  async open(track, frame) {
    this.letGo();
    try { const r = await Reader.open(Radio.fileOf(this.s, track), frame); if (!this.timer) { r.close(); return false; } this.cur = { id: String(track._id), r }; return true; }
    catch (e) { console.error('[radio]', this.id, 'track', String(track._id), e.message); return false; }
  }
  async next() { // the track after this one
    const T = this.s.tracks, i = T.findIndex(t => this.cur && String(t._id) === this.cur.id), t = T[(i + 1) % T.length];
    if (!t || !(await this.open(t, 0))) { this.letGo(); this.bad++; }
  }
  // due frames of a live show. If it's late, listeners still have a few seconds in hand, so wait a little before sending silence
  live(L) {
    const got = L.take(Math.floor(this.owed)); this.owed -= got.length;
    const late = Math.floor(this.owed - WAIT / this.frameMs); if (late > 0) { for (let i = 0; i < late; i++) got.push(L.silent()); this.owed -= late; }
    return got.length ? [{ data: Buffer.concat(got), frames: got.length }] : [];
  }
  async tick() {
    if (this.busy) return; this.busy = true;
    try {
      const now = Date.now();
      if (now - this.checked > CHECK) { this.checked = now; await this.fresh(); }
      const L = Live.onAir(this.id);
      if (!L && !this.s.tracks.length) return this.end();
      if (L) this.letGo();
      else if (!this.cur && !(await this.find(this.t))) { if (++this.bad > this.s.tracks.length) return this.end(); const t = this.s.tracks[this.bad % this.s.tracks.length]; if (!(await this.open(t, 0))) return; }
      this.owed += Math.min(now - this.t, HEAD * 2) / this.frameMs; this.t = now; // frames due since last time
      const parts = L ? this.live(L) : [];
      while (!L && this.owed >= 1 && this.cur && this.timer) {
        const got = await this.cur.r.take(Math.ceil(this.owed)); if (got.frames) { parts.push(got); this.owed -= got.frames; this.bad = 0; continue; }
        await this.next(); if (this.bad > this.s.tracks.length) return this.end();
      }
      if (!parts.length || !this.timer) return;
      const data = Buffer.concat(parts.map(p => p.data)), ms = parts.reduce((n, p) => n + p.frames, 0) * this.frameMs;
      this.recent.push({ data, ms }); let have = this.recent.reduce((n, r) => n + r.ms, 0); while (this.recent.length > 1 && have - this.recent[0].ms >= HEAD) have -= this.recent.shift().ms;
      for (const [res, ear] of this.ears) {
        if (res.writableLength > MAX_LAG) { res.destroy(); continue; } // too slow to keep up: their player reconnects
        res.write(data); ear.began = true;
        if (!ear.counted && now - ear.at > STAY) { ear.counted = true; count(this.id, ear.who); }
      }
    } catch (e) { console.error('[radio]', this.id, e.message); this.letGo(); }
    finally { this.busy = false; }
  }
  // Is it still allowed, and has anything changed?
  async fresh() {
    const s = await RadioStation.findById(this.id).lean(), o = s && await User.findById(s.ownerId, 'bannedUntil').lean();
    if (!s || s.hidden || !o || (o.bannedUntil && +o.bannedUntil > Date.now())) { this.s = { ...this.s, tracks: [] }; return; }
    this.s = s;
  }
  end() { for (const res of [...this.ears.keys()]) res.end(); this.stop(); }
}

function count(id, who) {
  const k = id + '|' + who, now = Date.now(); if (counted.get(k) > now - 30 * 60_000) return;
  if (counted.size > 20_000) counted.clear(); counted.set(k, now);
  RadioStation.updateOne({ _id: id }, { $inc: { listens: 1 } }, { timestamps: false }).catch(() => {});
}

// Someone starts listening. who: their account or network address; place: the address -> an error message, or ''
function listen(s, req, res, who, place) {
  const id = String(s._id); let c = channels.get(id);
  if (total >= MAX_ALL || (c && c.ears.size >= MAX_STATION)) return 'This station is full right now. Please try again in a few minutes.';
  if ((places.get(place) || 0) >= MAX_ONE_PLACE) return 'Too many players are running from your network.';
  res.socket.setNoDelay(true); res.status(200).set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-cache, no-store', 'Accept-Ranges': 'none', 'X-Accel-Buffering': 'no', 'icy-name': s.name.replace(/[^\x20-\x7e]/g, '').trim() || 'our-stuff.ca radio', 'icy-pub': '0' }); res.flushHeaders();
  if (!c) { c = new Channel(s); channels.set(id, c); }
  c.ears.set(res, { who, at: Date.now() }); total++; places.set(place, (places.get(place) || 0) + 1);
  for (const r of c.recent) res.write(r.data);
  if (!c.timer) c.start();
  let left = false; const leave = () => {
    if (left) return; left = true; c.ears.delete(res); total--; const n = places.get(place) - 1; if (n > 0) places.set(place, n); else places.delete(place);
    if (!c.ears.size && c.timer) c.stop();
  };
  res.on('close', leave); res.on('error', leave); return '';
}
const listening = id => { const c = channels.get(String(id)); return c ? new Set([...c.ears.values()].map(e => e.who)).size : 0; };
const busiest = () => [...channels.values()].map(c => c.id);
// the playlist changed: carry on from where it now is
function changed(s) { const c = channels.get(String(s._id)); if (!c) return; c.s = s; if (!s.tracks.length && !Live.onAir(c.id)) return c.end(); if (c.cur && !s.tracks.some(t => String(t._id) === c.cur.id)) c.letGo(); }
const silence = id => { Live.end(id, 'This station was taken off the air.'); const c = channels.get(String(id)); if (c) c.end(); };

module.exports = { listen, listening, busiest, changed, silence };
