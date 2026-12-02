const { mongoose } = require('../db/mongoose');

// A Flash2 movie (the /flash editor's project JSON) saved to a user's
// account. `published` movies can be played by anyone at /flash/play/:id and
// embedded in MCEngine apps; unpublished ones are visible to their owner only.
const flashMovieSchema = new mongoose.Schema({
  userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name:      { type: String, required: true },
  data:      mongoose.Schema.Types.Mixed,
  published: { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.model('FlashMovie', flashMovieSchema);
