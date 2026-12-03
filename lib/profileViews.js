// Profile view counter, shared by our-stuff.ca/<name> and magiccatengine.com/<name>.
// Each visitor counts once per profile per day (signed-in people by account, everyone else
// by network + browser), the owner's own visits never count, and neither do bots or link
// previews. The total lives on User.profileViews; the per-day "already counted" records
// expire on their own after a few days.
const crypto = require('crypto');
const { mongoose } = require('../db/mongoose');
const User = require('../models/User');
const { networkKey } = require('./aiNetworks');

const viewSchema = new mongoose.Schema({
  profile: { type: mongoose.Schema.Types.ObjectId, required: true },
  who:     { type: String, required: true },
  day:     { type: String, required: true },          // YYYY-MM-DD (UTC)
  at:      { type: Date, default: Date.now, expires: 3 * 24 * 3600 },
});
viewSchema.index({ profile: 1, who: 1, day: 1 }, { unique: true });
const ProfileView = mongoose.models.ProfileView || mongoose.model('ProfileView', viewSchema);

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|curl|wget|python|axios|node-fetch|go-http|java\/|headless|lighthouse|monitor/i;

async function countView(req, owner) {
  if (!owner || !owner._id) return false;
  if (req.user && String(req.user._id) === String(owner._id)) return false;     // your own visits
  const ua = String(req.get('user-agent') || '');
  if (!ua || BOT.test(ua) || req.method !== 'GET') return false;
  const who = req.user ? 'u:' + req.user._id
    : 'a:' + crypto.createHash('sha256').update((networkKey(req.ip) || req.ip || '') + '|' + ua).digest('hex').slice(0, 32);
  try {
    await ProfileView.create({ profile: owner._id, who, day: new Date().toISOString().slice(0, 10) });
  } catch (e) {
    if (e.code === 11000) return false;                                          // already counted today
    throw e;
  }
  await User.updateOne({ _id: owner._id }, { $inc: { profileViews: 1 } });
  return true;
}

module.exports = { countView, ProfileView };
