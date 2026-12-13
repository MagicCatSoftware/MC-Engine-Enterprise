// our-stuff.ca radio player, on every page: plays a station, shows a small bar, and carries on when you go to
// another page. Phones show it on the lock screen. Pages use OSRadio.play(station), .stop(), .on(fn), .state.
(function () {
  'use strict';
  const KEY = 'os.radio', esc = s => OS.esc(s);
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const save = o => { try { localStorage.setItem(KEY, JSON.stringify(Object.assign(read(), o))); } catch (e) {} };
  const audio = new Audio(); audio.preload = 'none';
  const R = window.OSRadio = { state: 'off', station: null, now: null, audio }, fns = []; // state: off | loading | playing | blocked (needs a tap)
  let want = false, tries = 0, retryT = 0, lastT = 0, lastMove = 0, nowT = 0, hidden = false;
  R.on = fn => { fns.push(fn); fn(R); };
  function tell(state) { if (state) R.state = state; fns.forEach(f => f(R)); draw(); if (navigator.mediaSession) try { navigator.mediaSession.playbackState = R.state === 'playing' || R.state === 'loading' ? 'playing' : 'paused'; } catch (e) {} }

  // only one tab plays at a time
  const bus = window.BroadcastChannel ? new BroadcastChannel('os-radio') : null; let claimed = null;
  if (bus) bus.onmessage = e => { if (e.data === 'mine' && want) halt(); if (e.data === 'anyone?' && want) bus.postMessage('me'); if (e.data === 'me' && claimed) claimed(true); };
  const elsewhere = () => new Promise(r => { if (!bus) return r(false); claimed = v => { claimed = null; r(v); }; bus.postMessage('anyone?'); setTimeout(() => claimed && claimed(false), 250); });

  function connect() {
    clearTimeout(retryT); lastT = 0; lastMove = Date.now();
    audio.src = '/radio/' + encodeURIComponent(R.station.slug) + '/listen.mp3?t=' + Date.now(); // (always from now, never an old copy)
    const p = audio.play(); if (p) p.catch(e => { if (!want) return; if (e.name === 'NotAllowedError') { want = false; drop(); tell('blocked'); } else if (e.name !== 'AbortError') again(); });
  }
  function drop() { audio.pause(); audio.removeAttribute('src'); audio.load(); }
  function halt() { want = false; clearTimeout(retryT); drop(); tell('off'); }
  // the connection dropped: try again, a little less often each time
  function again() {
    if (!want) return; clearTimeout(retryT); tell('loading'); const n = tries++;
    retryT = setTimeout(async () => {
      if (!want) return;
      if (n > 1) { const j = await look(); if (!want) return; if (j && j.gone) { halt(); save({ on: false }); OS.toast(j.error || 'That station isn’t on the air right now.'); return; } }
      connect();
    }, Math.min(15000, 600 * Math.pow(2, n)));
  }
  audio.addEventListener('playing', () => { if (want) { tries = 0; lastMove = Date.now(); tell('playing'); } });
  audio.addEventListener('error', () => { if (want && audio.getAttribute('src')) again(); }); audio.addEventListener('ended', again);
  // headphones out, a call, or the lock screen's pause button: that's a stop (radio can't be paused)
  audio.addEventListener('pause', () => { if (want && !audio.ended && audio.getAttribute('src') && audio.readyState > 1) setTimeout(() => { if (want && audio.paused && audio.getAttribute('src')) { save({ on: false }); halt(); } }, 300); });
  setInterval(() => { if (!want || R.state === 'blocked') return; if (audio.currentTime !== lastT) { lastT = audio.currentTime; lastMove = Date.now(); } else if (Date.now() - lastMove > 12000) { lastMove = Date.now(); again(); } }, 3000);
  window.addEventListener('online', () => { if (want && R.state !== 'playing') { tries = 0; connect(); } });

  R.play = st => {
    R.station = { id: st.id, slug: st.slug, name: st.name, logo: st.logo || '' }; if (R.now && R.now.id !== st.id) R.now = null; want = true; tries = 0; hidden = false;
    if (bus) bus.postMessage('mine'); save({ st: R.station, on: true }); tell('loading'); connect(); look();
  };
  R.stop = () => { save({ on: false }); halt(); };
  R.is = id => !!R.station && R.station.id === id && R.state !== 'off';
  // volume (iPhones only allow their own buttons)
  audio.volume = 0.5; R.canVolume = audio.volume === 0.5; const v0 = read().vol; R.volume = typeof v0 === 'number' ? v0 : 100;
  R.setVolume = v => { R.volume = Math.max(0, Math.min(100, +v || 0)); audio.volume = Math.pow(R.volume / 100, 1.6); save({ vol: R.volume }); }; if (R.canVolume) R.setVolume(R.volume); else audio.volume = 1;

  // what's on: asked again when the track should be over
  async function look() {
    clearTimeout(nowT); const st = R.station; if (!st) return; let j = null, wait = 20000;
    try { const r = await fetch('/api/radio/' + st.id + '/now'); j = await r.json(); if (r.status === 404 || r.status === 403 || (r.ok && !j.track)) j.gone = true; else if (!r.ok) j = null; } catch (e) {}
    if (R.station !== st) return j;
    if (j && !j.gone) { R.now = Object.assign(j, { id: st.id, got: Date.now() }); media(); tell(); wait = Math.max(1500, Math.min(20000, j.endsIn + 1200)); }
    if (want) nowT = setTimeout(look, wait); return j;
  }
  function media() {
    if (!navigator.mediaSession || !window.MediaMetadata || !R.station) return; const t = R.now && R.now.track;
    navigator.mediaSession.metadata = new MediaMetadata({ title: t ? t.title : R.station.name, artist: t && t.artist ? t.artist : R.station.name, album: R.station.name + ' · our-stuff.ca', artwork: R.station.logo ? [{ src: R.station.logo, sizes: '512x512' }] : [{ src: location.origin + '/logo-96.png', sizes: '96x96', type: 'image/png' }] });
  }
  if (navigator.mediaSession) [['play', () => R.station && R.play(R.station)], ['pause', () => R.stop()], ['stop', () => R.stop()]].forEach(a => { try { navigator.mediaSession.setActionHandler(a[0], a[1]); } catch (e) {} });

  // ── the bar ──
  const css = document.createElement('style'); css.textContent = `
.rp{position:fixed;left:16px;bottom:14px;z-index:39;display:flex;align-items:center;gap:10px;max-width:min(380px,calc(100vw - 180px));height:52px;padding:0 8px 0 6px;border-radius:999px;background:#111;color:#fff;box-shadow:0 8px 26px rgba(0,0,0,.28);font-family:Nunito,system-ui,sans-serif}
.rp[hidden]{display:none}.rp button{border:0;background:none;color:inherit;cursor:pointer;flex:none;display:grid;place-items:center;border-radius:50%}
.rp :focus-visible{outline:2px solid #fff;outline-offset:1px}
.rp-go{width:40px;height:40px;background:#d52b1e!important}.rp-go svg{width:18px;height:18px;fill:#fff}.rp-x{width:32px;height:40px;font-size:22px;line-height:1;opacity:.8}.rp-x:hover{opacity:1}
.rp a{color:inherit;text-decoration:none;min-width:0;flex:1;line-height:1.25}.rp b,.rp span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rp b{font-size:14.5px}.rp span{font-size:13px;color:#d0d0d0}
body.rp-on:not(.has-cd){padding-bottom:80px}body.rp-on.has-cd{padding-bottom:80px}
@media (max-width:700px){.rp{left:14px;max-width:none;right:84px;height:56px}}
@media (max-width:700px){body:not(.has-cd) .rp{right:14px}}
/* chats fill the window: make room under them instead of covering what you're typing */
body.rp-on .chat,body.rp-on .room{height:calc(100vh - 78px - 30px - 72px);height:calc(100dvh - 78px - 30px - 72px)}
@media (max-width:480px){body.rp-on .chat,body.rp-on .room{height:calc(100vh - 66px - 30px - 72px);height:calc(100dvh - 66px - 30px - 72px)}}`;
  document.head.appendChild(css);
  const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>', STOP = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5.5" y="5.5" width="13" height="13" rx="2"/></svg>';
  R.icons = { PLAY, STOP };
  const bar = document.createElement('section'); bar.className = 'rp'; bar.hidden = true; bar.setAttribute('aria-label', 'Radio');
  bar.innerHTML = '<button type="button" class="rp-go"></button><a><b></b><span></span></a><button type="button" class="rp-x" aria-label="Close the radio">×</button>'; document.body.appendChild(bar);
  const go = bar.querySelector('.rp-go'), a = bar.querySelector('a');
  go.onclick = () => (R.state === 'playing' || R.state === 'loading' ? R.stop() : R.play(R.station)); bar.querySelector('.rp-x').onclick = () => { hidden = true; R.stop(); };
  let shown = '';
  function draw() {
    const s = R.station, page = s && location.pathname.toLowerCase() === '/radio/' + s.slug, show = !!s && !hidden && !page; // (its own page has the big button)
    bar.hidden = !show; document.body.classList.toggle('rp-on', show); if (!show) return;
    const on = R.state === 'playing' || R.state === 'loading', t = R.now && R.now.track, sub = R.state === 'blocked' ? 'Tap play to keep listening' : R.state === 'loading' ? 'Tuning in…' : R.state === 'off' ? 'Stopped' : t ? (R.now.live ? 'LIVE · ' : '') + t.title + (t.artist ? ' · ' + t.artist : '') : 'On the air';
    const key = [s.id, s.name, on, sub].join('|'); if (key === shown) return; shown = key;
    go.innerHTML = on ? STOP : PLAY; go.setAttribute('aria-label', (on ? 'Stop ' : 'Play ') + s.name); a.href = '/radio/' + s.slug; a.querySelector('b').textContent = s.name; a.querySelector('span').textContent = sub;
  }

  // ── a station you subscribe to just went live ──
  OS.on('radio', d => {
    if (R.is(d.id)) return look(); if (location.pathname.toLowerCase() === d.url) return;
    OS.notice(d.name + ' is live', d.title, 'Listen', () => R.play(d));
  });

  // ── carrying on from the last page ──
  async function resume() { const o = read(); if (!o.on || !o.st || want) return; if (await elsewhere()) return; if (!want) R.play(o.st); }
  window.addEventListener('pagehide', () => { if (want) { want = false; clearTimeout(retryT); drop(); R.state = 'off'; } }); // (still "on", so the next page picks it up)
  window.addEventListener('pageshow', e => { if (e.persisted) resume(); });
  resume();
})();
