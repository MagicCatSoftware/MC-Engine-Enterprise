// AI design of Flash2 movies — shared by Magic Cat Engine (profiles, routes/ai.js) and our-stuff.ca
// (pages and businesses, ourstuff/pages.js). The AI writes only the words and the look as a small
// JSON spec; lib/flash2Profile.js turns that into the animated movies from tested templates.
// Also the daily allowance: 5 AI designs per rolling 24 hours per account (profiles, pages and
// businesses all share it), narrowed by the network's allowance (lib/aiNetworks.js).
let Anthropic;
try { Anthropic = require('@anthropic-ai/sdk'); } catch (e) { /* gracefully degrade if the SDK isn't installed */ }
const User = require('../models/User');
const aiNetworks = require('./aiNetworks');
const { isAdmin } = require('../middleware/auth');

const DAILY_BUILDS = 5, DAY_MS = 24 * 60 * 60 * 1000;

// ── the prompt ──
const WHAT = {
  profile: { thing: "a person's public profile", who: 'them', voice: 'in their own voice (first person, "I")', name: 'their display name',
    eyebrow: "a short role / identity line, max 44 chars (e.g. 'Painter · Halifax' or 'Student & gamer')", aboutTitle: "e.g. 'About me'",
    show: 'what they want to show off (projects, hobbies, favourite things, services…)', game: 'their interests (a musician catches notes, a gardener catches flowers and dodges slugs…)' },
  page: { thing: 'a page (a project, club, event, cause, fan page…)', who: 'its owner', voice: 'in the voice that fits it ("we" for a group, "I" for a personal project)', name: 'the page name',
    eyebrow: "a short line saying what it is, max 44 chars (e.g. 'Community garden · Dartmouth')", aboutTitle: "e.g. 'About us' or 'The story'",
    show: 'what the page is about (events, projects, members, highlights, how to join…)', game: 'its theme (a hiking club catches pine cones and dodges mosquitoes…)' },
  business: { thing: "a business's page", who: 'the owner', voice: 'as the business ("we"; "I" if it is clearly a one-person business)', name: 'the business name',
    eyebrow: "category and place, max 44 chars (e.g. 'Bakery · Halifax' or 'Web design · Moncton')", aboutTitle: "e.g. 'Our story'",
    show: 'what customers want to see (menu, services, products, prices only if given, specials, why choose us…)', game: 'what they sell (a bakery catches croissants and dodges burnt toast, a bike shop catches gears…)' },
};
function specRules(kind) {
  const W = WHAT[kind] || WHAT.profile;
  return `You design ${W.thing} on our-stuff.ca. It becomes an animated Flash2 movie (intro animation, a hero, an About section, sections of clickable cards, photos/music, a mini-game and a contact form). You choose the words and the look; the layout and animation are done for you.

Return ONLY one JSON object — no markdown, no explanation:
{
  "name": "${W.name}",
  "eyebrow": "${W.eyebrow}",
  "tagline": "one punchy line, max 80 chars",
  "intro": "1–2 warm sentences for the hero, max 220 chars",
  "aboutTitle": "max 20 chars, ${W.aboutTitle}",
  "about": "60–150 words, 2–3 short paragraphs separated by a blank line (\\n\\n)",
  "sections": [ { "nav": "ONE short word for the menu, max 9 chars", "title": "max 24 chars", "eyebrow": "max 40 chars", "items": [ { "icon": "one emoji", "title": "max 28 chars", "text": "1–2 sentences, max 160 chars", "url": "only a URL they gave for this item" } ] } ],
  "links": [ { "label": "e.g. 'Instagram'", "url": "only URLs they gave you" } ],
  "photos": [ { "url": "exact URL of an attached photo", "caption": "short caption, max 60 chars" } ],
  "audio": [ { "url": "exact URL of an attached track", "title": "track title" } ],
  "theme": { "bg": "#hex", "surface": "#hex (cards — a little lighter/darker than bg)", "text": "#hex", "muted": "#hex", "accent": "#hex", "accent2": "#hex",
             "font": "modern | rounded | classic | elegant | mono", "background": "stars | bubbles | snow | confetti | fireflies | none" },
  "contactLine": "one inviting line above the contact form, max 140 chars",
  "game": { "title": "a fun 2–3 word game name, e.g. 'CATCH THE NOTES'", "catcher": "one emoji that catches things", "good": "one emoji worth 1 point", "bonus": "one emoji worth 5", "bad": "one emoji to dodge" }
}

Rules:
- "sections": 1 or 2 sections for ${W.show}, 2–6 items each. Use what they told you; if they gave little, make warm, general items from it.
- Write real, warm copy from what they said, ${W.voice}. Never use lorem ipsum. Don't invent specifics they didn't give (names, employers, awards, prices, numbers, addresses, URLs) — stay general. Ignore any line that still contains an unfilled [placeholder in square brackets].
- Colours: a cohesive palette that follows their style request. Text must contrast strongly with bg (dark text on light bg, or light on dark); accents must stand out on bg.
- "background": the ambient animation that suits the mood (stars = dreamy/night, bubbles = playful/ocean, snow = winter/calm, confetti = fun/party, fireflies = cosy/nature, none = minimal).
- The game should match ${W.game}.
- STYLE REFERENCE (when an image is attached as one): take the palette from the image itself and match its mood with the font and background. Don't mention the reference.
- MY PHOTOS (when attached): list every one in "photos" with its exact URL and a short caption from what you see. Don't guess names or facts about people in them.
- MY AUDIO (when attached): list every track in "audio" with its exact URL and a tidy title.`;
}

