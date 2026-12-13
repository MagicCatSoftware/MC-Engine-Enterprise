// A member's own Flash2 movies on our-stuff.ca (/movies): the ones they made from a prompt, built in the
// Flash2 studio, or had made for their profile and pages. Private until they post one.
// (An article's and a game's movies belong to that article or game, so they aren't listed here.)
const FlashMovie = require('../models/FlashMovie');
const Project    = require('../models/Project');
const { Page }   = require('../models/Page');
const P          = require('./pages');
const { viewPass } = require('./handoff');

const LIMIT = 300; // movies made from prompts, per member (staff aren't limited)
const FIELDS = 'name published notReady createdAt updatedAt userId ai.status ai.step ai.error ai.prompt ai.description ai.seconds data.width data.height';

async function madeForPages(ownerId) {
  const rows = await Page.find({ ownerId, kind: { $in: ['article', 'game'] } }, 'content.movieId content.phoneMovieId game.prevMovie').lean();
  return rows.flatMap(p => [p.content && p.content.movieId, p.content && p.content.phoneMovieId, p.game && p.game.prevMovie]).filter(Boolean);
}
function movieOut(m, mceUrl) {
  const a = m.ai || {}, src = mceUrl + '/flash/play/' + m._id, pass = m.published ? '' : viewPass(String(m._id)), d = m.data || {};
  return { id: String(m._id), name: m.name, published: !!m.published, ready: !m.notReady, ai: !!a.status, status: a.status || 'ready', step: a.step || '', error: a.error || '',
    description: a.description || '', seconds: a.seconds || 0, createdAt: m.createdAt, updatedAt: m.updatedAt, tall: d.height > d.width,
    src: src + (pass ? '?pass=' + pass : ''), still: src + '?still=1' + (pass ? '&pass=' + pass : '') };
}
// newest first; ready: only the ones that can be played
async function library(ownerId, mceUrl, { ready } = {}) {
  const q = { userId: ownerId, _id: { $nin: await madeForPages(ownerId) } }; if (ready) q.notReady = { $ne: true };
  return (await FlashMovie.find(q, FIELDS).sort('-createdAt').limit(500).lean()).map(m => movieOut(m, mceUrl));
}
// where a movie is showing -> [{ name, url }]
async function usedOn(ownerId, id) {
  const pages = await Page.find({ ownerId, $or: [{ 'content.movieId': id }, { 'content.phoneMovieId': id }, { 'game.prevMovie': id }] }, 'kind slug name').limit(20).lean();
  const out = pages.map(p => ({ name: p.kind === 'post' ? 'your post “' + p.name + '”' : 'your ' + p.kind + ' “' + p.name + '”', url: P.urlOf(p) }));
  for await (const d of Project.find({ userId: ownerId }, 'name data').lean().cursor()) if (JSON.stringify(d).includes(String(id))) { out.push({ name: 'your Magic Cat Engine project “' + (d.name || 'Untitled') + '”', url: '' }); break; }
  return out;
}

module.exports = { LIMIT, library, movieOut, usedOn };
