const { mongoose } = require('../db/mongoose');

const userSchema = new mongoose.Schema({
  googleId:             { type: String, required: true, unique: true },
  email:                { type: String, required: true },
  name:                 String,
  picture:              String,
  googlePicture:        String, // the Google photo, kept when the user uploads their own picture
  username:             { type: String, unique: true, sparse: true, lowercase: true, trim: true },
  aiBuilds:             [Date], // when this person's recent AI profile designs ran (daily limit)
  profileViews:         { type: Number, default: 0 }, // unique visitors per day, both sites (lib/profileViews.js)
  profileLikes:         { type: Number, default: 0 }, // members who like this profile (lib/likes.js)
  profileFollowers:     { type: Number, default: 0 }, // members who follow this profile (lib/follows.js)
  freePageUsedAt:       Date,                         // their one free page / business (lib/pageFees.js)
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
  isPermanent:              { type: Boolean, default: false },
  manualPaid:               { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
