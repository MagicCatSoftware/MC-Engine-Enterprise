// admin.our-stuff.ca — client. Hash routes: #/ #/reports #/users #/users/<id> #/ip-bans #/staff #/log
(function () {
  'use strict';
  var ME = null, CAN = {}, MY_NET = '', SITE = 'https://our-stuff.ca';
  var app = document.getElementById('app');
  var LEAF = '<svg viewBox="-2015 -2000 4030 4030" aria-hidden="true"><path d="m-90 2030 45-863a95 95 0 0 0-111-98l-859 151 116-320a65 65 0 0 0-20-73l-941-762 212-99a65 65 0 0 0 34-79l-186-572 542 115a65 65 0 0 0 73-38l105-247 423 454a65 65 0 0 0 111-57l-204-1052 327 189a65 65 0 0 0 91-27l332-652 332 652a65 65 0 0 0 91 27l327-189-204 1052a65 65 0 0 0 111 57l423-454 105 247a65 65 0 0 0 73 38l542-115-186 572a65 65 0 0 0 34 79l212 99-941 762a65 65 0 0 0-20 73l116 320-859-151a95 95 0 0 0-111 98l45 863z"/></svg>';
  var G = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
  var REASONS = { spam: 'Spam or scam', harassment: 'Harassment or bullying', hate: 'Hate speech or symbols', sexual: 'Nudity or sexual content', violence: 'Violence or threats', impersonation: 'Impersonation', copyright: 'Copyright', other: 'Something else' };
  var ROLE = { superadmin: 'Super admin', admin: 'Admin', moderator: 'Moderator', user: 'Member' };
  var DURATIONS = [['1', '1 day'], ['3', '3 days'], ['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['0', 'Permanently']];
  var WARN_TEMPLATES = [
    ['Be respectful', 'Please keep conversations on our-stuff.ca respectful. Messages that insult, harass or threaten other people aren’t allowed.'],
    ['Spam', 'Please don’t send spam, repeated messages or unwanted promotions to other members.'],
    ['Profile content', 'Your profile contains content that isn’t allowed on our-stuff.ca. Please remove it from your page in Magic Cat Engine.'],
    ['Impersonation', 'Please don’t pretend to be another person or organisation on our-stuff.ca.'],
  ];

  // ── helpers ──
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function api(method, url, body) {
    return fetch('/api' + url, { method: method, credentials: 'same-origin', headers: Object.assign({ 'X-Admin': '1' }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (r.status === 401) { ME = null; renderLogin(); throw new Error('Please sign in again'); }
          if (!r.ok) throw new Error(j.error || 'Request failed');
          return j;
        });
      });
  }
  function toast(t) { var el = document.getElementById('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('show'); }, 2800); }
  function when(d) { if (!d) return '—'; var t = new Date(d); return t.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: t.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) + ', ' + t.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
  function ago(d) { if (!d) return 'never'; var s = (Date.now() - new Date(d)) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; if (s < 2592000) return Math.floor(s / 86400) + ' days ago'; return new Date(d).toLocaleDateString(); }
  function until(u) { return u === 'permanent' ? 'permanently' : 'until ' + when(u); }
  function av(u, cls) {
    var i = esc(((u.name || u.username || u.email || '?').trim()[0] || '?').toUpperCase());
    return u.picture ? '<img class="av ' + (cls || '') + '" src="' + esc(u.picture) + '" alt="" referrerpolicy="no-referrer">' : '<span class="av ' + (cls || '') + '">' + i + '</span>';
  }
  function who(u) { return '<span class="who">' + av(u) + '<span style="min-width:0"><span class="nm">' + esc(u.name || u.email) + '</span><br><span class="un">' + (u.username ? '@' + esc(u.username) : esc(u.email)) + '</span></span></span>'; }
  function badges(u) {
    return (u.role !== 'user' ? '<span class="pill role">' + ROLE[u.role] + '</span> ' : '') +
      (u.banned ? '<span class="pill bad">Banned ' + (u.bannedUntil === 'permanent' ? 'permanently' : 'until ' + new Date(u.bannedUntil).toLocaleDateString()) + '</span> ' : '') +
      (u.openReports ? '<span class="pill warn">' + u.openReports + ' open report' + (u.openReports > 1 ? 's' : '') + '</span> ' : '') +
      (u.warnings ? '<span class="pill dim">' + u.warnings + ' warning' + (u.warnings > 1 ? 's' : '') + '</span>' : '');
  }
  function durationSelect(name) { return '<select name="' + name + '">' + DURATIONS.map(function (d) { return '<option value="' + d[0] + '"' + (d[0] === '7' ? ' selected' : '') + '>' + d[1] + '</option>'; }).join('') + '</select>'; }

  // A form in a modal: onSubmit(form) returns a promise; resolves -> close + done()
  function modal(html, onSubmit, done) {
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<form class="box">' + html + '<div class="err"></div><div class="acts"><button type="button" class="btn ghost" data-x>Cancel</button><button class="btn' + (/data-danger/.test(html) ? ' danger' : '') + '" data-go>' + ((html.match(/data-submit="([^"]+)"/) || [])[1] || 'Save') + '</button></div></form>';
    document.body.appendChild(m);
    var form = m.firstChild, close = function () { m.remove(); };
    m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('[data-x]')) close(); });
    document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
    form.addEventListener('submit', function (e) {
      e.preventDefault(); var b = form.querySelector('[data-go]'); b.disabled = true;
      onSubmit(form).then(function (r) { close(); if (done) done(r); }, function (err) { form.querySelector('.err').textContent = err.message; b.disabled = false; });
    });
    var first = form.querySelector('textarea,input,select'); if (first) first.focus();
    return form;
  }
  function warnUser(u, flagId, done) {
    var f = modal('<h2>Warn ' + esc(u.username ? '@' + u.username : u.name) + '</h2><p class="muted">They’ll see this message the next time they visit our-stuff.ca, and have to tap “I understand”.</p>' +
      '<label>Message</label><textarea name="message" rows="5" maxlength="2000" required></textarea><div class="tpls">' + WARN_TEMPLATES.map(function (t, i) { return '<button type="button" data-t="' + i + '">' + esc(t[0]) + '</button>'; }).join('') + '</div><span data-submit="Send warning"></span>',
      function (form) { return api('POST', '/users/' + u.id + '/warn', { message: form.message.value, flagId: flagId }); },
      function () { toast('Warning sent'); done(); });
    f.querySelector('.tpls').addEventListener('click', function (e) { var b = e.target.closest('[data-t]'); if (b) f.message.value = WARN_TEMPLATES[+b.dataset.t][1]; });
  }
  function banUser(u, flagId, done) {
    modal('<h2>Ban ' + esc(u.username ? '@' + u.username : u.name) + '</h2><p class="muted">They’re signed out of our-stuff.ca and magiccatengine.com, can’t sign back in, and their profile is hidden. They see the reason you give.</p>' +
      '<label>How long</label>' + durationSelect('days') + '<label>Reason (shown to them)</label><input name="reason" maxlength="300" required placeholder="e.g. Harassing other members"><span data-submit="Ban account" data-danger></span>',
      function (form) { return api('POST', '/users/' + u.id + '/ban', { days: form.days.value, reason: form.reason.value, flagId: flagId }); },
      function () { toast('Account banned'); done(); });
  }
  function hideStation(s, done) {
    modal('<h2>Hide “' + esc(s.name) + '”</h2><p class="muted">The station goes off the air for everyone and leaves the Radio page. The person who runs it sees your reason. To bring it back, open the station and press “Bring back”.</p>' +
      '<label>Reason (the person who runs it sees it)</label><input name="reason" maxlength="300" required placeholder="e.g. Plays music without permission"><span data-submit="Hide station" data-danger></span>',
      function (form) { return api('POST', '/stations/' + s.id + '/hide', { reason: form.reason.value }); },
      function () { toast('Hidden'); refreshCount(); done(); });
  }
  function hideStream(s, done) {
    modal('<h2>Hide “' + esc(s.name) + '”</h2><p class="muted">If it’s live, it stops for everyone. It leaves the Streams page. The person who runs it sees your reason. To bring it back, open the stream and press “Bring back”.</p>' +
      '<label>Reason (the person who runs it sees it)</label><input name="reason" maxlength="300" required placeholder="e.g. Shows a film without permission"><span data-submit="Hide stream" data-danger></span>',
      function (form) { return api('POST', '/streams/' + s.id + '/hide', { reason: form.reason.value }); },
      function () { toast('Hidden'); refreshCount(); done(); });
  }
  function hideRoom(r, done) {
    modal('<h2>Hide “' + esc(r.name) + '”</h2><p class="muted">The chatroom closes for everyone in it and leaves the library. The person who runs it sees your reason. To bring it back, open the room and press “Bring back”.</p>' +
      '<label>Reason (the person who runs it sees it)</label><input name="reason" maxlength="300" required placeholder="e.g. Set up to harass another member"><span data-submit="Hide chatroom" data-danger></span>',
      function (form) { return api('POST', '/rooms/' + r.id + '/hide', { reason: form.reason.value }); },
      function () { toast('Hidden'); refreshCount(); done(); });
  }
  function hidePage(p, done) {
    var what = p.kind === 'business' ? 'business' : p.kind === 'post' ? 'post' : 'page';
    modal('<h2>Hide “' + esc(p.name) + '”</h2><p class="muted">The ' + what + ' disappears from our-stuff.ca, the directory and search. Its owner still sees it, with your reason, and can appeal. Open reports about it are closed.</p>' +
      '<label>Reason (the owner sees it)</label><input name="reason" maxlength="300" required placeholder="e.g. Sells counterfeit goods (rule 24)"><span data-submit="Hide ' + what + '" data-danger></span>',
      function (form) { return api('POST', '/pages/' + p.id + '/hide', { hidden: true, reason: form.reason.value }); },
      function () { toast('Hidden'); refreshCount(); done(); });
  }
  function banIp(prefill, done) {
    modal('<h2>Ban an IP address</h2><p class="muted">Everyone on this network is blocked from our-stuff.ca and magiccatengine.com. Phone and home IPv6 addresses are banned by their /64 block. Staff are never blocked.</p>' +
      '<label>IP address</label><input name="ip" required value="' + esc(prefill || '') + '" placeholder="203.0.113.7 or 2001:db8::1">' +
      '<label>How long</label>' + durationSelect('days') + '<label>Reason</label><input name="reason" maxlength="300" placeholder="e.g. Ban evasion"><span data-submit="Ban IP" data-danger></span>',
      function (form) { return api('POST', '/ip-bans', { ip: form.ip.value, days: form.days.value, reason: form.reason.value }); },
      function (r) { toast('Banned ' + r.ip); done(); });
  }

  // ── shell ──
  var NAV = [['#/', 'Dashboard'], ['#/reports', 'Reports'], ['#/appeals', 'Appeals'], ['#/users', 'Users'], ['#/ip-bans', 'IP bans'], ['#/staff', 'Staff'], ['#/log', 'Audit log']];
  function shell() {
    app.innerHTML = '<div class="shell"><aside class="side"><a class="brand" href="#/"><span class="mk">' + LEAF + '</span><span><b>our-stuff<span>.ca</span></b><small>Admin</small></span></a>' +
      '<nav class="nav">' + NAV.map(function (n) { return '<a href="' + n[0] + '" data-nav="' + n[0] + '">' + n[1] + (n[1] === 'Reports' ? '<span class="n" id="nrep"></span>' : n[1] === 'Appeals' ? '<span class="n" id="napp"></span>' : '') + '</a>'; }).join('') + '</nav>' +
      '<div class="me">' + av(ME) + '<div class="who"><b>' + esc(ME.name || ME.email) + '</b><span>' + ROLE[ME.role] + '</span></div><button id="out" title="Sign out">Sign out</button></div></aside><main class="main" id="main"></main></div>';
    document.getElementById('out').onclick = function () { api('POST', '/logout').then(function () { location.hash = ''; ME = null; renderLogin(); }); };
  }
  function setNav(h) {
    document.querySelectorAll('[data-nav]').forEach(function (a) { var n = a.dataset.nav; a.classList.toggle('on', n === '#/' ? h === '#/' : h.indexOf(n) === 0); });
  }
  function main() { return document.getElementById('main'); }
  function setCounts(s) {
    var n = document.getElementById('nrep'); if (n) n.textContent = s.openFlags || '';
    var a = document.getElementById('napp'); if (a) a.textContent = s.openAppeals || '';
  }
  function refreshCount() { api('GET', '/stats').then(setCounts).catch(function () {}); }

  function renderLogin() {
    var note = location.hash === '#signin-expired' ? 'That sign-in link expired — please try again.' : location.hash === '#signin-failed' ? 'Sign-in didn’t complete — please try again.' : '';
    app.innerHTML = '<div class="login"><div class="card"><div class="mk">' + LEAF + '</div><h1>Staff sign-in</h1><p>our-stuff.ca admin. Sign in with the Google account that has staff access.</p>' +
      '<a class="gsi" href="' + SITE + '/admin-login">' + G + '<span>Sign in with Google</span></a><div class="note">' + esc(note) + '</div></div></div>';
  }

  // ── views ──
  function dashboard() {
    main().innerHTML = '<div class="head"><h1>Dashboard</h1><p>Welcome back, ' + esc((ME.name || '').split(' ')[0] || 'there') + '.</p></div><div class="grid" id="stats"></div><div class="section"><h2>Waiting for review</h2><div class="card" id="queue"><div class="empty">Loading…</div></div></div>';
    api('GET', '/stats').then(function (s) {
      var c = [['#/reports', s.openFlags, 'Open reports', s.openFlags > 0], ['#/appeals', s.openAppeals, 'Open appeals', s.openAppeals > 0], ['#/users', s.users, 'Members'], ['#/users?filter=new', s.newUsers, 'Joined this week'], ['#/users', s.active, 'Active this week'],
        ['#/users?filter=banned', s.banned, 'Banned accounts'], ['#/ip-bans', s.ipBans, 'Banned networks'], ['#/users?filter=warned', s.warnings, 'Warnings this week'], ['#/users', s.profiles, 'Profiles built']];
      document.getElementById('stats').innerHTML = c.map(function (x) { return '<a class="card stat' + (x[3] ? ' hot' : '') + '" href="' + x[0] + '"><b>' + x[1] + '</b><span>' + x[2] + '</span></a>'; }).join('');
      setCounts(s);
    });
    api('GET', '/flags').then(function (list) {
      document.getElementById('queue').innerHTML = list.length ? list.slice(0, 5).map(repCard).join('') + (list.length > 5 ? '<div class="pad"><a class="btn ghost sm" href="#/reports">See all ' + list.length + ' open reports</a></div>' : '') : '<div class="empty">🎉 No open reports. All clear.</div>';
      wireReports(document.getElementById('queue'), list, dashboard);
    });
  }

  function repCard(f) {
    var t = f.target;
    var typeLabel = f.type === 'message' ? 'Message' : f.type === 'comment' ? 'Comment' : f.type === 'room' ? 'Chatroom' : f.type === 'station' ? 'Radio station' : f.type === 'stream' ? 'Stream' : f.type === 'streamnote' ? 'Stream chat or comment' : f.type === 'roommessage' ? 'Chatroom message' : f.type === 'page' ? (f.page && f.page.kind === 'business' ? 'Business' : f.page && f.page.kind === 'post' ? 'Post' : 'Page') : 'Profile';
    return '<div class="rep" data-id="' + f.id + '"><div><div class="top"><span class="pill ' + (f.status === 'open' ? 'warn' : 'dim') + '">' + typeLabel + '</span>' + ((f.page && f.page.hidden) || (f.room && f.room.hidden) || (f.station && f.station.hidden) || (f.stream && f.stream.hidden) ? '<span class="pill bad">hidden</span>' : '') + (f.type === 'roommessage' && f.room ? '<span class="muted small">in ' + esc(f.room.name) + '</span>' : '') + '<span class="reason">' + esc(REASONS[f.reason] || f.reason) + '</span><span class="muted small">reported ' + ago(f.createdAt) + (f.reporter ? ' by @' + esc(f.reporter.username || f.reporter.name) : '') + '</span></div>' +
      (t ? '<div style="margin-top:8px" class="row"><a href="#/users/' + t.id + '">' + who(t) + '</a>' + badges(Object.assign({}, t, { openReports: f.targetOpenReports })) + '</div>' : '<div class="muted">Account deleted</div>') + '</div><div></div>' +
      (f.snapshot ? '<div class="quote">' + esc(f.snapshot) + '</div>' : '') +
      (f.note ? '<div class="muted small" style="grid-column:1/-1">Reporter’s note: ' + esc(f.note) + '</div>' : '') +
      (f.status === 'open' ? '<div class="acts">' + (t ? '<a class="btn ghost sm" href="#/users/' + t.id + '">View user</a>' + (t.username ? '<a class="btn ghost sm" target="_blank" rel="noopener" href="' + SITE + '/' + esc(t.username) + '">Open profile ↗</a>' : '') : '') +
        (f.type === 'message' && f.messageExists ? '<button class="btn ghost sm" data-a="delmsg">Delete message</button>' : '') +
        (f.type === 'comment' && f.commentExists ? '<button class="btn ghost sm" data-a="delcom">Delete comment</button>' : '') +
        (f.type === 'roommessage' && f.roomMessageExists ? '<button class="btn ghost sm" data-a="delroom">Delete message</button>' : '') +
        (f.type === 'streamnote' && f.streamNoteExists ? '<button class="btn ghost sm" data-a="delnote">Delete message</button>' : '') +
        (f.stream ? '<a class="btn ghost sm" target="_blank" rel="noopener" href="' + esc(f.stream.url) + '">Open stream ↗</a>' + (f.stream.hidden || f.type !== 'stream' ? '' : '<button class="btn ghost sm" data-a="hidestream">Hide stream…</button>') : '') +
        (f.station ? '<a class="btn ghost sm" target="_blank" rel="noopener" href="' + esc(f.station.url) + '">Open station ↗</a>' + (f.station.hidden ? '' : '<button class="btn ghost sm" data-a="hidestation">Hide station…</button>') : '') +
        (f.room ? '<a class="btn ghost sm" target="_blank" rel="noopener" href="' + esc(f.room.url) + '">Open chatroom ↗</a>' + (f.room.hidden || f.type !== 'room' ? '' : '<button class="btn ghost sm" data-a="hideroom">Hide chatroom…</button>') : '') +
        (f.page ? '<a class="btn ghost sm" target="_blank" rel="noopener" href="' + esc(f.page.url) + '">Open ' + (f.page.kind === 'business' ? 'business' : f.page.kind === 'post' ? 'post' : 'page') + ' ↗</a>' + (f.page.hidden || f.type === 'comment' ? '' : '<button class="btn ghost sm" data-a="hidepage">Hide ' + (f.page.kind === 'business' ? 'business' : f.page.kind === 'post' ? 'post' : 'page') + '…</button>') : '') +
        (t && t.role !== 'superadmin' ? '<button class="btn ghost sm" data-a="warn">Warn…</button>' + (t.banned ? '' : '<button class="btn danger sm" data-a="ban">Ban…</button>') : '') +
        '<button class="btn sm" data-a="dismiss">Dismiss</button><button class="btn ghost sm" data-a="done">Mark handled</button></div>'
        : '<div class="acts muted small">' + (f.status === 'dismissed' ? 'Dismissed' : 'Handled') + ' by ' + esc(f.resolvedBy) + ' ' + ago(f.resolvedAt) + (f.resolution ? ' — ' + esc(f.resolution) : '') + '</div>') + '</div>';
  }
  function wireReports(root, list, again) {
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]'); if (!b) return;
      var f = list.find(function (x) { return x.id === b.closest('[data-id]').dataset.id; }); if (!f) return;
      var a = b.dataset.a;
      if (a === 'warn') return warnUser(f.target, f.id, again);
      if (a === 'hidepage') return hidePage(f.page, again);
      if (a === 'hidestream') return hideStream(f.stream, again);
      if (a === 'hidestation') return hideStation(f.station, again);
      if (a === 'hideroom') return hideRoom(f.room, again);
      if (a === 'ban') return banUser(f.target, f.id, again);
      b.disabled = true;
      var p = a === 'delmsg' ? api('POST', '/flags/' + f.id + '/delete-message') : a === 'delcom' ? api('POST', '/flags/' + f.id + '/delete-comment') : a === 'delroom' ? api('POST', '/flags/' + f.id + '/delete-room-message') : a === 'delnote' ? api('POST', '/flags/' + f.id + '/delete-stream-note') : api('POST', '/flags/' + f.id + '/resolve', { status: a === 'done' ? 'actioned' : 'dismissed' });
      p.then(function () { toast(a === 'delmsg' || a === 'delroom' || a === 'delnote' ? 'Message deleted' : a === 'delcom' ? 'Comment deleted' : a === 'done' ? 'Marked handled' : 'Report dismissed'); refreshCount(); again(); }, function (err) { toast(err.message); b.disabled = false; });
    });
  }

  function reports(params) {
    var closed = params.get('status') === 'closed';
    main().innerHTML = '<div class="head"><h1>Reports</h1><p>Profiles, messages, chatrooms and other things people reported. Oldest first, so nothing waits too long.</p></div>' +
      '<div class="tools"><div class="chips"><a class="chip' + (closed ? '' : ' on') + '" href="#/reports">Open</a><a class="chip' + (closed ? ' on' : '') + '" href="#/reports?status=closed">Handled</a></div></div><div class="card" id="reps"><div class="empty">Loading…</div></div>';
    api('GET', '/flags' + (closed ? '?status=closed' : '')).then(function (list) {
      var el = document.getElementById('reps');
      el.innerHTML = list.length ? list.map(repCard).join('') : '<div class="empty">' + (closed ? 'Nothing handled yet.' : '🎉 No open reports. All clear.') + '</div>';
      wireReports(el, list, function () { reports(params); });
    });
  }

  // ── appeals ──
  var KIND = { ban: 'Account suspension', warning: 'Warning', ip: 'Network block' };
  function appCard(a) {
    var c = a.context, decided = a.status !== 'open';
    var orig = a.kind === 'warning' ? '“' + esc(c.text) + '”'
      : 'Banned ' + (c.until === 'permanent' ? 'permanently' : c.until ? 'until ' + when(c.until) : '') + (c.reason ? ' — reason: ' + esc(c.reason) : '');
    return '<div class="rep" data-id="' + a.id + '"><div><div class="top"><span class="pill ' + (decided ? (a.status === 'overturned' ? 'ok' : 'dim') : 'warn') + '">' + KIND[a.kind] + '</span>' +
      '<span class="muted small">appealed ' + ago(a.at) + (a.earlier ? ' · appeal #' + (a.earlier + 1) + ' about this' : '') + '</span>' + (!a.active && !decided ? ' <span class="pill ok">already lifted</span>' : '') + '</div>' +
      (a.user ? '<div style="margin-top:8px" class="row"><a href="#/users/' + a.user.id + '">' + who(a.user) + '</a>' + badges(a.user) + '</div>'
        : '<div style="margin-top:8px" class="small">Network <code>' + esc(a.ip) + '</code> · ' + esc(a.email) + (a.username ? ' · says they are @' + esc(a.username) : '') + ' · <a href="#/users?q=' + encodeURIComponent(a.ip) + '">accounts on this network</a></div>') +
      '</div><div></div>' +
      '<div class="muted small" style="grid-column:1/-1">Original decision' + (c.by ? ' by ' + esc(c.by) : '') + (c.at ? ', ' + when(c.at) : '') + ': ' + orig + '</div>' +
      '<div class="quote">' + esc(a.message) + '</div>' +
      (decided ? '<div class="acts muted small"><b>' + (a.status === 'overturned' ? 'Accepted' : 'Declined') + '</b>&nbsp;by ' + esc(a.decidedBy) + ' ' + ago(a.decidedAt) + (a.response ? ' — “' + esc(a.response) + '”' : '') + '</div>'
        : '<div class="acts"><button class="btn sm" data-a="accept">Accept…</button><button class="btn ghost sm" data-a="decline">Decision stands…</button></div>') + '</div>';
  }
  function decide(a, outcome, done) {
    var undo = { ban: 'lifts the suspension — they can sign in again', warning: 'withdraws the warning', ip: 'lifts the network block' }[a.kind];
    modal(outcome === 'overturned'
      ? '<h2>Accept this appeal</h2><p class="muted">This ' + undo + ', right away. They’ll see your reply (optional).</p><label>Reply to them</label><textarea name="response" rows="4" maxlength="2000" placeholder="e.g. Thanks for explaining — we’ve looked again and lifted it."></textarea><span data-submit="Accept appeal"></span>'
      : '<h2>The decision stands</h2><p class="muted">Nothing changes. Tell them why — they’ll see your reply' + (a.kind === 'ip' ? ' on the appeal page (and you can reach them at ' + esc(a.email) + ')' : '') + '.</p><label>Reply to them</label><textarea name="response" rows="4" maxlength="2000" required placeholder="e.g. We reviewed the messages again and they break rule 2 (no bullying)."></textarea><span data-submit="Send reply"></span>',
      function (form) { return api('POST', '/appeals/' + a.id + '/decide', { outcome: outcome, response: form.response.value }); },
      function () { toast(outcome === 'overturned' ? 'Appeal accepted' : 'Reply sent — decision stands'); refreshCount(); done(); });
  }
  function wireAppeals(root, list, again) {
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]'); if (!b) return;
      var a = list.find(function (x) { return x.id === b.closest('[data-id]').dataset.id; }); if (!a) return;
      if (b.dataset.a === 'accept') decide(a, 'overturned', again);
      if (b.dataset.a === 'decline') decide(a, 'upheld', again);
    });
  }
  function appeals(params) {
    var closed = params.get('status') === 'closed';
    main().innerHTML = '<div class="head"><h1>Appeals</h1><p>People asking for another look at a warning, a suspension or a network block. Accepting one undoes the decision straight away; either way, they see your reply.</p></div>' +
      '<div class="tools"><div class="chips"><a class="chip' + (closed ? '' : ' on') + '" href="#/appeals">Open</a><a class="chip' + (closed ? ' on' : '') + '" href="#/appeals?status=closed">Decided</a></div></div><div class="card" id="apps"><div class="empty">Loading…</div></div>';
    api('GET', '/appeals' + (closed ? '?status=closed' : '')).then(function (list) {
      var el = document.getElementById('apps');
      el.innerHTML = list.length ? list.map(appCard).join('') : '<div class="empty">' + (closed ? 'No decided appeals yet.' : 'No open appeals.') + '</div>';
      wireAppeals(el, list, function () { appeals(params); });
    });
  }

  function users(params) {
    var q = params.get('q') || '', filter = params.get('filter') || 'all', page = +params.get('page') || 1;
    var F = [['all', 'Everyone'], ['reported', 'Reported'], ['banned', 'Banned'], ['warned', 'Warned'], ['staff', 'Staff'], ['new', 'New this week']];
    main().innerHTML = '<div class="head"><h1>Users</h1><p>Search by name, @username, email — or paste an IP address to see every account that used it.</p></div>' +
      '<form class="tools" id="sf"><input class="search" name="q" type="search" value="' + esc(q) + '" placeholder="Search users or an IP address" autocomplete="off"><button class="btn">Search</button></form>' +
      '<div class="chips" style="margin-bottom:12px">' + F.map(function (x) { return '<a class="chip' + (x[0] === filter ? ' on' : '') + '" href="#/users?filter=' + x[0] + (q ? '&q=' + encodeURIComponent(q) : '') + '">' + x[1] + '</a>'; }).join('') + '</div>' +
      '<div class="card tbl"><table><thead><tr><th>Member</th><th>Email</th><th>Joined</th><th>Last seen</th><th>Status</th></tr></thead><tbody id="ub"><tr><td colspan="5" class="empty">Loading…</td></tr></tbody></table></div><div class="pager" id="pg"></div>';
    document.getElementById('sf').addEventListener('submit', function (e) { e.preventDefault(); location.hash = '#/users?filter=' + filter + '&q=' + encodeURIComponent(e.target.q.value.trim()); });
    api('GET', '/users?q=' + encodeURIComponent(q) + '&filter=' + filter + '&page=' + page).then(function (r) {
      document.getElementById('ub').innerHTML = r.users.length ? r.users.map(function (u) {
        return '<tr class="link" data-u="' + u.id + '"><td>' + who(u) + '</td><td class="small">' + esc(u.email) + '</td><td class="small">' + new Date(u.createdAt).toLocaleDateString() + '</td><td class="small">' + ago(u.lastSeenAt) + '</td><td>' + (badges(u) || '<span class="pill ok">OK</span>') + '</td></tr>';
      }).join('') : '<tr><td colspan="5" class="empty">No one matches.</td></tr>';
      document.getElementById('ub').addEventListener('click', function (e) { var tr = e.target.closest('[data-u]'); if (tr) location.hash = '#/users/' + tr.dataset.u; });
      var base = '#/users?filter=' + filter + (q ? '&q=' + encodeURIComponent(q) : '') + '&page=';
      document.getElementById('pg').innerHTML = r.total + ' member' + (r.total === 1 ? '' : 's') + (r.pages > 1 ? ' · page ' + r.page + ' of ' + r.pages + (r.page > 1 ? ' <a class="btn ghost sm" href="' + base + (r.page - 1) + '">← Prev</a>' : '') + (r.page < r.pages ? ' <a class="btn ghost sm" href="' + base + (r.page + 1) + '">Next →</a>' : '') : '');
    });
  }

  function userPage(id) {
    main().innerHTML = '<div class="empty">Loading…</div>';
    api('GET', '/users/' + id).then(function (d) {
      var u = d.user, self = u.id === ME.id, higher = { superadmin: 3, admin: 2, moderator: 1, user: 0 };
      var canAct = !self && higher[ME.role] > higher[u.role];
      var again = function () { userPage(id); };
      main().innerHTML = '<p style="margin-bottom:12px"><a class="muted small" href="#/users">← Users</a></p>' +
        '<div class="card pad"><div class="uhead">' + av(u, 'lg') + '<div class="t"><h1>' + esc(u.name || u.email) + '</h1><div class="muted">' + (u.username ? '@' + esc(u.username) + ' · ' : '') + esc(u.email) + '</div><div class="row" style="margin-top:6px">' + (badges(u) || '<span class="pill ok">In good standing</span>') + '</div></div>' +
        '<div class="row">' + (d.links ? '<a class="btn ghost sm" target="_blank" rel="noopener" href="' + esc(d.links.ourstuff) + '">our-stuff.ca ↗</a><a class="btn ghost sm" target="_blank" rel="noopener" href="' + esc(d.links.mce) + '">magiccatengine.com ↗</a>' : '') + '</div></div>' +
        (u.banned ? '<div class="banbox"><b>Banned ' + until(u.bannedUntil) + '</b> by ' + esc(u.bannedBy) + '<br>Reason: ' + esc(u.banReason) + '</div>' : '') +
        '<div class="facts"><span>Joined <b>' + when(u.createdAt) + '</b></span><span>Last seen <b>' + ago(u.lastSeenAt) + '</b></span><span><b>' + d.stats.friends + '</b> friends</span><span><b>' + d.stats.messagesSent + '</b> messages sent</span><span>Profile <b>' + (d.stats.hasProfile ? 'built' : 'not built') + '</b></span><span><b>' + Number(d.stats.profileViews || 0).toLocaleString() + '</b> profile views</span><span><b>' + d.stats.reportsFiled + '</b> reports filed</span></div>' +
        (canAct ? '<div class="row" style="margin-top:16px"><button class="btn ghost" id="a-warn">Warn…</button>' + (CAN.ban ? (u.banned ? '<button class="btn" id="a-unban">Lift ban</button>' : '<button class="btn danger" id="a-ban">Ban…</button>') : '') +
          (CAN.ipban && d.ips.length ? '<button class="btn danger" id="a-ipban">Ban all their IPs…</button>' : '') +
          (CAN.roles && u.username ? '<label class="row small" style="margin-left:auto;font-weight:800">Role <select id="a-role" class="chip">' + ['user', 'moderator', 'admin'].map(function (r) { return '<option value="' + r + '"' + (u.role === r ? ' selected' : '') + '>' + ROLE[r] + '</option>'; }).join('') + '</select></label>' : '') + '</div>'
          : '<p class="muted small" style="margin-top:14px">' + (self ? 'This is your account.' : 'Only someone with a higher role can act on this account.') + '</p>') + '</div>' +
        '<div class="cols"><div><h2 style="margin-bottom:8px">Reports about them</h2><div class="card" id="u-reps">' + (d.reports.length ? d.reports.map(repCard).join('') : '<div class="empty">No reports.</div>') + '</div></div>' +
        '<div><h2 style="margin-bottom:8px">Warnings</h2><div class="card list">' + (d.warnings.length ? d.warnings.map(function (w) { return '<div><div class="small muted">' + when(w.at) + ' · by ' + esc(w.by) + ' · ' + (w.rescindedAt ? '<span class="pill ok">withdrawn after appeal</span>' : w.acknowledgedAt ? 'seen ' + ago(w.acknowledgedAt) : '<b>not seen yet</b>') + '</div><div' + (w.rescindedAt ? ' style="text-decoration:line-through;color:#999"' : '') + '>' + esc(w.message) + '</div></div>'; }).join('') : '<div class="empty">No warnings.</div>') + '</div></div></div>' +
        (d.pages.length ? '<div class="section"><h2>Pages & businesses</h2><div class="card tbl"><table><thead><tr><th>Name</th><th>Kind</th><th>Followers</th><th>Views</th><th></th></tr></thead><tbody id="u-pages">' +
          d.pages.map(function (p) { return '<tr data-pid="' + p.id + '"><td><a target="_blank" rel="noopener" href="' + esc(p.url) + '">' + esc(p.name) + ' ↗</a>' + (p.hidden ? ' <span class="pill bad">hidden</span>' : '') + '</td><td>' + (p.kind === 'business' ? 'Business' : p.kind === 'article' ? 'Article' : p.kind === 'game' ? 'Game' : p.kind === 'post' ? 'Post' : 'Page') + '</td><td>' + p.followers + '</td><td>' + p.views + '</td>' +
            '<td>' + (p.hidden ? '<button class="btn ghost sm" data-unhide>Unhide</button>' : '<button class="btn ghost sm" data-hide>Hide…</button>') + '</td></tr>'; }).join('') + '</tbody></table></div></div>' : '') +
        (d.appeals.length ? '<div class="section"><h2>Appeals</h2><div class="card" id="u-apps">' + d.appeals.map(appCard).join('') + '</div></div>' : '') +
        (CAN.deleteAccounts && !self ? '<div class="section"><h2>Delete account</h2><div class="card pad dangerzone"><p>Permanently deletes this account on our-stuff.ca and magiccatengine.com — their profile, projects, Flash2 movies, pages and businesses, uploads, friends, messages, likes, follows, reports and appeals. Any subscription is cancelled. A backup is saved on the server; IP bans stay.</p><button class="btn danger" id="a-delete">Delete this account…</button></div></div>' : '') +
        '<div class="section"><h2>Networks they’ve used</h2><p class="muted small" style="margin-bottom:8px">IP addresses seen on their account (IPv6 grouped by /64). “Other accounts” helps spot ban evasion.</p><div class="card tbl"><table><thead><tr><th>IP / network</th><th>Site</th><th>First seen</th><th>Last seen</th><th>Other accounts</th><th></th></tr></thead><tbody id="u-ips">' +
        (d.ips.length ? d.ips.map(function (i) {
          return '<tr><td><code>' + esc(i.ip) + '</code>' + (i.ip === MY_NET ? ' <span class="pill dim">your network</span>' : '') + '</td><td class="small">' + esc(i.site) + '</td><td class="small">' + when(i.first) + '</td><td class="small">' + ago(i.last) + '</td>' +
            '<td>' + (i.otherAccounts ? '<a href="#/users?q=' + encodeURIComponent(i.ip) + '">' + i.otherAccounts + ' other</a>' : '<span class="muted">none</span>') + '</td>' +
            '<td>' + (i.banned ? '<span class="pill bad">Banned ' + (i.banned.until === 'permanent' ? 'permanently' : 'until ' + new Date(i.banned.until).toLocaleDateString()) + '</span>' : CAN.ipban && canAct && i.ip !== MY_NET ? '<button class="btn ghost sm" data-ip="' + esc(i.ip) + '">Ban IP…</button>' : '') + '</td></tr>';
        }).join('') : '<tr><td colspan="6" class="empty">No networks recorded yet (they haven’t visited since tracking started).</td></tr>') + '</tbody></table></div></div>';
      wireReports(document.getElementById('u-reps'), d.reports, again);
      if (document.getElementById('u-apps')) wireAppeals(document.getElementById('u-apps'), d.appeals, again);
      var up = document.getElementById('u-pages');
      if (up) up.addEventListener('click', function (e) {
        var row = e.target.closest('[data-pid]'); if (!row) return;
        var p = d.pages.find(function (x) { return x.id === row.dataset.pid; });
        if (e.target.closest('[data-hide]')) hidePage(p, again);
        if (e.target.closest('[data-unhide]')) api('POST', '/pages/' + p.id + '/hide', { hidden: false }).then(function () { toast('Visible again'); again(); }, function (x) { toast(x.message); });
      });
      var on = function (sel, fn) { var el = document.getElementById(sel); if (el) el.onclick = fn; };
      on('a-warn', function () { warnUser(u, null, again); });
      on('a-ban', function () { banUser(u, null, again); });
      on('a-unban', function () { api('POST', '/users/' + u.id + '/unban').then(function () { toast('Ban lifted'); again(); }, function (e) { toast(e.message); }); });
      on('a-ipban', function () {
        modal('<h2>Ban all of ' + esc(u.username ? '@' + u.username : u.name) + '’s networks</h2><p class="muted">Blocks the ' + d.ips.length + ' network' + (d.ips.length > 1 ? 's' : '') + ' listed below from both sites — everyone on them, not just this account. Use for ban evasion. Your own network is skipped.</p>' +
          '<label>How long</label>' + durationSelect('days') + '<label>Reason</label><input name="reason" maxlength="300" value="Ban evasion"><span data-submit="Ban networks" data-danger></span>',
          function (form) { return api('POST', '/users/' + u.id + '/ban-ips', { days: form.days.value, reason: form.reason.value }); },
          function (r) { toast('Banned ' + r.banned + ' network' + (r.banned === 1 ? '' : 's') + (r.skippedOwn ? ' (skipped yours)' : '')); again(); });
      });
      on('a-delete', function () {
        var handle = u.username ? '@' + u.username : u.email;
        modal('<h2>Delete ' + esc(handle) + '?</h2><p class="muted">This removes <b>' + esc(u.name || u.email) + '</b> and everything they’ve made, on both sites' + (d.pages.length ? ', including ' + d.pages.length + ' page' + (d.pages.length > 1 ? 's' : '') + '/business' + (d.pages.length > 1 ? 'es' : '') : '') + '. Their username becomes free again. This can’t be undone from here.</p>' +
          '<label>Type <b>' + esc(handle) + '</b> to confirm</label><input name="confirm" autocomplete="off" required><span data-submit="Delete account" data-danger></span>',
          function (form) { return api('POST', '/users/' + u.id + '/delete', { confirm: form.confirm.value }); },
          function () { toast(handle + ' deleted'); location.hash = '#/users'; });
      });
      var sel = document.getElementById('a-role');
      if (sel) sel.onchange = function () { api('POST', '/users/' + u.id + '/role', { role: sel.value }).then(function () { toast('Role updated'); again(); }, function (e) { toast(e.message); again(); }); };
      document.getElementById('u-ips').addEventListener('click', function (e) { var b = e.target.closest('[data-ip]'); if (b) banIp(b.dataset.ip, again); });
    }, function (e) { main().innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  }

  function ipBans() {
    main().innerHTML = '<div class="head"><h1>IP bans</h1><p>Banned networks can’t use our-stuff.ca or magiccatengine.com at all. Staff are never blocked, and you can’t ban the network you’re on.</p>' + (CAN.ipban ? '<button class="btn danger" id="add">Ban an IP…</button>' : '') + '</div>' +
      '<div class="card tbl"><table><thead><tr><th>IP / network</th><th>Reason</th><th>Banned</th><th>By</th><th>Accounts seen</th><th></th></tr></thead><tbody id="ib"><tr><td colspan="6" class="empty">Loading…</td></tr></tbody></table></div>';
    var add = document.getElementById('add'); if (add) add.onclick = function () { banIp('', ipBans); };
    api('GET', '/ip-bans').then(function (list) {
      var tb = document.getElementById('ib');
      tb.innerHTML = list.length ? list.map(function (b) {
        return '<tr data-id="' + b.id + '"><td><code>' + esc(b.ip) + '</code>' + (b.user ? '<div class="small muted">from ' + esc(b.user) + '</div>' : '') + '</td><td>' + esc(b.reason) + '</td><td class="small">' + (b.until === 'permanent' ? 'Permanently' : 'Until ' + when(b.until)) + '<div class="muted">' + ago(b.at) + '</div></td><td class="small">' + esc(b.by) + '</td>' +
          '<td>' + (b.accounts ? '<a href="#/users?q=' + encodeURIComponent(b.ip) + '">' + b.accounts + '</a>' : '0') + '</td><td>' + (CAN.ipban ? '<button class="btn ghost sm" data-del>Lift</button>' : '') + '</td></tr>';
      }).join('') : '<tr><td colspan="6" class="empty">No banned networks.</td></tr>';
      tb.addEventListener('click', function (e) {
        var b = e.target.closest('[data-del]'); if (!b) return; b.disabled = true;
        api('DELETE', '/ip-bans/' + b.closest('[data-id]').dataset.id).then(function () { toast('IP ban lifted'); ipBans(); }, function (err) { toast(err.message); b.disabled = false; });
      });
    });
  }

  function staff() {
    main().innerHTML = '<div class="head"><h1>Staff</h1><p><b>Moderators</b> handle reports, warnings and account bans. <b>Admins</b> can also ban IP addresses. <b>Super admins</b> can do everything, including changing roles — open someone’s page under Users to change theirs.</p></div><div class="card tbl"><table><thead><tr><th>Member</th><th>Role</th><th>Email</th><th>Last seen</th></tr></thead><tbody id="sb"></tbody></table></div>';
    api('GET', '/staff').then(function (list) {
      document.getElementById('sb').innerHTML = list.map(function (u) { return '<tr class="link" data-u="' + u.id + '"><td>' + who(u) + '</td><td><span class="pill role">' + ROLE[u.role] + '</span></td><td class="small">' + esc(u.email) + '</td><td class="small">' + ago(u.lastSeenAt) + '</td></tr>'; }).join('');
      document.getElementById('sb').addEventListener('click', function (e) { var tr = e.target.closest('[data-u]'); if (tr) location.hash = '#/users/' + tr.dataset.u; });
    });
  }

  function log(params) {
    var page = +params.get('page') || 1;
    main().innerHTML = '<div class="head"><h1>Audit log</h1><p>Everything staff have done, newest first.</p></div><div class="card tbl"><table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>On</th><th>Details</th></tr></thead><tbody id="lb"><tr><td colspan="5" class="empty">Loading…</td></tr></tbody></table></div><div class="pager" id="pg"></div>';
    api('GET', '/log?page=' + page).then(function (rows) {
      document.getElementById('lb').innerHTML = rows.length ? rows.map(function (r) { return '<tr><td class="small">' + when(r.at) + '</td><td class="small">' + esc(r.by) + '</td><td><span class="pill dim">' + esc(r.action) + '</span></td><td class="small">' + esc(r.target) + '</td><td class="small">' + esc(r.details) + '</td></tr>'; }).join('') : '<tr><td colspan="5" class="empty">Nothing yet.</td></tr>';
      document.getElementById('pg').innerHTML = (page > 1 ? '<a class="btn ghost sm" href="#/log?page=' + (page - 1) + '">← Newer</a>' : '') + (rows.length === 100 ? '<a class="btn ghost sm" href="#/log?page=' + (page + 1) + '">Older →</a>' : '');
    });
  }

  // ── router ──
  function route() {
    if (!ME) return;
    var h = location.hash || '#/', parts = h.split('?'), path = parts[0], params = new URLSearchParams(parts[1] || '');
    if (!document.getElementById('main')) shell();
    setNav(path);
    var m = path.match(/^#\/users\/([a-f0-9]{24})$/);
    if (m) userPage(m[1]);
    else if (path === '#/reports') reports(params);
    else if (path === '#/appeals') appeals(params);
    else if (path === '#/users') users(params);
    else if (path === '#/ip-bans') ipBans();
    else if (path === '#/staff') staff();
    else if (path === '#/log') log(params);
    else dashboard();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  fetch('/api/me', { credentials: 'same-origin' }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (x) {
    if (x.j && x.j.signin) SITE = x.j.signin.replace(/\/admin-login$/, '');
    if (!x.ok) return renderLogin();
    ME = x.j.user; CAN = x.j.can; MY_NET = x.j.myNetwork; SITE = x.j.site || SITE;
    if (/^#signin/.test(location.hash)) location.hash = '#/';
    route(); refreshCount(); setInterval(refreshCount, 60000);
  }, renderLogin);
})();
