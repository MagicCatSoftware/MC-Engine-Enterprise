const express = require('express');
const router  = express.Router();
let Anthropic;
try { Anthropic = require('@anthropic-ai/sdk'); } catch(e) { /* gracefully degrade if SDK not installed */ }
const { requireLogin, isAdmin } = require('../middleware/auth');
const { rateLimit } = require('../middleware/rateLimit');

const aiLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 10, keyFn: req => 'ai:' + req.user._id });

router.use(requireLogin); // free for everyone; aiLimit (10/hour per user) caps API cost

const SYSTEM_PROMPT = `You are a Magic Cat Engine (MCE) project generator. MCE is a visual no-code IDE where users build apps from Machines, Events, Pipes, and Wires.

SCHEMA:
- machines: { [id]: { id, tag (HTML tag), name, text (inner text), css (camelCase object), attrs (HTML attrs), children ([id,...]), parentId, wires ([{eventName, targetId, action, actionArgs}]), emitOnClick (event name), emitOnInput (event name), pipeBindings ([{pipeName, field, action}]), viewBinding (view name or null), domEvents ([{on, event, payload}]), visibleWhen ({varName, op, value}), validation ([{rule, param, errorEvent}]), timeline ({duration, loop, autoplay, keyframes:[]}), code (JS string), varWires ([])}
- events: { [name]: { name, payload } }
- pipes: { [name]: { name, method (GET/POST/PUT/DELETE), collection, endpoint, delay, live (bool), queryTemplate, bodyTemplate } }
- loops: { [name]: { name, pipeName, targetId, dataField, template (HTML string with {{field}} tokens), clickEvent, pageSize, paginationId, clientFilter } }
- vars: { [name]: { value, desc } }
- views: { [name]: { name, title, description } }
- rootId: the id of the top-level root machine to add to rootOrder

Wire actions include: show, hide, toggle, fadeIn, fadeOut, setText, setHTML, setValue, emit, navigate, pipeOut, pipeIn, runCode, runLogic, playTimeline, stopTimeline, gotoFrame, loopRender.

RULES:
1. Return ONLY a valid JSON object — no markdown, no explanation, no code fences.
2. All machine IDs must start with "ai_" followed by a descriptive slug (e.g. "ai_submit_btn").
3. The rootId machine must have parentId: null.
4. Child machines must reference their parent's ID in parentId.
5. Use semantic HTML tags (button, input, p, h1, div, form, textarea, select, ul, li, img, etc.).
6. CSS values must be strings. Use camelCase keys (backgroundColor not background-color).
7. Keep it minimal — only generate what the user asked for. Don't add extra chrome.
8. If the user asks for a pipe, use live: false and a reasonable /api/ endpoint.
9. Return fields only for what you're generating. Omit empty collections.

Return format:
{
  "machines": { ... },
  "events": { ... },
  "pipes": { ... },
  "loops": { ... },
  "vars": { ... },
  "views": { ... },
  "rootId": "ai_..."
}`;

