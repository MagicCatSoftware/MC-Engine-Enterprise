// our-stuff.ca/flash — the Flash2 studio in our-stuff.ca's colours (lib/flashStudio.js): draw, animate and
// script a movie by hand, save it to the account, publish it, and share it in a post.
// Movies are saved through /api/flash (routes/flash.js, the same as magiccatengine.com/flash), so they
// show up in "Your apps" (/apps/mine). Published movies play from Magic Cat Engine's player:
// /flash/play/:id and /flash/embed/:id.js here send the browser there.
// (Uploads of video and music for the studio: /api/flash/file, in pages.js beside the other uploads.)
const FlashStudio = require('../lib/flashStudio');

module.exports = function (app, { requireUser, MCE_URL }) {
  app.get('/flash', (req, res) => {
    const html = FlashStudio.studioPage('ourstuff');
    if (!html) return res.status(503).type('text').send('The Flash2 studio isn’t available right now.');
    res.set('Cache-Control', 'no-store').type('html').send(html);
  });
  app.get(['/flash2', '/studio', '/flash/new'], (req, res) => res.redirect(301, '/flash'));

  const ID = /^[a-f0-9]{24}$/i;
  const query = req => { const i = req.originalUrl.indexOf('?'); return i < 0 ? '' : req.originalUrl.slice(i); };
  app.get('/flash/play/:id', (req, res, next) => (ID.test(req.params.id) ? res.redirect(302, MCE_URL + '/flash/play/' + req.params.id + query(req)) : next()));
  app.get('/flash/embed/:file', (req, res, next) => {
    const id = String(req.params.file).replace(/\.js$/, '');
    return ID.test(id) ? res.redirect(302, MCE_URL + '/flash/embed/' + id + '.js') : next();
  });

  // save, open, list, publish and delete movies (needs a username, like everything else here)
  app.use('/api/flash', requireUser, require('../routes/flash'));
};
