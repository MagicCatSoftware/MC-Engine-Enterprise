// Profile view counter, shared by our-stuff.ca/<name> and magiccatengine.com/<name>.
// Each visitor counts once per profile per day (signed-in people by account, everyone else
// by network + browser), the owner's own visits never count, and neither do bots or link
// previews. The total lives on User.profileViews; the per-day "already counted" records
// expire on their own after a few days.
const crypto = require('crypto');
const { mongoose } = require('../db/mongoose');
const User = require('../models/User');
const { networkKey } = require('./aiNetworks');
const analytics = require('./analytics');

const viewSchema = new mongoose.Schema({
  profile: { type: mongoose.Schema.Types.ObjectId, required: true },
  who:     { type: String, required: true },
  day:     { type: String, required: true },          // YYYY-MM-DD (UTC)
  at:      { type: Date, default: Date.now, expires: 3 * 24 * 3600 },
});
viewSchema.index({ profile: 1, who: 1, day: 1 }, { unique: true });
const ProfileView = mongoose.models.ProfileView || mongoose.model('ProfileView', viewSchema);

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|curl|wget|python|axios|node-fetch|go-http|java\/|headless|lighthouse|monitor/i;

// Count one view of `targetId` (a profile, or a page/business) owned by `ownerId`; true if it counted
async function countFor(req, targetId, ownerId) {
  if (!targetId) return false;
  if (req.user && String(req.user._id) === String(ownerId)) return false;       // your own visits
  const ua = String(req.get('user-agent') || '');
  if (!ua || BOT.test(ua) || req.method !== 'GET') return false;
  const who = req.user ? 'u:' + req.user._id
    : 'a:' + crypto.createHash('sha256').update((networkKey(req.ip) || req.ip || '') + '|' + ua).digest('hex').slice(0, 32);
  let unique = true;
  try {
    await ProfileView.create({ profile: targetId, who, day: new Date().toISOString().slice(0, 10) });
  } catch (e) {
    if (e.code !== 11000) throw e;
    unique = false;                                                              // already counted today
  }
  analytics.view(req, targetId, unique);                                         // every view, for the owner's analytics
  return unique;
}
async function countView(req, owner) {
  if (!owner || !owner._id || !(await countFor(req, owner._id, owner._id))) return false;
  await User.updateOne({ _id: owner._id }, { $inc: { profileViews: 1 } });
  return true;
}
async function countPageView(req, page) {
  if (!page || !(await countFor(req, page._id, page.ownerId))) return false;
  await require('../models/Page').Page.updateOne({ _id: page._id }, { $inc: { views: 1 } });
  return true;
}

module.exports = { countView, countPageView, ProfileView };
