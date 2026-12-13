// Chatrooms: the rules, who is in each room right now, and sending things to everyone in one.
// Who's here is kept in memory, like the rest of the live updates, so our-stuff.ca runs as one process.
// (admin.our-stuff.ca runs in that same process, so staff actions reach open rooms too.)
const { ChatRoom, RoomMessage } = require('../models/ChatRoom');
const User = require('../models/User');

const TOPICS = ['General', 'Local', 'Art & Flash2', 'Music', 'Movies & TV', 'Games', 'Sports', 'Technology', 'News', 'Learning', 'Food', 'Outdoors', 'Wellbeing'];
const MAX_NAME = 50, MAX_ABOUT = 300, MAX_BODY = 2000, MAX_OWNED = 20, MAX_A_DAY = 5, MAX_SHOWN = 100;
const bad = (status, message) => ({ status, message });

// What someone typed for a room -> { name, about, topic }, or throws { status, message }
function cleanRoom(b) {
  const line = s => String(s || '').replace(/[\p{Cc}\p{Zl}\p{Zp}​‪-‮⁦-⁩]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const name = line(b.name), about = line(b.about), topic = String(b.topic || '');
  if (name.length < 3 || !/[\p{L}\p{N}]/u.test(name)) throw bad(400, 'Give your chatroom a name of at least 3 characters.');
  if (name.length > MAX_NAME) throw bad(400, `Names can be up to ${MAX_NAME} characters.`);
  if (about.length > MAX_ABOUT) throw bad(400, `Descriptions can be up to ${MAX_ABOUT} characters.`);
  if (!TOPICS.includes(topic)) throw bad(400, 'Pick a topic, so people can find your chatroom.');
  return { name, about, topic };
}
function cleanBody(s) {
  const t = String(s || '').replace(/\r\n?/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim();
  if (!t) throw bad(400, 'Message is empty');
  if (t.length > MAX_BODY) throw bad(400, `Messages can be up to ${MAX_BODY} characters`);
  return t;
}
const slugOf = name => name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const urlOf = r => '/chatrooms/' + r.slug;

async function create(user, b) {
  const v = cleanRoom(b);
  const [owned, today] = await Promise.all([ChatRoom.countDocuments({ ownerId: user._id }), ChatRoom.countDocuments({ ownerId: user._id, createdAt: { $gt: new Date(Date.now() - 864e5) } })]);
  if (owned >= MAX_OWNED) throw bad(403, `You can have up to ${MAX_OWNED} chatrooms. Delete one you no longer use to make another.`);
  if (today >= MAX_A_DAY) throw bad(429, `You can make up to ${MAX_A_DAY} chatrooms a day. Try again tomorrow.`);
  let slug = slugOf(v.name); // (a name with no Latin letters or digits gets a short code)
  if (slug.length < 2 || slug === 'new') slug = (slug ? slug + '-' : 'room-') + Date.now().toString(36);
  const same = await ChatRoom.findOne({ slug }).lean();
  if (same) throw Object.assign(bad(409, same.hidden ? 'That name isn’t available. Try another.' : `There’s already a chatroom called “${same.name}”. Join it, or pick another name.`), same.hidden ? {} : { url: urlOf(same) });
  try { return await ChatRoom.create({ ...v, slug, ownerId: user._id }); }
  catch (e) { if (e && e.code === 11000) throw bad(409, 'Someone just used that name. Try another.'); throw e; }
}

// ── Who's in each room: roomId -> Map(res -> { id, username, name, picture }) ──
const live = new Map(), waiting = new Map();
const event = (roomId, data) => `event: room\ndata: ${JSON.stringify({ room: String(roomId), ...data })}\n\n`;
function broadcast(roomId, data) {
  const set = live.get(String(roomId)); if (!set) return;
  const msg = event(roomId, data);
  for (const res of set.keys()) res.write(msg);
}
function people(roomId) { // each person once, however many tabs they have open
  const by = new Map(); for (const p of (live.get(String(roomId)) || new Map()).values()) by.set(p.id, p);
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
}
const here = roomId => people(roomId).length;
const peopleOut = roomId => { const all = people(roomId); return { people: all.slice(0, MAX_SHOWN), here: all.length }; };
function tellPeople(roomId) { // a moment later, so moving from page to page doesn't flicker
  const k = String(roomId); if (waiting.has(k)) return;
  waiting.set(k, setTimeout(() => { waiting.delete(k); broadcast(k, { type: 'people', ...peopleOut(k) }); }, 400));
}
function enter(roomId, res, person) {
  const k = String(roomId); if (!live.has(k)) live.set(k, new Map());
  live.get(k).set(res, person); tellPeople(k);
}
function leave(roomId, res) {
  const k = String(roomId), set = live.get(k); if (!set || !set.delete(res)) return;
  if (!set.size) live.delete(k); else tellPeople(k);
}
// take one person (or, with no id, everyone) out of a room; their page shows why
function turnOut(roomId, userId, why) {
  const k = String(roomId), set = live.get(k); if (!set) return;
  for (const [res, p] of [...set]) if (!userId || p.id === String(userId)) { res.write(event(k, { type: 'out', why })); set.delete(res); }
  if (!set.size) live.delete(k); else tellPeople(k);
}

// ── Messages ──
async function say(room, userId, body) {
  const m = await RoomMessage.create({ roomId: room._id, userId, body });
  // (the room was deleted while this was being sent: leave nothing behind)
  const r = await ChatRoom.updateOne({ _id: room._id }, { $inc: { messages: 1 }, $set: { lastAt: m.createdAt } }, { timestamps: false });
  if (!r.matchedCount) { await RoomMessage.deleteOne({ _id: m._id }); throw bad(404, 'This chatroom was deleted.'); }
  return m;
}
async function unsay(m) {
  if (!(await RoomMessage.deleteOne({ _id: m._id })).deletedCount) return false;
  await ChatRoom.updateOne({ _id: m.roomId, messages: { $gt: 0 } }, { $inc: { messages: -1 } }, { timestamps: false });
  broadcast(m.roomId, { type: 'gone', id: String(m._id) });
  return true;
}
async function remove(room) {
  await ChatRoom.deleteOne({ _id: room._id }); await RoomMessage.deleteMany({ roomId: room._id });
  turnOut(room._id, null, 'This chatroom was deleted.');
}
async function setHidden(room, hidden, reason, by) {
  await ChatRoom.updateOne({ _id: room._id }, hidden ? { $set: { hidden: true, hiddenReason: reason || 'Breaks our rules', hiddenBy: by } } : { $set: { hidden: false }, $unset: { hiddenReason: 1, hiddenBy: 1 } }, { timestamps: false });
  if (hidden) turnOut(room._id, null, 'This chatroom was closed by our moderators.');
}
const bannedIds = async () => (await User.find({ bannedUntil: { $gt: new Date() } }, '_id').lean()).map(u => u._id);

module.exports = { TOPICS, MAX_NAME, MAX_ABOUT, MAX_BODY, cleanRoom, cleanBody, urlOf, create, broadcast, here, peopleOut, enter, leave, turnOut, say, unsay, remove, setHidden, bannedIds };
