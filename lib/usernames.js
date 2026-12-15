const ReservedUsername = require('../models/ReservedUsername');

// One username serves both magiccatengine.com/<name> and our-stuff.ca/<name>, so it
// has to stay clear of both sites' own routes.
const RESERVED = new Set([
  // magiccatengine.com
  'api', 'auth', 'stripe', 'admin', 'static', 'public', 'health', 'demo', 'gallery',
  'examples', 'board', 'develop', 'flash', 'studio', 'machines', 'media',
  // our-stuff.ca
  'login', 'logout', 'welcome', 'search', 'friends', 'messages', 'chat', 'settings',
  'home', 'about', 'help', 'terms', 'privacy', 'assets', 'events', 'notifications',
  'me', 'new', 'www', 'mail', 'support', 'ourstuff', 'our-stuff', 'inbox', 'internal', 'admin-login', 'reports', 'moderator', 'rules', 'terms', 'privacy', 'appeal', 'appeals', 'pages', 'page', 'business', 'businesses', 'get-started', 'getstarted', 'start', 'feed', 'our-story', 'ourstory', 'about', 'story', 'mission', 'following', 'analytics', 'stats', 'insights', 'articles', 'article', 'games', 'game', 'movies', 'movie', 'apps', 'app', 'plan', 'plans', 'pricing', 'prices', 'subscribe', 'billing', 'play', 'posts', 'post', 'create', 'hashtag', 'hashtags', 'tag', 'tags', 'trending', 'popular', 'chatrooms', 'chatroom', 'rooms', 'room', 'radio', 'radios', 'station', 'stations', 'streams', 'stream', 'streaming', 'live', 'video', 'videos', 'watch',
]);
const USERNAME_RE = /^[a-z0-9][a-z0-9_-]{2,29}$/;

// Why a username can't be used (format/reserved), or null. Doesn't check whether it's taken.
async function usernameProblem(slug) {
  if (!USERNAME_RE.test(slug)) return 'Usernames are 3–30 characters: letters, numbers, _ or -, starting with a letter or number';
  if (RESERVED.has(slug) || await ReservedUsername.exists({ username: slug })) return 'That username is reserved';
  return null;
}

module.exports = { RESERVED, USERNAME_RE, usernameProblem };