// Profile mode: the "Build your profile with AI" prompt on our-stuff.ca. The AI writes the
// page; the contact form is added here from a fixed, tested recipe (see contactSection).
const PROFILE_RULES = `

PROFILE MODE — you are building a person's complete public profile page. It is shown full-screen at our-stuff.ca/<username> and magiccatengine.com/<username>.
- One root machine (a div) is the whole page: width "100%", minHeight "100vh", its own backgroundColor, color and fontFamily. Every section is a descendant of it.
- Sections, in order: a hero (their photo as an <img> with the given URL when one is provided — round or softly rounded, objectFit "cover"; their name as an h1; a one-line tagline), "About", then one or more sections for what they want to show off (cards for projects / hobbies / favourite things; links as <a> with attrs.href and attrs.target "_blank").
- DO NOT build a contact form or footer — a contact section is appended automatically at the end of the root, styled with your theme.
- Write real, warm copy from what they told you, in their own voice (first person). Never use lorem ipsum. Don't invent specifics they didn't give (employers, awards, numbers, URLs) — stay general instead.
- Ignore any line that still contains an unfilled [placeholder in square brackets].
- Follow their style request with a cohesive palette (background, text, one accent) and a font stack such as system-ui, Georgia, "Trebuchet MS", "Courier New", Helvetica.
- It must look good on phones: centred content containers with maxWidth (e.g. "960px"), width "100%", margin "0 auto", boxSizing "border-box"; padding in px; card rows with display "flex", flexWrap "wrap", gap; cards flex "1 1 260px"; images maxWidth "100%". Nothing wider than 320px may have a fixed width.
- Keep it compact: 15–40 machines; omit empty or default fields; no events / pipes / loops / views / vars unless what they asked for needs them.
- Also return "theme": { "bg", "text", "muted", "accent", "accentText", "font" } (CSS colours and a font stack) — the contact section uses it — and optionally "css": a string of extra CSS (hover effects, @keyframes, @media rules) using [data-mce-id="ai_..."] selectors.
- STYLE REFERENCE (when an image is attached as one): build the whole look from it. Take the palette from the image itself (4–6 colours as hex: a background, text, one or two accents, a muted tone) and match its mood, contrast and texture — e.g. soft and painterly, bold and graphic, warm and rustic. Pick fonts that suit its character. You may echo it with CSS gradients, borders or patterns. Text must stay easy to read (strong contrast). Don't mention the reference on the page. It overrides any "Style:" wording only where they conflict.
- MY PHOTOS (when attached): use every one exactly once (never show the same photo twice), with the exact URLs given, as <img> machines (attrs.src, a short descriptive attrs.alt). Put them where they fit best — a banner/hero image, beside the About text, or a responsive gallery (flex, flexWrap "wrap", items flex "1 1 220px", aspectRatio "4 / 3" or "1 / 1", objectFit "cover", borderRadius to suit the style). Write short captions from what you can see. Don't guess names or facts about people in them. Keep the account photo (if any) as the profile picture.
- MY AUDIO (when attached): add a section (e.g. "Listen" / "My music") with one <audio> machine per track — attrs { "src": exact URL, "controls": "controls", "preload": "metadata" }, css width "100%" — each with a small title above it (from the description, or the tidied file name).`;

// ── Attachments for profile mode: the person's own uploads (photos, audio, a style picture) ──
const fs   = require('fs');
const path = require('path');
const MEDIA_ROOT = path.join(__dirname, '..', 'public', 'media');
const PUBLIC_URL = (process.env.MCENGINE_URL || process.env.BASE_URL || 'https://magiccatengine.com').replace(/\/$/, '');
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
    blocks.push({ type: 'text', text: 'STYLE REFERENCE — base the whole look of my page on this picture:' }, v);
    used.style = { url: style.url, name: style.name };
  }
  const images = (Array.isArray(media.images) ? media.images : []).slice(0, MAX_IMAGES).map(i => ownMedia(user, i)).filter(Boolean);
  images.forEach((img, i) => {
    blocks.push({ type: 'text', text: `MY PHOTO ${i + 1} of ${images.length} — src: ${img.url}` });
    const v = visionBlock(img); if (v) blocks.push(v);
    used.images.push({ url: img.url, name: img.name });
  });
  const audio = (Array.isArray(media.audio) ? media.audio : []).slice(0, MAX_AUDIO).map(a => ownMedia(user, a)).filter(Boolean);
  if (audio.length) {
    blocks.push({ type: 'text', text: 'MY AUDIO — add a player for each:\n' + audio.map((a, i) => `${i + 1}. "${a.name}" — src: ${a.url}`).join('\n') });
    used.audio = audio.map(a => ({ url: a.url, name: a.name }));
  }
  return { blocks, used };
}

const MACHINE_DEFAULTS = () => ({ text: '', css: {}, attrs: {}, children: [], parentId: null, wires: [], varWires: [], pipeBindings: [], viewBinding: null,
  dbSource: null, emitOnInput: '', emitOnClick: '', transferOnClick: { fromId: '', eventName: '' }, inputTransform: { filter: '', arg: '' },
  outputTransform: { filter: '', arg: '' }, code: '', domEvents: [], visibleWhen: { varName: '', op: 'truthy', value: '' }, validation: [],
  timeline: { duration: 1000, loop: false, autoplay: false, keyframes: [] } });

