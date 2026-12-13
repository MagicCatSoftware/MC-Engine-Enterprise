// Deletes a member's whole account (our-stuff.ca and magiccatengine.com share accounts): their
// profile, projects, Flash2 movies, pages and businesses, uploads, friendships, messages, likes,
// follows, reports, warnings, appeals and sign-ins. Everything is first saved to
// ~/backups/deleted-accounts/<stamp>-<username>/ so it can be restored by hand.
// Kept: IP bans (so a banned network stays banned) and the staff audit log.
// Used by admin.our-stuff.ca (super admin only).
const fs   = require('fs');
const os   = require('os');
const path = require('path');
const { mongoose } = require('../db/mongoose');
const { MEDIA_ROOT } = require('./avatar');
const pageFees = require('./pageFees');

const BACKUP_ROOT = process.env.ACCOUNT_BACKUP_DIR || path.join(os.homedir(), 'backups', 'deleted-accounts');

// -> { backup, deleted: { collection: count }, media, subscription } ; throws { status, message }
async function deleteAccount(user) {
  const db = mongoose.connection.db, id = user._id, sid = String(id);
  const col = n => db.collection(n);
  const pages = await col('pages').find({ ownerId: id }).toArray(), pageIds = pages.map(p => p._id);
  const comments = await col('comments').find({ $or: [{ userId: id }, { postId: { $in: pageIds } }] }).toArray(), commentIds = comments.map(c => c._id); // theirs, and the ones on their posts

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
    ['flags', { $or: [{ targetUser: id }, { reporter: id }] }],
    ['warnings', { userId: id }], ['appeals', { userId: id }], ['statdays', { target: { $in: [id, ...pageIds] } }],
    ['sessions', { session: { $regex: sid } }], ['ourstuff_sessions', { session: { $regex: sid } }], ['ourstuff_admin_sessions', { session: { $regex: sid } }],
  ];
  const found = {};
  for (const [name, q] of PLAN) { const docs = await col(name).find(q).toArray(); if (docs.length) found[name] = docs; }

  // A paid subscription has to stop before the account goes, or they'd keep being charged
  let subscription = null;
  if (user.stripeSubscriptionId && !['inactive', 'canceled'].includes(user.subscriptionStatus)) {
    const stripe = pageFees.stripe();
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

  // Take back the likes and follows they gave other people
  for (const l of (found.likes || []).filter(l => String(l.userId) === sid && !(l.kind === 'profile' && String(l.targetId) === sid))) {
    const prof = l.kind === 'profile', field = prof ? 'profileLikes' : 'likes';
    await col(prof ? 'users' : l.kind === 'comment' ? 'comments' : 'pages').updateOne({ _id: l.targetId, [field]: { $gt: 0 } }, { $inc: { [field]: -1 } });
  }
  for (const c of comments.filter(c => !pageIds.some(p => String(p) === String(c.postId))))
    await col('pages').updateOne({ _id: c.postId, comments: { $gt: 0 } }, { $inc: { comments: -1 } });
  for (const f of (found.profilefollows || []).filter(f => String(f.userId) === sid && String(f.targetId) !== sid))
    await col('users').updateOne({ _id: f.targetId, profileFollowers: { $gt: 0 } }, { $inc: { profileFollowers: -1 } });
  for (const f of (found.pagefollows || []).filter(f => String(f.userId) === sid && !pageIds.some(p => String(p) === String(f.pageId))))
    await col('pages').updateOne({ _id: f.pageId, followers: { $gt: 0 } }, { $inc: { followers: -1 } });

  const deleted = {};
  for (const [k, v] of Object.entries(found)) deleted[k] = (await col(k).deleteMany({ _id: { $in: v.map(x => x._id) } })).deletedCount;
  await col('ipbans').updateMany({ userId: id }, { $unset: { userId: 1 } }); // the bans themselves stay
  deleted.account = (await col('users').deleteOne({ _id: id })).deletedCount;
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  return { backup, deleted, media: files.length, subscription };
}

module.exports = { deleteAccount, BACKUP_ROOT };
