const { mongoose } = require('../db/mongoose');

// One Stripe Checkout on our-stuff.ca: the monthly plan (kind 'plan') or a single extra (one of lib/plans.js ITEMS).
// Nothing is charged by this record: paidAt is set only once Stripe says the session was paid.
const schema = new mongoose.Schema({
  userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  kind:      { type: String, required: true },
  sessionId: { type: String, required: true, unique: true },
  amount:    Number,   // in cents, what was charged
  currency:  String,
  paidAt:    { type: Date, default: null },
  usedAt:    { type: Date, default: null }, // an extra: when it was spent on something
  closed:    Boolean,  // never paid, and can't be any more
  paymentIntent: String,
}, { timestamps: true });
schema.index({ userId: 1, kind: 1, paidAt: 1, usedAt: 1 });

module.exports = mongoose.model('Purchase', schema);
