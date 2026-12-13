// Likes on profiles, pages and businesses (models/Like.js). The like itself is the record of
// truth; the total on the profile / page is moved only when a like is actually added or removed,
// so double clicks and repeated requests can't skew it.
const Like = require('../models/Like');
const User = require('../models/User');
const { Page } = require('../models/Page');
const Comment = require('../models/Comment');
const analytics = require('./analytics');

const counterOf = kind => (kind === 'profile' ? { model: User, field: 'profileLikes' } : kind === 'comment' ? { model: Comment, field: 'likes' } : { model: Page, field: 'likes' });

async function isLiked(user, kind, targetId) {
  return !!(user && await Like.exists({ kind, targetId, userId: user._id }));
}

// on = true to like, false to unlike -> { liked, likes }
async function setLike(user, kind, targetId, on) {
  const { model, field } = counterOf(kind);
  let changed = false;
  if (on) {
    try { await Like.create({ kind, targetId, userId: user._id }); changed = true; }
    catch (e) { if (e.code !== 11000) throw e; } // already liked
  } else changed = (await Like.deleteOne({ kind, targetId, userId: user._id })).deletedCount === 1;
  if (changed && kind !== 'comment') analytics.event(targetId, on ? 'likes' : 'unlikes');
  if (changed) await model.updateOne(on ? { _id: targetId } : { _id: targetId, [field]: { $gt: 0 } }, { $inc: { [field]: on ? 1 : -1 } });
  const doc = await model.findById(targetId, field).lean();
  return { liked: on, likes: (doc && doc[field]) || 0 };
}

module.exports = { isLiked, setLike };
