// Profile pictures, shared by magiccatengine.com and our-stuff.ca (one account, one photo).
// Uploads arrive already square-cropped and resized in the browser; here we only check
// they really are images, store them in the account's media folder (served by MCEngine
// at /media/<userId>/...), and point User.picture at them. The original Google photo is
// remembered so the user can switch back.

const fs   = require('fs');
const path = require('path');
const User = require('../models/User');

const MEDIA_ROOT = path.join(__dirname, '..', 'public', 'media');
const MAX_BYTES  = 2 * 1024 * 1024;
const PUBLIC_URL = (process.env.MCENGINE_URL || process.env.BASE_URL || 'https://magiccatengine.com').replace(/\/$/, '');

// Identify the image by its first bytes, not by what the client claims
function imageType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

function removeOldAvatars(dir, keep) {
  try { fs.readdirSync(dir).filter(n => n.startsWith('avatar-') && n !== keep).forEach(n => fs.unlinkSync(path.join(dir, n))); } catch (e) {}
}

// -> { picture } or throws { status, message }
async function saveAvatar(user, buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw { status: 400, message: 'No image received' };
  if (buf.length > MAX_BYTES) throw { status: 413, message: 'That image is too large (2 MB max)' };
  const ext = imageType(buf);
  if (!ext) throw { status: 415, message: 'Please choose a JPG, PNG or WebP image' };
  const dir = path.join(MEDIA_ROOT, String(user._id));
  fs.mkdirSync(dir, { recursive: true });
  const name = `avatar-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(dir, name), buf);
  removeOldAvatars(dir, name);
  const picture = `${PUBLIC_URL}/media/${user._id}/${name}`;
  const set = { picture };
  const fresh = await User.findById(user._id, 'picture googlePicture');
  if (!fresh.googlePicture && fresh.picture && !/\/media\/[^/]+\/avatar-/.test(fresh.picture)) set.googlePicture = fresh.picture;
  await User.updateOne({ _id: user._id }, { $set: set });
  return { picture };
}

// Back to the Google photo (or none if we never had one)
async function resetAvatar(user) {
  const fresh = await User.findById(user._id, 'picture googlePicture');
  const picture = fresh.googlePicture || '';
  await User.updateOne({ _id: user._id }, { $set: { picture } });
  removeOldAvatars(path.join(MEDIA_ROOT, String(user._id)), null);
  return { picture };
}

const isCustom = u => !!(u && u.picture && /\/media\/[^/]+\/avatar-/.test(u.picture));

module.exports = { saveAvatar, resetAvatar, isCustom, imageType, MAX_BYTES, MEDIA_ROOT, PUBLIC_URL };
