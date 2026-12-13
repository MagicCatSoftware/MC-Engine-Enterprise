// Live shows: whoever runs a station broadcasts from their microphone. Their browser makes the MP3 (public/radio-encode.js)
// and sends about a second at a time; it waits here until the station's channel (lib/radioAir.js) sends it on.
// Kept in memory: after a restart the studio notices its show is gone and starts it again by itself.
const crypto = require('crypto');
const { frameAt, SAMPLES } = require('./mp3');
const { RadioStation } = require('../models/Radio');
const User = require('../models/User');

const READY = 1500, MOST = 10_000, KEEP = 4000;  // ms of sound: before going on the air; the most we hold; what we cut back to
const GONE = 15_000, LONGEST = 6 * 3600_000, MAX_LIVE = 20;
const lives = new Map(), over = new Map();       // station id -> show; ended shows -> why
const bad = (status, message, more) => ({ status, message, ...more });
const frameMs = L => SAMPLES * 1000 / L.rate;

class Show {
  constructor(s, title) {
    this.id = String(s._id); this.ownerId = String(s.ownerId); this.session = crypto.randomBytes(12).toString('hex'); this.title = title; this.track = null;
    this.rate = s.rate || 44100; this.channels = s.channels || 2; this.queue = []; this.seq = 0; this.on = false; this.at = this.lastAt = this.checked = Date.now(); this.taken = 0;
  }
  get held() { return this.queue.length * frameMs(this); } // ms of sound waiting
  // up to n frames of sound -> [Buffer]
  take(n) { this.taken = Date.now(); return this.queue.splice(0, n); }
  // a frame with no sound in it
  silent() { const b = Buffer.alloc(Math.floor(144000 * 64 / this.rate)); b[0] = 0xff; b[1] = 0xfb; b[2] = 5 << 4 | [44100, 48000, 32000].indexOf(this.rate) << 2; b[3] = this.channels === 1 ? 0xc0 : 0; return b; }
}

const get = id => lives.get(String(id)) || null;
const onAir = id => { const L = get(id); return L && L.on ? L : null; };
const ids = () => [...lives.values()].filter(L => L.on).map(L => L.id);

// take: carry on here even if another tab or device is live
function start(s, title, take) {
  const old = get(s._id); if (old && !take && Date.now() - old.lastAt < GONE) throw bad(409, 'This station is already live from another tab or device.', { elsewhere: true });
  if (!old && lives.size >= MAX_LIVE) throw bad(503, 'Too many stations are live right now. Please try again a little later.');
  if (old) end(old.id, 'Your live show moved to another tab or device.');
  const L = new Show(s, title); lives.set(L.id, L); return L;
}
function end(id, why) { const L = get(id); if (!L) return; lives.delete(L.id); L.queue = []; if (why) { if (over.size > 500) over.clear(); over.set(L.session, why); } }
const mine = (id, ownerId, session) => { const L = get(id); return L && L.session === session && L.ownerId === String(ownerId) ? L : null; };

// about a second of MP3. -> the show, or throws (410: the show is over; final: don't start it again)
function audio(id, ownerId, session, seq, b) {
  const L = mine(id, ownerId, session); if (!L) throw bad(410, over.get(session) || 'The show was cut off.', { final: over.has(session) });
  if (!(seq > L.seq)) return L; // (sent twice: we have it)
  const frames = []; let i = 0;
  while (i < b.length) { const f = frameAt(b, i); if (!f || f.rate !== L.rate || f.channels !== L.channels || i + f.size > b.length) throw bad(415, 'That isn’t sound this station can play.'); frames.push(Buffer.from(b.subarray(i, i + f.size))); i += f.size; }
  L.seq = seq; if (!frames.length) return L; L.lastAt = Date.now(); for (const f of frames) L.queue.push(f);
  const ms = L.held; if (!L.on && ms >= READY) L.on = true;
  if (ms > (Date.now() - L.taken < 2000 ? MOST : KEEP)) L.queue.splice(0, L.queue.length - Math.round(KEEP / frameMs(L))); // nobody listening, or too far behind: keep to the latest
  return L;
}

// shows that went quiet, ran too long, or whose station was hidden, deleted or banned
async function sweep() {
  const now = Date.now();
  for (const L of [...lives.values()]) {
    if (now - L.lastAt > GONE) end(L.id); else if (now - L.at > LONGEST) end(L.id, 'Live shows can run for up to 6 hours. You can start another.');
    else if (now - L.checked > 30_000) {
      L.checked = now; const s = await RadioStation.findById(L.id, 'hidden ownerId').lean(), o = s && await User.findById(s.ownerId, 'bannedUntil').lean();
      if (!s || s.hidden || !o || (o.bannedUntil && +o.bannedUntil > now)) end(L.id, 'This station isn’t available right now.');
    }
  }
}
setInterval(() => sweep().catch(e => console.error('[radio] live', e.message)), 3000).unref();

module.exports = { start, end, mine, audio, get, onAir, ids };
