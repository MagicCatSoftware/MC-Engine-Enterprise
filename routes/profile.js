const express          = require('express');
const router           = express.Router();
const User             = require('../models/User');
const Project          = require('../models/Project');
const ReservedUsername = require('../models/ReservedUsername');
const { requireLogin } = require('../middleware/auth');
const { rateLimit } = require('../middleware/rateLimit');
const { saveAvatar, resetAvatar } = require('../lib/avatar');

const avatarLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 20, keyFn: req => 'av:' + req.user._id, message: 'Too many photo changes — try again later.' });
const avatarError = (res, e) => { if (e && e.status) return res.status(e.status).json({ error: e.message }); throw e; };

// Change your profile picture (shared with our-stuff.ca). Body: the image bytes,
// already square-cropped and resized in the browser.
router.post('/avatar', requireLogin, avatarLimit, express.raw({ type: () => true, limit: '3mb' }), async (req, res) => {
  try { res.json(await saveAvatar(req.user, req.body)); } catch (e) { avatarError(res, e); }
});
// Go back to the Google photo
router.delete('/avatar', requireLogin, async (req, res) => {
  try { res.json(await resetAvatar(req.user)); } catch (e) { avatarError(res, e); }
});

// Shared with our-stuff.ca — one username namespace for both sites
const { RESERVED, USERNAME_RE } = require('../lib/usernames');

// Claim a username — free for anyone signed in
router.post('/claim', requireLogin, async (req, res) => {
  const { username } = req.body;
  if (!username) return res.status(400).json({ error: 'username required' });

  const slug = username.toLowerCase().trim();
  if (!USERNAME_RE.test(slug))
    return res.status(400).json({ error: 'Username must be 3-30 chars, start with a letter or number, and contain only letters, numbers, _ or -' });
  if (RESERVED.has(slug) || await ReservedUsername.exists({ username: slug }))
    return res.status(400).json({ error: 'That username is reserved' });
  if (req.user.username)
    return res.status(400).json({ error: 'You already have a username: ' + req.user.username });

  try {
    const updated = await User.findByIdAndUpdate(
      req.user._id,
      { username: slug },
      { new: true }
    );
    res.json({ username: updated.username });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'That username is already taken' });
    throw e;
  }
});

// Check username availability
router.get('/check/:username', async (req, res) => {
  const slug = req.params.username.toLowerCase();
  if (!USERNAME_RE.test(slug) || RESERVED.has(slug)) return res.json({ available: false });
  const [taken, reserved] = await Promise.all([
    User.exists({ username: slug }),
    ReservedUsername.exists({ username: slug }),
  ]);
  res.json({ available: !taken && !reserved });
});

// Search public (gallery-opted-in) profiles by username or name
router.get('/search', async (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return res.json({ results: [] });
  const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const projects = await Project.find({ public: true, isProfile: true })
    .populate('userId', 'username name picture')
    .limit(200);
  const results = projects
    .filter(p => p.userId && p.userId.username && (rx.test(p.userId.username) || rx.test(p.userId.name || '')))
    .slice(0, 20)
    .map(p => ({ username: p.userId.username, name: p.userId.name, picture: p.userId.picture }));
  res.json({ results });
});

// Get public profile data by username
router.get('/:username', async (req, res) => {
  const user = await User.findOne({ username: req.params.username.toLowerCase() }, 'username name picture');
  if (!user) return res.status(404).json({ error: 'Profile not found' });
  const profile = await Project.findOne({ userId: user._id, isProfile: true }, 'data name updatedAt');
  res.json({
    username:    user.username,
    name:        user.name,
    picture:     user.picture,
    profileData: profile ? profile.data : null,
    updatedAt:   profile ? profile.updatedAt : null,
  });
});

module.exports = router;
