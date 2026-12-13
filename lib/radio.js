// Radio stations: the rules, the playlist, and what's on at any moment.
// A station never stops: one track has a start time (its "anchor") and the rest follow, round and round, so what's
// playing can always be worked out from the clock. Nothing runs while nobody listens (lib/radioAir.js does the sending).
const fs = require('fs');
const path = require('path');
const { mongoose } = require('../db/mongoose');
const { RadioStation, RadioSub } = require('../models/Radio');
const Mp3 = require('./mp3');

const DIR = process.env.RADIO_DIR || path.join(__dirname, '..', 'data', 'radio');
const GENRES = ['Variety', 'Pop', 'Rock', 'Hip-hop & R&B', 'Country & folk', 'Celtic & Maritime', 'Indigenous', 'Electronic', 'Jazz & blues', 'Classical', 'Metal & punk', 'Chill', 'Faith', 'Kids & family', 'Talk', 'Stories', 'Comedy', 'News', 'Sports'];
const MB = 1 << 20, MAX_STATIONS = 3, MAX_TRACKS = 300, MAX_FILE = 150 * MB, MAX_STORAGE = 1024 * MB, KEEP_FREE = (+process.env.RADIO_KEEP_FREE_MB || 10240) * MB, MAX_NAME = 40, MAX_ABOUT = 500;
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])$/, TAKEN = new Set(['new', 'all', 'api', 'admin', 'search', 'live', 'listen', 'studio']);
const bad = (status, message) => ({ status, message });
const line = (s, n) => String(s || '').replace(/[\p{Cc}\p{Zl}\p{Zp}​‪-‮⁦-⁩]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const urlOf = s => '/radio/' + s.slug;
const fileOf = (s, t) => path.join(DIR, String(s._id), t._id + '.mp3');

function cleanStation(b) {
  const name = line(b.name, 200), about = line(b.about, 2000), genre = String(b.genre || '');
  if (name.length < 2 || !/[\p{L}\p{N}]/u.test(name)) throw bad(400, 'Give your station a name of at least 2 characters.');
  if (name.length > MAX_NAME) throw bad(400, `Names can be up to ${MAX_NAME} characters.`);
  if (about.length > MAX_ABOUT) throw bad(400, `Descriptions can be up to ${MAX_ABOUT} characters.`);
  if (!GENRES.includes(genre)) throw bad(400, 'Pick what kind of station it is.');
  return { name, about, genre };
}
// why an address can't be used, or ''
async function slugProblem(slug) {
  if (!SLUG_RE.test(slug)) return 'Addresses are 2 to 40 letters, numbers or dashes.';
  return TAKEN.has(slug) || await RadioStation.exists({ slug }) ? 'That address is taken. Try another.' : '';
}
async function create(user, b) {
  const v = cleanStation(b), slug = String(b.slug || '').toLowerCase().trim(), no = await slugProblem(slug); if (no) throw bad(409, no);
  if (await RadioStation.countDocuments({ ownerId: user._id }) >= MAX_STATIONS) throw bad(403, `You can have up to ${MAX_STATIONS} stations.`);
  try { return await RadioStation.create({ ...v, slug, ownerId: user._id }); }
  catch (e) { if (e && e.code === 11000) throw bad(409, 'Someone just took that address. Try another.'); throw e; }
}

// ── What's on ──
// -> { i, track, at (ms into it), startedAt } or null when there's nothing to play
function onNow(s, now = Date.now()) {
  const T = s.tracks || [], total = T.reduce((n, t) => n + t.ms, 0); if (!total) return null;
  let i = Math.max(0, T.findIndex(t => s.anchor && String(t._id) === String(s.anchor.track)));
  let left = (now - +new Date((s.anchor && s.anchor.at) || s.createdAt || 0)) % total; if (left < 0) left += total;
  while (left >= T[i].ms) { left -= T[i].ms; i = (i + 1) % T.length; }
  return { i, track: T[i], at: left, startedAt: now - left };
}
const trackOut = t => ({ title: t.title, artist: t.artist || '' });
function nowOut(s, now = Date.now()) {
  const on = onNow(s, now); if (!on) return { track: null, next: [], endsIn: 0 };
  const next = []; for (let k = 1; k <= Math.min(5, s.tracks.length - 1); k++) next.push(trackOut(s.tracks[(on.i + k) % s.tracks.length]));
  return { track: trackOut(on.track), ms: on.track.ms, at: Math.round(on.at), endsIn: Math.round(on.track.ms - on.at), next };
}

// ── Changing the playlist: one change at a time per station, and whatever is playing carries on ──
const busy = new Map();
function inTurn(id, fn) {
  const k = String(id), run = (busy.get(k) || Promise.resolve()).then(fn, fn), tail = run.catch(() => {});
  busy.set(k, tail); tail.then(() => { if (busy.get(k) === tail) busy.delete(k); }); return run;
}
// change: tracks -> new tracks (or throws). Returns the station as it now is.
const edit = (id, change, extra) => inTurn(id, async () => {
  const s = await RadioStation.findById(id).lean(); if (!s) throw bad(404, 'That station no longer exists');
  const on = onNow(s), old = s.tracks, tracks = await change(old.slice(), s); let anchor = null;
  if (tracks.length) {
    if (on) {
      const has = t => tracks.some(x => String(x._id) === String(t._id));
      if (has(on.track)) anchor = { track: on.track._id, at: new Date(on.startedAt) };
      else for (let k = 1; k <= old.length && !anchor; k++) { const t = old[(on.i + k) % old.length]; if (has(t)) anchor = { track: t._id, at: new Date() }; } // what was playing is gone: on to the next
    }
    anchor = anchor || { track: tracks[0]._id, at: new Date() };
  }
  await RadioStation.updateOne({ _id: id }, { $set: { tracks, anchor, ...(extra || {}), ...(tracks.length ? {} : { rate: null, channels: null }) } }, { runValidators: true });
  return RadioStation.findById(id).lean();
});

const usedBy = async ownerId => (await RadioStation.find({ ownerId }, 'tracks.bytes').lean()).reduce((n, s) => n + s.tracks.reduce((m, t) => m + (t.bytes || 0), 0), 0);
async function room(ownerId, s) { // why another track can't be added, or ''
  if (s.tracks.length >= MAX_TRACKS) return `A station can have up to ${MAX_TRACKS} tracks.`;
  if (await usedBy(ownerId) >= MAX_STORAGE) return 'Your radio storage is full (1 GB). Remove some tracks first.';
  fs.mkdirSync(DIR, { recursive: true }); const d = await fs.promises.statfs(DIR); if (d.bavail * d.bsize < KEEP_FREE) return 'our-stuff.ca is short on space right now. Please try again later.';
  return '';
}
const soundOf = s => `${s.rate / 1000} kHz ${s.channels === 1 ? 'mono' : 'stereo'}`;
// An uploaded file becomes the last track. `tmp` is deleted either way.
// (live: the show going out right now, which the first track has to match)
async function addTrack(s, tmp, name, live) {
  const id = new mongoose.Types.ObjectId(), dir = path.join(DIR, String(s._id)), file = path.join(dir, id + '.mp3'); let done = false;
  try {
    fs.mkdirSync(dir, { recursive: true });
    const m = await Mp3.clean(tmp, file), used = await usedBy(s.ownerId); if (used + m.bytes > MAX_STORAGE) throw bad(413, 'That would go over your 1 GB of radio storage. Remove some tracks first.');
    let title = m.title, artist = m.artist; // else from the file's name: "Artist - Title.mp3"
    if (!title) { const n = line(name, 200).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_+/g, ' ').replace(/^\d{1,3}[ .-]+(?=\S)/, '').trim(), p = /^(.+?) [-–] (.+)$/.exec(n); title = (p ? p[2] : n) || 'Untitled track'; if (p && !artist) artist = p[1]; }
    const track = { _id: id, title: line(title, 100), artist: line(artist, 100), frames: m.frames, bytes: m.bytes, ms: m.ms, rightsAt: new Date(), createdAt: new Date() };
    const out = await edit(s._id, (T, now) => {
      if (T.length >= MAX_TRACKS) throw bad(400, `A station can have up to ${MAX_TRACKS} tracks.`);
      const must = T.length ? now : live; if (must && (must.rate !== m.rate || must.channels !== m.channels)) throw bad(415, `This track is ${soundOf(m)}, but your station plays ${soundOf(must)}. Every track needs to match, so save it again as ${soundOf(must)}.`);
      return [...T, track];
    }, { rate: m.rate, channels: m.channels });
    done = true; return { station: out, track };
  } finally { fs.promises.unlink(tmp).catch(() => {}); if (!done) for (const f of [file, file + '.idx']) fs.promises.unlink(f).catch(() => {}); }
}
async function dropTrack(s, id) {
  const gone = s.tracks.find(t => String(t._id) === String(id)); if (!gone) throw bad(404, 'That track was already removed');
  const out = await edit(s._id, T => T.filter(t => String(t._id) !== String(id)));
  for (const f of [fileOf(s, gone), fileOf(s, gone) + '.idx']) fs.promises.unlink(f).catch(() => {});
  return out;
}
const reorder = (s, ids) => edit(s._id, T => {
  const by = new Map(T.map(t => [String(t._id), t])), out = [];
  for (const id of ids) { const t = by.get(String(id)); if (t) { out.push(t); by.delete(String(id)); } }
  return out.concat([...by.values()]); // (added while they were sorting)
});
const rename = (s, id, b) => edit(s._id, T => T.map(t => {
  if (String(t._id) !== String(id)) return t; const title = line(b.title, 100); if (!title) throw bad(400, 'Tracks need a title.');
  return { ...t, title, artist: line(b.artist, 100) };
}));

