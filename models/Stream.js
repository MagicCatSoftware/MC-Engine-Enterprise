// Live video on our-stuff.ca (/streams/<id>): one show by one member, with a chat beside it and comments under it.
// The rules, the video itself and who's watching are in lib/streams.js.
const { mongoose } = require('../db/mongoose');
const ObjectId = mongoose.Schema.Types.ObjectId;

const streamSchema = new mongoose.Schema({
  ownerId:   { type: ObjectId, ref: 'User', required: true, index: true },
  title:     { type: String, required: true },
  about:     { type: String, default: '' },
  category:  { type: String, required: true },                         // one of lib/streams.js CATEGORIES
  status:    { type: String, enum: ['ready', 'live', 'ended'], default: 'ready' },
  keep:      { type: Boolean, default: true },                         // save a recording
  chatOn:    { type: Boolean, default: true }, commentsOn: { type: Boolean, default: true },
  startedAt: Date, endedAt: Date,
  recorded:  { type: Boolean, default: false },                        // there's a recording to watch
  keptTo:    Number,                                                   // the recording ran out of room after this piece
  ms:        { type: Number, default: 0 }, bytes: { type: Number, default: 0 }, // the recording's length and size
  thumbAt:   Number,                                                   // when its picture was last made
  views:     { type: Number, default: 0 }, peak: { type: Number, default: 0 },  // people who watched; most at once
  comments:  { type: Number, default: 0 },
  blocked:   [{ type: ObjectId, ref: 'User' }],                        // can watch, can't chat or comment
  hidden: Boolean, hiddenReason: String, hiddenBy: String,             // by a moderator
}, { timestamps: true });
streamSchema.index({ status: 1, startedAt: -1 });

// What people say: 'chat' beside the video, 'comment' under it
const noteSchema = new mongoose.Schema({
  streamId: { type: ObjectId, ref: 'Stream', required: true },
  userId:   { type: ObjectId, ref: 'User', required: true, index: true },
  kind:     { type: String, enum: ['chat', 'comment'], required: true },
  text:     { type: String, required: true, maxlength: 2000 },
  ms:       Number,                                                    // chat: how far into the show
}, { timestamps: { createdAt: true, updatedAt: false } });
noteSchema.index({ streamId: 1, kind: 1, _id: -1 });

module.exports = {
  Stream:     mongoose.models.Stream || mongoose.model('Stream', streamSchema),
  StreamNote: mongoose.models.StreamNote || mongoose.model('StreamNote', noteSchema),
};
