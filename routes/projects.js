const express  = require('express');
const router   = express.Router();
const Project  = require('../models/Project');
const VarStore = require('../models/VarStore');
const { requireLogin } = require('../middleware/auth');

async function syncPublicVars(userId, vars) {
  if (!vars || typeof vars !== 'object') return;
  const setOps = {};
  for (const [k, v] of Object.entries(vars)) {
    if (v && typeof v === 'object' && v.public) {
      setOps[`vars.${k}`] = String(v.value ?? '');
    }
  }
  if (Object.keys(setOps).length === 0) return;
  await VarStore.findOneAndUpdate({ userId }, { $set: setOps }, { upsert: true });
}

// Make one saved project the live profile. Exactly one project per user is the profile:
// the previous one goes back to being a saved version (keeping the gallery setting), and
// the empty "My Profile" placeholder made at sign-up is dropped once something replaces it.
async function makeProfile(userId, id) {
  const p = await Project.findOne({ _id: id, userId });
  if (!p) return { status: 404, error: 'Not found' };
  if (!p.data) return { status: 400, error: 'That version is empty — build or save something in it first' };
  const others = await Project.find({ userId, isProfile: true, _id: { $ne: p._id } }, 'public');
  await Project.updateMany({ userId, isProfile: true, _id: { $ne: p._id } }, { isProfile: false });
  await Project.deleteMany({ userId, _id: { $ne: p._id }, isProfile: false, data: null });
  p.isProfile = true;
  if (others.some(o => o.public)) p.public = true;
  await p.save();
  return { project: p };
}

// Only keep { url, name } pairs that point into /media/ — this is a record of what an AI build used
function cleanMedia(m) {
  if (!m || typeof m !== 'object') return undefined;
  const item = x => (x && typeof x.url === 'string' && /\/media\/[a-f0-9]{24}\/[^/?#]+$/i.test(x.url) ? { url: x.url.slice(0, 500), name: String(x.name || '').slice(0, 120) } : null);
  const list = (a, n) => (Array.isArray(a) ? a.slice(0, n).map(item).filter(Boolean) : []);
  const video = (Array.isArray(m.video) ? m.video.slice(0, 2) : []).map(v => { const i = item(v); return i && Object.assign(i, { w: Math.max(16, Math.min(8192, +v.w || 1280)), h: Math.max(16, Math.min(8192, +v.h || 720)) }); }).filter(Boolean);
  const website = typeof m.website === 'string' && /^https?:\/\/[^\s"'<>]+$/i.test(m.website) ? m.website.slice(0, 400) : undefined;
  return { style: item(m.style), images: list(m.images, 14), audio: list(m.audio, 3), video, website };
}

router.use(requireLogin);

router.get('/', async (req, res) => {
  const [projects, empty] = await Promise.all([
    Project.find({ userId: req.user._id }, 'name isProfile public source aiPrompt aiMedia createdAt updatedAt').sort('-updatedAt'),
    Project.find({ userId: req.user._id, data: null }, '_id'),
  ]);
  const emptyIds = new Set(empty.map(p => String(p._id)));

  res.json(projects.map(p => ({
    id:         p._id,
    name:       p.name,
    isProfile:  p.isProfile,
    public:     p.public,
    source:     p.source || 'hand',
    aiPrompt:   p.aiPrompt || '',
    aiMedia:    p.aiMedia || null,
    empty:      emptyIds.has(String(p._id)),
    created_at: p.createdAt,
    updated_at: p.updatedAt,
  })));
});

router.post('/:id/make-profile', async (req, res) => {
  const r = await makeProfile(req.user._id, req.params.id).catch(() => ({ status: 400, error: 'Bad project id' }));
  if (r.error) return res.status(r.status).json({ error: r.error });
  res.json({ ok: true, id: r.project._id, url: req.user.username ? '/' + req.user.username : null });
});

router.get('/:id', async (req, res) => {
  const p = await Project.findOne({ _id: req.params.id, userId: req.user._id });
  if (!p) return res.status(404).json({ error: 'Not found' });
  res.json({ id: p._id, name: p.name, data: p.data, isProfile: p.isProfile, public: p.public });
});

router.post('/', async (req, res) => {
  const { name, data, source, aiPrompt, aiMedia } = req.body;
  if (!name || !data) return res.status(400).json({ error: 'name and data required' });
  const ai = source === 'ai';
  const p = await Project.create({ userId: req.user._id, name, data, source: ai ? 'ai' : 'hand',
    aiPrompt: ai ? String(aiPrompt || '').slice(0, 2000) : undefined, aiMedia: ai ? cleanMedia(aiMedia) : undefined });
  syncPublicVars(req.user._id, data.vars).catch(() => {});
  res.status(201).json({ id: p._id, name: p.name, created_at: p.createdAt, updated_at: p.updatedAt });
});

router.put('/:id', async (req, res) => {
  const { name, data, public: pub, isProfile } = req.body;
  const update = {};
  if (name !== undefined)      update.name      = name;
  if (data !== undefined)      update.data      = data;
  if (pub  !== undefined)      update.public    = pub;
  if (isProfile === false)     update.isProfile = false;

  const p = await Project.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    update,
    { new: true }
  );
  if (!p) return res.status(404).json({ error: 'Not found' });
  if (data && data.vars) syncPublicVars(req.user._id, data.vars).catch(() => {});
  if (isProfile === true) { // older clients set the profile this way
    const r = await makeProfile(req.user._id, p._id);
    if (r.error) return res.status(r.status).json({ error: r.error });
  }
  res.json({ id: p._id, name: p.name, updated_at: p.updatedAt });
});

router.delete('/:id', async (req, res) => {
  const p = await Project.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
  if (!p) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});

// Publish current engine state directly as the live profile (upsert)
router.post('/publish', async (req, res) => {
  const { data, name } = req.body;
  if (!data) return res.status(400).json({ error: 'data required' });

  let profile = await Project.findOne({ userId: req.user._id, isProfile: true });
  if (profile) {
    profile.data = data;
    if (name) profile.name = name;
    await profile.save();
  } else {
    profile = await Project.create({
      userId: req.user._id,
      name:   name || 'My Profile',
      data,
      isProfile: true,
    });
  }

  syncPublicVars(req.user._id, data.vars).catch(() => {});
  res.json({ ok: true, id: profile._id, url: req.user.username ? '/' + req.user.username : null });
});

module.exports = router;
