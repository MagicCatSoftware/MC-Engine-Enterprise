// Chatrooms on our-stuff.ca (/chatrooms): rooms any member can make, and what's said in them.
const { mongoose } = require('../db/mongoose');
const ObjectId = mongoose.Schema.Types.ObjectId;

const roomSchema = new mongoose.Schema({
  slug:     { type: String, required: true, unique: true },            // our-stuff.ca/chatrooms/<slug>; never changes
  name:     { type: String, required: true },
  about:    { type: String, default: '' },
  topic:    { type: String, required: true },                           // one of lib/rooms.js TOPICS
  ownerId:  { type: ObjectId, ref: 'User', required: true, index: true },
  blocked:  [{ type: ObjectId, ref: 'User' }],                          // people its owner removed
  messages: { type: Number, default: 0 },
  lastAt:   { type: Date, default: Date.now },                          // newest message (or when it was made)
  hidden:   Boolean, hiddenReason: String, hiddenBy: String,            // by a moderator
}, { timestamps: true });
roomSchema.index({ lastAt: -1 });

const roomMessageSchema = new mongoose.Schema({
  roomId: { type: ObjectId, ref: 'ChatRoom', required: true },
  userId: { type: ObjectId, ref: 'User', required: true, index: true },
  body:   { type: String, required: true, maxlength: 2000 },
}, { timestamps: true });
roomMessageSchema.index({ roomId: 1, _id: -1 });

module.exports = {
  ChatRoom:    mongoose.models.ChatRoom || mongoose.model('ChatRoom', roomSchema),
  RoomMessage: mongoose.models.RoomMessage || mongoose.model('RoomMessage', roomMessageSchema),
};
