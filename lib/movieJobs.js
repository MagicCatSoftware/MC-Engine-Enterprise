// Making a Flash2 app or movie from a prompt, in the background: design (or change) -> test use -> the Flash2 project.
// Used by our-stuff.ca (/apps/new, ourstuff/pages.js) and the Flash2 API on magiccatengine.com (/api/v1, routes/flash2Api.js),
// which run as two separate processes. Each build notes which process runs it (ai.runner), so when one of them restarts it
// only marks its own unfinished builds as failed, and gives back what they used up.
const FlashMovie = require('../models/FlashMovie');
const Movie = require('./movieBuilder');
const Apps = require('./appBuilder');
const aiDesign = require('./aiDesign');
const Plans = require('./plans');

const RUNNERS = ['ourstuff', 'mce'];

// m: the FlashMovie (plain object, as it was when the build was claimed); claimed: from aiDesign.claim / claimChange;
// job: {} for a new one, { change: 'what to change' } for a change; done({ name, changed, failed }) when it's over
async function run(m, user, claimed, job, done = () => {}) {
  const set = (s, u) => FlashMovie.updateOne({ _id: m._id }, u ? { $set: s, $unset: u } : { $set: s }), a = m.ai || {};
  const changes = () => (job.change ? { 'ai.prev': a.raw, 'ai.changes': (a.changes || []).concat([{ request: job.change, at: new Date() }]).slice(-20), 'ai.changeCount': (a.changeCount || 0) + 1 } : {});
  try {
    const step = s => set({ 'ai.step': s }).catch(() => {});
    if (a.kind === 'app') {
      const { spec, raw } = job.change ? await Apps.changeApp({ raw: JSON.parse(a.raw), request: job.change, shape: a.shape }, step) : await Apps.createApp({ prompt: a.prompt, title: a.named ? m.name : '', shape: a.shape }, step);
      const name = a.named || job.change ? m.name : spec.title;
      await set({ name, data: Apps.buildApp(spec, name), 'ai.status': 'ready', 'ai.step': '', 'ai.error': '', 'ai.raw': JSON.stringify(raw), 'ai.description': spec.description, 'ai.howTo': spec.howToUse, ...changes() }, { notReady: 1 });
      return done({ name, changed: !!job.change });
    }
    const { spec, raw } = job.change ? await Movie.changeMovie({ raw: JSON.parse(a.raw), request: job.change }, step) : await Movie.createMovie({ prompt: a.prompt, title: a.named ? m.name : '', length: a.length }, step);
    const name = a.named || job.change ? m.name : spec.title;
    await set({ name, data: Movie.buildMovie(spec, name), 'ai.status': 'ready', 'ai.step': '', 'ai.error': '', 'ai.raw': JSON.stringify(raw), 'ai.description': spec.description, 'ai.seconds': Math.round(spec.seconds), ...changes() }, { notReady: 1 });
    done({ name, changed: !!job.change });
  } catch (e) {
    console.error('[movieJobs]', e.message);
    await aiDesign.release(user, claimed); // failed builds don't count
    await set({ 'ai.status': 'failed', 'ai.step': '', 'ai.error': e.status ? e.message : 'The AI hit a snag — please try again.' }).catch(() => {});
    done({ name: m.name, failed: true });
  }
}

// On start: this process's builds that a restart cut short. (Builds from before ai.runner existed were our-stuff.ca's.)
async function sweep(runner) {
  const q = { 'ai.status': 'building', 'ai.runner': runner === 'ourstuff' ? { $ne: 'mce' } : runner };
  for (const m of await FlashMovie.find(q, 'userId notReady ai.spend').lean()) {
    const r = await FlashMovie.updateOne({ _id: m._id, 'ai.status': 'building' }, { $set: { 'ai.status': 'failed', 'ai.step': '', 'ai.error': 'It was interrupted by a server restart. Please try again: it didn’t use anything up.' } });
    if (r.modifiedCount && m.notReady) await Plans.release({ _id: m.userId }, m.ai.spend && Object.assign({ ok: true }, m.ai.spend));
  }
}

module.exports = { run, sweep, RUNNERS };
