const ADMIN_EMAILS = new Set(
  (process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean)
);

function isAdmin(user) {
  return !!(user && ADMIN_EMAILS.has((user.email || '').toLowerCase()));
}

function requireLogin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Login required' });
  next();
}

// Magic Cat Engine is free: signing in is all anyone needs to build and publish.
module.exports = { requireLogin, isAdmin };
