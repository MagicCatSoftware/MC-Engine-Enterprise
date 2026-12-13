// our-stuff.ca chatrooms: the library, making a room, and a room itself.
// Uses the shared helpers (OS, in views.js) and MCPosts.textHTML for links. New messages and who's
// here arrive as 'room' events on the page's live connection.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), esc = s => OS.esc(s), num = n => Number(n || 0).toLocaleString('en-CA');
  const plural = (n, one, many) => num(n) + ' ' + (n === 1 ? one : many);

  // ── The library ──
  function library() {
    const box = $('rooms'), more = $('rmore'), chips = $('topics'), input = document.querySelector('#rs input');
    let q = '', topic = '', mine = false, n = 24, seq = 0;
    const card = r => '<a class="card rmcard" href="' + esc(r.url) + '"><div class="rmtop"><span class="pill">' + esc(r.topic) + '</span>' +
      (r.hidden ? '<span style="color:var(--danger)">Hidden</span>' : r.here ? '<span class="rmhere"><span class="rmdot"></span>' + num(r.here) + ' here now</span>' : '') + '</div>' +
      '<div class="pname">' + esc(r.name) + '</div>' + (r.about ? '<p class="pdesc">' + esc(r.about) + '</p>' : '') +
      '<div class="pmeta"><span>' + (r.mine ? 'You run this' : 'by @' + esc(r.owner ? r.owner.username : '?')) + '</span><span>' + plural(r.messages, 'message', 'messages') + '</span>' +
      (r.lastAt ? '<span>active ' + (OS.ago(r.lastAt) === 'now' ? 'just now' : /^\d+[mhd]$/.test(OS.ago(r.lastAt)) ? OS.ago(r.lastAt) + ' ago' : OS.ago(r.lastAt)) + '</span>' : '') + '</div></a>';
    async function load(quiet) {
      const my = ++seq;
      try {
        const j = await OS.api('GET', '/api/rooms?n=' + n + '&q=' + encodeURIComponent(q) + (mine ? '&mine=1' : '&topic=' + encodeURIComponent(topic))); if (my !== seq) return;
        more.hidden = !j.more;
        const html = j.rooms.length ? j.rooms.map(card).join('') : '<div class="card empty" style="grid-column:1/-1">' + (q ? 'No chatrooms match “' + esc(q) + '”.' : mine ? 'Rooms you make or talk in will show here.' : topic ? 'No ' + esc(topic) + ' rooms yet.' : 'No chatrooms yet.') + ' <a href="/chatrooms/new">Start one</a></div>';
        if (html !== box._html) { const at = document.activeElement && document.activeElement.getAttribute('href'), had = box.contains(document.activeElement); box.innerHTML = box._html = html; if (had && at) { const a = [...box.querySelectorAll('a')].find(a => a.getAttribute('href') === at); if (a) a.focus(); } }
      } catch (e) { if (my === seq && !quiet) box.innerHTML = box._html = '<div class="card empty" style="grid-column:1/-1">' + esc(e.message) + '</div>'; }
    }
    document.querySelector('#rs').addEventListener('submit', e => e.preventDefault());
    let t; input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { q = input.value.trim(); n = 24; load(); }, 250); });
    chips.addEventListener('click', e => {
      const b = e.target.closest('.chip'); if (!b) return; mine = !!b.dataset.mine; topic = b.dataset.topic || ''; n = 24;
      chips.querySelectorAll('.chip').forEach(c => { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', String(c === b)); }); load();
    });
    more.addEventListener('click', () => { n += 24; load(); });
    load(); setInterval(() => { if (!document.hidden) load(true); }, 20000); // who's where right now
    window.addEventListener('pageshow', e => { if (e.persisted) load(true); });
  }

  // ── Making one ──
  function editor() {
    const f = $('rf'), err = $('rerr'); f.elements.name.focus();
    f.addEventListener('submit', async e => {
      e.preventDefault(); err.textContent = ''; $('rgo').disabled = true;
      try {
        const r = await fetch('/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-OurStuff': '1' }, body: JSON.stringify({ name: f.elements.name.value, about: f.elements.about.value, topic: f.elements.topic.value }) }), j = await r.json().catch(() => ({}));
        if (r.ok) { location.href = j.url; return; }
        if (r.status === 401) { location.href = '/login?return=%2Fchatrooms%2Fnew'; return; }
        err.innerHTML = esc(j.error || 'That didn’t work. Try again.') + (j.url ? ' <a href="' + esc(j.url) + '">Open it</a>' : '');
      } catch (x) { err.textContent = 'Couldn’t reach our-stuff.ca. Check your connection and try again.'; }
      $('rgo').disabled = false;
    });
  }

  // ── A room ──
  function room(R) {
    const api = '/api/rooms/' + R.id, wrap = $('room'), box = $('msgs'), tx = $('tx'), note = $('rnote'), fresh = $('rnew');
    let shown = [], gone = new Set(), more = false, before = null, out = false, ready = false, missed = 0, sending = false, loadingOlder = false;
    const HIDDEN = 'This chatroom is hidden. Only staff can see it.';
    const day = d => new Date(d).toDateString(), atEnd = () => box.scrollHeight - box.scrollTop - box.clientHeight < 90, toEnd = () => { box.scrollTop = box.scrollHeight; };

    function dayName(d) {
      const y = new Date(); if (day(d) === y.toDateString()) return 'Today';
      y.setDate(y.getDate() - 1); if (day(d) === y.toDateString()) return 'Yesterday';
      return new Date(d).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });
    }
    // one message; `prev` is the one above it (the same person within 5 minutes shares a heading)
    function row(m, prev) {
      const newDay = !prev || day(prev.at) !== day(m.at), first = newDay || prev.by.id !== m.by.id || new Date(m.at) - new Date(prev.at) > 3e5, when = new Date(m.at);
      return (newDay ? '<div class="day">' + dayName(m.at) + '</div>' : '') + '<div class="rmi' + (first ? ' first' : '') + '" data-id="' + m.id + '">' +
        (first ? '<a href="/' + esc(m.by.username) + '" tabindex="-1" aria-hidden="true">' + OS.av(m.by) + '</a>' : '<span></span>') +
        '<div>' + (first ? '<div class="rmhd"><a href="/' + esc(m.by.username) + '">' + esc(m.by.name) + '</a>' + (R.owner && m.by.id === R.owner.id ? '<span class="rmtag">runs this room</span>' : '') + '<time datetime="' + when.toISOString() + '">' + when.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' }) + '</time></div>' : '') +
        '<div class="rmb" title="' + esc(when.toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' })) + '">' + MCPosts.textHTML(m.body) + '</div></div>' +
        '<button type="button" class="rmdo" aria-label="Options for this message from ' + esc(m.by.name) + '" aria-expanded="false">⋯</button></div>';
    }
    function draw() {
      box.innerHTML = (more ? '<button type="button" class="btn sm" id="older" style="align-self:center">Load earlier</button>' : '') +
        (shown.length ? shown.map((m, i) => row(m, shown[i - 1])).join('') : '<div class="blank"><div><h2>It’s quiet in here</h2><p>Say hello and get things started.</p></div></div>');
    }
    function add(m) {
      if (gone.has(m.id) || shown.some(x => x.id === m.id)) return;
      const end = atEnd(), mine = m.by.id === OS.me.id;
      const last = shown[shown.length - 1]; shown.push(m);
      if (last && m.id < last.id) { shown.sort((a, b) => (a.id < b.id ? -1 : 1)); draw(); } // two sent at the same moment
      else { if (!last) draw(); else box.insertAdjacentHTML('beforeend', row(m, last)); }
      if (end || mine) toEnd(); else { fresh.textContent = plural(++missed, 'new message', 'new messages') + ' ↓'; fresh.hidden = false; }
    }
    function take(id) { gone.add(id); const i = shown.findIndex(m => m.id === id); if (i < 0) return; const at = box.scrollTop, end = atEnd(); shown.splice(i, 1); draw(); if (end) toEnd(); else box.scrollTop = at; }
    function showPeople(p) {
      $('heren').textContent = num(p.here); $('whobtn').setAttribute('aria-label', plural(p.here, 'person', 'people') + ' here. Show who, and about this room');
      $('people').innerHTML = p.people.map(u => '<a class="rmp" href="/' + esc(u.username) + '">' + OS.av(u, 'sm') + '<b>' + esc(u.name) + (u.id === OS.me.id ? ' (you)' : '') + '</b>' + (R.owner && u.id === R.owner.id ? '<span class="rmtag">runs it</span>' : '') + '</a>').join('') + (p.here > p.people.length ? '<p class="sub">and ' + num(p.here - p.people.length) + ' more</p>' : '');
    }
    function leave(why) { // removed, closed or deleted
      if (out) return; out = true; note.hidden = true; document.querySelectorAll('.osmodal').forEach(m => m.remove());
      box.innerHTML = '<div class="blank"><div><h2>You’re out of this room</h2><p>' + esc(why) + '</p><p style="margin-top:14px"><a class="btn primary" href="/chatrooms">See other chatrooms</a></p></div></div>';
      $('cf').hidden = true; $('cf').style.display = 'none'; fresh.hidden = true; $('who').style.display = 'none'; $('whobtn').style.display = 'none'; wrap.style.gridTemplateColumns = 'minmax(0,1fr)';
    }
    async function get(path) { // like OS.api, but tells us when we're no longer allowed in
      const r = await fetch(api + path, { headers: { 'X-OurStuff': '1' } }), j = await r.json().catch(() => ({}));
      if (j.code === 'OUT' || j.code === 'GONE') { leave(j.error); throw null; }
      if (j.code === 'LOGIN' || j.code === 'BANNED' || j.code === 'IP_BANNED') { location.reload(); throw null; }
      if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j;
    }
    // The newest messages: at the start, and after the connection drops (to fill in what was missed)
    let syncing = false, again = false;
    async function sync() {
      if (out) return; if (syncing) { again = true; return; } syncing = true;
      try {
        const j = await get('/messages'), end = !ready || atEnd(), at = box.scrollTop; showPeople(j);
        const ids = new Set(j.messages.map(m => m.id)), from = j.before, joins = shown.some(m => ids.has(m.id));
        // keep older ones already loaded if the two lists meet, and any that arrived while this was loading
        const older = joins ? shown.filter(m => m.id < from) : [], newest = j.messages.length ? j.messages[j.messages.length - 1].id : '', later = shown.filter(m => m.id > newest);
        const had = shown.length ? shown[shown.length - 1].id : null;
        shown = older.concat(j.messages, later).filter(m => !gone.has(m.id));
        if (!older.length) { more = j.more; before = j.before; }
        draw(); if (end) toEnd(); else { box.scrollTop = at; const k = shown.filter(m => had && m.id > had).length; if (k) { missed += k; fresh.textContent = plural(missed, 'new message', 'new messages') + ' ↓'; fresh.hidden = false; } }
        ready = true;
      } catch (e) { if (e && !ready) { box.innerHTML = '<div class="blank"><div><p>' + esc(e.message) + '</p><button type="button" class="btn sm" id="retry">Try again</button></div></div>'; $('retry').onclick = sync; } }
      syncing = false; if (again) { again = false; sync(); }
    }
    async function loadOlder(b) {
      if (loadingOlder || !before) return; loadingOlder = true; b.disabled = true;
      try {
        const j = await get('/messages?before=' + before), h = box.scrollHeight, at = box.scrollTop;
        more = j.more; before = j.before || before; shown = j.messages.filter(m => !gone.has(m.id)).concat(shown); draw(); box.scrollTop = box.scrollHeight - h + at;
      } catch (e) { if (e) { OS.toast(e.message); b.disabled = false; } }
      loadingOlder = false;
    }

    // ── sending ──
    const grow = () => { tx.style.height = 'auto'; tx.style.height = Math.min(140, tx.scrollHeight + 2) + 'px'; };
    tx.addEventListener('input', grow);
    tx.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover:hover)').matches) { e.preventDefault(); $('cf').requestSubmit(); } });
    $('cf').addEventListener('submit', async e => {
      e.preventDefault(); const body = tx.value.trim(); if (!body || sending || out) return;
      sending = true; $('sendb').disabled = true;
      try { const m = await OS.api('POST', api + '/messages', { body }); if (tx.value.trim() === body) tx.value = ''; grow(); add(m); }
      catch (x) { OS.toast(x.message === 'Failed to fetch' ? 'Not sent. Check your connection and try again.' : x.message); if (ready) sync(); }
      sending = false; $('sendb').disabled = false; if (!out) tx.focus();
    });

    // ── a message's options ──
    box.addEventListener('click', async e => {
      const old = e.target.closest('#older'); if (old) return loadOlder(old);
      const it = e.target.closest('.rmi'), m = it && shown.find(x => x.id === it.dataset.id); if (!m) return;
      const dots = e.target.closest('.rmdo'), act = e.target.closest('[data-do]');
      if (dots) {
        const open = dots.getAttribute('aria-expanded') === 'true';
        box.querySelectorAll('.rmacts').forEach(a => a.remove()); box.querySelectorAll('.rmdo').forEach(d => d.setAttribute('aria-expanded', 'false')); if (open) return;
        const mine = m.by.id === OS.me.id, end = atEnd();
        it.insertAdjacentHTML('beforeend', '<div class="rmacts">' + (mine ? '' : '<button type="button" data-do="report">⚑ Report</button>') + (mine || R.mine || R.staff ? '<button type="button" class="bad" data-do="delete">Delete message</button>' : '') +
          (R.mine && !mine ? '<button type="button" class="bad" data-do="block">Remove ' + esc(m.by.name) + ' from the room</button>' : '') + '</div>');
        dots.setAttribute('aria-expanded', 'true'); if (end) toEnd(); return;
      }
      if (!act) return;
      if (act.dataset.do === 'report') return OS.report({ type: 'roommessage', roomMessageId: m.id, what: 'this message' });
      if (act.dataset.do === 'delete') { act.disabled = true; try { await OS.api('DELETE', api + '/messages/' + m.id); take(m.id); } catch (x) { OS.toast(x.message); act.disabled = false; } }
      if (act.dataset.do === 'block') sure('Remove ' + m.by.name + '?', 'They leave the room now and can’t come back unless you let them. What they already said stays; you can delete those messages yourself.', 'Remove', async () => { await OS.api('POST', api + '/block', { userId: m.by.id }); OS.toast(m.by.name + ' was removed'); });
    });
    function sure(title, text, yes, go) {
      const d = OS.modal('<h2>' + esc(title) + '</h2><p>' + esc(text) + '</p><p class="hint bad"></p><div class="rpacts"><button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn primary" data-yes>' + esc(yes) + '</button></div>'), b = d.el.querySelector('[data-yes]');
      b.onclick = async () => { b.disabled = true; try { await go(); d.close(); } catch (x) { d.el.querySelector('.hint').textContent = x.message; b.disabled = false; } }; b.focus();
    }

    // ── the side panel ──
    const panel = on => { wrap.classList.toggle('who', on); $('whobtn').setAttribute('aria-expanded', String(on)); if (on) $('whox').focus(); };
    $('whobtn').onclick = () => panel(!wrap.classList.contains('who')); $('whox').onclick = () => { panel(false); $('whobtn').focus(); };
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && wrap.classList.contains('who') && !document.querySelector('.osmodal')) { panel(false); $('whobtn').focus(); } });
    $('who').addEventListener('click', async e => {
      const b = e.target.closest('[data-room]'); if (!b) return; const a = b.dataset.room;
      if (a === 'share') { const url = location.origin + R.url; try { await navigator.clipboard.writeText(url); OS.toast('Link copied'); } catch (x) { prompt('Copy this link:', url); } }
      if (a === 'report') OS.report({ type: 'room', roomId: R.id, what: 'this chatroom' });
      if (a === 'manage') manage();
      if (a === 'hide') {
        if (R.hidden) { b.disabled = true; try { await OS.api('POST', api + '/hide', { hidden: false }); location.reload(); } catch (x) { OS.toast(x.message); b.disabled = false; } return; }
        const d = OS.modal('<h2>Hide this chatroom?</h2><p>It closes for everyone in it and leaves the library.</p><form><textarea name="reason" rows="2" maxlength="300" required placeholder="Reason (the person who runs it sees this)"></textarea><div class="rpacts"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Hide</button></div></form>');
        d.el.querySelector('form').onsubmit = async ev => { ev.preventDefault(); try { await OS.api('POST', api + '/hide', { reason: ev.target.reason.value }); location.reload(); } catch (x) { OS.toast(x.message); } };
      }
    });
    async function manage() {
      const d = OS.modal($('mform').innerHTML), f = d.el.querySelector('#mf'), el = f.elements, list = d.el.querySelector('#mblocked');
      el.name.value = R.name; el.about.value = R.about; el.topic.value = R.topic; el.name.focus();
      f.onsubmit = async e => { e.preventDefault(); try { changed(await OS.api('PUT', api, { name: el.name.value, about: el.about.value, topic: el.topic.value })); d.close(); OS.toast('Saved'); } catch (x) { d.el.querySelector('#merr').textContent = x.message; } };
      d.el.querySelector('#mdel').onclick = () => { d.close(); sure('Delete “' + R.name + '”?', 'The room and everything said in it are deleted for everyone. This can’t be undone.', 'Delete room', async () => { out = true; try { await OS.api('DELETE', api); location.href = '/chatrooms'; } catch (x) { out = false; throw x; } }); };
      try {
        const j = await OS.api('GET', api + '/blocked');
        list.innerHTML = j.people.length ? j.people.map(u => '<div class="rmblk"><span>' + esc(u.name) + ' <span class="puser">@' + esc(u.username) + '</span></span><button type="button" class="btn sm" data-let="' + esc(u.id) + '">Let back in</button></div>').join('') : 'Nobody.';
        list.onclick = async e => { const b = e.target.closest('[data-let]'); if (!b) return; b.disabled = true; try { await OS.api('POST', api + '/block', { userId: b.dataset.let, on: false }); b.closest('.rmblk').remove(); if (!list.children.length) list.textContent = 'Nobody.'; } catch (x) { OS.toast(x.message); b.disabled = false; } };
      } catch (x) { list.textContent = x.message; }
    }
    function changed(v) {
      R.name = v.name; R.about = v.about; R.topic = v.topic;
      $('rname').textContent = v.name; $('rabout').textContent = v.about || v.topic; $('rabout2').textContent = v.about || 'No description yet.'; $('rtopic').textContent = v.topic; document.title = v.name + ' — chatroom — our-stuff.ca';
    }

    fresh.onclick = toEnd;
    box.addEventListener('scroll', () => { if (atEnd()) { missed = 0; fresh.hidden = true; } });
    // phones: the keyboard opening makes the list shorter; stay at the newest message
    let wasEnd = true; box.addEventListener('scroll', () => { wasEnd = atEnd(); }); if (window.ResizeObserver) new ResizeObserver(() => { if (wasEnd && ready && !out) toEnd(); }).observe(box);

    OS.on('room', e => {
      if (e.room !== R.id || out) return;
      if (e.type === 'message') { if (ready) add(e.message); else again = syncing; }
      if (e.type === 'gone') take(e.id);
      if (e.type === 'people') showPeople(e);
      if (e.type === 'changed') changed(e);
      if (e.type === 'out') { if (R.staff) location.reload(); else leave(e.why); }
    });
    let dropped; // say so only if it isn't back within a few seconds
    OS.on('live', on => { if (out) return; clearTimeout(dropped); if (on) { note.hidden = !R.hidden; note.textContent = HIDDEN; sync(); } else if (note.hidden) dropped = setTimeout(() => { note.textContent = 'Reconnecting… new messages will show when you’re back.'; note.hidden = false; }, 4000); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && ready) sync(); });
    if (R.hidden) { note.textContent = HIDDEN; note.hidden = false; }
    sync(); if (matchMedia('(hover:hover)').matches) tx.focus();
  }

  window.OSRooms = { library, editor, room };
})();
