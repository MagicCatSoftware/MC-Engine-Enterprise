const express  = require('express');
const router   = express.Router();
const User     = require('../models/User');
const DbRecord = require('../models/DbRecord');
const { rateLimit } = require('../middleware/rateLimit');
const http     = require('http');

// Let our-stuff.ca (a separate process on this server) know, so the owner sees the
// message arrive live in their our-stuff.ca inbox. Fire-and-forget; storage is the record.
function notifyOurStuff(userId, info) {
  const key = process.env.INTERNAL_NOTIFY_KEY; if (!key) return;
  const body = JSON.stringify(Object.assign({ userId: String(userId) }, info));
  const req = http.request({ host: '127.0.0.1', port: process.env.OURSTUFF_PORT || 3001, path: '/internal/contact', method: 'POST', timeout: 3000,
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'X-Internal-Key': key } });
  req.on('error', () => {}); req.on('timeout', () => req.destroy()); req.end(body);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Public, unauthenticated — anyone viewing a profile page can send its owner a message.
// Stored as a DbRecord scoped to the owner's account (collection "contactMessages"),
// readable by the owner the same way any other live DB collection is (Live DB panel / GET /api/db/contactMessages while logged in).
const contactLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 5, message: 'Too many messages sent — please try again later.' });

router.post('/:username', contactLimit, async (req, res) => {
  try {
    const owner = await User.findOne({ username: req.params.username.toLowerCase() }, '_id');
    if (!owner) return res.status(404).json({ error: 'Profile not found' });

    const name    = String(req.body.name    || '').trim().slice(0, 100);
    const email   = String(req.body.email   || '').trim().slice(0, 200);
    const message = String(req.body.message || '').trim().slice(0, 4000);

    if (!name || !email || !message) return res.status(400).json({ error: 'Name, email, and message are required' });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });

    await DbRecord.create({ userId: owner._id, collection: 'contactMessages', data: { name, email, message } });
    notifyOurStuff(owner._id, { name, preview: message.slice(0, 140) });
    res.status(201).json({ ok: true });
  } catch (e) { res.status(500).json({ error: 'Something went wrong — please try again.' }); }
});

module.exports = router;
