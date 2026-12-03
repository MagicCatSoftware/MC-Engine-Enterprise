const express          = require('express');
const router           = express.Router();
const User             = require('../models/User');
const ReservedUsername = require('../models/ReservedUsername');
const { requireLogin, isAdmin } = require('../middleware/auth');

const USERNAME_RE = /^[a-z0-9][a-z0-9_-]{2,29}$/;

function requireAdmin(req, res, next) {
  if (!isAdmin(req.user)) return res.status(403).json({ error: 'Admin access required' });
  next();
}

router.use(requireLogin, requireAdmin);

function serializeUser(u) {
  return {
    id:                    u._id,
    email:                 u.email,
    name:                  u.name,
    username:              u.username,
    isAdmin:               isAdmin(u),
    createdAt:             u.createdAt,
  };
}

// List / search users
router.get('/users', async (req, res) => {
  const { q } = req.query;
  const page  = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));

  const filter = q
    ? { $or: [
        { email:    new RegExp(q, 'i') },
        { username: new RegExp(q, 'i') },
        { name:     new RegExp(q, 'i') },
      ] }
    : {};

  const [users, total] = await Promise.all([
    User.find(filter).sort('-createdAt').skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);

  res.json({ users: users.map(serializeUser), total, page, limit });
});

// Force-set or clear a user's username
router.post('/users/:id/username', async (req, res) => {
  const raw = (req.body.username || '').toLowerCase().trim();

  if (!raw) {
    const user = await User.findByIdAndUpdate(req.params.id, { $unset: { username: 1 } }, { new: true });
    if (!user) return res.status(404).json({ error: 'User not found' });
    return res.json(serializeUser(user));
  }

  if (!USERNAME_RE.test(raw))
    return res.status(400).json({ error: 'Username must be 3-30 chars, start with a letter or number, and contain only letters, numbers, _ or -' });

  try {
    const user = await User.findByIdAndUpdate(req.params.id, { username: raw }, { new: true });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(serializeUser(user));
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'That username is already taken' });
    throw e;
  }
});

// List reserved (unowned) usernames
router.get('/reserved', async (req, res) => {
  const list = await ReservedUsername.find().sort('-createdAt');
  res.json(list.map(r => ({ username: r.username, reason: r.reason, reservedBy: r.reservedBy, createdAt: r.createdAt })));
});

// Reserve a username with no owner, blocking it from public claim
router.post('/reserved', async (req, res) => {
  const slug = (req.body.username || '').toLowerCase().trim();
  if (!USERNAME_RE.test(slug))
    return res.status(400).json({ error: 'Username must be 3-30 chars, start with a letter or number, and contain only letters, numbers, _ or -' });
  if (await User.exists({ username: slug }))
    return res.status(409).json({ error: 'That username is already claimed by a user' });

  try {
    const r = await ReservedUsername.create({ username: slug, reason: req.body.reason || '', reservedBy: req.user.email });
    res.status(201).json({ username: r.username, reason: r.reason, reservedBy: r.reservedBy, createdAt: r.createdAt });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'Already reserved' });
    throw e;
  }
});

// Release a reserved username
router.delete('/reserved/:username', async (req, res) => {
  await ReservedUsername.deleteOne({ username: req.params.username.toLowerCase() });
  res.json({ ok: true });
});

// ── AI design networks (IP limits — see lib/aiNetworks.js) ─────────────────────
const AiNetwork  = require('../models/AiNetwork');
const aiNetworks = require('../lib/aiNetworks');

router.get('/ai-networks', async (req, res) => {
  const since = Date.now() - aiNetworks.DAY_MS, now = Date.now();
  const docs = await AiNetwork.find().sort('-updatedAt').limit(300).lean();
  const ids = [...new Set(docs.flatMap(d => (d.builds || []).map(b => String(b.userId))))];
  const users = await User.find({ _id: { $in: ids } }, 'username email').lean();
  const who = Object.fromEntries(users.map(u => [String(u._id), u.username || u.email]));
  res.json(docs.map(d => {
    const recent = (d.builds || []).filter(b => +new Date(b.at) > since);
    return {
      key: d.key, trusted: !!d.trusted,
      designs24h: recent.length, designsTotal: (d.builds || []).length,
      accounts24h: [...new Set(recent.map(b => who[String(b.userId)] || 'deleted account'))],
      lastAt: (d.builds || []).reduce((m, b) => Math.max(m, +new Date(b.at)), 0) || null,
      blocked: !!(d.blockedUntil && +d.blockedUntil > now),
      blockedUntil: d.blockedUntil && +d.blockedUntil >= +aiNetworks.FOREVER ? 'permanent' : d.blockedUntil,
      blockedReason: d.blockedReason || '', blockedBy: d.blockedBy || '',
    };
  }));
});

// { ip | key, days (0 = until unblocked), reason }
router.post('/ai-networks/block', async (req, res) => {
  const key = req.body.key || aiNetworks.networkKey(req.body.ip);
  if (!key) return res.status(400).json({ error: 'That doesn’t look like an IP address' });
  const days = Number(req.body.days) || 0;
  const until = days > 0 ? new Date(Date.now() + days * aiNetworks.DAY_MS) : aiNetworks.FOREVER;
  await AiNetwork.updateOne({ key }, {
    $set: { blockedUntil: until, blockedBy: req.user.email, blockedReason: String(req.body.reason || 'Blocked by an admin').slice(0, 200), trusted: false,
      expiresAt: days > 0 ? new Date(+until + aiNetworks.KEEP_MS) : null },
    $setOnInsert: { key, builds: [] },
  }, { upsert: true });
  res.json({ ok: true, key });
});

// Unblocking also clears the network's history, so it isn't re-blocked by the same old designs
router.post('/ai-networks/unblock', async (req, res) => {
  const r = await AiNetwork.updateOne({ key: req.body.key }, {
    $set: { builds: [], expiresAt: new Date(Date.now() + aiNetworks.KEEP_MS) },
    $unset: { blockedUntil: 1, blockedReason: 1, blockedBy: 1 },
  });
  if (!r.matchedCount) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});

// Trusted networks (a school, an office) skip the network limits; each account keeps its own 5 a day
router.post('/ai-networks/trust', async (req, res) => {
  const trusted = !!req.body.trusted;
  const set = trusted ? { trusted, expiresAt: null } : { trusted, expiresAt: new Date(Date.now() + aiNetworks.KEEP_MS) };
  const unset = trusted ? { blockedUntil: 1, blockedReason: 1, blockedBy: 1 } : {};
  const r = await AiNetwork.updateOne({ key: req.body.key }, Object.keys(unset).length ? { $set: set, $unset: unset } : { $set: set });
  if (!r.matchedCount) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});

module.exports = router;
