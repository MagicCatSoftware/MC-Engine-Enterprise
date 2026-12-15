const { mongoose } = require('../db/mongoose');

// A Flash2 movie (the /flash editor's project JSON) saved to a user's
// account. `published` movies can be played by anyone at /flash/play/:id and
// embedded in MCEngine apps; unpublished ones are visible to their owner only.
const flashMovieSchema = new mongoose.Schema({
  userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name:      { type: String, required: true },
  data:      mongoose.Schema.Types.Mixed,
  published: { type: Boolean, default: false },
  notReady:  Boolean, // an AI movie that hasn't been made yet (no data): kept out of every list but /apps/mine
  // movies made from a prompt on our-stuff.ca/movies (lib/movieBuilder.js): { prompt, length, status: building|ready|failed,
  // step, error, startedAt, raw, prev, description, seconds, changes: [{ request, at }] } — raw is the AI's storyboard (JSON
  // text) and prev the one before it, for undo; both go when the movie is edited by hand, as they no longer match it
  // apps made from a prompt on our-stuff.ca/apps (lib/appBuilder.js) are the same with kind: 'app' and shape: tall|wide,
  // and raw is the AI's design and script
  ai:        mongoose.Schema.Types.Mixed,
}, { timestamps: true });

module.exports = mongoose.model('FlashMovie', flashMovieSchema);
