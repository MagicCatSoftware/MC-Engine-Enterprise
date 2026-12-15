// A member's own Flash2 apps on our-stuff.ca (/apps/mine): the ones they made from a prompt, built in the
// Flash2 studio, or had made for their profile and pages. Private until they post one; /apps shows the posted ones.
// (They're all FlashMovies underneath. An article's and a game's belong to that article or game, so they aren't listed here.)
const FlashMovie = require('../models/FlashMovie');
const Project    = require('../models/Project');
const { Page }   = require('../models/Page');
const P          = require('./pages');
const { viewPass } = require('./handoff');

const LIMIT = 300; // apps made from prompts, per member (staff aren't limited)
const FIELDS = 'name published notReady createdAt updatedAt userId ai.status ai.step ai.error ai.prompt ai.description ai.seconds ai.kind ai.shape data.width data.height data.design';

async function madeForPages(ownerId) {
  const rows = await Page.find({ ownerId, kind: { $in: ['article', 'game'] } }, 'content.movieId content.phoneMovieId game.prevMovie').lean();
  return rows.flatMap(p => [p.content && p.content.movieId, p.content && p.content.phoneMovieId, p.game && p.game.prevMovie]).filter(Boolean);
}
// an app the AI wrote? 'tall' or 'wide' (these play in /apps/<id>/run, shut in their own sandbox), or ''
const appShape = m => (m && m.data && m.data.design && m.data.design.kind === 'app' ? (m.data.height > m.data.width ? 'tall' : 'wide') : '');
function movieOut(m, mceUrl) {
  const a = m.ai || {}, app = appShape(m), src = mceUrl + '/flash/play/' + m._id, pass = m.published ? '' : viewPass(String(m._id)), d = m.data || {};
  return { id: String(m._id), name: m.name, published: !!m.published, ready: !m.notReady, ai: !!a.status, status: a.status || 'ready', step: a.step || '', error: a.error || '',
    description: a.description || '', seconds: a.seconds || 0, createdAt: m.createdAt, updatedAt: m.updatedAt, tall: d.height > d.width, app: app || (a.kind === 'app' ? a.shape || 'tall' : ''),
    src: app ? '/apps/' + m._id + '/run' : src + (pass ? '?pass=' + pass : ''), still: src + '?still=1' + (pass ? '&pass=' + pass : '') };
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

// The page an app plays in: a frame with no account, storage or network of its own, and what it remembers
// (saveData in the player) is kept here, in this browser, under the app's id.
function runHTML(m, mceUrl, site = 'our-stuff.ca') {
  const pass = m.published ? '' : viewPass(String(m._id)), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), bg = /^#[0-9a-f]{3,8}$/i.test((m.data && m.data.bg) || '') ? m.data.bg : '#111';
  const j = v => JSON.stringify(v).replace(/</g, '\\u003c');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(m.name)} — ${esc(site)}</title>
<style>html,body{margin:0;height:100%;background:${bg};overflow:hidden}iframe{position:fixed;inset:0;width:100%;height:100%;border:0;display:block}</style></head><body><script>
(function () {
  var KEY = 'app:' + ${j(String(m._id))}, saved = '', f = document.createElement('iframe');
  try { saved = localStorage.getItem(KEY) || ''; } catch (e) {}
  f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('allow', 'autoplay; fullscreen'); f.title = ${j(m.name)};
  f.src = ${j(mceUrl + '/flash/play/' + m._id + (pass ? '?pass=' + pass : ''))} + '#save=' + encodeURIComponent(saved || '{}');
  window.addEventListener('message', function (e) {
    var d = e.data; if (e.source !== f.contentWindow || !d || d.flash2 !== 1 || d.type !== 'save' || typeof d.data !== 'string' || d.data.length > 60000) return;
    try { JSON.parse(d.data); localStorage.setItem(KEY, d.data); } catch (x) {}
  });
  document.body.appendChild(f);
})();
</script></body></html>`;
}

module.exports = { LIMIT, library, movieOut, usedOn, appShape, runHTML };