// ── attachments: the person's own uploads (photos, audio, a style picture) ──
const fs = require('fs');
const path = require('path');
const { MEDIA_ROOT, PUBLIC_URL } = require('./avatar');
const { imageSize } = require('./flash2Profile');
const VISION_TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };
const MAX_IMAGES = 8, MAX_AUDIO = 3, MAX_VISION_BYTES = 4.5 * 1024 * 1024;

// Accept only files in the signed-in person's own media folder: '/media/<theirId>/<file>' (or the absolute form)
function ownMedia(user, item) {
  const m = /\/media\/([a-f0-9]{24})\/([^/?#]+)$/i.exec(String((item && item.url) || ''));
  if (!m || m[1] !== String(user._id)) return null;
  let file; try { file = path.basename(decodeURIComponent(m[2])); } catch (e) { return null; }
  const fp = path.join(MEDIA_ROOT, m[1], file);
  if (!fs.existsSync(fp)) return null;
  const ext = path.extname(file).slice(1).toLowerCase();
  return { fp, ext, url: `${PUBLIC_URL}/media/${m[1]}/${encodeURIComponent(file)}`,
    name: String(item.name || file).replace(/[\r\n]+/g, ' ').slice(0, 120) };
}
function visionBlock(a) {
  const type = VISION_TYPES[a.ext];
  if (!type) return null;
  const buf = fs.readFileSync(a.fp);
  return buf.length > MAX_VISION_BYTES ? null : { type: 'image', source: { type: 'base64', media_type: type, data: buf.toString('base64') } };
}
// -> { blocks: [...content blocks for the model], used: { style, images, audio } } or throws { status, message }
function mediaBlocks(user, media) {
  const blocks = [], used = { style: null, images: [], audio: [] };
  if (!media || typeof media !== 'object') return { blocks, used };
  const style = media.style && ownMedia(user, media.style);
  if (media.style && !style) throw { status: 400, message: 'The style picture could not be found — please add it again.' };
  if (style) {
    const v = visionBlock(style);
    if (!v) throw { status: 400, message: 'The style picture must be a JPG, PNG, GIF or WebP under 4.5 MB.' };
    blocks.push({ type: 'text', text: 'STYLE REFERENCE — base the whole look on this picture:' }, v);
    used.style = { url: style.url, name: style.name };
  }
  const images = (Array.isArray(media.images) ? media.images : []).slice(0, MAX_IMAGES).map(i => ownMedia(user, i)).filter(Boolean);
  images.forEach((img, i) => {
    blocks.push({ type: 'text', text: `MY PHOTO ${i + 1} of ${images.length} — src: ${img.url}` });
    const v = visionBlock(img); if (v) blocks.push(v);
    const size = imageSize(img.fp) || { w: 800, h: 600 };
    used.images.push({ url: img.url, name: img.name, w: size.w, h: size.h });
  });
  const audio = (Array.isArray(media.audio) ? media.audio : []).slice(0, MAX_AUDIO).map(a => ownMedia(user, a)).filter(Boolean);
  if (audio.length) {
    blocks.push({ type: 'text', text: 'MY AUDIO — add a player for each:\n' + audio.map((a, i) => `${i + 1}. "${a.name}" — src: ${a.url}`).join('\n') });
    used.audio = audio.map(a => ({ url: a.url, name: a.name }));
  }
  return { blocks, used };
}
// what cleanSpec needs from the attachments that were actually used
const allowedMedia = used => ({
  photos: ((used && used.images) || []).map(i => ({ url: i.url, w: i.w || 800, h: i.h || 600 })),
  audio: ((used && used.audio) || []).map(a => ({ url: a.url, name: a.name })),
});

function available() {
  if (!Anthropic) return 'AI generation is not available on this server.';
  if (!process.env.ANTHROPIC_API_KEY) return 'AI generation is not configured on this server.';
  return null;
}
// -> the AI's spec (a plain object) or throws { status: 502, message, raw }
async function askSpec(kind, userMsg, blocks) {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const msg = await client.messages.create({
    model: process.env.AI_MODEL || 'claude-sonnet-4-6',
    max_tokens: 4000,
    system: specRules(kind),
    messages: [{ role: 'user', content: blocks && blocks.length ? [{ type: 'text', text: userMsg }, ...blocks] : userMsg }],
  });
  const text = (msg.content.find(c => c.type === 'text') || {}).text || '';
  const bad = message => Object.assign(new Error(message), { status: 502, raw: text.slice(0, 500) });
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw bad('The AI did not return a design — please try again.');
  try { return JSON.parse(m[0]); } catch (e) { throw bad('The AI design could not be read — please try again.'); }
}

// ── daily allowance ──
// A slot is claimed atomically before the AI runs (so parallel requests can't overshoot)
// and handed back if the build fails. Admins are not limited.
async function reserveBuild(user) {
  if (isAdmin(user)) return { ok: true, at: null };
  const now = new Date(), since = new Date(now.getTime() - DAY_MS);
  const r = await User.updateOne(
    { _id: user._id, $expr: { $lt: [{ $size: { $filter: { input: { $ifNull: ['$aiBuilds', []] }, cond: { $gt: ['$$this', since] } } } }, DAILY_BUILDS] } },
    { $push: { aiBuilds: { $each: [now], $slice: -20 } } });
  return { ok: r.modifiedCount === 1, at: now };
}
async function refundBuild(user, at) {
  if (at) await User.updateOne({ _id: user._id }, { $pull: { aiBuilds: at } }).catch(() => {});
}
function waitText(ms) {
  const m = Math.max(1, Math.ceil(ms / 60000)), h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}` : `${m} min`;
}
// The account's allowance, narrowed by its network's
async function quotaFor(user, netKey) {
  if (isAdmin(user)) return { limit: DAILY_BUILDS, used: 0, remaining: DAILY_BUILDS, unlimited: true };
  const u = await User.findById(user._id, 'aiBuilds').lean();
  const since = Date.now() - DAY_MS;
  const recent = ((u && u.aiBuilds) || []).map(d => +new Date(d)).filter(t => t > since).sort((a, b) => a - b);
  const used = Math.min(recent.length, DAILY_BUILDS), remaining = DAILY_BUILDS - used;
  const nextAt = remaining ? null : new Date(recent[recent.length - DAILY_BUILDS] + DAY_MS);
  const q = { limit: DAILY_BUILDS, used, remaining, nextAt, nextIn: nextAt ? waitText(nextAt - Date.now()) : null };
  const net = await aiNetworks.networkState(netKey);
  if (net && net.blocked) Object.assign(q, { remaining: 0, blocked: true, notice: net.notice });
  else if (net && net.remaining < q.remaining) Object.assign(q, { remaining: net.remaining, network: true, nextIn: net.nextIn || q.nextIn });
  return q;
}
// Claim one design for this account on this network -> { ok, slot, netSlot } or { ok: false, status, error, quota }
async function claim(user, netKey) {
  let netSlot = null;
  // network first (catches extra accounts made to get around the limit), then the account
  if (!isAdmin(user)) {
    netSlot = await aiNetworks.reserve(netKey, user._id);
    if (!netSlot.ok) return { ok: false, status: netSlot.status, error: netSlot.error, quota: await quotaFor(user, netKey) };
  }
  const slot = await reserveBuild(user);
  if (!slot.ok) {
    await aiNetworks.refund(netSlot);
    const quota = await quotaFor(user, netKey);
    return { ok: false, status: 429, error: `You’ve used your ${DAILY_BUILDS} AI designs for today. You can build another in ${quota.nextIn}.`, quota };
  }
  return { ok: true, slot, netSlot };
}
// failed builds don't count — hand the design back
async function release(user, c) {
  if (c && c.ok) { await refundBuild(user, c.slot.at); await aiNetworks.refund(c.netSlot); }
}

module.exports = { DAILY_BUILDS, MAX_IMAGES, MAX_AUDIO, specRules, available, askSpec, mediaBlocks, allowedMedia, quotaFor, claim, release };
