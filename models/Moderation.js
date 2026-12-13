// Moderation records for admin.our-stuff.ca: user reports, warnings, IP bans and the audit log.
const { mongoose } = require('../db/mongoose');
const ObjectId = mongoose.Schema.Types.ObjectId;

// Someone reported a profile or a message
const flagSchema = new mongoose.Schema({
  type:       { type: String, enum: ['profile', 'message', 'page', 'comment', 'room', 'roommessage', 'station', 'stream', 'streamnote'], required: true },
  targetUser: { type: ObjectId, ref: 'User', required: true, index: true }, // whose content it is
  messageId:  ObjectId,                                                    // for type 'message'
  commentId:  ObjectId,                                                    // for type 'comment' (pageId is then the post)
  pageId:     ObjectId,                                                    // for type 'page' (pages and businesses)
  roomId:     ObjectId,                                                    // for types 'room' and 'roommessage' (chatrooms)
  stationId:  ObjectId,                                                    // for type 'station' (radio)
  streamId:   ObjectId,                                                    // for types 'stream' and 'streamnote' (live video, and its chat and comments)
  streamNoteId: ObjectId,                                                  // for type 'streamnote'
  roomMessageId: ObjectId,                                                 // for type 'roommessage'
  reporter:   { type: ObjectId, ref: 'User', required: true },
  reason:     { type: String, required: true },
  note:       String,
  snapshot:   String,   // what was reported, as it looked then (message text, profile name)
  status:     { type: String, enum: ['open', 'dismissed', 'actioned'], default: 'open', index: true },
  resolvedBy: String,
  resolvedAt: Date,
  resolution: String,
}, { timestamps: true });

// A message from the team the person sees next time they visit
const warningSchema = new mongoose.Schema({
  userId:         { type: ObjectId, ref: 'User', required: true, index: true },
  message:        { type: String, required: true },
  by:             String,
  acknowledgedAt: Date,
  rescindedAt:    Date,   // withdrawn after a successful appeal
}, { timestamps: true });

// Someone asks staff to reconsider a ban, a warning or a network block
const appealSchema = new mongoose.Schema({
  kind:      { type: String, enum: ['ban', 'warning', 'ip'], required: true },
  userId:    { type: ObjectId, ref: 'User', index: true }, // ban / warning
  warningId: ObjectId,                                     // warning
  ipKey:     String,                                       // ip
  email:     String,   // how to reach them (network appeals have no account)
  username:  String,   // optional, given on network appeals
  message:   { type: String, required: true },
  context:   { reason: String, until: Date, by: String, text: String, at: Date }, // the decision, as it was
  status:    { type: String, enum: ['open', 'upheld', 'overturned'], default: 'open', index: true },
  response:  String,   // staff reply, shown to them
  decidedBy: String,
  decidedAt: Date,
  seenAt:    Date,     // when they saw the decision
  fromIp:    String,
}, { timestamps: true });

// A blocked network: IPv4 address or IPv6 /64 (same keys as lib/aiNetworks.js)
const ipBanSchema = new mongoose.Schema({
  key:    { type: String, required: true, unique: true },
  until:  Date,         // year 9999 = permanent
  reason: String,
  by:     String,
  userId: ObjectId,     // set when banned from a user's page
}, { timestamps: true });

// Everything staff do
const auditSchema = new mongoose.Schema({
  by:      String,      // staff email
  action:  String,      // 'ban', 'warn', 'ip-ban', ...
  target:  String,      // username, IP, flag id
  details: String,
}, { timestamps: true });
auditSchema.index({ createdAt: -1 });

module.exports = {
  Flag:     mongoose.model('Flag', flagSchema),
  Warning:  mongoose.model('Warning', warningSchema),
  Appeal:   mongoose.model('Appeal', appealSchema),
  IpBan:    mongoose.model('IpBan', ipBanSchema),
  AuditLog: mongoose.model('AuditLog', auditSchema),
};
