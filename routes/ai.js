const express = require('express');
const router  = express.Router();
let Anthropic;
try { Anthropic = require('@anthropic-ai/sdk'); } catch(e) { /* gracefully degrade if SDK not installed */ }
const { requireLogin } = require('../middleware/auth');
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

const flash2Profile = require('../lib/flash2Profile');
const FlashMovie = require('../models/FlashMovie');
const PUBLIC_URL = (process.env.MCENGINE_URL || process.env.BASE_URL || 'https://magiccatengine.com').replace(/\/$/, '');

// Profile mode makes a Flash2 movie; the prompt, the AI call and the daily allowance live in lib/aiDesign.js
const aiDesign = require('../lib/aiDesign');
const aiNetworks = require('../lib/aiNetworks');

// Profile mode: AI spec -> two Flash2 movies (saved to the person's account, published) -> the page that shows them
async function buildFlashProfile(req, prompt, attached, netKey) {
  const u = req.user;
  const userMsg = `Design my profile from this:\n\n${prompt.trim().slice(0, 2000)}\n\nFrom my account — name: ${u.name || u.username}; username: ${u.username}` +
    (u.picture ? '; I have a profile photo (it is added automatically).' : '; no profile photo.');
  const design = flash2Profile.pickDesign(); // a fresh random look, layout and game for every build
  const raw = await aiDesign.askSpec('profile', userMsg, attached.blocks, design);

  const used = attached.used || { images: [], audio: [] };
  const spec = flash2Profile.cleanSpec(raw, Object.assign(aiDesign.allowedMedia(used), {
    picture: /^https:\/\/[^\s"'<>\\]+$/.test(u.picture || '') ? u.picture : '',
  }), u, 'profile', design);
  const stamp = new Date().toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Halifax' });
  const ctx = { username: u.username, title: (u.name || u.username) + ' — AI profile · ' + stamp };
  const [wide, phone] = await Promise.all(['wide', 'phone'].map(lay =>
    FlashMovie.create({ userId: u._id, name: ctx.title + (lay === 'wide' ? '' : ' (phone)'), data: flash2Profile.buildMovie(spec, lay, ctx), published: true })));
  const host = flash2Profile.hostProject(String(wide._id), String(phone._id), spec, PUBLIC_URL);
  return {
    machines: host.machines, rootId: host.rootId, rootOrder: host.rootOrder, css: host.css, events: {}, pipes: {},
    flash: { wide: String(wide._id), phone: String(phone._id), name: ctx.title },
    media: attached.used, quota: await aiDesign.quotaFor(u, netKey),
  };
}

router.get('/quota', async (req, res) => res.json(await aiDesign.quotaFor(req.user, aiNetworks.networkKey(req.ip))));

router.post('/generate', aiLimit, async (req, res) => {
  const { existingEvents = [], existingPipes = [], existingVars = [], mode, media } = req.body || {};
  const profile = mode === 'profile';
  let prompt = String((req.body || {}).prompt || '');
  if (profile && prompt.trim().length < 3 && media && media.website) prompt = 'Build my profile from my website.';
  if (!prompt || prompt.trim().length < 3) return res.status(400).json({ error: 'Prompt required' });
  if (profile && !req.user.username) return res.status(400).json({ error: 'Claim a username first' });
  if (!Anthropic) return res.status(503).json({ error: 'AI generation not available — @anthropic-ai/sdk not installed on this server' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: 'AI generation not configured — ANTHROPIC_API_KEY not set' });

  let attached = { blocks: [], used: null };
  if (profile) {
    try { attached = aiDesign.mediaBlocks(req.user, media); }
    catch (e) { return res.status(e.status || 400).json({ error: e.message || 'Bad attachments' }); }
  }

  let claimed = null;
  const netKey = aiNetworks.networkKey(req.ip);
  if (profile) {
    claimed = await aiDesign.claim(req.user, netKey);
    if (!claimed.ok) return res.status(claimed.status).json({ error: claimed.error, quota: claimed.quota });
  }

  try {
    if (profile && attached.used && attached.used.website) await aiDesign.addWebsite(req.user, attached, attached.used.website);
    if (profile) return res.json(await buildFlashProfile(req, prompt, attached, netKey));
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const userMsg = `Build this: ${prompt.trim()}

Context — existing events: ${existingEvents.length ? existingEvents.join(', ') : 'none'}
Existing pipes: ${existingPipes.length ? existingPipes.join(', ') : 'none'}
Existing vars: ${existingVars.length ? existingVars.join(', ') : 'none'}`;

    const msg = await client.messages.create({
      model: process.env.AI_MODEL || 'claude-sonnet-4-6',
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userMsg }],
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
    res.json(generated);
  } catch(e) {
    console.error('[AI] generate error:', e.message);
    // failed builds don't count — hand the design back before answering, so a retry sees it
    await aiDesign.release(req.user, claimed);
    res.status(e.status || 500).json(e.raw ? { error: e.message, raw: e.raw } : { error: e.message });
  }
});

module.exports = router;
module.exports.buildFlashProfile = buildFlashProfile; // used by server-side tests
