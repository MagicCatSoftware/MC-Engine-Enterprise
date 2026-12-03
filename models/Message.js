const { mongoose } = require('../db/mongoose');

// A chat message between two friends on our-stuff.ca. `pair` is the same sorted-id key
// as Friendship, so a conversation is just the messages with one pair value.
const messageSchema = new mongoose.Schema({
  pair:   { type: String, required: true },
  from:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  to:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  body:   { type: String, required: true, maxlength: 2000 },
  readAt: Date,
}, { timestamps: true });

messageSchema.index({ pair: 1, createdAt: -1 });
messageSchema.index({ to: 1, readAt: 1 });

module.exports = mongoose.model('Message', messageSchema);
