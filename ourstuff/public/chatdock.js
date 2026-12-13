// our-stuff.ca chat dock: your friends list and one-to-one chat windows on every page.
// Uses the same API and live events as the Messages page (OS.api, OS.on from the page script).
// Open windows are remembered in localStorage, so they follow you from page to page.
(function () {
  'use strict';
  // OS is the page script's global helper (declared with const, so not on window)
  if (typeof OS === 'undefined' || !OS.me || !OS.me.hasUsername || /^\/messages(\/|$)/.test(location.pathname) || window.ROOM_ID) return;
  OS.chatDock = true; // the page script leaves new-message alerts to the dock

  var MAX_WINDOWS = 3, KEY = 'os.chatdock';
  var mobile = function () { return window.matchMedia('(max-width: 700px)').matches; };
  var friends = [], previews = {}, wins = {}, order = [], panelOpen = false, filter = '';

  function save() {
    // on a phone, anything open is full screen — hide the round button over it (CSS)
    root.classList.toggle('cd-full', panelOpen || order.some(function (u) { return !wins[u].min; }));
    try { localStorage.setItem(KEY, JSON.stringify({ open: order.map(function (u) { return { u: u, min: !!wins[u].min }; }), panel: panelOpen && !mobile() })); } catch (e) {}
  }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }
  function el(html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }
  function friend(u) { return friends.find(function (f) { return f.username === u; }); }
  function when(d) { var t = new Date(d); return t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }

  // ── the dock button + friends panel ──
  var root = el('<div class="cd" aria-live="polite"></div>');
  var bar = el('<button class="cd-bar" type="button" aria-expanded="false" title="Chat with friends"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg><span class="cd-lbl">Chat</span><span class="cd-on" hidden></span><span class="cd-n" hidden></span></button>');
  var panel = el('<section class="cd-panel" hidden aria-label="Friends"><header><b>Chat</b><a href="/messages" class="cd-all">All messages</a><button type="button" class="cd-x" aria-label="Close">×</button></header>' +
    '<input class="cd-q" type="search" placeholder="Search friends" aria-label="Search friends" autocomplete="off"><div class="cd-list"></div></section>');
  var winsBox = el('<div class="cd-wins"></div>');
  root.appendChild(winsBox); root.appendChild(panel); root.appendChild(bar);
  document.body.appendChild(root);
  document.body.classList.add('has-cd');

  bar.addEventListener('click', function () { togglePanel(!panelOpen); });
  panel.querySelector('.cd-x').addEventListener('click', function () { togglePanel(false); });
  panel.querySelector('.cd-q').addEventListener('input', function (e) { filter = e.target.value.trim().toLowerCase(); renderList(); });
  panel.querySelector('.cd-list').addEventListener('click', function (e) {
    var row = e.target.closest('[data-u]'); if (!row) return;
    openWin(row.dataset.u, { focus: true });
    if (mobile()) togglePanel(false);
  });
  function togglePanel(on) {
    panelOpen = on; panel.hidden = !on; bar.setAttribute('aria-expanded', String(on)); root.classList.toggle('cd-panel-open', on);
    if (on) { loadFriends(); if (!mobile()) panel.querySelector('.cd-q').focus(); }
    save();
  }

  function loadFriends() {
    return Promise.all([OS.api('GET', '/api/friends'), OS.api('GET', '/api/conversations').catch(function () { return []; })]).then(function (r) {
      friends = r[0].friends; previews = {};
      r[1].forEach(function (c) { previews[c.user.username] = c.last; });
      renderList(); renderBar();
      Object.keys(wins).forEach(function (u) { renderHead(u); });
    }).catch(function () {});
  }
  function renderBar() {
    var unread = friends.reduce(function (n, f) { return n + (f.unread || 0); }, 0), online = friends.filter(function (f) { return f.online; }).length;
    var n = bar.querySelector('.cd-n'), on = bar.querySelector('.cd-on');
    n.hidden = !unread; n.textContent = unread > 99 ? '99+' : unread;
    on.hidden = !online; on.textContent = online + ' online';
  }
  function renderList() {
    var list = panel.querySelector('.cd-list');
    var rows = friends.filter(function (f) { return !filter || (f.name + ' ' + f.username).toLowerCase().indexOf(filter) !== -1; })
      .sort(function (a, b) { return (b.unread > 0) - (a.unread > 0) || (b.online - a.online) || a.name.localeCompare(b.name); });
    if (!friends.length) { list.innerHTML = '<p class="cd-empty">No friends yet. <a href="/search">Find people</a> and add them to start chatting.</p>'; return; }
    if (!rows.length) { list.innerHTML = '<p class="cd-empty">No friends match “' + OS.esc(filter) + '”.</p>'; return; }
    list.innerHTML = rows.map(function (f) {
      var last = previews[f.username];
      return '<button type="button" class="cd-f' + (f.unread ? ' unread' : '') + '" data-u="' + OS.esc(f.username) + '">' + OS.av(f, 'sm') +
        '<span class="cd-fm"><b>' + OS.esc(f.name) + '</b><span>' + (last ? (last.from === OS.me.id ? 'You: ' : '') + OS.esc(last.body) : (f.online ? 'Online now' : '@' + OS.esc(f.username))) + '</span></span>' +
        (f.unread ? '<span class="cd-badge">' + f.unread + '</span>' : '') + '</button>';
    }).join('');
  }

  // ── chat windows ──
  function openWin(u, opts) {
    opts = opts || {};
    if (wins[u]) {
      if (opts.focus || !opts.min) { wins[u].min = false; wins[u].el.classList.remove('min'); }
      if (opts.focus) { bringFront(u); wins[u].el.querySelector('textarea') && wins[u].el.querySelector('textarea').focus(); }
      markRead(u); save(); return;
    }
    if (mobile()) Object.keys(wins).forEach(closeWin); // one at a time on a phone
    while (order.length >= MAX_WINDOWS) closeWin(order[0]);
    var w = wins[u] = { u: u, msgs: [], min: !!opts.min, el: el('<section class="cd-win' + (opts.min ? ' min' : '') + '" aria-label="Chat with @' + OS.esc(u) + '">' +
      '<header class="cd-wh"></header><div class="cd-msgs" tabindex="0"><p class="cd-empty">Loading…</p></div>' +
      '<form class="cd-compose"><textarea rows="1" maxlength="2000" placeholder="Message @' + OS.esc(u) + '" aria-label="Message"></textarea><button class="cd-send" aria-label="Send"><svg viewBox="0 0 24 24"><path d="M3 20l18-8L3 4v6l12 2-12 2z"/></svg></button></form></section>') };
    order.push(u); winsBox.appendChild(w.el);
    renderHead(u); wire(w);
    OS.api('GET', '/api/messages/' + encodeURIComponent(u)).then(function (j) {
      w.user = j.user; w.friends = j.friends; w.msgs = j.messages; renderHead(u); renderMsgs(u, true);
      if (!j.friends) w.el.querySelector('.cd-compose').outerHTML = '<p class="cd-note">You can chat with @' + OS.esc(u) + ' once you’re friends.</p>';
      markRead(u);
    }).catch(function (e) { w.el.querySelector('.cd-msgs').innerHTML = '<p class="cd-empty">' + OS.esc(e.message) + '</p>'; });
    if (opts.focus && !mobile()) setTimeout(function () { var t = w.el.querySelector('textarea'); if (t) t.focus(); }, 50);
    save();
  }
  function closeWin(u) { var w = wins[u]; if (!w) return; w.el.remove(); delete wins[u]; order = order.filter(function (x) { return x !== u; }); save(); }
  function bringFront(u) { order = order.filter(function (x) { return x !== u; }).concat(u); order.forEach(function (x) { winsBox.appendChild(wins[x].el); }); }
  function renderHead(u) {
    var w = wins[u]; if (!w) return;
    var f = friend(u) || w.user || { username: u, name: u }, online = f.online;
    w.el.querySelector('.cd-wh').innerHTML = '<button type="button" class="cd-who" data-act="min" title="Minimize">' + OS.av(f, 'sm') +
      '<span><b>' + OS.esc(f.name || u) + '</b><small' + (online ? ' class="on">Online' : '>@' + OS.esc(u)) + '</small></span>' + (w.min && f.unread ? '<span class="cd-badge">' + f.unread + '</span>' : '') + '</button>' +
      '<a class="cd-ic" href="/messages/' + encodeURIComponent(u) + '" title="Open in Messages" aria-label="Open in Messages"><svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg></a>' +
      '<button type="button" class="cd-ic" data-act="min" title="Minimize" aria-label="Minimize"><svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button>' +
      '<button type="button" class="cd-ic" data-act="close" title="Close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
  }
  function renderMsgs(u, scroll) {
    var w = wins[u], box = w.el.querySelector('.cd-msgs'), lastDay = '';
    if (!w.msgs.length) { box.innerHTML = '<p class="cd-empty">Say hi to ' + OS.esc((w.user && w.user.name || u).split(' ')[0]) + ' 👋</p>'; return; }
    var html = '';
    w.msgs.forEach(function (m) {
      var day = new Date(m.at).toDateString();
      if (day !== lastDay) { lastDay = day; html += '<div class="cd-day">' + (day === new Date().toDateString() ? 'Today' : new Date(m.at).toLocaleDateString([], { month: 'short', day: 'numeric' })) + '</div>'; }
      html += '<div class="cd-m' + (m.from === OS.me.id ? ' me' : '') + '" data-id="' + m.id + '" title="' + when(m.at) + '">' + OS.esc(m.body) + '</div>';
    });
    var mine = w.msgs.filter(function (m) { return m.from === OS.me.id; }), last = mine[mine.length - 1];
    if (last && last.readAt && w.msgs[w.msgs.length - 1].id === last.id) html += '<div class="cd-seen">Seen</div>';
    var atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.innerHTML = html;
    if (scroll || atBottom) box.scrollTop = box.scrollHeight;
  }
  function wire(w) {
    var u = w.u;
    w.el.addEventListener('click', function (e) {
      var a = e.target.closest('[data-act]');
      if (a && a.dataset.act === 'close') return closeWin(u);
      if (a && a.dataset.act === 'min') { w.min = !w.min; w.el.classList.toggle('min', w.min); if (!w.min) { markRead(u); bringFront(u); } renderHead(u); save(); return; }
      var chip = e.target.closest('.cd-rep');
      if (chip) return OS.report({ type: 'message', messageId: chip.dataset.id, what: 'this message' });
      var m = e.target.closest('.cd-m:not(.me)');
      w.el.querySelectorAll('.cd-rep').forEach(function (x) { x.remove(); });
      if (m) m.insertAdjacentHTML('afterend', '<button type="button" class="cd-rep" data-id="' + m.dataset.id + '">⚑ Report message</button>');
    });
    w.el.addEventListener('submit', function (e) {
      e.preventDefault();
      var t = w.el.querySelector('textarea'), body = t.value.trim(); if (!body || w.sending) return;
      w.sending = true;
      OS.api('POST', '/api/messages/' + encodeURIComponent(u), { body: body }).then(function (m) {
        t.value = ''; t.style.height = ''; add(u, m);
      }).catch(function (err) { OS.toast(err.message); }).then(function () { w.sending = false; t.focus(); });
    });
    w.el.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'TEXTAREA' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); w.el.querySelector('form').requestSubmit(); }
      if (e.key === 'Escape') closeWin(u);
    });
    w.el.addEventListener('input', function (e) { if (e.target.tagName === 'TEXTAREA') { e.target.style.height = 'auto'; e.target.style.height = Math.min(110, e.target.scrollHeight) + 'px'; } });
    w.el.addEventListener('focusin', function () { markRead(u); });
  }
  function add(u, m) {
    var w = wins[u]; if (!w || w.msgs.some(function (x) { return x.id === m.id; })) return;
    w.msgs.push(m); renderMsgs(u, m.from === OS.me.id);
  }
  function markRead(u) {
    var w = wins[u]; if (!w || w.min || document.visibilityState !== 'visible') return;
    var f = friend(u); if (f && !f.unread && !w.msgs.some(function (m) { return m.from !== OS.me.id && !m.readAt; })) return;
    OS.api('POST', '/api/messages/' + encodeURIComponent(u) + '/read').then(function (r) {
      if (f) f.unread = 0; renderBar(); renderList(); renderHead(u); if (r.read) OS.badges();
    }).catch(function () {});
  }

  // ── live updates ──
  OS.on('message', function (m) {
    var other = m.user && m.user.username, mine = m.from === OS.me.id; if (!other) return;
    if (wins[other]) { add(other, m); if (!mine) markRead(other); }
    else if (!mine) {
      if (mobile()) OS.toast('New message from @' + other);
      else openWin(other, {}); // pops up, like a chat app
    }
    if (!mine) { var f = friend(other); if (f && !(wins[other] && !wins[other].min && document.visibilityState === 'visible')) f.unread = (f.unread || 0) + 1; }
    previews[other] = m; renderBar(); renderList(); if (wins[other]) renderHead(other);
  });
  OS.on('read', function (r) {
    Object.keys(wins).forEach(function (u) {
      var w = wins[u]; if (!w.user || r.by !== w.user.id) return;
      w.msgs.forEach(function (m) { if (m.from === OS.me.id && !m.readAt) m.readAt = r.at; }); renderMsgs(u);
    });
  });
  OS.on('presence', function (p) {
    friends.forEach(function (f) { if (f.id === p.id) f.online = p.online; });
    renderBar(); renderList(); Object.keys(wins).forEach(renderHead);
  });
  OS.on('friends', function () { loadFriends(); });
  document.addEventListener('visibilitychange', function () { Object.keys(wins).forEach(markRead); });

  // ── start: restore windows from the last page ──
  var st = load();
  loadFriends().then(function () {
    (st.open || []).slice(-MAX_WINDOWS).forEach(function (o) { if (!mobile() || !o.min) openWin(o.u, { min: o.min || mobile() }); });
    if (st.panel && !mobile()) togglePanel(true);
  });
})();
