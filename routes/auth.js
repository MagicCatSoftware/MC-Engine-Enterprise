const express  = require('express');
const passport = require('passport');
const router   = express.Router();

router.get('/google', (req, res, next) => {
  if (req.query.return) req.session.returnTo = req.query.return;
  passport.authenticate('google', { scope: ['profile', 'email'] })(req, res, next);
});

router.get('/google/callback',
  // keepSessionInfo: passport 0.7 wipes the session on login; keep returnTo / aiPrompt across it
  passport.authenticate('google', { failureRedirect: '/?auth=failed', keepSessionInfo: true }),
  (req, res) => {
    const returnTo = req.session.returnTo || '/';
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
