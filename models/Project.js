const { mongoose } = require('../db/mongoose');

const projectSchema = new mongoose.Schema({
  userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name:      { type: String, required: true },
  data:      mongoose.Schema.Types.Mixed,
  isProfile: { type: Boolean, default: false },
  public:    { type: Boolean, default: false },
  source:    { type: String, enum: ['hand', 'ai'], default: 'hand' }, // 'ai' = made by the AI profile builder
  aiPrompt:  String,                                                   // what the AI was asked for
  aiMedia:   mongoose.Schema.Types.Mixed,                              // { style, images, audio, video } it was given
}, { timestamps: true });

module.exports = mongoose.model('Project', projectSchema);
