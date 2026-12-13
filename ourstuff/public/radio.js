// our-stuff.ca radio pages: the dial, starting a station, a station, and the studio.
// The sound itself is radio-player.js (OSRadio), which is on every page.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), esc = s => OS.esc(s), num = n => Number(n || 0).toLocaleString('en-CA'), plural = (n, one, many) => num(n) + ' ' + (n === 1 ? one : many);
  const clock = ms => { const s = Math.round(ms / 1000), m = Math.floor(s / 60); return (m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
  const long = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'under a minute' : m < 60 ? plural(m, 'minute', 'minutes') : plural(Math.floor(m / 60), 'hour', 'hours') + (m % 60 ? ' ' + plural(m % 60, 'minute', 'minutes') : ''); };
  const art = s => (s.logo ? '<img class="rdart" src="' + esc(s.logo) + '" alt="">' : '<span class="rdart" aria-hidden="true">' + esc((s.name.trim()[0] || '?').toUpperCase()) + '</span>');
  const { PLAY, STOP } = OSRadio.icons, LIVE = '<span class="rdlivetag">LIVE</span>';
  async function copy(text, done) { try { await navigator.clipboard.writeText(text); OS.toast(done); } catch (x) { prompt('Copy this:', text); } }

  function dial() {
    const box = $('stations'), more = $('rmore'), chips = $('genres'), input = document.querySelector('#rs input'); let q = '', genre = '', mine = false, n = 24, seq = 0, list = [];
    const card = s => '<div class="card rdcard" data-id="' + s.id + '"><div class="top">' + art(s) + '<div><div class="pname"><a href="' + esc(s.url) + '">' + esc(s.name) + '</a></div><div class="puser">' + esc(s.genre) + ' · ' + (s.mine ? 'your station' : 'by @' + esc(s.owner ? s.owner.username : '?')) + '</div></div>' + (s.now ? '<button type="button" class="rdplay"></button>' : '') + '</div>' +
      '<div class="nowp">' + (s.hidden ? '<b style="color:var(--danger)">Hidden</b>' : s.now ? (s.live ? LIVE + ' ' : '♪ ') + esc(s.now.title) + (s.now.artist ? ' · ' + esc(s.now.artist) : '') : s.mine ? 'Add some tracks, or go live' : 'Nothing playing') + '</div>' +
      '<div class="pmeta">' + (s.listening ? '<span style="color:#12713a">' + num(s.listening) + ' listening</span>' : '') + '<span>' + plural(s.subscribers, 'subscriber', 'subscribers') + '</span>' + (s.subscribed ? '<span>Subscribed ✓</span>' : '') + '</div></div>';
    const marks = () => box.querySelectorAll('.rdcard').forEach(c => { const b = c.querySelector('.rdplay'), s = list.find(x => x.id === c.dataset.id); if (!b || !s) return; const on = OSRadio.is(s.id) && OSRadio.state !== 'blocked'; if (b.dataset.on !== String(on)) { b.dataset.on = on; b.innerHTML = on ? STOP : PLAY; b.setAttribute('aria-label', (on ? 'Stop ' : 'Play ') + s.name); } });
    async function load(quiet) {
      const my = ++seq;
      try {
        const j = await OS.api('GET', '/api/radio?n=' + n + '&q=' + encodeURIComponent(q) + (mine ? '&mine=1' : '&genre=' + encodeURIComponent(genre))); if (my !== seq) return; list = j.stations; more.hidden = !j.more;
        const html = list.length ? list.map(card).join('') : '<div class="card empty" style="grid-column:1/-1">' + (q ? 'No stations match “' + esc(q) + '”.' : mine ? 'Stations you run or subscribe to will show here.' : genre ? 'No ' + esc(genre) + ' stations yet.' : 'No stations on the air yet.') + ' <a href="/radio/new">Start one</a></div>';
        if (html !== box._html) { const f = document.activeElement, c = f && box.contains(f) && f.closest('.rdcard'), id = c && c.dataset.id, btn = f && f.matches('.rdplay'); box.innerHTML = box._html = html; if (id) { const e = box.querySelector('[data-id="' + id + '"] ' + (btn ? '.rdplay' : 'a')); if (e) e.focus(); } } marks();
      } catch (e) { if (my === seq && !quiet) box.innerHTML = box._html = '<div class="card empty" style="grid-column:1/-1">' + esc(e.message) + '</div>'; }
    }
    box.addEventListener('click', e => { const b = e.target.closest('.rdplay'); if (!b) return; const s = list.find(x => x.id === b.closest('.rdcard').dataset.id); if (b.dataset.on === 'true') OSRadio.stop(); else OSRadio.play(s); });
    document.querySelector('#rs').addEventListener('submit', e => e.preventDefault()); let t; input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { q = input.value.trim(); n = 24; load(); }, 250); });
    chips.addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; mine = !!b.dataset.mine; genre = b.dataset.genre || ''; n = 24; chips.querySelectorAll('.chip').forEach(c => { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', String(c === b)); }); load(); });
    more.onclick = () => { n += 24; load(); }; load(); setInterval(() => { if (!document.hidden) load(true); }, 25000); OSRadio.on(marks); window.addEventListener('pageshow', e => { if (e.persisted) load(true); });
  }

  function editor() {
    const f = $('rf'), el = f.elements, hint = $('slugHint'); let typed = false, t, seq = 0; el.name.focus();
    const slugOf = s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
    function check() { clearTimeout(t); const s = el.slug.value, my = ++seq; hint.className = 'hint'; hint.textContent = ''; if (!s) return; t = setTimeout(async () => { const j = await OS.api('GET', '/api/radio/check?slug=' + encodeURIComponent(s)).catch(() => null); if (my !== seq || !j) return; hint.textContent = j.ok ? 'our-stuff.ca/radio/' + s + ' is free' : j.reason; hint.className = 'hint ' + (j.ok ? 'good' : 'bad'); }, 300); }
    el.name.addEventListener('input', () => { if (!typed) { el.slug.value = slugOf(el.name.value); check(); } });
    el.slug.addEventListener('input', () => { typed = !!el.slug.value; el.slug.value = el.slug.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-'); check(); });
    f.addEventListener('submit', async e => { e.preventDefault(); $('rerr').textContent = ''; $('rgo').disabled = true; try { location.href = (await OS.api('POST', '/api/radio', { name: el.name.value, slug: el.slug.value, genre: el.genre.value, about: el.about.value })).url; } catch (x) { $('rerr').textContent = x.message; $('rgo').disabled = false; } });
  }

  function station(S) {
    const api = '/api/radio/' + S.id, full = location.origin + '/radio/' + S.slug; let now = Object.assign({ got: Date.now(), listening: S.listening, subscribers: S.subscribers }, S.on), T;
    $('link').value = full + '/listen.mp3'; $('link').onfocus = e => e.target.select(); $('copy').onclick = () => copy($('link').value, 'Address copied');
    $('share').onclick = async () => { if (navigator.share) try { await navigator.share({ title: S.name, text: 'Listen to ' + S.name + ' on our-stuff.ca', url: full }); return; } catch (e) { if (e.name === 'AbortError') return; } copy(full, 'Link copied'); };
    function counts() { $('ears').textContent = now.listening ? plural(now.listening, 'person', 'people') + ' listening' : ''; $('subs').textContent = plural(now.subscribers, 'subscriber', 'subscribers'); }
    function show() {
      const t = now.track; $('title').textContent = t ? t.title : ''; $('artist').textContent = t ? t.artist : ''; $('play').disabled = !t; $('bar').hidden = !t || !!now.live; counts();
      $('nextbox').hidden = !now.next.length; $('next').innerHTML = now.next.map(x => '<li><b>' + esc(x.title) + '</b>' + (x.artist ? ' <span>' + esc(x.artist) + '</span>' : '') + '</li>').join(''); button();
    }
    function button() { const on = OSRadio.is(S.id) && OSRadio.state !== 'blocked'; $('play').innerHTML = on ? STOP : PLAY; $('play').setAttribute('aria-label', (on ? 'Stop ' : 'Listen to ') + S.name); const st = !now.track ? 'Nothing playing yet' : on ? (OSRadio.state === 'loading' ? 'Tuning in…' : 'You’re listening') : OSRadio.is(S.id) ? 'Press play to keep listening' : now.live ? 'On now' : 'On the air now', h = (now.live ? LIVE + ' ' : '') + esc(st); if ($('state')._h !== h) $('state').innerHTML = $('state')._h = h; $('volbox').hidden = !(on && OSRadio.canVolume); }
    async function look() { clearTimeout(T); try { const j = await OS.api('GET', api + '/now'); now = Object.assign(j, { got: Date.now() }); show(); } catch (e) {} plan(); }
    function plan() { clearTimeout(T); T = setTimeout(() => (document.hidden ? plan() : look()), Math.max(1500, Math.min(20000, (now.track ? now.endsIn : 20000) + 800))); }
    setInterval(() => { if (now.track && now.ms && !document.hidden) $('bar').firstChild.style.width = Math.min(100, (now.at + Date.now() - now.got) / now.ms * 100) + '%'; }, 500);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
    $('play').onclick = () => { if (OSRadio.is(S.id) && OSRadio.state !== 'blocked') OSRadio.stop(); else { OSRadio.play(S); setTimeout(look, 1500); } };
    $('vol').value = OSRadio.volume; $('vol').oninput = e => OSRadio.setVolume(e.target.value); OSRadio.on(button); show(); plan();
    const sub = $('sub'); if (sub) sub.onclick = async () => { const on = !sub.classList.contains('on'); sub.disabled = true; try { const j = await OS.api('POST', api + '/subscribe', { on }); sub.classList.toggle('on', j.subscribed); sub.setAttribute('aria-pressed', String(j.subscribed)); sub.textContent = j.subscribed ? 'Subscribed ✓' : '+ Subscribe'; now.subscribers = j.subscribers; counts(); if (on) OS.toast('Subscribed. Find it under Your stations on the Radio page.'); } catch (x) { OS.toast(x.message); } sub.disabled = false; };
    if ($('report')) $('report').onclick = () => (OS.me ? OS.report({ type: 'station', stationId: S.id, what: 'this station' }) : (location.href = '/login?return=' + encodeURIComponent(location.pathname)));
    if ($('hide')) $('hide').onclick = async () => {
      if (S.hidden) { try { await OS.api('POST', api + '/hide', { hidden: false }); location.reload(); } catch (x) { OS.toast(x.message); } return; }
      const d = OS.modal('<h2>Hide this station?</h2><p>It goes off the air for everyone and leaves the Radio page.</p><form><textarea name="reason" rows="2" maxlength="300" required placeholder="Reason (the person who runs it sees this)"></textarea><div class="rpacts"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Hide</button></div></form>');
      d.el.querySelector('form').onsubmit = async e => { e.preventDefault(); try { await OS.api('POST', api + '/hide', { reason: e.target.reason.value }); location.reload(); } catch (x) { OS.toast(x.message); } };
    };
  }

  function studio(S) {
    const api = '/api/radio/' + S.id, test = new Audio(); let D = null, playing = null, air = null, queue = [], busy = false, got = 0, T, moving = null;
    const onNowLine = d => (air && air.on ? 'You’re live. ' : !d.tracks.length ? 'Not on the air yet. Add a track, or go live.' : 'On the air. ') + (d.tracks.length || (air && air.on) ? (d.listening ? plural(d.listening, 'person is', 'people are') + ' listening.' : 'Nobody is listening right now.') : '');
    function show(d) {
      D = d; got = Date.now(); const total = d.tracks.reduce((n, t) => n + t.ms, 0);
      $('status').textContent = onNowLine(d); const airing = !!(air && air.on); if (air) $('lvvol').hidden = !(airing && d.tracks.length);
      $('plinfo').textContent = d.tracks.length ? plural(d.tracks.length, 'track', 'tracks') + ', ' + long(total) + ', then it starts over. You’ve used ' + Math.max(1, Math.round(d.used / 1048576)) + ' MB of ' + Math.round(d.max / 1048576) + ' MB.' : 'Your tracks will be listed here.';
      $('shuffle').hidden = d.tracks.length < 3;
      $('list').innerHTML = d.tracks.map((t, i) => '<li class="rdt' + ((airing ? playing === t.id : d.on && d.on.id === t.id) ? ' on' : '') + '" data-id="' + t.id + '"><button type="button" data-do="test" aria-label="' + (playing === t.id ? 'Stop' : airing ? 'Play in your show:' : 'Hear') + ' ' + esc(t.title) + '">' + (playing === t.id ? STOP : PLAY) + '</button><div class="tt"><b>' + esc(t.title) + '</b><span>' + ((airing ? playing === t.id : d.on && d.on.id === t.id) ? '<em>' + (airing ? 'In your show' : 'On now') + '</em>' + (t.artist ? ' · ' : '') : '') + esc(t.artist) + '</span></div><time>' + clock(t.ms) + '</time>' +
        '<button type="button" class="go" data-do="up" aria-label="Move ' + esc(t.title) + ' up"' + (i ? '' : ' disabled') + '>↑</button><button type="button" data-do="down" aria-label="Move ' + esc(t.title) + ' down"' + (i < d.tracks.length - 1 ? '' : ' disabled') + '>↓</button><button type="button" data-do="edit" aria-label="Rename ' + esc(t.title) + '">✎</button><button type="button" data-do="drop" aria-label="Remove ' + esc(t.title) + '">✕</button></li>').join('');
      clearTimeout(T); const on = d.on && d.tracks.find(t => t.id === d.on.id); T = setTimeout(tick, on ? Math.max(1500, Math.min(20000, on.ms - d.on.at + 800)) : 20000);
    }
    async function tick() { if (document.hidden || moving || $('list').contains(document.activeElement)) { T = setTimeout(tick, 5000); return; } try { show(await OS.api('GET', api + '/studio')); } catch (e) { T = setTimeout(tick, 15000); } }
    const saveOrder = async () => { try { const d = await OS.api('PUT', api + '/order', { ids: D.tracks.map(t => t.id) }); moving = null; keepFocus(() => show(d)); } catch (x) { moving = null; OS.toast(x.message); tick(); } };
    function keepFocus(fn) { const f = document.activeElement, li = f && f.closest && f.closest('.rdt'), id = li && li.dataset.id, what = f && f.dataset && f.dataset.do; fn(); if (id && what) { const row = $('list').querySelector('[data-id="' + id + '"]'); if (row) { let b = row.querySelector('[data-do="' + what + '"]'); if (b.disabled) b = row.querySelector(what === 'up' ? '[data-do=down]' : '[data-do=up]'); b.focus(); } } }
    const quiet = () => { test.pause(); if (air && air.deck) air.deck.pause(); if (playing) { playing = null; if (air && air.on) air.named(null); } };
    test.onended = () => { quiet(); show(D); };
    $('list').addEventListener('click', async e => {
      const b = e.target.closest('[data-do]'), li = e.target.closest('.rdt'); if (!b) return; const id = li.dataset.id, i = D.tracks.findIndex(t => t.id === id), t = D.tracks[i], a = b.dataset.do;
      if (a === 'test') { if (playing === id) quiet(); else { const p = air && air.on ? air.deck : test; quiet(); OSRadio.stop(); playing = id; p.src = api + '/tracks/' + id + '.mp3'; p.play().catch(e => { if (e.name === 'AbortError') return; quiet(); show(D); OS.toast('Couldn’t play that track'); }); if (air && air.on) air.named(id); } return keepFocus(() => show(D)); }
      if (a === 'up' || a === 'down') { const j = i + (a === 'up' ? -1 : 1); if (!D.tracks[j]) return; D.tracks[i] = D.tracks[j]; D.tracks[j] = t; keepFocus(() => show(D)); clearTimeout(moving); moving = setTimeout(saveOrder, 600); return; } // (several presses save once)
      if (a === 'edit') {
        const d = OS.modal('<h2>Track details</h2><form class="peditor"><label>Title<input name="title" required maxlength="100"></label><label>Artist<input name="artist" maxlength="100"></label><p class="hint bad"></p><div class="rpacts"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>'), f = d.el.querySelector('form');
        f.elements.title.value = t.title; f.elements.artist.value = t.artist; f.elements.title.focus(); f.onsubmit = async ev => { ev.preventDefault(); try { show(await OS.api('PUT', api + '/tracks/' + id, { title: f.elements.title.value, artist: f.elements.artist.value })); d.close(); } catch (x) { f.querySelector('.hint').textContent = x.message; } };
      }
      if (a === 'drop') sure('Remove “' + t.title + '”?', D.tracks.length === 1 ? 'It’s your only track, so your station goes off the air until you add another.' : 'The file is deleted from your station.', 'Remove', async () => { if (playing === id) quiet(); show(await OS.api('DELETE', api + '/tracks/' + id)); });
    });
    function sure(title, text, yes, go) { const d = OS.modal('<h2>' + esc(title) + '</h2><p>' + esc(text) + '</p><p class="hint bad"></p><div class="rpacts"><button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn primary" data-yes>' + esc(yes) + '</button></div>'), b = d.el.querySelector('[data-yes]'); b.onclick = async () => { b.disabled = true; try { await go(); d.close(); } catch (x) { d.el.querySelector('.hint').textContent = x.message; b.disabled = false; } }; b.focus(); }
    $('shuffle').onclick = () => { const T = D.tracks; for (let i = T.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [T[i], T[j]] = [T[j], T[i]]; } saveOrder(); };

    // ── adding tracks, one after another ──
    $('pick').onclick = () => { if (!$('rights').checked) { OS.toast('First tick the box to confirm you can broadcast this music'); $('rights').focus(); return; } $('files').click(); };
    $('files').onchange = e => { add([...e.target.files]); e.target.value = ''; };
    const drop = $('drop'); ['dragover', 'dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.toggle('over', t === 'dragover'); if (t === 'drop') { if (!$('rights').checked) return OS.toast('First tick the box to confirm you can broadcast this music'); add([...e.dataTransfer.files]); } }));
    function add(files) { files.forEach(f => { const el = document.createElement('div'); el.className = 'rdup'; el.innerHTML = '<b>' + esc(f.name) + '</b><span>Waiting</span><i><em></em></i>'; $('ups').appendChild(el); queue.push({ f, el }); }); run(); }
    async function run() { if (busy) return; busy = true; while (queue.length) { const u = queue.shift(); try { const d = await send(u); u.el.remove(); moving ? (D.tracks.push(d.tracks[d.tracks.length - 1]), D.rate = d.rate, D.channels = d.channels, show(D)) : keepFocus(() => show(d)); } catch (x) { u.el.classList.add('bad'); u.el.querySelector('span').textContent = x.message; } } busy = false; }
    // MP3s that match the station go up as they are; anything else is made into one first
    async function send({ f, el }) {
      if (!/^audio\//.test(f.type) && !/\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|aiff?)$/i.test(f.name)) throw new Error('That isn’t a sound file.'); if (f.size > 150 * 1048576) throw new Error('That file is too large (150 MB max).');
      const has = D && D.rate, want = { rate: has ? D.rate : 44100, channels: has ? D.channels : 2 }, is = await mp3Kind(f);
      if (is && (!has || (is.rate === want.rate && is.channels === want.channels))) try { return await upload(f, f.name, el); } catch (x) { if (x.status !== 415) throw x; }
      return upload(await toMp3(f, want, el), f.name, el);
    }
    const tagSize = b => (b.length > 9 && b[0] === 73 && b[1] === 68 && b[2] === 51 ? 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127)) : 0);
    const bytes = async (f, from, to) => new Uint8Array(await f.slice(from, to).arrayBuffer());
    async function mp3Kind(f) { // -> { rate, channels }, or null if stations can't play it as it is
      if (!/\.mp3$/i.test(f.name) && !/mpeg|mp3/.test(f.type)) return null;
      const at = tagSize(await bytes(f, 0, 10)), b = await bytes(f, at, at + 65536), K = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], R = [44100, 48000, 32000];
      const frame = i => { if (i + 4 > b.length || b[i] !== 255 || (b[i + 1] & 254) !== 250) return null; const k = K[b[i + 2] >> 4], rate = R[(b[i + 2] >> 2) & 3]; return k && rate ? { size: Math.floor(144000 * k / rate) + ((b[i + 2] >> 1) & 1), rate, channels: b[i + 3] >> 6 === 3 ? 1 : 2 } : null; };
      for (let i = 0; i < b.length - 4; i++) { const x = frame(i), y = x && frame(i + x.size); if (y && y.rate === x.rate && frame(i + x.size + y.size)) return y; } return null;
    }
    const LONGEST = 30; // minutes: the whole track has to fit in memory while it's converted
    const lengthOf = f => new Promise(ok => { const a = new Audio(), u = URL.createObjectURL(f), end = v => { clearTimeout(t); URL.revokeObjectURL(u); ok(v); }, t = setTimeout(() => end(0), 5000); a.preload = 'metadata'; a.onloadedmetadata = () => end(isFinite(a.duration) ? a.duration : 0); a.onerror = () => end(0); a.src = u; });
    async function toMp3(f, want, el) {
      const say = el.querySelector('span'), bar = el.querySelector('em'), long = new Error('That’s too long to convert here (' + LONGEST + ' minutes max). Save it as a ' + want.rate / 1000 + ' kHz ' + (want.channels === 1 ? 'mono' : 'stereo') + ' MP3 first, then add it.');
      say.textContent = 'Reading…'; bar.style.width = 0; if (await lengthOf(f) > LONGEST * 60) throw long;
      let a; try { a = await new OfflineAudioContext(2, 1, want.rate).decodeAudioData(await f.arrayBuffer()); } catch (x) { throw new Error('This browser can’t read that file. Save it as an MP3, then add it.'); }
      if (a.duration > LONGEST * 60) throw long;
      const L = a.getChannelData(0), R = a.numberOfChannels > 1 ? a.getChannelData(1) : L, C = a.numberOfChannels > 4 ? a.getChannelData(2) : null, w = new Worker(S.worker), STEP = 1152 * 80;
      try {
        const mp3 = await new Promise((ok, no) => {
          let at = 0; const next = first => {
            const l = L.slice(at, at + STEP), r = R.slice(at, at + STEP); if (C) for (let i = 0; i < l.length; i++) { const c = C[at + i] * 0.7; l[i] += c; r[i] += c; } // (surround sound: keep the voices)
            at += STEP; const p = Math.min(100, Math.round(at / L.length * 100)); say.textContent = 'Making an MP3… ' + p + '%'; bar.style.width = p + '%';
            w.postMessage({ start: first ? want : null, l, r, end: at >= L.length }, [l.buffer, r.buffer]);
          };
          w.onmessage = e => (e.data.mp3 ? ok(e.data.mp3) : e.data.error ? no(new Error(e.data.error)) : next()); w.onerror = () => no(new Error('That file couldn’t be turned into an MP3.')); next(true);
        });
        const tag = /\.mp3$/i.test(f.name) ? tagSize(await bytes(f, 0, 10)) : 0; return tag && tag < 2097152 ? new Blob([f.slice(0, tag), mp3]) : mp3; // (keep its title and artist)
      } finally { w.terminate(); }
    }
    function upload(f, name, el) {
      return new Promise((ok, no) => {
        const x = new XMLHttpRequest(), say = el.querySelector('span'); x.open('POST', api + '/tracks?rights=1&name=' + encodeURIComponent(name.slice(0, 200))); x.setRequestHeader('X-OurStuff', '1'); x.setRequestHeader('Content-Type', 'application/octet-stream');
        x.upload.onprogress = e => { const p = Math.round(e.loaded / e.total * 100); el.querySelector('em').style.width = p + '%'; say.textContent = p < 100 ? p + '%' : 'Getting it ready…'; };
        x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch (e) {} x.status === 200 ? ok(j) : no(Object.assign(new Error(j.error || 'That didn’t work. Try again.'), { status: x.status })); }; x.onerror = () => no(new Error('The connection dropped. Try adding it again.')); x.send(f);
      });
    }
    window.addEventListener('beforeunload', e => { if (busy || (air && air.going)) { e.preventDefault(); e.returnValue = ''; } });

    // ── going live: microphone (and your tracks) → radio-encode.js → the station ──
    const TAP = `class Tap extends AudioWorkletProcessor{constructor(){super();this.fresh();this.out=null;this.port.onmessage=e=>{this.out=e.data}}
      fresh(){this.l=new Float32Array(2048);this.r=new Float32Array(2048);this.n=0;this.top=0}
      process(x){const a=x[0][0],b=x[0][1]||a,len=a?a.length:128;for(let i=0;i<len;i++){const p=a?a[i]:0,q=a?b[i]:0;this.l[this.n]=p;this.r[this.n]=q;const m=Math.max(Math.abs(p),Math.abs(q));if(m>this.top)this.top=m;if(++this.n===2048){this.port.postMessage(this.top);if(this.out)this.out.postMessage([this.l,this.r],[this.l.buffer,this.r.buffer]);this.fresh()}}return true}}
      registerProcessor('tap',Tap)`;
    const lsay = (t, bad) => { const h = $('lvsay'); if (h.textContent !== (t || '')) h.textContent = t || ''; h.className = 'hint' + (bad ? ' bad' : ''); };
    const micTrouble = e => (e.name === 'NotAllowedError' ? 'Your browser is blocking the microphone. Allow it for our-stuff.ca (the icon beside the address), then try again.' : e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? 'No microphone was found. Plug one in and try again.' : e.name === 'NotReadableError' ? 'Another app is using your microphone. Close it and try again.' : 'Your microphone couldn’t be started.');
    async function mic(A, id) {
      const talk = $('lvkind').value === 'talk', st = await navigator.mediaDevices.getUserMedia({ audio: Object.assign({ echoCancellation: talk, noiseSuppression: talk, autoGainControl: talk }, talk ? {} : { channelCount: { ideal: 2 } }, id ? { deviceId: { exact: id } } : {}) });
      if (air !== A) return st.getTracks().forEach(t => t.stop());
      const old = A.mic, src = A.ctx.createMediaStreamSource(st), tr = st.getAudioTracks()[0]; src.connect(A.micGain); A.mic = { st, src }; if (old) { old.src.disconnect(); old.st.getTracks().forEach(t => { t.onended = null; t.stop(); }); }
      A.heard = Date.now(); if (A.lost) { A.lost = false; lsay(''); }
      tr.onended = () => { if (air === A && A.mic.st === st) { A.lost = true; lsay('Your microphone was disconnected. Pick another one above.', true); list(A); } };
      await list(A, tr.getSettings && tr.getSettings().deviceId);
    }
    async function list(A, now) {
      const all = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'audioinput'); if (air !== A) return;
      $('lvmic').innerHTML = (now ? '' : '<option value="">Pick a microphone…</option>') + all.map((d, i) => '<option value="' + esc(d.deviceId) + '"' + (d.deviceId === now ? ' selected' : '') + '>' + esc(d.label || 'Microphone ' + (i + 1)) + '</option>').join('');
    }
    async function setUp() {
      const AC = window.AudioContext || window.webkitAudioContext; if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !AC || !window.AudioWorkletNode) return lsay('This browser can’t broadcast. Try an up-to-date Chrome, Edge, Firefox or Safari.', true);
      quiet(); OSRadio.stop(); $('lvset').disabled = true; lsay('Allow the microphone when your browser asks.');
      const A = air = { ctx: new AC(), on: false, going: false, muted: false, heard: Date.now(), hot: 0 };
      A.named = id => { if (A.session) OS.api('PUT', api + '/live', { session: A.session, track: id || '' }).catch(() => {}); };
      try {
        A.ctx.resume(); const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' })); await A.ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url);
        A.micGain = A.ctx.createGain(); A.tap = new AudioWorkletNode(A.ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: 'explicit' }); A.micGain.connect(A.tap); A.tap.connect(A.ctx.destination); // (the tap itself is silent: you don't hear yourself)
        A.deck = new Audio(); A.deck.onended = test.onended; A.music = A.ctx.createGain(); A.ctx.createMediaElementSource(A.deck).connect(A.music); A.music.connect(A.tap); A.music.connect(A.ctx.destination); vol();
        A.tap.port.onmessage = e => level(A, e.data);
        A.ctx.onstatechange = () => { if (air === A && A.going && A.ctx.state !== 'running') { lsay('Your device paused the microphone. Press Resume to carry on.', true); $('lvmute').textContent = 'Resume'; } };
        await mic(A); if (air !== A) return; $('lvintro').hidden = true; $('lvbox').hidden = false; lsay(''); faces(); $('lvgo').focus();
      } catch (e) { if (air === A) { shut(); lsay(micTrouble(e), true); } }
    }
    let bar = 0;
    function level(A, top) {
      if (air !== A) return; const db = top > 0 ? 20 * Math.log10(top) : -100; bar = Math.max(0, Math.min(100, (db + 54) / 54 * 100), bar - 4); $('lvbar').style.clipPath = 'inset(0 ' + (100 - bar) + '% 0 0)'; // from -54 dB up to the loudest there is
      const t = Date.now(); if (db > -42) A.heard = t; if (db > -0.2) A.hot = t;
      const h = A.muted ? 'Your microphone is muted.' : t - A.hot < 2500 ? 'Too loud: move back a little, or turn your microphone down.' : t - A.heard > 4000 ? 'We can’t hear anything. Check that the right microphone is picked.' : 'Sounding good.'; if ($('lvhint').textContent !== h) $('lvhint').textContent = h;
    }
    function vol() { if (air && air.music) air.music.gain.value = Math.pow($('lvmusic').value / 100, 1.6); }
    function shut() { // put everything away
      const A = air; if (!A) return; const was = A.on; A.on = false; quiet(); air = null; clearInterval(A.clock); if (A.worker) setTimeout(() => A.worker.terminate(), 500); if (A.mic) A.mic.st.getTracks().forEach(t => { t.onended = null; t.stop(); }); A.ctx.onstatechange = null; A.ctx.close().catch(() => {}); if (A.lock) A.lock.release().catch(() => {});
      $('lvintro').hidden = false; $('lvbox').hidden = true; $('lvset').disabled = false; faces(); if (D) show(D); if (was) { clearTimeout(T); T = setTimeout(tick, 1000); }
    }
    function faces() {
      const A = air, g = !!(A && A.going), m = !!(A && A.muted); $('lvon').hidden = !(A && A.on); $('lvgo').hidden = g; $('lvmute').hidden = !g; $('lvname').hidden = g; $('lvvol').hidden = !(A && A.on && D && D.tracks.length);
      $('lvoff').textContent = g ? 'End the show' : 'Cancel'; $('lvoff').disabled = false; $('lvmute').textContent = m ? 'Unmute' : 'Mute'; $('lvmute').setAttribute('aria-pressed', String(m));
    }
    async function wake(A) { try { if (navigator.wakeLock && !document.hidden) A.lock = await navigator.wakeLock.request('screen'); } catch (e) {} }
    function go(take) {
      const A = air; if (!A || A.going) return; A.ctx.resume(); A.going = true; faces(); lsay('Starting your show…');
      if (A.worker) A.worker.terminate(); const w = A.worker = new Worker(S.worker), ch = new MessageChannel();
      w.postMessage({ live: { api, title: $('lvtitle').value.trim(), from: A.ctx.sampleRate, port: ch.port1, take: !!take } }, [ch.port1]); A.tap.port.postMessage(ch.port2, [ch.port2]);
      const over = text => { A.tap.port.postMessage(null); A.session = ''; if (A.on) { shut(); lsay(text || 'Your show is over.' + (D && D.tracks.length ? ' The playlist is back on.' : ''), !!text); } else { A.going = false; faces(); lsay(text, !!text); } };
      w.onerror = () => { if (air === A) over('Something went wrong and the show stopped. Try again.'); };
      w.onmessage = e => {
        const m = e.data; if (air !== A || A.worker !== w) return; if (m.session) { A.session = m.session; if (playing) A.named(playing); }
        if (m.elsewhere) { over(''); return sure('You’re already live somewhere else', 'This station is live from another tab or device. Carry on here instead?', 'Go live here', async () => go(true)); }
        if (m.state === 'off') return over(m.error); if (m.state === 'lost') return lsay('Your connection dropped. Trying again…', true);
        if (m.state !== 'live') return;
        if (!A.on) { A.on = true; A.from = Date.now(); $('lvtime').textContent = '0:00'; A.clock = setInterval(() => { $('lvtime').textContent = clock(Date.now() - A.from); }, 500); quiet(); faces(); wake(A); if (D) { D.listening = m.listening; keepFocus(() => show(D)); } $('lvmute').focus(); }
        else if (D && D.listening !== m.listening) { D.listening = m.listening; $('status').textContent = onNowLine(D); }
        if (!A.lost && A.ctx.state === 'running' && !$('lvoff').disabled) lsay('');
      };
    }
    $('lvset').onclick = setUp; $('lvgo').onclick = () => go(); $('lvmusic').oninput = vol;
    $('lvmute').onclick = async () => {
      const A = air; if (A.ctx.state !== 'running') { await A.ctx.resume().catch(() => {}); if (A.mic.st.getAudioTracks()[0].readyState === 'ended') mic(A).catch(e => lsay(micTrouble(e), true)); lsay(''); return faces(); }
      A.muted = !A.muted; A.micGain.gain.value = A.muted ? 0 : 1; A.heard = Date.now(); faces();
    };
    $('lvoff').onclick = () => {
      const A = air; if (!A.going) { shut(); return lsay(''); }
      $('lvoff').disabled = true; lsay('Ending your show…'); A.worker.postMessage({ stop: true }); setTimeout(() => { if (air === A && A.going) { shut(); lsay('Your show is over.'); } }, 9000);
    };
    ['lvmic', 'lvkind'].forEach(k => { $(k).onchange = () => mic(air, $('lvmic').value).catch(e => lsay(micTrouble(e), true)); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && air && air.on) wake(air); });
    window.addEventListener('pagehide', () => { if (air && air.session) fetch(api + '/live', { method: 'DELETE', keepalive: true, headers: { 'X-OurStuff': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ session: air.session }) }).catch(() => {}); });
    window.addEventListener('pageshow', e => { if (e.persisted && air) { shut(); lsay('Your show is over.'); } });

    // ── details ──
    const f = $('sf'), el = f.elements; f.onsubmit = async e => { e.preventDefault(); const h = $('serr'); try { const v = await OS.api('PUT', api, { name: el.name.value, genre: el.genre.value, about: el.about.value }); S.name = v.name; $('sname').textContent = v.name; h.className = 'hint good'; h.textContent = 'Saved'; } catch (x) { h.className = 'hint bad'; h.textContent = x.message; } };
    $('logo').onclick = () => $('logofile').click(); $('logofile').onchange = async e => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; $('logo').disabled = true; try { const j = await mceUploadPhoto(api + '/logo', file, { 'X-OurStuff': '1' }); S.logo = j.logo; $('logobox').innerHTML = art(S); document.querySelector('.rdhd .rdart').outerHTML = art(S); OS.toast('Picture updated'); } catch (x) { OS.toast(x.message); } $('logo').disabled = false; };
    $('del').onclick = () => sure('Delete “' + S.name + '”?', 'The station, its tracks and its subscribers are deleted. This can’t be undone.', 'Delete station', async () => { await OS.api('DELETE', api); location.href = '/radio'; });
    OS.api('GET', api + '/studio').then(show, x => { $('status').textContent = x.message; }); window.addEventListener('pagehide', quiet);
  }

  window.OSRadioPages = { dial, editor, station, studio };
})();
