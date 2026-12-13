// Reading MP3 files for radio stations (lib/radioAir.js): an MP3 is a row of small "frames", each a fixed
// slice of time. Cutting files into frames lets a station join tracks into one endless stream, at the right speed.
const fs = require('fs');

const KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], RATES = [44100, 48000, 32000];
const SAMPLES = 1152, STEP = 400; // samples in a frame; how many frames between entries in a track's index

// The frame starting at b[i] -> { size, rate, channels } or null (MPEG-1 layer III, what nearly every MP3 is)
function frameAt(b, i) {
  if (i + 4 > b.length || b[i] !== 0xff || (b[i + 1] & 0xfe) !== 0xfa) return null;
  const k = KBPS[b[i + 2] >> 4], rate = RATES[(b[i + 2] >> 2) & 3];
  if (!k || !rate || (b[i + 3] & 3) === 2) return null;
  return { size: Math.floor(144000 * k / rate) + ((b[i + 2] >> 1) & 1), rate, channels: (b[i + 3] >> 6) === 3 ? 1 : 2 };
}
const alike = (a, b) => !!a && !!b && a.rate === b.rate && a.channels === b.channels;
// older, half-speed kinds (MPEG-2 and 2.5), only to explain why a file isn't accepted
const isLowRate = (b, i) => b[i] === 0xff && ((b[i + 1] & 0xfe) === 0xf2 || (b[i + 1] & 0xfe) === 0xe2) && (b[i + 2] & 0xf0) !== 0xf0 && (b[i + 2] & 0xf0) !== 0 && (b[i + 2] & 0x0c) !== 0x0c;

const tagSize = b => (b.length >= 10 && b.toString('latin1', 0, 3) === 'ID3' ? 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127)) + (b[5] & 0x10 ? 10 : 0) : 0);
// title and artist from the file's own label (ID3v2)
function labelOf(b) {
  const out = { title: '', artist: '' }, v = b[3]; if (!tagSize(b) || v < 2 || v > 4) return out;
  const end = Math.min(b.length, tagSize(b)), idLen = v === 2 ? 3 : 4, head = v === 2 ? 6 : 10; let i = 10;
  if (v > 2 && b[5] & 0x40) i += v === 4 ? ((b[10] & 127) << 21 | (b[11] & 127) << 14 | (b[12] & 127) << 7 | (b[13] & 127)) : b.readUInt32BE(10) + 4;
  while (i + head <= end && b[i]) {
    const id = b.toString('latin1', i, i + idLen), n = v === 2 ? b.readUIntBE(i + 3, 3) : v === 4 ? ((b[i + 4] & 127) << 21 | (b[i + 5] & 127) << 14 | (b[i + 6] & 127) << 7 | (b[i + 7] & 127)) : b.readUInt32BE(i + 4);
    const at = i + head; i = at + n; if (i > end || !n) break;
    const key = id === 'TIT2' || id === 'TT2' ? 'title' : id === 'TPE1' || id === 'TP1' ? 'artist' : null; if (!key || n > 2000) continue;
    const enc = b[at], body = b.subarray(at + 1, i); let s = '';
    if (enc === 3) s = body.toString('utf8');
    else if (enc === 1 || enc === 2) { const big = enc === 2 || (body[0] === 0xfe && body[1] === 0xff), u = Buffer.from(body.subarray(0, body.length & ~1)); if (big) u.swap16(); s = u.toString('utf16le').replace(/^﻿/, ''); }
    else s = body.toString('latin1');
    out[key] = s.split('\0')[0].replace(/[\p{Cc}\s]+/gu, ' ').trim().slice(0, 100);
  }
  return out;
}

