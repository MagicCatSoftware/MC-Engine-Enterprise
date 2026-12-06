const express  = require('express');
const passport = require('passport');
const router   = express.Router();

// only paths on this site (not //evil.com, /\evil.com or https://evil.com)
const safeReturn = r => (typeof r === 'string' && /^\/(?![/\\])/.test(r) && !/[\r\n]/.test(r) ? r : '/');

router.get('/google', (req, res, next) => {
  if (req.query.return) req.session.returnTo = safeReturn(req.query.return);
  // ?choose=1: let them pick which Google account (e.g. after "Use a different Google account")
  passport.authenticate('google', Object.assign({ scope: ['profile', 'email'] }, req.query.choose ? { prompt: 'select_account' } : {}))(req, res, next);
});

router.get('/google/callback',
  // keepSessionInfo: passport 0.7 wipes the session on login; keep returnTo / aiPrompt across it
  passport.authenticate('google', { failureRedirect: '/?auth=failed', keepSessionInfo: true }),
  (req, res) => {
    const returnTo = safeReturn(req.session.returnTo);
    delete req.session.returnTo;
    res.redirect(returnTo);
  }
);

router.post('/logout', (req, res, next) => {
  req.logout(err => {
    if (err) return next(err);
    res.json({ ok: true });
  });
});

module.exports = router;
module.exports.safeReturn = safeReturn;
