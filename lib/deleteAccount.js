// Deletes a member's whole account (our-stuff.ca and magiccatengine.com share accounts): their
// profile, projects, Flash2 movies, pages and businesses, uploads, friendships, messages, chatrooms, radio stations, streams, likes,
// follows, reports, warnings, appeals and sign-ins. Everything is first saved to
// ~/backups/deleted-accounts/<stamp>-<username>/ so it can be restored by hand.
// Kept: IP bans (so a banned network stays banned) and the staff audit log.
// Used by admin.our-stuff.ca (super admin only).
const fs   = require('fs');
const os   = require('os');
const path = require('path');
const { mongoose } = require('../db/mongoose');
const { MEDIA_ROOT } = require('./avatar');
const Plans = require('./plans');
const Rooms = require('./rooms');
const Radio = require('./radio');
const Air = require('./radioAir');
const Streams = require('./streams');

const BACKUP_ROOT = process.env.ACCOUNT_BACKUP_DIR || path.join(os.homedir(), 'backups', 'deleted-accounts');

// -> { backup, deleted: { collection: count }, media, subscription } ; throws { status, message }
async function deleteAccount(user) {
  const db = mongoose.connection.db, id = user._id, sid = String(id);
  const col = n => db.collection(n);
  const pages = await col('pages').find({ ownerId: id }).toArray(), pageIds = pages.map(p => p._id);
  const comments = await col('comments').find({ $or: [{ userId: id }, { postId: { $in: pageIds } }] }).toArray(), commentIds = comments.map(c => c._id); // theirs, and the ones on their posts
  const stationIds = (await col('radiostations').find({ ownerId: id }, { projection: { _id: 1 } }).toArray()).map(s => s._id);
  const roomIds = (await col('chatrooms').find({ ownerId: id }, { projection: { _id: 1 } }).toArray()).map(r => r._id);

  const streamIds = (await col('streams').find({ ownerId: id }, { projection: { _id: 1 } }).toArray()).map(s => s._id);

  // What goes: [collection, query]
  const PLAN = [
    ['projects', { userId: id }], ['flashmovies', { userId: id }], ['dbrecords', { userId: id }], ['varstores', { userId: id }],
    ['pages', { ownerId: id }],
    ['pagefollows', { $or: [{ userId: id }, { pageId: { $in: pageIds } }] }],
    ['likes', { $or: [{ userId: id }, { kind: 'profile', targetId: id }, { kind: 'page', targetId: { $in: pageIds } }, { kind: 'comment', targetId: { $in: commentIds } }] }],
    ['comments', { _id: { $in: commentIds } }],
    ['profilefollows', { $or: [{ userId: id }, { targetId: id }] }],
    ['friendships', { $or: [{ requester: id }, { recipient: id }] }],
    ['messages', { $or: [{ from: id }, { to: id }] }],
    ['radiostations', { ownerId: id }], ['radiosubs', { $or: [{ userId: id }, { stationId: { $in: stationIds } }] }],
    ['streams', { ownerId: id }], ['streamnotes', { $or: [{ userId: id }, { streamId: { $in: streamIds } }] }],
    ['chatrooms', { ownerId: id }], ['roommessages', { $or: [{ userId: id }, { roomId: { $in: roomIds } }] }], // rooms they run, and what they said in others
    ['apikeys', { userId: id }], // their Flash2 API keys (routes/flash2Api.js)
    ['flags', { $or: [{ targetUser: id }, { reporter: id }] }],
    ['warnings', { userId: id }], ['appeals', { userId: id }], ['statdays', { target: { $in: [id, ...pageIds] } }],
    ['sessions', { session: { $regex: sid } }], ['ourstuff_sessions', { session: { $regex: sid } }], ['ourstuff_admin_sessions', { session: { $regex: sid } }],
  ];
  const found = {};
  for (const [name, q] of PLAN) { const docs = await col(name).find(q).toArray(); if (docs.length) found[name] = docs; }

  // A paid subscription has to stop before the account goes, or they'd keep being charged
  let subscription = null;
  await Plans.settle(user).catch(() => 0); user = (await Plans.refresh(user).catch(() => null)) || user; // (one just paid for, or changed at Stripe)
  if (user.stripeSubscriptionId && !['inactive', 'canceled'].includes(user.subscriptionStatus)) {
    const stripe = Plans.stripe();
    if (!stripe) throw { status: 503, message: 'They have a subscription and Stripe isn’t available to cancel it — try again later' };
    try { await stripe.subscriptions.cancel(user.stripeSubscriptionId); subscription = 'cancelled'; }
    catch (e) { if (e && e.code === 'resource_missing') subscription = 'already gone'; else throw { status: 502, message: 'Couldn’t cancel their Stripe subscription: ' + e.message }; }
  }

  // Back up everything first
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backup = path.join(BACKUP_ROOT, stamp + '-' + (user.username || sid).replace(/[^a-z0-9_-]/gi, ''));
  fs.mkdirSync(backup, { recursive: true });
  fs.writeFileSync(path.join(backup, 'user.json'), JSON.stringify(user.toObject ? user.toObject() : user));
  for (const [k, v] of Object.entries(found)) fs.writeFileSync(path.join(backup, k + '.json'), JSON.stringify(v));
  const dir = path.join(MEDIA_ROOT, sid), files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  if (files.length) fs.cpSync(dir, path.join(backup, 'media'), { recursive: true });

  const tapes = stationIds.map(s => path.join(Radio.DIR, String(s))).filter(d => fs.existsSync(d));
  for (const d of tapes) fs.cpSync(d, path.join(backup, 'radio', path.basename(d)), { recursive: true });

  for (const s of streamIds) await Streams.end(s, 'This stream was deleted.');

  // Take back the likes and follows they gave other people
  for (const l of (found.likes || []).filter(l => String(l.userId) === sid && !(l.kind === 'profile' && String(l.targetId) === sid))) {
    const prof = l.kind === 'profile', field = prof ? 'profileLikes' : 'likes';
    await col(prof ? 'users' : l.kind === 'comment' ? 'comments' : 'pages').updateOne({ _id: l.targetId, [field]: { $gt: 0 } }, { $inc: { [field]: -1 } });
  }
  for (const c of comments.filter(c => !pageIds.some(p => String(p) === String(c.postId))))
    await col('pages').updateOne({ _id: c.postId, comments: { $gt: 0 } }, { $inc: { comments: -1 } });
  for (const f of (found.radiosubs || []).filter(f => String(f.userId) === sid && !stationIds.some(s => String(s) === String(f.stationId))))
    await col('radiostations').updateOne({ _id: f.stationId, subscribers: { $gt: 0 } }, { $inc: { subscribers: -1 } });
  const said = new Map();
  for (const m of found.roommessages || []) if (!roomIds.some(r => String(r) === String(m.roomId))) { const k = String(m.roomId), x = said.get(k) || { id: m.roomId, n: 0 }; x.n++; said.set(k, x); }
  for (const r of said.values()) await col('chatrooms').updateOne({ _id: r.id }, [{ $set: { messages: { $max: [0, { $subtract: ['$messages', r.n] }] } } }]);
  const wrote = new Map();
  for (const n of found.streamnotes || []) if (n.kind === 'comment' && !streamIds.some(s => String(s) === String(n.streamId))) wrote.set(String(n.streamId), { id: n.streamId, n: ((wrote.get(String(n.streamId)) || {}).n || 0) + 1 });
  for (const r of wrote.values()) await col('streams').updateOne({ _id: r.id }, [{ $set: { comments: { $max: [0, { $subtract: ['$comments', r.n] }] } } }]);
  await col('streams').updateMany({ blocked: id }, { $pull: { blocked: id } });
  await col('chatrooms').updateMany({ blocked: id }, { $pull: { blocked: id } });
  for (const f of (found.profilefollows || []).filter(f => String(f.userId) === sid && String(f.targetId) !== sid))
    await col('users').updateOne({ _id: f.targetId, profileFollowers: { $gt: 0 } }, { $inc: { profileFollowers: -1 } });
  for (const f of (found.pagefollows || []).filter(f => String(f.userId) === sid && !pageIds.some(p => String(p) === String(f.pageId))))
    await col('pages').updateOne({ _id: f.pageId, followers: { $gt: 0 } }, { $inc: { followers: -1 } });

  const deleted = {};
  for (const [k, v] of Object.entries(found)) deleted[k] = (await col(k).deleteMany({ _id: { $in: v.map(x => x._id) } })).deletedCount;
  await col('ipbans').updateMany({ userId: id }, { $unset: { userId: 1 } }); // the bans themselves stay
  deleted.account = (await col('users').deleteOne({ _id: id })).deletedCount;
  for (const s of streamIds) { const from = Streams.dirOf(s); if (!fs.existsSync(from)) continue; const to = path.join(backup, 'streams', String(s)); fs.mkdirSync(path.dirname(to), { recursive: true }); try { fs.renameSync(from, to); } catch (e) { await fs.promises.cp(from, to, { recursive: true }); fs.rmSync(from, { recursive: true, force: true }); } } // (recordings are big: moved, not copied)
  stationIds.forEach(s => Air.silence(s)); for (const d of tapes) fs.rmSync(d, { recursive: true, force: true });
  for (const r of roomIds) Rooms.turnOut(r, null, 'This chatroom was deleted.');
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  return { backup, deleted, media: files.length, subscription };
}

module.exports = { deleteAccount, BACKUP_ROOT };
