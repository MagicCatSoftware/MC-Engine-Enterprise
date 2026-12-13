// Live video: the rules, the video, and who's watching.
// The broadcaster's browser makes the video (public/stream-encode.js) and sends it in pieces of about 2 seconds. Each is
// saved as data/streams/<id>/<n>.m4s; viewers fetch the newest ones, and the same pieces become the recording.
// Nothing is converted here. What's on is kept in memory (so our-stuff.ca runs as one process) and can be picked up
// again from the folder after a restart.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Stream, StreamNote } = require('../models/Stream');
const User = require('../models/User');
const Rooms = require('./rooms'); // (its live updates: a stream is a room there too)

const DIR = process.env.STREAM_DIR || path.join(__dirname, '..', 'data', 'streams');
const CATEGORIES = ['Just chatting', 'Music', 'Art & making', 'Games', 'Cooking', 'Outdoors', 'Community', 'Learning', 'Sports', 'Technology', 'Faith', 'News & talk', 'Other'];
const MB = 1 << 20, GB = 1 << 30;
const MAX_TITLE = 100, MAX_ABOUT = 1000, MAX_CHAT = 500, MAX_COMMENT = 2000;
const MAX_STORAGE = 3 * GB, KEEP_FREE = (+process.env.STREAM_KEEP_FREE_MB || 15360) * MB; // recordings: each member's share; always left free
const MAX_PIECE = 3 * MB, MAX_KBPS = 4500, LONGEST = 4 * 3600_000, AWAY = 90_000;          // how long we wait for a broadcaster who dropped out
const MAX_LIVE = 8, MAX_OUT = (+process.env.STREAM_MAX_MBPS || 100) * 1000, MAX_PLACE = 25; // streams at once; kbit/s to all viewers; viewers on one network
const WINDOW = 8, SPARE = 20;                                                            // pieces offered to live viewers; pieces kept when not recording
const SEEN = 25_000;
const bad = (status, message, more) => ({ status, message, ...more });
const line = s => String(s || '').replace(/[\p{Cc}\p{Zl}\p{Zp}​‪-‮⁦-⁩]+/gu, ' ').replace(/\s+/g, ' ').trim();
const block = s => String(s || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const urlOf = s => '/streams/' + s._id;
const dirOf = id => path.join(DIR, String(id));

function cleanStream(b) {
  const title = line(b.title), about = block(b.about), category = String(b.category || '');
  if (title.length < 2 || !/[\p{L}\p{N}]/u.test(title)) throw bad(400, 'Give your stream a title.');
  if (title.length > MAX_TITLE) throw bad(400, `Titles can be up to ${MAX_TITLE} characters.`);
  if (about.length > MAX_ABOUT) throw bad(400, `Descriptions can be up to ${MAX_ABOUT} characters.`);
  if (!CATEGORIES.includes(category)) throw bad(400, 'Pick what your stream is about.');
  return { title, about, category, chatOn: b.chatOn !== false, commentsOn: b.commentsOn !== false };
}
async function create(user, b) {
  const v = cleanStream(b);
  if (await Stream.countDocuments({ ownerId: user._id, status: 'ready' }) >= 5) throw bad(403, 'You have 5 streams set up that haven’t started. Use one of those, or delete one.');
  if (await Stream.countDocuments({ ownerId: user._id, createdAt: { $gt: new Date(Date.now() - 864e5) } }) >= 20) throw bad(429, 'You can set up to 20 streams a day. Try again tomorrow.');
  return Stream.create({ ...v, keep: b.keep !== false, ownerId: user._id });
}

// ── The video ──
// id -> { ownerId, session, seq, inits: [codecs], pieces: [{ n, d, b, i, t }], ms, bytes, next, lastAt, keep, ... }
const shows = new Map(), loading = new Map(), ending = new Set(), over = new Map(); // (over: ended sessions -> why)
const show = id => shows.get(String(id)) || null;
const live = id => { const L = show(id); return L && L.pieces.length ? L : null; };

// the folder's list: "i <codecs>" for each kind of video, "p <n> <ms> <bytes> <kind> <start>" for each piece
async function readList(id) {
  const out = { inits: [], pieces: [], ms: 0, bytes: 0, next: 0 }; let text = ''; try { text = await fs.promises.readFile(path.join(dirOf(id), 'list'), 'utf8'); } catch (e) { return out; }
  const have = new Set(await fs.promises.readdir(dirOf(id)));
  for (const l of text.split('\n')) {
    const p = l.split(' '); if (p[0] === 'i' && p[1]) out.inits.push(p[1]);
    if (p[0] === 'p' && p.length === 6) { const x = { n: +p[1], d: +p[2], b: +p[3], i: +p[4], t: +p[5] }; out.next = x.n + 1; out.ms = x.t + x.d; if (have.has(x.n + '.m4s')) { out.pieces.push(x); out.bytes += x.b; } }
  }
  return out;
}
function open(s) { // bring a show into memory (once, however many ask)
  const id = String(s._id); if (shows.has(id)) return Promise.resolve(shows.get(id)); if (loading.has(id)) return loading.get(id);
  const p = (async () => {
    await fs.promises.mkdir(dirOf(id), { recursive: true }); const l = await readList(id);
    const L = { id, ownerId: String(s.ownerId), keep: s.keep, keptTo: s.keptTo == null ? null : s.keptTo, title: s.title, session: '', seq: 0, lastAt: Date.now(), checked: Date.now(), began: +(s.startedAt || Date.now()), kbps: 1500, viewers: new Map(), peak: s.peak || 0, others: 0, spaceAt: 0, busy: Promise.resolve(), ...l };
    shows.set(id, L); return L;
  })().finally(() => loading.delete(id));
  loading.set(id, p); return p;
}

// take: carry on here even if another tab or device is live
async function start(s, take) {
  if (s.status === 'ended') throw bad(409, 'This stream is over. Set up a new one to go live again.', { final: true });
  if (ending.has(String(s._id))) throw bad(503, 'This stream is just ending. Try again in a moment.');
  const old = show(s._id); if (old && old.session && !take && Date.now() - old.lastAt < 15_000) throw bad(409, 'This stream is already live from another tab or device.', { elsewhere: true });
  if (!old && shows.size >= MAX_LIVE) throw bad(503, 'Too many streams are live right now. Please try again a little later.', { final: true });
  if (await Stream.exists({ ownerId: s.ownerId, status: 'live', _id: { $ne: s._id } })) throw bad(409, 'You already have another stream going. End that one first.', { final: true });
  fs.mkdirSync(DIR, { recursive: true }); if (await free() < Math.min(KEEP_FREE, 2 * GB)) throw bad(503, 'our-stuff.ca is short on space right now. Please try again later.', { final: true });
  const L = await open(s); if (L.session) { if (over.size > 500) over.clear(); over.set(L.session, 'Your stream moved to another tab or device.'); }
  L.others = await usedBy(s.ownerId, s._id); L.session = crypto.randomBytes(12).toString('hex'); L.seq = 0; L.lastAt = Date.now(); L.fresh = true; return L;
}
const free = async () => { const d = await fs.promises.statfs(DIR); return d.bavail * d.bsize; };
const usedBy = async (ownerId, but) => (await Stream.find({ ownerId, _id: { $ne: but } }, 'bytes').lean()).reduce((n, s) => n + (s.bytes || 0), 0);
function mine(id, ownerId, session) {
  const L = show(id); if (L && L.session && L.session === session && L.ownerId === String(ownerId)) return L;
  throw bad(410, over.get(session) || 'The stream was cut off.', { final: over.has(session) });
}
// an MP4's outer boxes, or null if it isn't whole
function boxes(b) { const out = []; let i = 0; while (i < b.length) { if (i + 8 > b.length) return null; const n = b.readUInt32BE(i); if (n < 8 || i + n > b.length) return null; out.push(b.toString('latin1', i + 4, i + 8)); i += n; } return out.join(' '); }
// one at a time per show, so pieces are saved and listed in order
const inTurn = (L, fn) => { const p = L.busy.then(fn, fn); L.busy = p.catch(() => {}); return p; };

// what the next pieces are made of (sent at the start, and again if the picture's format changes)
const addInit = (L, b, codecs) => inTurn(L, async () => {
  if (boxes(b) !== 'ftyp moov' || b.length > 20_000 || !/^avc1\.[0-9a-f]{6},mp4a\.40\.[0-9]{1,2}$/i.test(codecs) || L.inits.length >= 300) throw bad(415, 'That video can’t be streamed.', { final: true });
  await fs.promises.writeFile(path.join(dirOf(L.id), 'i' + L.inits.length + '.mp4'), b); await fs.promises.appendFile(path.join(dirOf(L.id), 'list'), 'i ' + codecs + '\n');
  L.inits.push(codecs); L.lastAt = Date.now(); L.fresh = false;
});
// the next piece, `d` ms long -> true if this is the very first
const addPiece = (L, seq, d, b) => inTurn(L, async () => {
  if (!(seq > L.seq)) return false; // (sent twice: we have it)
  if (L.fresh || !L.inits.length || boxes(b) !== 'moof mdat' || b.length > MAX_PIECE || !(d >= 100 && d <= 15_000)) throw bad(415, 'That video can’t be streamed.', { final: true });
  const now = Date.now(), n = L.next; if (!L.pieces.length && !n) L.began = now;
  if (L.ms + d > now - L.began + 60_000 || L.ms > 60_000 && L.bytes && b.length * 8 / d > MAX_KBPS * 3) throw bad(429, 'Video is arriving too fast.', { final: true });
  if (show(L.id) !== L) throw bad(410, 'The stream was cut off.');
  await fs.promises.writeFile(path.join(dirOf(L.id), n + '.m4s'), b); await fs.promises.appendFile(path.join(dirOf(L.id), 'list'), `p ${n} ${d} ${b.length} ${L.inits.length - 1} ${L.ms}\n`);
  L.pieces.push({ n, d, b: b.length, i: L.inits.length - 1, t: L.ms }); L.next++; L.ms += d; L.bytes += b.length; L.seq = seq; L.lastAt = now; L.kbps = Math.round(L.kbps * 0.9 + b.length * 8 / d * 0.1);
  // out of room? the show goes on, but the recording stops here
  if (L.keep && L.keptTo == null) {
    let full = L.others + L.bytes > MAX_STORAGE; if (!full && now - L.spaceAt > 60_000) { L.spaceAt = now; full = await free() < KEEP_FREE; }
    if (full) { L.keptTo = n; await Stream.updateOne({ _id: L.id }, { $set: { keptTo: n } }); }
  }
  while (L.pieces.length > SPARE) { // only what's being recorded stays
    const k = L.keep ? (L.keptTo == null ? -1 : L.pieces.findIndex(p => p.n > L.keptTo)) : 0; if (k < 0 || L.pieces.length - k <= SPARE) break;
    const [p] = L.pieces.splice(k, 1); L.bytes -= p.b; fs.promises.unlink(path.join(dirOf(L.id), p.n + '.m4s')).catch(() => {});
  }
  return n === 0;
});

async function end(id, why) {
  const L = show(id); if (!L) return; shows.delete(L.id); if (why && L.session) { if (over.size > 500) over.clear(); over.set(L.session, why); }
  ending.add(L.id);
  try {
    await L.busy; if (!(await Stream.exists({ _id: L.id }))) return;
    if (!L.next) { await fs.promises.rm(dirOf(L.id), { recursive: true, force: true }); return; } // (never got going: they can try again)
    await finish(L.id, L.keep, L.keptTo, L.peak);
  } finally { ending.delete(L.id); }
  Rooms.broadcast(L.id, { type: 'status', status: 'ended' });
}
// tidy the folder into a recording, or remove it
async function finish(id, keep, keptTo, peak) {
  const l = await readList(id), kept = keep ? l.pieces.filter(p => keptTo == null || p.n <= keptTo) : [], ms = kept.reduce((n, p) => n + p.d, 0), ok = ms >= 3000;
  if (ok) for (const p of l.pieces) { if (!kept.includes(p)) await fs.promises.unlink(path.join(dirOf(id), p.n + '.m4s')).catch(() => {}); }
  else await fs.promises.rm(dirOf(id), { recursive: true, force: true });
  await Stream.updateOne({ _id: id }, { $set: { status: 'ended', endedAt: new Date(), recorded: ok, ms: ok ? ms : 0, bytes: ok ? kept.reduce((n, p) => n + p.b, 0) : 0, ...(ok ? {} : { thumbAt: null }), ...(peak ? { peak } : {}) } });
}

// shows whose broadcaster left, that ran too long, or were hidden, deleted or banned; and any left over from a restart
let sweeping = false;
async function sweep() {
  if (sweeping) return; sweeping = true; const now = Date.now();
  try {
    for (const L of [...shows.values()]) {
      for (const [k, v] of L.viewers) if (now - v.at > SEEN) L.viewers.delete(k);
      if (now - L.lastAt > AWAY) await end(L.id); else if (L.ms > LONGEST) await end(L.id, 'Streams can run for up to 4 hours. You can start another.');
      else if (now - L.checked > 30_000) {
        L.checked = now; const s = await Stream.findById(L.id, 'hidden ownerId').lean(), o = s && await User.findById(s.ownerId, 'bannedUntil').lean();
        if (!s || s.hidden || !o || (o.bannedUntil && +o.bannedUntil > now)) await end(L.id, 'This stream isn’t available right now.'); else if (L.peak) await Stream.updateOne({ _id: L.id, peak: { $lt: L.peak } }, { $set: { peak: L.peak } }, { timestamps: false });
      }
    }
    for (const [k, r] of replays) { for (const [v, x] of r) if (now - x.at > SEEN) r.delete(v); if (!r.size) replays.delete(k); }
    for (const s of await Stream.find({ status: 'live', _id: { $nin: [...shows.keys(), ...ending] } }).lean()) await open(s); // (the broadcaster has a moment to come back)
  } finally { sweeping = false; }
}

// ── What viewers fetch ──
const pieceUrl = (id, p) => `/streams/${id}/v/${p.n}.m4s`, initUrl = (id, i) => `/streams/${id}/v/i${i}.mp4`;
// as a list for our own player -> { live, codecs, pieces: [[n, start ms, length ms, kind]] } ; after: only newer ones
const recordings = new Map(); // (read once, kept a while)
async function recording(s) {
  const id = String(s._id); let r = recordings.get(id); if (!r) { r = await readList(id); const z = r.pieces[r.pieces.length - 1]; r.ms = z ? z.t + z.d : 0; if (recordings.size > 40) recordings.delete(recordings.keys().next().value); recordings.set(id, r); } return r;
}
async function list(s, after) {
  const L = live(s._id), l = L || (s.status === 'ended' && s.recorded ? await recording(s) : null); if (!l) return null;
  const P = (L ? l.pieces.slice(-WINDOW) : l.pieces).filter(p => !(p.n <= after)); return { live: !!L, codecs: l.inits, away: !!L && Date.now() - L.lastAt > 8000, ms: l.ms, pieces: P.map(p => [p.n, p.t, p.d, p.i]) };
}
// and as an HLS playlist, for iPhones and other players
async function playlist(s) {
  const L = live(s._id), l = L || (s.status === 'ended' && s.recorded ? await recording(s) : null); if (!l) return null;
  const P = L ? l.pieces.slice(-WINDOW) : l.pieces; if (!P.length) return null; let kind = null;
  const out = ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-TARGETDURATION:' + Math.ceil(Math.max(2000, ...P.map(p => p.d)) / 1000), '#EXT-X-INDEPENDENT-SEGMENTS', '#EXT-X-MEDIA-SEQUENCE:' + P[0].n, '#EXT-X-DISCONTINUITY-SEQUENCE:' + P[0].i, ...(L ? [] : ['#EXT-X-PLAYLIST-TYPE:VOD'])];
  for (const p of P) { if (p.i !== kind) { if (kind !== null) out.push('#EXT-X-DISCONTINUITY'); out.push(`#EXT-X-MAP:URI="${initUrl(s._id, p.i)}"`); kind = p.i; } out.push(`#EXTINF:${(p.d / 1000).toFixed(3)},`, pieceUrl(s._id, p)); }
  if (!L) out.push('#EXT-X-ENDLIST'); return out.join('\n') + '\n';
}

// ── Who's watching: each browser says so every 10 seconds ──
const replays = new Map(), counted = new Map(); // recordings being watched; who already counted toward "views" lately
const load = () => [...shows.values()].reduce((n, L) => n + L.viewers.size * L.kbps, 0) + [...replays.values()].reduce((n, r) => n + r.size * 1500, 0);
const watching = id => { const L = show(id), r = replays.get(String(id)); return L ? L.viewers.size : r ? r.size : 0; };
// -> an error message, or ''
function watch(s, key, place) {
  const id = String(s._id), L = show(id), now = Date.now(); let set = L ? L.viewers : replays.get(id); if (!set) replays.set(id, set = new Map());
  const old = set.get(key);
  if (!old) {
    if (load() + (L ? L.kbps : 1500) > MAX_OUT) return 'our-stuff.ca video is full right now. Please try again in a few minutes.';
    if ([...set.values()].filter(v => v.place === place).length >= MAX_PLACE) return 'Too many people are watching from your network.';
  }
  set.set(key, { at: now, since: old ? old.since : now, place }); if (L && L.viewers.size > L.peak) L.peak = L.viewers.size;
  const k = id + '|' + key; if (old && now - old.since > 8000 && !(counted.get(k) > now - 6 * 3600_000)) { if (counted.size > 20_000) counted.clear(); counted.set(k, now); Stream.updateOne({ _id: id }, { $inc: { views: 1 } }, { timestamps: false }).catch(() => {}); }
  return '';
}
const leave = (id, key) => { const L = show(id), r = replays.get(String(id)); if (L) L.viewers.delete(key); if (r) r.delete(key); };

// ── Chat and comments ──
function cleanNote(kind, t) {
  t = kind === 'chat' ? line(t) : block(t); const max = kind === 'chat' ? MAX_CHAT : MAX_COMMENT;
  if (!t) throw bad(400, kind === 'chat' ? 'Message is empty' : 'Write a comment first.'); if (t.length > max) throw bad(413, `${kind === 'chat' ? 'Messages' : 'Comments'} can be up to ${max.toLocaleString('en-CA')} characters.`); return t;
}
async function say(s, userId, kind, text) {
  const L = live(s._id), n = await StreamNote.create({ streamId: s._id, userId, kind, text, ...(kind === 'chat' && L ? { ms: Math.round(L.ms + Math.min(5000, Date.now() - L.lastAt)) } : {}) });
  const still = kind === 'comment' ? (await Stream.updateOne({ _id: s._id }, { $inc: { comments: 1 } }, { timestamps: false })).matchedCount : await Stream.exists({ _id: s._id });
  if (!still) { await StreamNote.deleteOne({ _id: n._id }); throw bad(404, 'This stream was deleted.'); } return n;
}
async function unsay(n) {
  if (!(await StreamNote.deleteOne({ _id: n._id })).deletedCount) return false;
  if (n.kind === 'comment') await Stream.updateOne({ _id: n.streamId, comments: { $gt: 0 } }, { $inc: { comments: -1 } }, { timestamps: false });
  Rooms.broadcast(n.streamId, { type: 'gone', id: String(n._id) }); return true;
}

async function remove(s) {
  const id = String(s._id), L = show(id); if (L && L.session) over.set(L.session, 'This stream was deleted.'); shows.delete(id); recordings.delete(id); await Stream.deleteOne({ _id: id }); await StreamNote.deleteMany({ streamId: id });
  Rooms.broadcast(id, { type: 'status', status: 'deleted' }); await fs.promises.rm(dirOf(id), { recursive: true, force: true });
}
async function setHidden(s, hidden, reason, by) {
  await Stream.updateOne({ _id: s._id }, hidden ? { $set: { hidden: true, hiddenReason: reason || 'Breaks our rules', hiddenBy: by } } : { $set: { hidden: false }, $unset: { hiddenReason: 1, hiddenBy: 1 } }, { timestamps: false });
  if (hidden) { await end(s._id, 'This stream was closed by our moderators.'); Rooms.turnOut(s._id, null, 'This stream was closed by our moderators.'); }
}

// (only our-stuff.ca's own server looks after the shows; others may load this file too)
const run = () => setInterval(() => sweep().catch(e => console.error('[streams]', e.message)), 4000).unref();

module.exports = { _forget: () => shows.clear(), run, DIR, CATEGORIES, MAX_TITLE, MAX_ABOUT, MAX_CHAT, MAX_COMMENT, MAX_STORAGE, MAX_PIECE, urlOf, dirOf, cleanStream, cleanNote, create, start, mine, addInit, addPiece, end, live, show, list, playlist, watch, watching, leave, usedBy, say, unsay, remove, setHidden };
