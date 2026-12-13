// Posts on our-stuff.ca (Page documents of kind 'post', our-stuff.ca/posts/<id>): up to 2,000 words,
// with photos, videos, MP3s and one of the member's Flash2 movies. The rules, and tidying up their files.
const fs     = require('fs');
const path   = require('path');
const crypto = require('crypto');
const { Page } = require('../models/Page');
const FlashMovie = require('../models/FlashMovie');
const Project    = require('../models/Project');
const { MEDIA_ROOT, PUBLIC_URL } = require('./avatar');

const MAX_WORDS = 2000, MAX_CHARS = 20000, MAX_IMAGES = 8, MAX_VIDEOS = 2, MAX_AUDIO = 3;
const FILE_PREFIX = 'post-'; // uploads made for posts; only these are ever deleted with a post
const IMAGE_EXT = new Set(['jpg', 'png', 'webp']), VIDEO_EXT = new Set(['mp4', 'mov', 'webm']), AUDIO_EXT = new Set(['mp3']);

const wordsOf = s => (String(s || '').match(/\S+/g) || []).length; // (the composer counts the same way: public/posts.js)
const newSlug = () => Array.from(crypto.randomBytes(11), b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');

// A file in the member's own media folder -> { file, ext, url } or null
function ownFile(user, url) {
  const m = /\/media\/([a-f0-9]{24})\/([^/?#]+)$/i.exec(String(url || ''));
  if (!m || m[1] !== String(user._id)) return null;
  let file; try { file = path.basename(decodeURIComponent(m[2])); } catch (e) { return null; }
  if (!file.startsWith(FILE_PREFIX) || !fs.existsSync(path.join(MEDIA_ROOT, m[1], file))) return null;
  return { file, ext: path.extname(file).slice(1).toLowerCase(), url: `${PUBLIC_URL}/media/${m[1]}/${encodeURIComponent(file)}` };
}

// What the member submitted -> { text, words, media } or throws { status, message }. (The movie is checked by the route.)
// before: the post's media until now, when it's being edited
function cleanPost(user, body, before) {
  const text = String((body && body.text) || '').replace(/\r\n?/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim(), words = wordsOf(text);
  if (words > MAX_WORDS) throw { status: 413, message: `Posts can be up to ${MAX_WORDS.toLocaleString('en-CA')} words — yours is ${words.toLocaleString('en-CA')}.` };
  if (text.length > MAX_CHARS) throw { status: 413, message: `That’s too long — posts can be up to ${MAX_CHARS.toLocaleString('en-CA')} characters.` };
  const size = (v, d) => Math.max(1, Math.min(16384, Math.round(+v) || d));
  const list = Array.isArray(body && body.media) ? body.media : [], media = [], seen = new Set();
  for (const m of list) {
    const f = ownFile(user, m && m.url);
    if (!f) throw { status: 400, message: 'One of your photos or videos could not be found — please add it again.' };
    if (seen.has(f.file)) continue; seen.add(f.file);
    if (AUDIO_EXT.has(f.ext)) { // music: they have to say it's theirs to share, once for each track (and we keep when they did)
      const had = (before || []).find(b => b.type === 'audio' && b.url === f.url);
      if (!had && body.rights !== true) throw { status: 400, message: 'Please confirm that you made this music or have permission to share it.' };
      media.push({ type: 'audio', url: f.url, name: String(m.name || '').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Untitled track', rightsAt: (had && had.rightsAt) || new Date() });
      continue;
    }
    const type = IMAGE_EXT.has(f.ext) ? 'image' : VIDEO_EXT.has(f.ext) ? 'video' : null;
    if (type) media.push({ type, url: f.url, w: size(m.w, 1280), h: size(m.h, 720) });
  }
  if (media.filter(m => m.type === 'image').length > MAX_IMAGES) throw { status: 400, message: `A post can have up to ${MAX_IMAGES} photos.` };
  if (media.filter(m => m.type === 'video').length > MAX_VIDEOS) throw { status: 400, message: `A post can have up to ${MAX_VIDEOS} videos.` };
  if (media.filter(m => m.type === 'audio').length > MAX_AUDIO) throw { status: 400, message: `A post can have up to ${MAX_AUDIO} MP3s.` };
  return { text, words, media };
}

// What a post is called in lists, analytics and reports: how it starts
function titleOf(post, hasMovie) {
  const line = post.text.replace(/\s+/g, ' ').trim();
  if (line) return line.length > 70 ? line.slice(0, 70).replace(/\s+\S*$/, '') + '…' : line;
  const v = post.media.find(m => m.type === 'video'), i = post.media.find(m => m.type === 'image'), a = post.media.find(m => m.type === 'audio');
  return v ? 'A video' : i ? 'A photo' : a ? '🎵 ' + a.name.slice(0, 70) : hasMovie ? 'A Flash2 movie' : 'A post';
}
const snippet = text => text.replace(/\s+/g, ' ').trim().slice(0, 300);

// Delete files of a removed post (or ones taken out in an edit), unless something else of theirs still uses them
async function removeFiles(ownerId, media) {
  const dir = path.join(MEDIA_ROOT, String(ownerId));
  let files = (media || []).map(m => ownFile({ _id: ownerId }, m.url)).filter(Boolean).map(f => f.file);
  if (!files.length) return 0;
  const stillUsed = async (Model, q, fields) => {
    for await (const d of Model.find(q, fields).lean().cursor()) { const s = JSON.stringify(d); files = files.filter(f => !s.includes(f) && !s.includes(encodeURIComponent(f))); if (!files.length) return; }
  };
  await stillUsed(Page, { ownerId }, 'post article aiMedia info.logo');
  if (files.length) await stillUsed(FlashMovie, { userId: ownerId }, 'data');
  if (files.length) await stillUsed(Project, { userId: ownerId }, 'data');
  files.forEach(f => { try { fs.unlinkSync(path.join(dir, f)); } catch (e) {} });
  return files.length;
}

module.exports = { MAX_WORDS, MAX_CHARS, MAX_IMAGES, MAX_VIDEOS, MAX_AUDIO, FILE_PREFIX, wordsOf, newSlug, cleanPost, titleOf, snippet, removeFiles };
