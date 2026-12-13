// A member liking a profile or a page / business on our-stuff.ca. One per member per thing;
// the totals live on User.profileLikes and Page.likes (see lib/likes.js).
const { mongoose } = require('../db/mongoose');
const ObjectId = mongoose.Schema.Types.ObjectId;

const likeSchema = new mongoose.Schema({
  kind:     { type: String, enum: ['profile', 'page', 'comment'], required: true }, // 'page' covers businesses too
  targetId: { type: ObjectId, required: true },                         // the User, the Page or the Comment
  userId:   { type: ObjectId, ref: 'User', required: true, index: true },
}, { timestamps: true });
likeSchema.index({ kind: 1, targetId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.models.Like || mongoose.model('Like', likeSchema);