// ── Subscribing: the record is the truth, the total moves only on a real change ──
async function subscribe(userId, stationId, on) {
  let changed = false;
  if (on) { try { await RadioSub.create({ stationId, userId }); changed = true; } catch (e) { if (e.code !== 11000) throw e; } }
  else changed = (await RadioSub.deleteOne({ stationId, userId })).deletedCount === 1;
  if (changed) await RadioStation.updateOne(on ? { _id: stationId } : { _id: stationId, subscribers: { $gt: 0 } }, { $inc: { subscribers: on ? 1 : -1 } }, { timestamps: false });
  const s = await RadioStation.findById(stationId, 'subscribers').lean(); return { subscribed: on, subscribers: (s && s.subscribers) || 0 };
}
async function remove(s) {
  await Promise.all([RadioStation.deleteOne({ _id: s._id }), RadioSub.deleteMany({ stationId: s._id })]);
  await fs.promises.rm(path.join(DIR, String(s._id)), { recursive: true, force: true });
}

module.exports = { line, DIR, GENRES, MAX_NAME, MAX_ABOUT, MAX_FILE, MAX_STORAGE, MAX_STATIONS, MAX_TRACKS, urlOf, fileOf, cleanStation, slugProblem, create, onNow, nowOut, room, usedBy, addTrack, dropTrack, reorder, rename, subscribe, remove };
