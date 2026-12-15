const crypto = require('crypto');
const { mongoose } = require('../db/mongoose');

// A key for the Flash2 API (magiccatengine.com/api/v1, routes/flash2Api.js). The key itself is shown once, when it's
// made; only its SHA-256 is kept, so a copy of the database can't be used to call the API. `start` (the first few
// characters) is kept so people can tell their keys apart.
const apiKeySchema = new mongoose.Schema({
  userId:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name:       { type: String, required: true },
  hash:       { type: String, required: true, unique: true },
  start:      { type: String, required: true },
  lastUsedAt: Date,
  uses:       { type: Number, default: 0 },
  revokedAt:  Date,
}, { timestamps: true });

const PREFIX = 'f2_', MAX_PER_USER = 5;
const hashOf = key => crypto.createHash('sha256').update(String(key)).digest('hex');
const newKey = () => PREFIX + crypto.randomBytes(30).toString('base64url');

const ApiKey = mongoose.model('ApiKey', apiKeySchema);
module.exports = { ApiKey, hashOf, newKey, PREFIX, MAX_PER_USER };