// Copy just the sound of `from` into `to` (no labels, cover art or padding), with an index in `to`.idx: where every
// STEPth frame starts. -> { frames, bytes, rate, channels, ms, title, artist }, or throws { status, message }
async function clean(from, to) {
  const no = message => ({ status: 415, message }), src = await fs.promises.open(from, 'r'); let out;
  try {
    const size = (await src.stat()).size, head = Buffer.alloc(Math.min(size, 2 << 20)); await src.read(head, 0, head.length, 0);
    let at = tagSize(head); const label = labelOf(head);
    out = await fs.promises.open(to, 'w');
    const index = [], CH = 1 << 20; let buf = Buffer.alloc(0), kind = null, frames = 0, bytes = 0, lost = 0, low = false, first = true;
    for (;;) {
      const more = Buffer.alloc(Math.min(CH, Math.max(0, size - at))); let got = 0;
      if (more.length) { got = (await src.read(more, 0, more.length, at)).bytesRead; at += got; }
      buf = Buffer.concat([buf, more.subarray(0, got)]); const last = !got || at >= size;
      let i = 0; const keep = [];
      // (leave enough behind to see the next few frames, unless this is the end)
      while (i + 4 <= buf.length && (last || i < buf.length - 6000)) {
        const f = frameAt(buf, i); let ok = !!f && (!kind || alike(f, kind)) && i + f.size <= buf.length;
        if (ok && (!kind || lost)) { // starting, or finding our place again: the next two have to line up as well
          let j = i + f.size; for (let n = 0; n < 2 && ok; n++) { const g = frameAt(buf, j); if (j >= buf.length && kind) break; ok = alike(f, g); if (ok) j += g.size; }
        }
        if (!ok) { if (!kind && !low && isLowRate(buf, i)) low = true; i++; lost++; if (!kind && i > 262144) throw no(low ? 'That MP3 is a low-quality kind (under 32 kHz) that stations can’t play. Save it again as a normal 44.1 kHz MP3.' : 'That doesn’t look like an MP3 file.'); continue; }
        kind = kind || f; lost = 0;
        if (first) { first = false; if (/Xing|Info|VBRI/.test(buf.toString('latin1', i, i + Math.min(f.size, 64)))) { i += f.size; continue; } } // (a summary some programs put first: no sound in it)
        if (frames % STEP === 0) index.push(bytes);
        keep.push(buf.subarray(i, i + f.size)); frames++; bytes += f.size; i += f.size;
      }
      if (keep.length) await out.write(Buffer.concat(keep));
      buf = buf.subarray(i); if (last) break;
    }
    if (!kind) throw no(low ? 'That MP3 is a low-quality kind (under 32 kHz) that stations can’t play. Save it again as a normal 44.1 kHz MP3.' : 'That doesn’t look like an MP3 file.');
    if (bytes < (size - tagSize(head)) * 0.8) throw no('That MP3 is damaged, or changes quality part way through. Save it again and try once more.');
    const ms = frames * SAMPLES * 1000 / kind.rate; if (ms < 3000) throw no('That track is too short. Tracks need to be at least 3 seconds.');
    const ix = Buffer.alloc(index.length * 4); index.forEach((n, k) => ix.writeUInt32LE(n, k * 4)); await fs.promises.writeFile(to + '.idx', ix);
    return { frames, bytes, rate: kind.rate, channels: kind.channels, ms: Math.round(ms), ...label };
  } finally { await src.close(); if (out) await out.close(); }
}

// Plays through a cleaned file a few frames at a time
class Reader {
  static async open(file, frame = 0) {
    const r = new Reader(); r.fh = await fs.promises.open(file, 'r');
    try {
      const ix = await fs.promises.readFile(file + '.idx'), k = Math.max(0, Math.min(ix.length / 4 - 1, Math.floor(frame / STEP)));
      r.at = ix.length ? ix.readUInt32LE(k * 4) : 0; r.frame = k * STEP; r.buf = Buffer.alloc(0);
      while (r.frame < frame) if (!(await r.take(Math.min(STEP, frame - r.frame))).frames) break;
      return r;
    } catch (e) { await r.close(); throw e; }
  }
  // up to n whole frames -> { data, frames } (0 frames: the track is over)
  async take(n) {
    let i = 0, frames = 0; const parts = [];
    while (frames < n) {
      const f = frameAt(this.buf, i);
      if (f && i + f.size <= this.buf.length) { i += f.size; frames++; continue; }
      if (i) parts.push(this.buf.subarray(0, i)); const rest = this.buf.subarray(i); i = 0;
      const b = Buffer.alloc(32768), got = (await this.fh.read(b, 0, b.length, this.at)).bytesRead; this.at += got; this.buf = Buffer.concat([rest, b.subarray(0, got)]);
      if (!got) break;
    }
    if (i) { parts.push(this.buf.subarray(0, i)); this.buf = this.buf.subarray(i); }
    this.frame += frames; return { data: Buffer.concat(parts), frames };
  }
  async close() { const f = this.fh; this.fh = null; if (f) await f.close().catch(() => {}); }
}

module.exports = { clean, Reader, frameAt, labelOf, SAMPLES };
