// Signed, one-time "this is who clicked" passes from our-stuff.ca to magiccatengine.com.
// The two sites keep separate sign-ins, so someone signed in to our-stuff.ca as one account can
// still be signed in to magiccatengine.com as another. our-stuff.ca signs a short-lived pass for
// its signed-in member; magiccatengine.com checks it and acts for that member, not whoever else
// its own session belongs to (that once built one member's AI profile in someone else's account).
const crypto = require('crypto');

const TTL_MS = 2 * 60 * 1000;
// both apps load the shared .env, so they agree on this
const secret = () => 'handoff:' + (process.env.INTERNAL_NOTIFY_KEY || process.env.SESSION_SECRET || 'changeme-session');
const mac = body => crypto.createHmac('sha256', secret()).update(body).digest('base64url');

function sign(userId) {
  const body = Buffer.from(JSON.stringify({ u: String(userId), e: Date.now() + TTL_MS, n: crypto.randomBytes(12).toString('base64url') })).toString('base64url');
  return body + '.' + mac(body);
}

const used = new Map(); // nonce -> expiry: each pass works once
// -> the member's id, or null if the pass is forged, expired or already used
function verify(token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const want = mac(body);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  let d; try { d = JSON.parse(Buffer.from(body, 'base64url').toString()); } catch (e) { return null; }
  const now = Date.now();
  for (const [n, exp] of used) if (exp < now) used.delete(n);
  if (!d || !d.u || !d.n || !(d.e > now) || used.has(d.n)) return null;
  used.set(d.n, d.e);
  return d.u;
}

// Passes to watch one of your own movies that isn't public yet: our-stuff.ca shows it in a frame from
// magiccatengine.com, which may not know who's looking. Good for this one movie, for a few hours.
const VIEW_MS = 6 * 60 * 60 * 1000;
function viewPass(movieId) { const e = Date.now() + VIEW_MS; return e + '.' + mac('view:' + movieId + ':' + e); }
function checkView(movieId, pass) {
  const [e, sig] = String(pass || '').split('.'); if (!sig || !(+e > Date.now())) return false;
  const want = mac('view:' + movieId + ':' + e);
  return sig.length === want.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want));
}

module.exports = { sign, verify, viewPass, checkView, TTL_MS };
