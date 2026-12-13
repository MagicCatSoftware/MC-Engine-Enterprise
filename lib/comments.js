// Comments on posts: the rules, and removing them with everything attached (their likes, the post's total).
const Comment = require('../models/Comment');
const Like = require('../models/Like');
const { Page } = require('../models/Page');

const MAX_CHARS = 2000;

function clean(text) { // -> the text, or throws { status, message }
  const t = String(text || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!t) throw { status: 400, message: 'Write a comment first.' };
  if (t.length > MAX_CHARS) throw { status: 413, message: `Comments can be up to ${MAX_CHARS.toLocaleString('en-CA')} characters.` };
  return t;
}
async function add(postId, userId, text) {
  const c = await Comment.create({ postId, userId, text });
  await Page.updateOne({ _id: postId }, { $inc: { comments: 1 } }, { timestamps: false });
  return c;
}
async function remove(c) {
  if (!(await Comment.deleteOne({ _id: c._id })).deletedCount) return false; // (already gone: the total isn't moved twice)
  await Promise.all([Like.deleteMany({ kind: 'comment', targetId: c._id }),
    Page.updateOne({ _id: c.postId, comments: { $gt: 0 } }, { $inc: { comments: -1 } }, { timestamps: false })]);
  return true;
}
// the post itself is going
async function removeAll(postId) {
  const ids = (await Comment.find({ postId }, '_id').lean()).map(c => c._id);
  if (ids.length) await Promise.all([Like.deleteMany({ kind: 'comment', targetId: { $in: ids } }), Comment.deleteMany({ _id: { $in: ids } })]);
}

module.exports = { MAX_CHARS, clean, add, remove, removeAll };
