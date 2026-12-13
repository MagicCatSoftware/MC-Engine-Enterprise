// Radio stations on our-stuff.ca (/radio/<name>): a member's MP3s, played one after another round the clock,
// the same moment for everyone listening. The rules are in lib/radio.js, the broadcasting in lib/radioAir.js.
const { mongoose } = require('../db/mongoose');
const ObjectId = mongoose.Schema.Types.ObjectId;

const trackSchema = new mongoose.Schema({
  title: { type: String, required: true }, artist: { type: String, default: '' },
  frames: Number, bytes: Number, ms: Number,   // the file is data/radio/<station id>/<track id>.mp3
  rightsAt: Date,                              // when they confirmed it's theirs to broadcast
}, { timestamps: { createdAt: true, updatedAt: false } });

const stationSchema = new mongoose.Schema({
  slug:    { type: String, required: true, unique: true },   // our-stuff.ca/radio/<slug>; never changes
  name:    { type: String, required: true },
  about:   { type: String, default: '' },
  genre:   { type: String, required: true },                  // one of lib/radio.js GENRES
  logo:    { type: String, default: '' },
  ownerId: { type: ObjectId, ref: 'User', required: true, index: true },
  tracks:  [trackSchema],                                     // in the order they play
  rate: Number, channels: Number,                             // how it sounds (44100, 2): set by the first track, the same for all
  anchor:  { track: ObjectId, at: Date },                     // this track started at this moment; everything else follows from it
  subscribers: { type: Number, default: 0 },
  listens: { type: Number, default: 0 },                      // people who stayed at least 30 seconds
  hidden: Boolean, hiddenReason: String, hiddenBy: String,    // by a moderator
}, { timestamps: true });

const subSchema = new mongoose.Schema({
  stationId: { type: ObjectId, ref: 'RadioStation', required: true },
  userId:    { type: ObjectId, ref: 'User', required: true, index: true },
}, { timestamps: true });
subSchema.index({ stationId: 1, userId: 1 }, { unique: true });

module.exports = {
  RadioStation: mongoose.models.RadioStation || mongoose.model('RadioStation', stationSchema),
  RadioSub:     mongoose.models.RadioSub || mongoose.model('RadioSub', subSchema),
};