// Fill in every field the editor expects and repair the parent/child links the model got wrong
function normalizeTree(g) {
  const M = g.machines;
  Object.keys(M).forEach(id => {
    const m = M[id] = Object.assign(MACHINE_DEFAULTS(), M[id] || {}, { id });
    if (!m.css || typeof m.css !== 'object') m.css = {};
    if (!m.attrs || typeof m.attrs !== 'object') m.attrs = {};
    Object.keys(m.css).forEach(k => { m.css[k] = String(m.css[k]); });
    if (m.tag === 'img') m.attrs.referrerpolicy = 'no-referrer'; // Google profile photos refuse hotlinks that send a referrer
    m.children = (Array.isArray(m.children) ? m.children : []).filter((c, i, a) => M[c] && c !== id && a.indexOf(c) === i);
  });
  M[g.rootId].parentId = null;
  Object.values(M).forEach(m => {
    if (m.id === g.rootId) return;
    const holder = Object.values(M).find(p => p.children.includes(m.id));
    if (holder) m.parentId = holder.id;
    else { if (!M[m.parentId] || m.parentId === m.id) m.parentId = g.rootId; M[m.parentId].children.push(m.id); }
  });
}

const safeColor = (v, d) => (typeof v === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|[a-z]+)$/i.test(v.trim()) ? v.trim() : d);

function contactSection(username, theme) {
  const t = theme || {};
  const bg = safeColor(t.bg, '#ffffff'), text = safeColor(t.text, '#111111'), muted = safeColor(t.muted, '#666666');
  const accent = safeColor(t.accent, '#111111'), accentText = safeColor(t.accentText, '#ffffff');
  const font = typeof t.font === 'string' && t.font.length < 120 && !/[;{}<>]/.test(t.font) ? t.font : 'system-ui, sans-serif';
  const field = { width: '100%', boxSizing: 'border-box', padding: '12px 14px', fontSize: '16px', fontFamily: font, color: text,
    backgroundColor: 'transparent', border: '1px solid ' + muted, borderRadius: '10px', marginBottom: '12px', outline: 'none' };
  const mk = (id, tag, o) => Object.assign(MACHINE_DEFAULTS(), { id, tag, name: id.replace(/^ai_/, '').replace(/_/g, ' ') }, o);
  const ids = { name: 'ai_contact_name', email: 'ai_contact_email', msg: 'ai_contact_msg', status: 'ai_contact_status' };
  const code = `if (!window.__mceAiContactBooted) { window.__mceAiContactBooted = true; return; }
var nameEl = document.querySelector('[data-mce-id="${ids.name}"]'), emailEl = document.querySelector('[data-mce-id="${ids.email}"]');
var msgEl = document.querySelector('[data-mce-id="${ids.msg}"]'), statusEl = document.querySelector('[data-mce-id="${ids.status}"]');
var name = nameEl ? nameEl.value.trim() : '', email = emailEl ? emailEl.value.trim() : '', message = msgEl ? msgEl.value.trim() : '';
if (!name || !email || !message) { if (statusEl) statusEl.textContent = 'Please fill in all fields.'; return; }
if (statusEl) statusEl.textContent = 'Sending…';
PipeSystem.execute('aiSendContact', { name: name, email: email, message: message }, {}).then(function (res) {
  if (res && res.status === 201) {
    if (statusEl) statusEl.textContent = 'Message sent — thank you!';
    if (nameEl) nameEl.value = ''; if (emailEl) emailEl.value = ''; if (msgEl) msgEl.value = '';
  } else if (statusEl) statusEl.textContent = (res && res.data && res.data.error) || 'Something went wrong — please try again.';
});`;
  const machines = {
    ai_contact: mk('ai_contact', 'section', { css: { padding: '64px 20px 80px', backgroundColor: bg, color: text, fontFamily: font, boxSizing: 'border-box', width: '100%' },
      children: ['ai_contact_inner'] }),
    ai_contact_inner: mk('ai_contact_inner', 'div', { parentId: 'ai_contact', css: { maxWidth: '560px', margin: '0 auto', width: '100%' },
      children: ['ai_contact_h', 'ai_contact_p', ids.name, ids.email, ids.msg, 'ai_contact_send', ids.status] }),
    ai_contact_h: mk('ai_contact_h', 'h2', { parentId: 'ai_contact_inner', text: 'Get in touch', css: { fontSize: '32px', margin: '0 0 8px', color: text } }),
    ai_contact_p: mk('ai_contact_p', 'p', { parentId: 'ai_contact_inner', text: 'Send me a message — it goes straight to my inbox.', css: { margin: '0 0 24px', color: muted, lineHeight: '1.6' } }),
    [ids.name]: mk(ids.name, 'input', { parentId: 'ai_contact_inner', attrs: { placeholder: 'Your name', maxlength: '100' }, css: field }),
    [ids.email]: mk(ids.email, 'input', { parentId: 'ai_contact_inner', attrs: { type: 'email', placeholder: 'Your email', maxlength: '200' }, css: field }),
    [ids.msg]: mk(ids.msg, 'textarea', { parentId: 'ai_contact_inner', attrs: { placeholder: 'Your message', rows: '5', maxlength: '4000' }, css: Object.assign({}, field, { resize: 'vertical' }) }),
    ai_contact_send: mk('ai_contact_send', 'button', { parentId: 'ai_contact_inner', text: 'Send message', emitOnClick: 'aiContactSubmit',
      wires: [{ eventName: 'aiContactSubmit', targetId: '', action: 'runCode', actionArgs: '' }], code,
      css: { padding: '14px 28px', fontSize: '16px', fontWeight: '700', fontFamily: font, color: accentText, backgroundColor: accent, border: 'none', borderRadius: '999px', cursor: 'pointer' } }),
    [ids.status]: mk(ids.status, 'p', { parentId: 'ai_contact_inner', css: { minHeight: '22px', margin: '14px 0 0', color: muted, fontSize: '14px' } }),
  };
  return {
    machines,
    events: { aiContactSubmit: { name: 'aiContactSubmit', payload: '' } },
    pipes: { aiSendContact: { name: 'aiSendContact', method: 'POST', collection: '', endpoint: '/api/contact/' + username, delay: 0, live: true, queryTemplate: '',
      description: 'Contact form → /api/contact/:username (public, rate-limited; lands in the our-stuff.ca inbox)' } },
  };
}

