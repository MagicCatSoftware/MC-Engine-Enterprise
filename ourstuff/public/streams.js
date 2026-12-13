// our-stuff.ca live video: the library, setting up a stream, watching (with chat and comments), and the studio.
// The broadcaster's video is made in stream-encode.js. Chat arrives as 'room' events on the page's live connection;
// people who aren't signed in get it by asking every few seconds.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), esc = s => OS.esc(s), num = n => Number(n || 0).toLocaleString('en-CA'), plural = (n, one, many) => num(n) + ' ' + (n === 1 ? one : many);
  const clock = ms => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = x => String(x).padStart(2, '0'); return (h ? h + ':' + p(m) : m) + ':' + p(s % 60); };
  const ago = d => { const a = OS.ago(d); return a === 'now' ? 'just now' : /^\d+[mhd]$/.test(a) ? a + ' ago' : a; };
  const LIVE = '<span class="stlive">LIVE</span>', sleep = ms => new Promise(r => setTimeout(r, ms));
  async function share(url, title) { if (navigator.share && matchMedia('(pointer:coarse)').matches) try { await navigator.share({ title, url }); return; } catch (e) { if (e.name === 'AbortError') return; } try { await navigator.clipboard.writeText(url); OS.toast('Link copied'); } catch (x) { prompt('Copy this link:', url); } }
  function sure(title, text, yes, go) { const d = OS.modal('<h2>' + esc(title) + '</h2><p>' + esc(text) + '</p><p class="hint bad"></p><div class="rpacts"><button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn primary" data-yes>' + esc(yes) + '</button></div>'), b = d.el.querySelector('[data-yes]'); b.onclick = async () => { b.disabled = true; try { await go(); d.close(); } catch (x) { d.el.querySelector('.hint').textContent = x.message; b.disabled = false; } }; b.focus(); }

  // ── The library ──
  function library() {
    const more = $('rmore'), chips = $('cats'), input = document.querySelector('#rs input'); let q = '', cat = '', mine = false, n = 24, seq = 0;
    const card = s => '<a class="card stcard" href="' + esc(s.mine && s.status === 'ready' ? s.url + '/studio' : s.url) + '"><div class="stpic">' + (s.thumb ? '<img src="' + esc(s.thumb) + '" alt="" loading="lazy">' : '<span aria-hidden="true">' + esc((s.title.trim()[0] || '?').toUpperCase()) + '</span>') +
      (s.status === 'live' ? LIVE : s.recorded ? '<time>' + clock(s.ms) + '</time>' : '') + '</div><div class="stinfo"><div class="pname">' + esc(s.title) + '</div><div class="puser">' + (s.mine ? 'You' : esc(s.owner ? s.owner.name : '?')) + ' · ' + esc(s.category) + '</div><div class="pmeta">' +
      (s.hidden ? '<b style="color:var(--danger)">Hidden</b>' : s.status === 'live' ? '<span style="color:#12713a">' + num(s.watching) + ' watching</span>' : s.status === 'ready' ? '<span>Not started yet</span>' : '<span>' + plural(s.views, 'view', 'views') + '</span><span>' + ago(s.startedAt) + '</span>' + (s.recorded ? '' : '<span>No recording</span>')) + (s.comments ? '<span>' + plural(s.comments, 'comment', 'comments') + '</span>' : '') + '</div></div></a>';
    async function load(quiet) {
      const my = ++seq;
      try {
        const j = await OS.api('GET', '/api/streams?n=' + n + '&q=' + encodeURIComponent(q) + (mine ? '&mine=1' : '&category=' + encodeURIComponent(cat))); if (my !== seq) return; more.hidden = !j.more;
        put($('now'), j.live.map(card).join('')); $('nowbox').hidden = !j.live.length; $('pasth').textContent = mine ? 'Your streams' : 'Watch again';
        put($('past'), j.past.map(card).join('') || '<div class="card empty" style="grid-column:1/-1">' + (q ? 'No streams match “' + esc(q) + '”.' : mine ? 'Streams you set up will show here.' : j.live.length ? 'No recordings yet.' : cat ? 'No ' + esc(cat) + ' streams yet.' : 'Nobody is live right now, and there are no recordings yet.') + (j.live.length ? '' : ' <a href="/streams/new">Go live</a>') + '</div>');
      } catch (e) { if (my === seq && !quiet) put($('past'), '<div class="card empty" style="grid-column:1/-1">' + esc(e.message) + '</div>'); }
    }
    const put = (box, html) => { if (box._html === html) return; const f = document.activeElement, a = f && box.contains(f) && f.closest('a'), to = a && a.getAttribute('href'); box.innerHTML = box._html = html; if (to) { const b = [...box.querySelectorAll('a')].find(x => x.getAttribute('href') === to); if (b) b.focus(); } };
    document.querySelector('#rs').addEventListener('submit', e => e.preventDefault()); let t; input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { q = input.value.trim(); n = 24; load(); }, 250); });
    chips.addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; mine = !!b.dataset.mine; cat = b.dataset.cat || ''; n = 24; chips.querySelectorAll('.chip').forEach(c => { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', String(c === b)); }); load(); });
    more.onclick = () => { n += 24; load(); }; load(); setInterval(() => { if (!document.hidden) load(true); }, 20000); window.addEventListener('pageshow', e => { if (e.persisted) load(true); });
  }

  function editor() {
    const f = $('sf'), el = f.elements; el.title.focus();
    f.addEventListener('submit', async e => { e.preventDefault(); $('serr').textContent = ''; $('sgo').disabled = true; try { location.href = (await OS.api('POST', '/api/streams', { title: el.title.value, category: el.category.value, about: el.about.value, keep: el.keep.checked, chatOn: el.chatOn.checked, commentsOn: el.commentsOn.checked })).url; } catch (x) { $('serr').textContent = x.message; $('sgo').disabled = false; } });
    window.addEventListener('pageshow', () => { $('sgo').disabled = false; });
  }

  // ── The player ── (iPhones and Safari play the stream by themselves; other browsers need the pieces handed to them)
  const ours = () => !!window.MediaSource && !window.ManagedMediaSource && !(window.WebKitMediaKeys);
  function player(video, S, live, onState) {
    let dead = false, stop = () => {}; const api = '/api/streams/' + S.id, tries = { n: 0 };
    const begin = () => { const p = video.play(); if (p) p.catch(e => { if (dead || e.name !== 'NotAllowedError') return; video.muted = true; video.play().then(() => onState('muted'), () => onState('tap')); }); };
    function own() { // Safari
      video.src = S.url + '/video.m3u8' + (live ? '?t=' + Date.now() : ''); let t; const err = () => { if (dead || !video.error) return; clearTimeout(t); t = setTimeout(() => { if (!dead) { video.src = S.url + '/video.m3u8?t=' + Date.now(); if (live) begin(); } }, Math.min(10000, 1500 * ++tries.n)); };
      const ok = () => { tries.n = 0; }; video.addEventListener('error', err); video.addEventListener('playing', ok); if (live) begin(); stop = () => { clearTimeout(t); video.removeEventListener('error', err); video.removeEventListener('playing', ok); };
    }
    function handed() {
      const ms = new MediaSource(), url = URL.createObjectURL(ms); let sb = null, list = [], codecs = [], kind = -1, codec = '', busy = false, polled = 0, at = -1, placed = false, T, off = false, waiting = 0; video.src = url;
      const done = () => new Promise((ok, no) => { const a = () => { sb.removeEventListener('updateend', a); sb.removeEventListener('error', b); ok(); }, b = () => { sb.removeEventListener('updateend', a); sb.removeEventListener('error', b); no(new Error('append')); }; sb.addEventListener('updateend', a); sb.addEventListener('error', b); });
      const get = async u => { const r = await fetch(u); if (!r.ok) throw Object.assign(new Error('piece'), { s: r.status }); return r.arrayBuffer(); };
      const add = async b => { for (let n = 0; ; n++) try { sb.appendBuffer(b); return await done(); } catch (e) { if (e.name !== 'QuotaExceededError' || n) throw e; const to = video.currentTime - 4; if (to > 0) { sb.remove(0, to); await done(); } sb.remove(video.currentTime + 12, Infinity); await done(); } };
      const ahead = () => { const b = video.buffered, t = video.currentTime; for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.25 && b.end(i) > t) return b.end(i); return t; };
      const edge = () => { const p = list[list.length - 1]; return p ? (p[1] + p[2]) / 1000 : 0; };
      async function poll() { if (Date.now() - polled < (live ? 1100 : 1e12)) return; polled = Date.now(); const last = list.length ? list[list.length - 1][0] : -1, r = await fetch(api + '/video' + (last >= 0 ? '?after=' + last : '')); if (!r.ok) { if (!list.length) polled = live ? Date.now() : 0; return; } const j = await r.json(); codecs = j.codecs; list = list.concat(j.pieces.filter(p => p[0] > last)); if (live) while (list.length > 60) list.shift(); if (live) onState(j.away ? 'away' : 'back'); }
      async function turn() {
        if (dead || off || busy) return; busy = true;
        try {
          await poll(); if (off || !list.length || ms.readyState === 'closed' || (live && ms.readyState !== 'open')) return; // (a finished recording opens again when a piece is added)
          if (!placed) { placed = true; if (live) at = Math.max(0, list.length - 3); else { ms.duration = edge(); at = 0; } if (live) video._from = list[at][1] / 1000; at = list[at][0]; }
          let p; if (live) p = list.find(x => x[0] >= at); else { const t = ahead(); if (t - video.currentTime > 24) return; let i = list.findIndex(x => (x[1] + x[2]) / 1000 > t + 0.08); if (i >= 0 && list[i][0] === at - 1 && ahead() > video.currentTime) i = i + 1 < list.length ? i + 1 : -1; if (i < 0) { if (ms.readyState === 'open' && !sb.updating && video.currentTime > edge() - 30) ms.endOfStream(); return; } p = list[i]; }
          if (!p) return; const data = await get(S.url + '/v/' + p[0] + '.m4s').catch(e => { if (live && e.s === 404) { at = p[0] + 1; return null; } throw e; }); if (!data || off) return;
          if (p[3] !== kind) { const i = await get(S.url + '/v/i' + p[3] + '.mp4'), type = 'video/mp4; codecs="' + codecs[p[3]] + '"'; if (off) return; if (!sb) { sb = ms.addSourceBuffer(type); } else if (type !== codec && sb.changeType) sb.changeType(type); codec = type; await add(i); kind = p[3]; }
          await add(data); at = p[0] + 1; tries.n = 0;
          if (live && video._from != null && video.buffered.length) { video.currentTime = Math.max(video._from, video.buffered.start(0)); video._from = null; begin(); }
          const b = video.buffered; if (b.length && b.start(0) < video.currentTime - 60 && !sb.updating) { sb.remove(0, video.currentTime - 30); await done(); }
        } catch (e) { if (!off && !dead) again(); } finally { busy = false; }
      }
      function again() { if (off) return; off = true; clearInterval(T); const was = video.currentTime; URL.revokeObjectURL(url); setTimeout(() => { if (dead) return; handed(); if (!live) { video.addEventListener('loadedmetadata', () => { video.currentTime = was; video.play().catch(() => {}); }, { once: true }); } }, Math.min(10000, 1000 * ++tries.n)); }
      // keep close to live, and step over small gaps
      function mind() {
        if (off) return; turn(); const t = video.currentTime, b = video.buffered; if (video.error) return again(); if (video.paused || !b.length || video._from != null) return;
        if (live && edge() - t > 14 && b.end(b.length - 1) > t + 5) { video.currentTime = b.end(b.length - 1) - 4; return; }
        if (video.readyState < 3) { if (++waiting > 2) for (let i = 0; i < b.length; i++) if (b.start(i) > t && b.start(i) - t < (live ? 60 : 2)) { video.currentTime = b.start(i) + 0.05; break; } } else waiting = 0;
      }
      const seek = () => { at = live ? at : -1; turn(); }; video.addEventListener('seeking', seek);
      ms.addEventListener('sourceopen', () => { turn(); T = setInterval(mind, 300); }, { once: true });
      stop = () => { off = true; clearInterval(T); video.removeEventListener('seeking', seek); URL.revokeObjectURL(url); };
    }
    ours() ? handed() : own();
    return { stop() { dead = true; stop(); video.pause(); video.removeAttribute('src'); video.load(); } };
  }

  // ── Chat and comments ── (kind: 'chat', newest at the bottom, or 'comments', newest at the top)
  function notes(S, kind) {
    const chat = kind === 'chat', api = '/api/streams/' + S.id, box = $(chat ? 'chat' : 'comments'), form = $(chat ? 'chatf' : 'comf'), fresh = $('chatnew'); let all = [], more = false, before = null, ready = false, missed = 0, sending = false; const gone = new Set(); const N = { seek: null };
    const atEnd = () => box.scrollHeight - box.scrollTop - box.clientHeight < 60, toEnd = () => { box.scrollTop = box.scrollHeight; missed = 0; fresh.hidden = true; };
    const row = m => '<div class="stn" data-id="' + m.id + '">' + (chat ? '' : OS.av(m.by, 'sm')) + '<div class="stnb"><a class="stnw" href="/' + esc(m.by.username) + '" target="_blank">' + esc(m.by.name) + '</a>' + (S.owner && m.by.id === S.owner.id ? '<span class="sttag">host</span>' : '') + (chat ? (S.status === 'ended' && m.ms != null ? '<button type="button" class="stat" data-at="' + m.ms + '" aria-label="Jump to ' + clock(m.ms) + '">' + clock(m.ms) + '</button>' : '') : '<time>' + ago(m.at) + '</time>') + (chat ? ' ' : '') + '<span class="stnt">' + MCPosts.textHTML(m.body) + '</span></div>' +
      (OS.me ? '<button type="button" class="stdo" aria-label="Options for what ' + esc(m.by.name) + ' wrote" aria-expanded="false">⋯</button>' : '') + '</div>';
    const empty = () => (chat ? (S.status === 'ended' ? 'Nobody used the chat.' : S.chatOn ? 'No messages yet. Say hello!' : 'Chat is turned off for this stream.') : S.commentsOn ? 'No comments yet. Be the first.' : 'Comments are turned off for this stream.');
    const draw = () => { const b = more ? '<button type="button" class="btn sm stmore">' + (chat ? 'Load earlier' : 'Show more') + '</button>' : ''; box.innerHTML = (chat ? b : '') + (all.length ? all.map(row).join('') : '<p class="stempty">' + empty() + '</p>') + (chat ? '' : b); };
    const total = n => { if (!chat && n != null) { S.comments = Math.max(0, n); $('comn').textContent = S.comments ? '(' + num(S.comments) + ')' : ''; } };
    N.add = m => {
      if (gone.has(m.id) || all.some(x => x.id === m.id)) return false;
      if (!chat) { all.unshift(m); draw(); return true; }
      const end = atEnd(), mine = OS.me && m.by.id === OS.me.id, last = all[all.length - 1]; all.push(m); if (last && m.id < last.id) { all.sort((a, b) => (a.id < b.id ? -1 : 1)); draw(); } else if (!last) draw(); else box.insertAdjacentHTML('beforeend', row(m));
      if (all.length > 400 && end && S.status !== 'ended') { all = all.slice(-200); more = true; before = all[0].id; draw(); }
      if (end || mine) toEnd(); else { fresh.textContent = plural(++missed, 'new message', 'new messages') + ' ↓'; fresh.hidden = false; } return true;
    };
    N.take = id => { gone.add(id); const i = all.findIndex(m => m.id === id); if (i < 0) return false; const at = box.scrollTop; all.splice(i, 1); draw(); box.scrollTop = at; return true; };
    N.last = () => (all.length ? all[all.length - 1].id : ''); N.redraw = () => { if (ready) draw(); }; N.total = total;
    N.load = async () => { // the newest, filling in what was missed
      try { const j = await OS.api('GET', api + '/' + kind), got = j.messages || j.comments, end = !ready || (chat && atEnd()), ids = new Set(got.map(m => m.id)), joined = all.some(m => ids.has(m.id)); all = joined ? all.filter(m => !ids.has(m.id)).concat(got) : got; all = all.filter(m => !gone.has(m.id)).sort((a, b) => (a.id < b.id ? -1 : 1)); if (!chat) all.reverse(); if (!joined) { more = j.more; before = j.before; } total(j.total); ready = true; draw(); if (chat && end) toEnd(); }
      catch (e) { if (!ready) box.innerHTML = '<p class="stempty">' + esc(e.message) + '</p>'; }
    };
    box.addEventListener('click', async e => {
      const m = e.target.closest('.stmore'), j = e.target.closest('[data-at]'), it = e.target.closest('.stn'), n = it && all.find(x => x.id === it.dataset.id);
      if (m) { m.disabled = true; try { const r = await OS.api('GET', api + '/' + kind + '?before=' + before), h = box.scrollHeight; more = r.more; before = r.before || before; all = chat ? r.messages.concat(all) : all.concat(r.comments.filter(c => !all.some(x => x.id === c.id))); draw(); if (chat) box.scrollTop = box.scrollHeight - h; } catch (x) { OS.toast(x.message); m.disabled = false; } return; }
      if (j) { if (N.seek) N.seek(+j.dataset.at); return; } if (!n) return;
      const dots = e.target.closest('.stdo'), act = e.target.closest('[data-do]');
      if (dots) {
        const open = dots.getAttribute('aria-expanded') === 'true', mine = n.by.id === OS.me.id, end = chat && atEnd(); box.querySelectorAll('.stacts').forEach(a => a.remove()); box.querySelectorAll('.stdo').forEach(d => d.setAttribute('aria-expanded', 'false')); if (open) return;
        it.insertAdjacentHTML('beforeend', '<div class="stacts">' + (mine ? '' : '<button type="button" data-do="report">⚑ Report</button>') + (mine || S.mine || S.staff ? '<button type="button" class="bad" data-do="delete">Delete</button>' : '') + (S.mine && !mine ? '<button type="button" class="bad" data-do="block">Silence ' + esc(n.by.name) + '</button>' : '') + '</div>'); dots.setAttribute('aria-expanded', 'true'); if (end) toEnd(); return;
      }
      if (!act) return; const a = act.dataset.do;
      if (a === 'report') OS.report({ type: 'streamnote', streamNoteId: n.id, what: chat ? 'this message' : 'this comment' });
      if (a === 'delete') { act.disabled = true; try { await OS.api('DELETE', api + '/notes/' + n.id); if (N.take(n.id)) total(S.comments - 1); } catch (x) { OS.toast(x.message); act.disabled = false; } }
      if (a === 'block') sure('Silence ' + n.by.name + '?', 'They can still watch this stream, but can’t chat or comment on it. What they already said stays until you delete it.', 'Silence', async () => { await OS.api('POST', api + '/block', { userId: n.by.id }); OS.toast(n.by.name + ' was silenced'); });
    });
    if (chat) { fresh.onclick = toEnd; box.addEventListener('scroll', () => { if (!fresh.hidden && atEnd()) toEnd(); }); }
    if (form) {
      const tx = form.querySelector('textarea,input'), b = form.querySelector('button');
      if (!chat) tx.addEventListener('input', () => { tx.style.height = 'auto'; tx.style.height = Math.min(220, tx.scrollHeight + 2) + 'px'; });
      form.addEventListener('submit', async e => { e.preventDefault(); const body = tx.value.trim(); if (!body || sending) return; sending = true; b.disabled = true; try { const m = await OS.api('POST', api + '/' + kind, { body }); if (tx.value.trim() === body) { tx.value = ''; tx.style.height = ''; } if (N.add(m)) total(S.comments + 1); } catch (x) { OS.toast(x.message === 'Failed to fetch' ? 'Not sent. Check your connection and try again.' : x.message); } sending = false; b.disabled = false; if (chat) tx.focus({ preventScroll: true }); });
    }
    return N;
  }
  // both, kept up to date. changed(what): the stream itself did something
  function talk(S, changed) {
    const chat = notes(S, 'chat'), com = notes(S, 'comments'); chat.load(); com.load();
    OS.on('room', d => { if (d.room !== S.id) return; if (d.type === 'message') chat.add(d.message); if (d.type === 'comment' && com.add(d.message)) com.total(S.comments + 1); if (d.type === 'gone') { chat.take(d.id); if (com.take(d.id)) com.total(S.comments - 1); } if (d.type === 'status') changed(d.status); if (d.type === 'out') changed('out', d.why); if (d.type === 'changed') changed('changed', d); });
    let first = true; OS.on('live', on => { if (on) { if (!first) { chat.load(); com.load(); } first = false; } });
    return { chat, com };
  }

  // ── Watching ──
  function watch(S) {
    const video = $('video'), msg = $('stmsg'), api = '/api/streams/' + S.id, inn = !!(OS.me && OS.me.hasUsername), vid = Math.random().toString(36).slice(2) + Date.now().toString(36); let P = null, showing = '', T, full = '', since = S.startedAt ? +new Date(S.startedAt) : 0, again = false;
    const say = html => { if (msg._h === html) return; msg._h = html; msg.hidden = !html; msg.innerHTML = html || ''; };
    const state = s => { if (s === 'muted') $('unmute').hidden = false; if (s === 'tap') say('<button type="button" class="btn primary" id="tap">▶ Play</button>'); if (s === 'away') { if (video.readyState < 3 || video.paused) say('<p><b>Back in a moment</b></p><p>The broadcaster’s connection dropped.</p>'); } if (s === 'back' && /Back in/.test(msg._h || '')) say(''); };
    function counts() { $('stcount').innerHTML = S.status === 'live' ? LIVE + ' <b>' + num(S.watching) + '</b> watching' : S.status === 'ready' ? (S.watching ? plural(S.watching, 'person', 'people') + ' waiting' : 'Not started yet') : plural(S.views, 'view', 'views') + (S.startedAt ? ' · ' + new Date(S.startedAt).toLocaleDateString('en-CA', { dateStyle: 'long' }) : ''); }
    function arrange() { // show what fits how the stream is going
      counts(); const want = S.status === 'live' ? 'live' : S.status === 'ended' && S.recorded ? 'recording' : S.status; document.querySelector('.stwatch').dataset.status = S.status; $('chatt').textContent = S.status === 'ended' ? 'Chat replay' : 'Live chat'; if ($('chatf')) $('chatf').hidden = S.status === 'ended' || !S.chatOn; if ($('comf')) $('comf').hidden = !S.commentsOn;
      if (want === showing) return; const was = showing; showing = want; if (P) { P.stop(); P = null; } $('unmute').hidden = true; video.hidden = true; full = '';
      if (want === 'live') { say(''); video.hidden = false; video.controls = true; go(true); }
      else if (want === 'recording') { if (was === 'live' && !again) { showing = 'over'; say('<p><b>That’s the end of the stream</b></p><p>Thanks for watching.</p><button type="button" class="btn primary" id="replay">Watch the recording</button>'); } else { say(''); video.hidden = false; go(false); if (again) video.play().catch(() => {}); } }
      else say(want === 'ready' ? '<p><b>' + (S.mine ? 'Your stream hasn’t started' : 'Starting soon') + '</b></p><p>' + (S.mine ? '<a class="btn primary" href="' + esc(S.url) + '/studio">Open your studio</a>' : 'The video starts here by itself. Say hello in the chat while you wait.') + '</p>' : '<p><b>This stream is over</b></p><p>It wasn’t recorded.' + (S.commentsOn ? ' You can still leave a comment.' : '') + '</p>');
    }
    function go(live) { if (S.thumb && !live) video.poster = S.thumb; P = player(video, S, live, state); if (live) pulse(); }
    msg.addEventListener('click', e => { if (e.target.id === 'replay') { again = true; showing = ''; arrange(); } if (e.target.id === 'tap') { say(''); video.play(); } if (e.target.id === 'retry') { full = ''; showing = ''; arrange(); } });
    $('unmute').onclick = () => { video.muted = false; video.volume = video.volume || 1; $('unmute').hidden = true; video.play(); }; video.addEventListener('volumechange', () => { if (!video.muted) $('unmute').hidden = true; });
    video.addEventListener('playing', () => { if (!/Back in/.test(msg._h || '')) say(''); else say(''); if (window.OSRadio && OSRadio.state !== 'off' && !video.muted) OSRadio.stop(); });
    const changed = (w, x) => { if (w === 'deleted' || w === 'out') { if (P) { P.stop(); P = null; } showing = 'gone'; video.hidden = true; return say('<p><b>This stream isn’t available any more</b></p><p>' + esc(x || 'It was deleted.') + '</p><a class="btn" href="/streams">See other streams</a>'); } if (w === 'changed') { $('sttitle').textContent = S.title = x.title; $('stabout').textContent = S.about = x.about; S.chatOn = x.chatOn; S.commentsOn = x.commentsOn; t.chat.redraw(); t.com.redraw(); return arrange(); } pulse(); };
    const t = talk(S, changed); t.chat.seek = ms => { if (P && S.status === 'ended') { video.currentTime = Math.max(0, ms / 1000 - 3); video.play().catch(() => {}); video.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } };
    let asking = false;
    async function pulse() { // how it's going, and that we're here
      clearTimeout(T); if (showing === 'gone' || asking) return; asking = true; const on = !!P && !video.paused && !full || S.status === 'ready';
      try {
        const r = await fetch(api + '/pulse', { method: 'POST', headers: { 'X-OurStuff': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ v: vid, on, after: inn ? undefined : t.chat.last() }) }), j = await r.json().catch(() => ({})); asking = false;
        if (j.code === 'GONE' || j.code === 'OUT') return changed('out', j.error);
        if (r.ok) { const st = S.status; S.status = j.status; S.recorded = j.recorded; S.watching = j.watching; if (j.chat) j.chat.forEach(m => t.chat.add(m)); if (j.comments !== S.comments) { if (inn) t.com.total(j.comments); else t.com.load(); } if (st !== S.status) t.chat.redraw(); if (j.full && P) { full = j.full; P.stop(); P = null; say('<p><b>' + esc(j.full) + '</b></p><button type="button" class="btn" id="retry">Try again</button>'); counts(); } else arrange(); }
      } catch (e) {} asking = false; if (showing === 'gone') return; T = setTimeout(pulse, document.hidden && !on ? 20000 : inn ? (S.status === 'ready' ? 6000 : 9000) : 4000);
    }
    arrange(); pulse(); video.addEventListener('play', () => setTimeout(pulse, 300));
    $('share').onclick = () => share(location.origin + S.url, S.title);
    const fb = $('follow'); if (fb) fb.onclick = async () => { const on = fb.getAttribute('aria-pressed') !== 'true'; fb.disabled = true; try { await OS.api('POST', '/api/follows', { id: S.owner.id, on }); fb.setAttribute('aria-pressed', String(on)); fb.textContent = on ? 'Following ✓' : '+ Follow'; if (on) OS.toast('We’ll tell you when ' + S.owner.name + ' goes live, if you’re on our-stuff.ca'); } catch (x) { OS.toast(x.message); } fb.disabled = false; };
    if ($('report')) $('report').onclick = () => (OS.me ? OS.report({ type: 'stream', streamId: S.id, what: 'this stream' }) : (location.href = '/login?return=' + encodeURIComponent(location.pathname)));
    if ($('edit')) $('edit').onclick = () => details(S, v => changed('changed', v)); if ($('del')) $('del').onclick = () => wipe(S);
    if ($('hide')) $('hide').onclick = async () => {
      if (S.hidden) { try { await OS.api('POST', api + '/hide', { hidden: false }); location.reload(); } catch (x) { OS.toast(x.message); } return; }
      const d = OS.modal('<h2>Hide this stream?</h2><p>It stops for everyone and leaves the Streams page.</p><form><textarea name="reason" rows="2" maxlength="300" required placeholder="Reason (the person who runs it sees this)"></textarea><div class="rpacts"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Hide</button></div></form>');
      d.el.querySelector('form').onsubmit = async e => { e.preventDefault(); try { await OS.api('POST', api + '/hide', { reason: e.target.reason.value }); location.reload(); } catch (x) { OS.toast(x.message); } };
    };
  }
  const wipe = S => sure('Delete “' + S.title + '”?', 'The stream, its recording, chat and comments are deleted for everyone. This can’t be undone.', 'Delete', async () => { await OS.api('DELETE', '/api/streams/' + S.id); location.href = '/streams'; });
  function details(S, done) {
    const d = OS.modal($('dform').innerHTML), f = d.el.querySelector('form'), el = f.elements, list = d.el.querySelector('#blocked'); el.title.value = S.title; el.about.value = S.about; el.category.value = S.category; el.chatOn.checked = S.chatOn; el.commentsOn.checked = S.commentsOn; el.title.focus();
    f.onsubmit = async e => { e.preventDefault(); try { const v = await OS.api('PUT', '/api/streams/' + S.id, { title: el.title.value, about: el.about.value, category: el.category.value, chatOn: el.chatOn.checked, commentsOn: el.commentsOn.checked }); Object.assign(S, v); done(v); d.close(); OS.toast('Saved'); } catch (x) { d.el.querySelector('#derr').textContent = x.message; } };
    OS.api('GET', '/api/streams/' + S.id + '/blocked').then(j => { list.innerHTML = j.people.length ? j.people.map(u => '<div class="stblk"><span>' + esc(u.name) + ' <span class="puser">@' + esc(u.username) + '</span></span><button type="button" class="btn sm" data-let="' + esc(u.id) + '">Let them talk</button></div>').join('') : 'Nobody.'; }, () => {});
    list.onclick = async e => { const b = e.target.closest('[data-let]'); if (!b) return; b.disabled = true; try { await OS.api('POST', '/api/streams/' + S.id + '/block', { userId: b.dataset.let, on: false }); b.closest('.stblk').remove(); if (!list.children.length) list.textContent = 'Nobody.'; } catch (x) { OS.toast(x.message); b.disabled = false; } };
  }

  // ── The studio ──
  const TAP = `class Tap extends AudioWorkletProcessor{constructor(){super();this.fresh();this.out=null;this.port.onmessage=e=>{this.out=e.data}}
    fresh(){this.l=new Float32Array(2048);this.r=new Float32Array(2048);this.n=0;this.top=0}
    process(x){const a=x[0][0],b=x[0][1]||a,len=a?a.length:128;for(let i=0;i<len;i++){const p=a?a[i]:0,q=a?b[i]:0;this.l[this.n]=p;this.r[this.n]=q;const m=Math.max(Math.abs(p),Math.abs(q));if(m>this.top)this.top=m;if(++this.n===2048){this.port.postMessage(this.top);if(this.out)this.out.postMessage([this.l,this.r],[this.l.buffer,this.r.buffer]);this.fresh()}}return true}}
    registerProcessor('tap',Tap)`;
  function studio(S) {
    const api = '/api/streams/' + S.id; let A = null; const t = talk(S, (w, x) => { if (w === 'deleted') location.href = '/streams'; if (w === 'changed') { $('sttitle').textContent = x.title; S.chatOn = x.chatOn; S.commentsOn = x.commentsOn; t.chat.redraw(); t.com.redraw(); $('chatf').hidden = !S.chatOn; $('comf').hidden = !S.commentsOn; } if (w === 'out') location.reload(); });
    $('chatf').hidden = !S.chatOn; $('comf').hidden = !S.commentsOn;
    const say = (x, bad) => { const h = $('stsay'); if (h.textContent !== (x || '')) h.textContent = x || ''; h.className = 'hint' + (bad ? ' bad' : ''); };
    const trouble = (e, what) => (e.name === 'NotAllowedError' ? 'Your browser is blocking the ' + what + '. Allow it for our-stuff.ca (the icon beside the address), then try again.' : e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? 'No ' + what + ' was found.' : e.name === 'NotReadableError' ? 'Another app is using your ' + what + '. Close it and try again.' : 'Your ' + what + ' couldn’t be started.');
    const halt = st => st && st.getTracks().forEach(k => { k.onended = null; k.stop(); });
    // pictures go to the worker as they arrive. (Browsers that can't do that directly go through a video element, which only works while this tab is showing)
    function feed(src, track) {
      const B = A; if (B.pipes[src]) B.pipes[src](); B.pipes[src] = null;
      if (window.MediaStreamTrackProcessor) { const r = new MediaStreamTrackProcessor({ track, maxBufferSize: 2 }).readable; B.worker.postMessage({ src, read: r }, [r]); return; }
      const v = document.createElement('video'); let on = true, T; v.muted = true; v.playsInline = true; v.srcObject = new MediaStream([track]); v.play().catch(() => {}); v.className = 'sthid'; document.body.appendChild(v);
      const send = () => { if (!on) return; if (v.readyState > 1 && v.videoWidth) try { const f = new VideoFrame(v, { timestamp: Math.round(performance.now() * 1000) }); B.worker.postMessage({ src, frame: f }, [f]); } catch (e) {} next(); }, next = () => { if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(send); else T = setTimeout(send, 33); }; next();
      B.pipes[src] = () => { on = false; clearTimeout(T); v.srcObject = null; v.remove(); };
    }
    const drop = src => { if (A.pipes[src]) A.pipes[src](); A.pipes[src] = null; halt(A[src]); A[src] = null; A.worker.postMessage({ dark: src }); if (src === 'screen' && A.screenSrc) { A.screenSrc.disconnect(); A.screenSrc = null; } };
    async function camera(id) {
      const B = A, st = await navigator.mediaDevices.getUserMedia({ video: Object.assign({ width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } }, id ? { deviceId: { exact: id } } : { facingMode: 'user' }) }); if (A !== B) return halt(st);
      const old = A.camera; A.camera = st; const k = st.getVideoTracks()[0]; feed('camera', k); halt(old); k.onended = () => { if (A === B && A.camera === st) { drop('camera'); say('Your camera was disconnected. Pick another one.', true); lists(); } }; $('preview').classList.toggle('mirror', A.mode === 'camera' && (k.getSettings().facingMode || 'user') === 'user'); await lists();
    }
    async function mic(id) {
      const B = A, st = await navigator.mediaDevices.getUserMedia({ audio: Object.assign({ echoCancellation: true, noiseSuppression: $('stkind').value === 'talk', autoGainControl: $('stkind').value === 'talk' }, $('stkind').value === 'talk' ? {} : { echoCancellation: false, channelCount: { ideal: 2 } }, id ? { deviceId: { exact: id } } : {}) }); if (A !== B) return halt(st);
      const old = A.mic, src = A.ctx.createMediaStreamSource(st); src.connect(A.micGain); if (A.micSrc) A.micSrc.disconnect(); halt(old); A.mic = st; A.micSrc = src; A.heard = Date.now(); st.getAudioTracks()[0].onended = () => { if (A === B && A.mic === st) { say('Your microphone was disconnected. Pick another one.', true); lists(); } }; await lists();
    }
    async function lists() { const B = A, all = await navigator.mediaDevices.enumerateDevices().catch(() => []); if (A !== B || !B) return; for (const [id, kind, st, name] of [['stcam', 'videoinput', A.camera, 'Camera'], ['stmic', 'audioinput', A.mic, 'Microphone']]) { const k = st && st.getTracks()[0], now = k && k.readyState === 'live' ? k.getSettings().deviceId : '', d = all.filter(x => x.kind === kind); $(id).innerHTML = (now ? '' : '<option value="">' + (d.length ? 'Pick one…' : 'None found') + '</option>') + d.map((x, i) => '<option value="' + esc(x.deviceId) + '"' + (x.deviceId === now ? ' selected' : '') + '>' + esc(x.label || name + ' ' + (i + 1)) + '</option>').join(''); } }
    async function screen() {
      const B = A, st = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30, max: 30 }, width: { max: 1920 }, height: { max: 1080 } }, audio: true }); if (A !== B) return halt(st);
      if (A.screen) drop('screen'); A.screen = st; const k = st.getVideoTracks()[0]; feed('screen', k); if (st.getAudioTracks().length) { A.screenSrc = A.ctx.createMediaStreamSource(st); A.screenSrc.connect(A.tap); if (A.dest) A.screenSrc.connect(A.dest); } k.onended = () => { if (A === B && A.screen === st) { const both = A.mode === 'both'; setMode(both && A.camera ? 'camera' : 'off'); OS.toast('You stopped sharing your screen'); } };
    }
    async function setMode(m) {
      if (!A) return; const B = A, was = A.mode; try { if ((m === 'camera' || m === 'both') && !A.camera) await camera(); } catch (e) { if (A === B) { say(trouble(e, 'camera'), true); faces(); } return; }
      try { if ((m === 'screen' || m === 'both') && !A.screen) await screen(); } catch (e) { if (A === B) { if (e.name !== 'NotAllowedError') say('Your screen couldn’t be shared.', true); if (was !== 'camera' && was !== 'both' && A.camera) drop('camera'); faces(); } return; } if (A !== B) return;
      A.mode = m; A.worker.postMessage({ mode: m }); if (m !== 'camera' && m !== 'both' && A.camera) drop('camera'); if (m !== 'screen' && m !== 'both' && A.screen) drop('screen'); $('preview').classList.toggle('mirror', m === 'camera' && (A.camera.getVideoTracks()[0].getSettings().facingMode || 'user') === 'user'); say(''); faces();
    }
    function faces() {
      const g = !!(A && A.going), on = !!(A && A.on); document.querySelectorAll('[data-mode]').forEach(b => { const y = !!A && A.mode === b.dataset.mode; b.classList.toggle('on', y); b.setAttribute('aria-pressed', String(y)); }); $('stsetup').hidden = !!A; $('stbox').hidden = !A; $('stgo').hidden = g; $('stend').hidden = !g; $('stend').disabled = false; $('stmute').textContent = A && A.muted ? 'Unmute' : 'Mute'; $('stmute').setAttribute('aria-pressed', String(!!(A && A.muted))); $('stbig').disabled = g; $('stlivebar').hidden = !on; $('stcamw').hidden = !A || (A.mode !== 'camera' && A.mode !== 'both'); $('stcorner').hidden = !A || A.mode !== 'both'; $('del').hidden = g;
    }
    function level(top) { const db = top > 0 ? 20 * Math.log10(top) : -100; A.bar = Math.max(0, Math.min(100, (db + 54) / 54 * 100), (A.bar || 0) - 4); $('stbar').style.clipPath = 'inset(0 ' + (100 - A.bar) + '% 0 0)'; const n = Date.now(); if (db > -42) A.heard = n; if (db > -0.2) A.hot = n; const h = A.muted ? 'Your microphone is muted.' : n - A.hot < 2500 ? 'Too loud: move back a little.' : n - A.heard > 4000 ? 'We can’t hear anything. Check that the right microphone is picked.' : 'Sound is good.'; if ($('sthear').textContent !== h) $('sthear').textContent = h; }
    async function setUp() {
      const no = () => say('This browser can’t stream video. Use an up-to-date Chrome or Edge on a computer or Android phone, or Safari on an iPhone, iPad or Mac.', true), AC = window.AudioContext || window.webkitAudioContext;
      if (!window.VideoEncoder || !window.OffscreenCanvas || !window.AudioWorkletNode || !AC || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !HTMLCanvasElement.prototype.transferControlToOffscreen) return no();
      if (window.OSRadio) OSRadio.stop(); $('stset').disabled = true; say('Allow the camera and microphone when your browser asks.');
      const B = A = { worker: new Worker(S.worker), ctx: new AC({ sampleRate: 48000 }), pipes: {}, mode: 'off', muted: false, heard: Date.now(), hot: 0 }; B.worker.onmessage = e => { if (A === B) B.hear(e.data); }; B.worker.onerror = () => { if (A === B) { shut(); say('Something went wrong. Reload the page and try again.', true); } };
      try {
        B.ctx.resume(); const can = await new Promise(ok => { B.hear = m => { if (m.can != null) ok(m.can); }; B.worker.postMessage({ check: B.ctx.sampleRate }); }), kinds = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4']; B.way = can; B.rec = kinds.find(k => window.MediaRecorder && MediaRecorder.isTypeSupported(k)); if (!can || (can === 'recorded' && !B.rec)) { shut(); return no(); } B.hear = hear;
        const c = document.createElement('canvas'); c.id = 'preview'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'What your viewers see'); $('preview').replaceWith(c); const off = c.transferControlToOffscreen(); B.worker.postMessage({ view: off, big: $('stbig').value === '1', label: S.owner.name + ' · camera off', mode: 'off' }, [off]);
        const u = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' })); await B.ctx.audioWorklet.addModule(u); URL.revokeObjectURL(u);
        B.tap = new AudioWorkletNode(B.ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: 'explicit' }); B.micGain = B.ctx.createGain(); B.micGain.connect(B.tap); B.tap.connect(B.ctx.destination); B.tap.port.onmessage = e => { if (A === B) level(e.data); }; const ch = new MessageChannel(); B.worker.postMessage({ sound: ch.port1 }, [ch.port1]); B.tap.port.postMessage(ch.port2, [ch.port2]);
        if (can === 'recorded') { B.dest = B.ctx.createMediaStreamDestination(); B.micGain.connect(B.dest); }
        B.ctx.onstatechange = () => { if (A === B && B.going && B.ctx.state !== 'running') { say('Your device paused the sound. Press Resume to carry on.', true); $('stmute').textContent = 'Resume'; } };
        let camBad = ''; try { await camera(); if (A !== B) return; B.mode = 'camera'; B.worker.postMessage({ mode: 'camera' }); $('preview').classList.toggle('mirror', (B.camera.getVideoTracks()[0].getSettings().facingMode || 'user') === 'user'); } catch (e) { camBad = trouble(e, 'camera'); if (e.name !== 'NotFoundError' && !(e.name === 'NotReadableError') && e.name !== 'NotAllowedError') throw e; }
        try { await mic(); } catch (e) { camBad = (camBad ? camBad + ' ' : '') + trouble(e, 'microphone'); } if (A !== B) return; if (!B.camera && !B.mic) { shut(); return say(camBad, true); } say(camBad, !!camBad); faces(); $('stgo').focus();
      } catch (e) { console.error(e); if (A === B) { shut(); say('Your camera couldn’t be started.', true); } }
    }
    function shut() { const B = A; if (!B) return; A = null; clearInterval(B.clock); if (B.recorder && B.recorder.state !== 'inactive') B.recorder.stop(); Object.values(B.pipes).forEach(f => f && f()); halt(B.camera); halt(B.screen); halt(B.mic); B.ctx.onstatechange = null; B.ctx.close().catch(() => {}); setTimeout(() => B.worker.terminate(), 400); if (B.lock) B.lock.release().catch(() => {}); const c = document.createElement('canvas'); c.id = 'preview'; $('preview').replaceWith(c); $('stset').disabled = false; faces(); }
    async function wake(B) { try { if (navigator.wakeLock && !document.hidden) B.lock = await navigator.wakeLock.request('screen'); } catch (e) {} }
    function go(take) {
      const B = A; if (!B || B.going) return; B.ctx.resume(); B.going = true; faces(); say('Starting your stream…'); B.worker.postMessage({ go: { api, rate: B.ctx.sampleRate, way: B.way, take: !!take } });
      if (B.way === 'recorded') { const r = B.recorder = new MediaRecorder(B.dest.stream, { mimeType: B.rec, audioBitsPerSecond: 128000 }); let q = Promise.resolve(); r.onstart = () => B.worker.postMessage({ recordedFrom: performance.timeOrigin + performance.now() }); r.ondataavailable = e => { q = q.then(async () => { const b = await e.data.arrayBuffer(); if (b.byteLength) B.worker.postMessage({ recorded: b }, [b]); }); }; r.start(500); }
    }
    function hear(m) {
      const B = A; if (m.session) B.session = m.session; if (m.elsewhere) { B.going = false; if (B.recorder) B.recorder.stop(); faces(); say(''); return sure('You’re already live somewhere else', 'This stream is live from another tab or device. Carry on here instead?', 'Go live here', async () => go(true)); }
      if (m.slow) OS.toast('Your connection is slow, so the picture is less sharp for now');
      if (m.state === 'lost') say('Your connection dropped. Trying again…', true);
      if (m.state === 'live') { if (!B.on) { B.on = true; S.status = 'live'; B.from = Date.now() - (S.startedAt ? Date.now() - new Date(S.startedAt) : 0); B.clock = setInterval(() => { $('sttime').textContent = clock(Date.now() - B.from); }, 500); $('sttime').textContent = clock(Date.now() - B.from); faces(); wake(B); $('stmute').focus(); } $('stwatching').textContent = m.watching ? plural(m.watching, 'person', 'people') + ' watching' : 'Nobody watching yet'; if (B.ctx.state === 'running' && !$('stend').disabled) say(m.full ? 'You’ve used all your recording space, so the recording stopped. You’re still live.' : ''); }
      if (m.state === 'off') { const was = B.on; if (was && !m.error) { B.on = B.going = false; shut(); location.href = S.url; return; } if (was) { B.going = B.on = false; shut(); } else { B.going = false; if (B.recorder && B.recorder.state !== 'inactive') B.recorder.stop(); faces(); } say(m.error, true); }
    }
    $('stset').onclick = setUp; $('stgo').onclick = () => go(); document.querySelectorAll('[data-mode]').forEach(b => { if (/screen|both/.test(b.dataset.mode) && !(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia)) b.hidden = true; b.onclick = () => setMode(b.dataset.mode); });
    $('stcam').onchange = e => camera(e.target.value).catch(x => say(trouble(x, 'camera'), true)); ['stmic', 'stkind'].forEach(k => { $(k).onchange = () => mic($('stmic').value).catch(x => say(trouble(x, 'microphone'), true)); }); $('stbig').onchange = e => A.worker.postMessage({ big: e.target.value === '1' }); $('stcorner').onclick = () => { const o = ['br', 'bl', 'tl', 'tr']; A.corner = o[(o.indexOf(A.corner || 'br') + 1) % 4]; A.worker.postMessage({ corner: A.corner }); };
    $('stmute').onclick = async () => { const B = A; if (B.ctx.state !== 'running') { await B.ctx.resume().catch(() => {}); if (B.mic && B.mic.getAudioTracks()[0].readyState === 'ended') mic().catch(() => {}); if (B.camera && B.camera.getVideoTracks()[0].readyState === 'ended') camera().catch(() => {}); say(''); return faces(); } B.muted = !B.muted; B.micGain.gain.value = B.muted ? 0 : 1; B.heard = Date.now(); faces(); };
    $('stend').onclick = () => sure('End your stream?', S.keep ? 'It stops for everyone. The recording will be on this page in a moment.' : 'It stops for everyone. You chose not to record it.', 'End it', async () => { const B = A; if (!B) return; $('stend').disabled = true; say('Ending your stream…'); B.worker.postMessage({ stop: true }); setTimeout(async () => { if (A === B && B.going) { await OS.api('POST', api + '/end').catch(() => {}); B.going = false; shut(); location.href = S.url; } }, 12000); });
    $('share').onclick = () => share(location.origin + S.url, S.title); $('edit').onclick = () => details(S, v => { $('sttitle').textContent = v.title; }); $('del').onclick = () => wipe(S);
    window.addEventListener('beforeunload', e => { if (A && A.going) { e.preventDefault(); e.returnValue = ''; } }); document.addEventListener('visibilitychange', () => { if (!document.hidden && A && A.on) wake(A); }); window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
    if (S.status === 'live') say('Your stream is still going. Set up your camera and press Go live within a minute or so to carry on, or end it.'); $('stendnow').hidden = S.status !== 'live'; $('stendnow').onclick = () => sure('End your stream?', 'It stops for everyone.', 'End it', async () => { await OS.api('POST', api + '/end'); location.href = S.url; }); faces();
  }

  window.OSStreams = { library, editor, watch, studio };
})();
