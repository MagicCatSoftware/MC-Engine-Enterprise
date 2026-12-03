const { mongoose } = require('../db/mongoose');

// One document per pair of users (our-stuff.ca). `pair` is the two user ids sorted and
// joined, so a pair can only ever have one friendship/request between them.
const friendshipSchema = new mongoose.Schema({
  pair:       { type: String, required: true, unique: true },
  requester:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  recipient:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  status:     { type: String, enum: ['pending', 'accepted'], default: 'pending' },
  acceptedAt: Date,
}, { timestamps: true });

friendshipSchema.statics.pairKey = (a, b) => [String(a), String(b)].sort().join('_');

module.exports = mongoose.model('Friendship', friendshipSchema);