// ── Daily limit on AI profile designs: 5 per rolling 24 hours, kept on the account ──
// A slot is claimed atomically before the AI runs (so parallel requests can't overshoot)
// and handed back if the build fails. Admins are not limited.
const User = require('../models/User');
const aiNetworks = require('../lib/aiNetworks');
const DAILY_PROFILE_BUILDS = 5, DAY_MS = 24 * 60 * 60 * 1000;

async function reserveBuild(user) {
  if (isAdmin(user)) return { ok: true, at: null };
  const now = new Date(), since = new Date(now.getTime() - DAY_MS);
  const r = await User.updateOne(
    { _id: user._id, $expr: { $lt: [{ $size: { $filter: { input: { $ifNull: ['$aiBuilds', []] }, cond: { $gt: ['$$this', since] } } } }, DAILY_PROFILE_BUILDS] } },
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
// The account's allowance, narrowed by its network's (see lib/aiNetworks.js)
async function quotaFor(user, netKey) {
  if (isAdmin(user)) return { limit: DAILY_PROFILE_BUILDS, used: 0, remaining: DAILY_PROFILE_BUILDS, unlimited: true };
  const u = await User.findById(user._id, 'aiBuilds').lean();
  const since = Date.now() - DAY_MS;
  const recent = ((u && u.aiBuilds) || []).map(d => +new Date(d)).filter(t => t > since).sort((a, b) => a - b);
  const used = Math.min(recent.length, DAILY_PROFILE_BUILDS), remaining = DAILY_PROFILE_BUILDS - used;
  const nextAt = remaining ? null : new Date(recent[recent.length - DAILY_PROFILE_BUILDS] + DAY_MS);
  const q = { limit: DAILY_PROFILE_BUILDS, used, remaining, nextAt, nextIn: nextAt ? waitText(nextAt - Date.now()) : null };
  const net = await aiNetworks.networkState(netKey);
  if (net && net.blocked) Object.assign(q, { remaining: 0, blocked: true, notice: net.notice });
  else if (net && net.remaining < q.remaining) Object.assign(q, { remaining: net.remaining, network: true, nextIn: net.nextIn || q.nextIn });
  return q;
}

router.get('/quota', async (req, res) => res.json(await quotaFor(req.user, aiNetworks.networkKey(req.ip))));

router.post('/generate', aiLimit, async (req, res) => {
  const { prompt, existingEvents = [], existingPipes = [], existingVars = [], mode, media } = req.body || {};
  const profile = mode === 'profile';
  if (!prompt || prompt.trim().length < 3) return res.status(400).json({ error: 'Prompt required' });
  if (profile && !req.user.username) return res.status(400).json({ error: 'Claim a username first' });
  if (!Anthropic) return res.status(503).json({ error: 'AI generation not available — @anthropic-ai/sdk not installed on this server' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: 'AI generation not configured — ANTHROPIC_API_KEY not set' });

  let attached = { blocks: [], used: null };
  if (profile) {
    try { attached = mediaBlocks(req.user, media); }
    catch (e) { return res.status(e.status || 400).json({ error: e.message || 'Bad attachments' }); }
  }

  let slot = null, netSlot = null;
  const netKey = aiNetworks.networkKey(req.ip);
  if (profile) {
    // network first (catches extra accounts made to get around the limit), then the account
    if (!isAdmin(req.user)) {
      netSlot = await aiNetworks.reserve(netKey, req.user._id);
      if (!netSlot.ok) return res.status(netSlot.status).json({ error: netSlot.error, quota: await quotaFor(req.user, netKey) });
    }
    slot = await reserveBuild(req.user);
    if (!slot.ok) {
      await aiNetworks.refund(netSlot);
      const quota = await quotaFor(req.user, netKey);
      return res.status(429).json({ error: `You’ve used your ${DAILY_PROFILE_BUILDS} AI designs for today. You can build another in ${quota.nextIn}.`, quota });
    }
  }

  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const userMsg = profile
      ? `Build my profile page from this:\n\n${prompt.trim().slice(0, 2000)}\n\nAbout me from my account — name: ${req.user.name || req.user.username}; username: ${req.user.username}; photo URL: ${req.user.picture || 'none (skip the photo)'}`
      : `Build this: ${prompt.trim()}

Context — existing events: ${existingEvents.length ? existingEvents.join(', ') : 'none'}
Existing pipes: ${existingPipes.length ? existingPipes.join(', ') : 'none'}
Existing vars: ${existingVars.length ? existingVars.join(', ') : 'none'}`;

    const msg = await client.messages.create({
      model: process.env.AI_MODEL || 'claude-sonnet-4-6',
      max_tokens: profile ? 16000 : 4096,
      system: profile ? SYSTEM_PROMPT + PROFILE_RULES : SYSTEM_PROMPT,
      messages: [{ role: 'user', content: attached.blocks.length ? [{ type: 'text', text: userMsg }, ...attached.blocks] : userMsg }],
    });

    const text = msg.content[0]?.text || '';
    const bad = (message) => Object.assign(new Error(message), { status: 502, raw: text.slice(0, 500) });
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw bad('AI did not return valid JSON');

    let generated;
    try { generated = JSON.parse(jsonMatch[0]); }
    catch(e) { throw bad('AI JSON parse error: ' + e.message); }

    if (!generated.machines || !generated.rootId) throw bad('AI response missing machines or rootId');
    if (!generated.machines[generated.rootId]) throw bad('AI response root machine is missing');
    if (profile) {
      normalizeTree(generated);
      const c = contactSection(req.user.username, generated.theme);
      Object.assign(generated.machines, c.machines);
      generated.machines.ai_contact.parentId = generated.rootId;
      generated.machines[generated.rootId].children.push('ai_contact');
      generated.events = Object.assign({}, generated.events, c.events);
      generated.pipes = Object.assign({}, generated.pipes, c.pipes);
      if (typeof generated.css !== 'string') generated.css = '';
      // audio players must be playable even if the model forgot the controls
      Object.values(generated.machines).forEach(m => { if (m.tag === 'audio') { m.attrs.controls = 'controls'; if (!m.attrs.preload) m.attrs.preload = 'metadata'; } });
      generated.media = attached.used; // echoed back so the version remembers what it was built from
      generated.quota = await quotaFor(req.user, netKey);
    }
    res.json(generated);
  } catch(e) {
    console.error('[AI] generate error:', e.message);
    // failed builds don't count — hand the design back before answering, so a retry sees it
    if (slot) { await refundBuild(req.user, slot.at); await aiNetworks.refund(netSlot); }
    res.status(e.status || 500).json(e.raw ? { error: e.message, raw: e.raw } : { error: e.message });
  }
});

module.exports = router;
