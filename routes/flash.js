const express    = require('express');
const router     = express.Router();
const FlashMovie = require('../models/FlashMovie');
const { requireLogin } = require('../middleware/auth');
const { rateLimit } = require('../middleware/rateLimit');

// Cloud storage for Flash2 (/flash) movies — free for anyone signed in. Public playback lives in server.js (/flash/play/:id, /flash/embed/:id.js).

// Imported JPG/PNGs are stored inside the movie as data URLs; MongoDB caps a
// document at 16 MB, so leave headroom below that.
const MAX_BYTES  = 15 * 1024 * 1024;
const writeLimit = rateLimit({ windowMs: 60_000, max: 30, keyFn: req => 'u:' + req.user._id });

function cleanName(n) { return String(n || '').trim().slice(0, 120) || 'Untitled'; }

function validData(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.layers)) return 'data must be a Flicker project (with layers)';
  if (JSON.stringify(data).length > MAX_BYTES) return 'Movie is too large (15 MB max) — try smaller images';
  return null;
}

const summary = m => ({ id: m._id, name: m.name, published: m.published, createdAt: m.createdAt, updatedAt: m.updatedAt });

router.use(requireLogin);

router.get('/', async (req, res) => {
  const movies = await FlashMovie.find({ userId: req.user._id, notReady: { $ne: true } }, 'name published createdAt updatedAt').sort('-updatedAt');
  res.json(movies.map(summary));
});

router.get('/:id', async (req, res) => {
  const m = await FlashMovie.findOne({ _id: req.params.id, userId: req.user._id }).catch(() => null);
  if (!m) return res.status(404).json({ error: 'Movie not found' });
  res.json({ ...summary(m), data: m.data });
});

router.post('/', writeLimit, async (req, res) => {
  const err = validData(req.body.data);
  if (err) return res.status(400).json({ error: err });
  const m = await FlashMovie.create({ userId: req.user._id, name: cleanName(req.body.name || req.body.data.name), data: req.body.data });
  res.status(201).json(summary(m));
});

router.put('/:id', writeLimit, async (req, res) => {
  const err = validData(req.body.data);
  if (err) return res.status(400).json({ error: err });
  const m = await FlashMovie.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    { $set: { name: cleanName(req.body.name || req.body.data.name), data: req.body.data }, $unset: { 'ai.raw': 1, 'ai.prev': 1 } }, // (an AI movie edited by hand no longer matches its storyboard)
    { new: true }
  ).catch(() => null);
  if (!m) return res.status(404).json({ error: 'Movie not found' });
  res.json(summary(m));
});

// { published: true|false }
router.post('/:id/publish', writeLimit, async (req, res) => {
  const m = await FlashMovie.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    { published: req.body.published !== false },
    { new: true }
  ).catch(() => null);
  if (!m) return res.status(404).json({ error: 'Movie not found' });
  res.json(summary(m));
});

router.delete('/:id', writeLimit, async (req, res) => {
  const m = await FlashMovie.findOneAndDelete({ _id: req.params.id, userId: req.user._id }).catch(() => null);
  if (!m) return res.status(404).json({ error: 'Movie not found' });
  res.json({ ok: true });
});

module.exports = router;
