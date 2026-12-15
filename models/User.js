const { mongoose } = require('../db/mongoose');

const userSchema = new mongoose.Schema({
  googleId:             { type: String, required: true, unique: true },
  email:                { type: String, required: true },
  name:                 String,
  picture:              String,
  googlePicture:        String, // the Google photo, kept when the user uploads their own picture
  username:             { type: String, unique: true, sparse: true, lowercase: true, trim: true },
  aiBuilds:             [Date], // when this person's recent AI changes ran (daily limit)
  profileViews:         { type: Number, default: 0 }, // unique visitors per day, both sites (lib/profileViews.js)
  profileLikes:         { type: Number, default: 0 }, // members who like this profile (lib/likes.js)
  profileFollowers:     { type: Number, default: 0 }, // members who follow this profile (lib/follows.js)
  freePageUsedAt:       Date,                         // their one free page or business (lib/plans.js)
  freeBuildUsedAt:      Date,                         // and their one free AI design
  // ── moderation (admin.our-stuff.ca) ──
  role:                 { type: String, enum: ['user', 'moderator', 'admin'], default: 'user' }, // super admins come from SUPERADMIN_EMAILS
  bannedUntil:          Date,   // banned from both sites until then (year 9999 = permanent)
  banReason:            String,
  bannedBy:             String,
  bannedAt:             Date,
  lastSeenAt:           Date,
  lastIp:               String,
  ips:                  [{ _id: false, ip: String, first: Date, last: Date, site: String }], // recent networks, newest last
  stripeCustomerId:         String,
  stripeSubscriptionId:     String,
  subscriptionStatus:       { type: String, default: 'inactive' },
  subscriptionPeriodEnd:    Date,
  // the our-stuff.ca plan (lib/plans.js); Stripe is the source, these are what it last said
  subscriptionPeriodStart:  Date,
  subscriptionEnding:       Boolean, // cancelled: runs out at the period's end
  subscriptionCheckedAt:    Date,
  planUses:                 [{ kind: { type: String }, at: Date }], // what they've made with it, newest last
  isPermanent:              { type: Boolean, default: false },
  manualPaid:               { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
