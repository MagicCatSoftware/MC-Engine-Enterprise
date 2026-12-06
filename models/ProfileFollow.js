// A member following someone's profile on our-stuff.ca (pages and businesses use PageFollow in
// models/Page.js). One per member per profile; the total lives on User.profileFollowers (lib/follows.js).
const { mongoose } = require('../db/mongoose');
const ObjectId = mongoose.Schema.Types.ObjectId;

const profileFollowSchema = new mongoose.Schema({
  targetId: { type: ObjectId, ref: 'User', required: true, index: true }, // the profile being followed
  userId:   { type: ObjectId, ref: 'User', required: true, index: true }, // the follower
}, { timestamps: true });
profileFollowSchema.index({ targetId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.models.ProfileFollow || mongoose.model('ProfileFollow', profileFollowSchema);
