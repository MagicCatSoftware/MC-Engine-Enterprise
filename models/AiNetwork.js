const { mongoose } = require('../db/mongoose');

// One document per network (an IPv4 address, or an IPv6 /64) that has used AI profile designs.
// Used to stop people making extra accounts to get past the per-account daily limit.
const aiNetworkSchema = new mongoose.Schema({
  key:           { type: String, required: true, unique: true }, // '203.0.113.7' or '2001:db8:1:2::/64'
  builds:        [{ _id: false, at: Date, userId: mongoose.Schema.Types.ObjectId }],
  blockedUntil:  Date,     // AI designs refused from this network until then
  blockedReason: String,
  blockedBy:     String,   // 'auto' or the admin's email
  trusted:       { type: Boolean, default: false }, // e.g. a school or office: no network limits
  expiresAt:     Date,     // TTL: forgotten 30 days after the last activity (unset = keep, e.g. a permanent block)
}, { timestamps: true });

aiNetworkSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('AiNetwork', aiNetworkSchema);
