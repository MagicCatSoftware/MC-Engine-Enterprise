// A member's comment on a post (a Page of kind 'post'). Totals: Page.comments, and Comment.likes (lib/likes.js).
const { mongoose } = require('../db/mongoose');
const ObjectId = mongoose.Schema.Types.ObjectId;

const commentSchema = new mongoose.Schema({
  postId: { type: ObjectId, ref: 'Page', required: true },
  userId: { type: ObjectId, ref: 'User', required: true, index: true },
  text:   { type: String, required: true },
  likes:  { type: Number, default: 0 },
}, { timestamps: true });
commentSchema.index({ postId: 1, _id: -1 });

module.exports = mongoose.models.Comment || mongoose.model('Comment', commentSchema);
