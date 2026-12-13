// Following profiles (models/ProfileFollow.js), and the list of everything a member follows —
// profiles, pages and businesses (pages use PageFollow, see ourstuff/pages.js).
// Like likes (lib/likes.js): the follow record is the truth, the total moves only on a real change.
const ProfileFollow = require('../models/ProfileFollow');
const User = require('../models/User');
const { Page, PageFollow } = require('../models/Page');
const { urlOf } = require('./pages');
const { RadioStation, RadioSub } = require('../models/Radio');
const analytics = require('./analytics');

async function isFollowingProfile(user, targetId) {
  return !!(user && await ProfileFollow.exists({ targetId, userId: user._id }));
}

// on = true to follow, false to unfollow -> { following, followers }
async function setProfileFollow(user, targetId, on) {
  let changed = false;
  if (on) {
    try { await ProfileFollow.create({ targetId, userId: user._id }); changed = true; }
    catch (e) { if (e.code !== 11000) throw e; } // already following
  } else changed = (await ProfileFollow.deleteOne({ targetId, userId: user._id })).deletedCount === 1;
  if (changed) analytics.event(targetId, on ? 'follows' : 'unfollows');
  if (changed) await User.updateOne(on ? { _id: targetId } : { _id: targetId, profileFollowers: { $gt: 0 } }, { $inc: { profileFollowers: on ? 1 : -1 } });
  const u = await User.findById(targetId, 'profileFollowers').lean();
  return { following: on, followers: (u && u.profileFollowers) || 0 };
}

// Everything `user` follows, most recently followed first. Suspended accounts, removed and unpaid pages are left out.
async function followingOf(user, hasProfile) {
  const now = new Date();
  const [pf, gf] = await Promise.all([
    ProfileFollow.find({ userId: user._id }).sort('-createdAt').limit(500).lean(),
    PageFollow.find({ userId: user._id }).sort('-createdAt').limit(500).lean(),
  ]);
  const [people, pages] = await Promise.all([
    User.find({ _id: { $in: pf.map(f => f.targetId) }, $or: [{ bannedUntil: null }, { bannedUntil: { $lte: now } }] }, 'username name picture profileFollowers profileLikes').lean(),
    Page.find({ _id: { $in: gf.map(f => f.pageId) }, hidden: { $ne: true }, unpaid: { $ne: true } }).lean(),
  ]);
  const owners = await User.find({ _id: { $in: pages.map(p => p.ownerId) } }, 'username name bannedUntil').lean();
  const ownerOf = new Map(owners.map(o => [String(o._id), o]));
  const built = hasProfile ? await hasProfile(people.map(u => u._id)) : new Set();
  const byPerson = new Map(people.map(u => [String(u._id), u])), byPage = new Map(pages.map(p => [String(p._id), p]));
  const items = [];
  pf.forEach(f => {
    const u = byPerson.get(String(f.targetId)); if (!u || !u.username) return;
    items.push({ type: 'profile', id: String(u._id), name: u.name || u.username, username: u.username, picture: u.picture || '', url: '/' + u.username,
      followers: u.profileFollowers || 0, likes: u.profileLikes || 0, hasProfile: built.has(String(u._id)), followedAt: f.createdAt });
  });
  gf.forEach(f => {
    const p = byPage.get(String(f.pageId)); if (!p) return;
    const o = ownerOf.get(String(p.ownerId)); if (!o || (o.bannedUntil && o.bannedUntil > now)) return;
    items.push({ type: p.kind, id: String(p._id), name: p.name, url: urlOf(p), logo: (p.info && p.info.logo) || '', category: (p.info && p.info.category) || '',
      description: (p.info && p.info.description) || '', owner: { username: o.username, name: o.name || o.username },
      followers: p.followers || 0, likes: p.likes || 0, updatedAt: p.updatedAt, followedAt: f.createdAt });
  });
  // radio stations they subscribe to
  const subs = await RadioSub.find({ userId: user._id }).sort('-createdAt').limit(500).lean(), at = new Map(subs.map(s => [String(s.stationId), s.createdAt]));
  const stations = await RadioStation.find({ _id: { $in: subs.map(s => s.stationId) }, hidden: { $ne: true } }, '-tracks').lean();
  const hosts = new Map((await User.find({ _id: { $in: stations.map(s => s.ownerId) } }, 'username name bannedUntil').lean()).map(u => [String(u._id), u]));
  stations.forEach(s => {
    const o = hosts.get(String(s.ownerId)); if (!o || (o.bannedUntil && o.bannedUntil > now)) return;
    items.push({ type: 'station', id: String(s._id), name: s.name, url: '/radio/' + s.slug, logo: s.logo || '', category: s.genre, description: s.about || '', owner: { username: o.username, name: o.name || o.username }, followers: s.subscribers || 0, followedAt: at.get(String(s._id)) });
  });
  return items.sort((a, b) => new Date(b.followedAt) - new Date(a.followedAt));
}

module.exports = { isFollowingProfile, setProfileFollow, followingOf };
