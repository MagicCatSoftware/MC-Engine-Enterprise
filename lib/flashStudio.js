// The Flash2 studio as each site serves it. data/flicker-studio.html is the editor itself (one file);
// this adds the site's cloud bar (save to the account, My movies, publish + embed code) and, for
// our-stuff.ca, its own look: white panels, black type and our-stuff red.
//   magiccatengine.com/flash  -> studioPage('mce')       (server.js)
//   our-stuff.ca/flash        -> studioPage('ourstuff')  (ourstuff/flash.js)
// Both save to the same FlashMovie collection through /api/flash (routes/flash.js), so a movie made
// on one site opens on the other, and our-stuff.ca lists them in "Your apps".
const fs   = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'data', 'flicker-studio.html');
let cache = { at: 0, html: null };
function studioHTML() {
  try {
    const at = fs.statSync(FILE).mtimeMs;
    if (at !== cache.at) cache = { at, html: fs.readFileSync(FILE, 'utf8') };
    return cache.html;
  } catch { return null; }
}

const SITES = {
  mce: {
    title: 'Flash2 — Magic Cat Engine',
    site: 'Magic Cat Engine',
    brand: '<a class="mcf-brand" href="/" title="Magic Cat Engine">🐱 MCEngine</a>',
    login: '/auth/google?return=',
    headers: {},
    upload: 'form', // /api/files/upload (the account's MCEngine media storage)
    pubHint: 'In the MCEngine editor, open the Component Library (&#9707;, bottom-left) → <b>Flash Movies</b> and click this movie to drop it into your project.',
  },
  ourstuff: {
    title: 'Flash2 studio — our-stuff.ca',
    site: 'our-stuff.ca',
    brand: '<a class="osf-brand" href="/" title="our-stuff.ca home"><span class="osf-mark"><svg viewBox="-2015 -2000 4030 4030" aria-hidden="true"><path d="m-90 2030 45-863a95 95 0 0 0-111-98l-859 151 116-320a65 65 0 0 0-20-73l-941-762 212-99a65 65 0 0 0 34-79l-186-572 542 115a65 65 0 0 0 73-38l105-247 423 454a65 65 0 0 0 111-57l-204-1052 327 189a65 65 0 0 0 91-27l332-652 332 652a65 65 0 0 0 91 27l327-189-204 1052a65 65 0 0 0 111 57l423-454 105 247a65 65 0 0 0 73 38l542-115-186 572a65 65 0 0 0 34 79l212 99-941 762a65 65 0 0 0-20 73l116 320-859-151a95 95 0 0 0-111 98l45 863z"/></svg></span><span class="osf-word">our-stuff<i>.ca</i></span></a>',
    login: '/login?return=',
    headers: { 'X-OurStuff': '1' }, // our-stuff.ca's guard against other sites posting (server.js)
    upload: 'raw',  // /api/flash/file (ourstuff/pages.js), into the same media folder
    share: '/posts/new?movie=',
    apps: '/apps/',
    pubHint: 'Your movie is also in <a href="/apps/mine" target="_blank" rel="noopener">Your apps</a>. Put it in a post and everyone on our-stuff.ca can watch it in their feed.',
  },
};

function cloudBarHTML(siteKey) {
  const S = SITES[siteKey];
  const cfg = { site: S.site, login: S.login, headers: S.headers, upload: S.upload, share: S.share || '', apps: S.apps || '' };
  // our-stuff.ca: opened from the post box (/flash?for=post.<box>), Publish hands the movie back to that post box
  const postBox = S.share ? `<div id="mcf-post" style="display:none;margin-bottom:14px;padding:12px 14px;border:2px solid var(--accent);border-radius:10px"><div id="mcf-post-msg" style="font-weight:700;margin-bottom:10px"></div><button class="btn primary" id="mcf-back">Back to my post</button></div>` : '';
  return `
<style>
  header>*,#tlbar>*{flex:none} /* (squeezed on phones, they ran into each other: the bars scroll instead) */
  header>.spacer{flex:1}
  @media (max-width:1700px){#docinfo{display:none}}
  @media (max-width:1500px){.mcf-status{display:none}}
  .mcf-brand{color:#a78bfa;text-decoration:none;font-weight:800;margin-right:4px;white-space:nowrap}
  .mcf-brand:hover{color:#c4b5fd}
  .mcf-status{color:var(--dim);font-size:12px;white-space:nowrap}
  .mcf-row{display:flex;align-items:center;gap:8px;padding:9px 14px;border-bottom:1px solid var(--line)}
  .mcf-row .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}
  .mcf-row .nm:hover{color:#fff}
  .mcf-row .when{color:var(--dim);font-size:11px;white-space:nowrap}
  .mcf-pub{font-size:10px;padding:1px 6px;border-radius:4px;background:#1d3a2e;color:var(--ok);border:1px solid #2b5a45}
  #mcf-list{overflow-y:auto;max-height:60vh}
  #mcf-embed textarea{width:100%;min-height:70px;margin-top:6px}
  #mcf-embed a:not(.btn){color:var(--ink)}
  #mcf-embed a.btn{text-decoration:none;color:var(--ink)}#mcf-embed a.btn.primary{color:#fff}
  .mcf-empty{padding:28px;text-align:center;color:var(--dim)}
</style>
<div class="modal" id="mcf-movies"><div class="card" style="width:min(640px,100%)">
  <div class="top"><b>My movies</b><button class="btn" id="mcf-close">Close</button></div>
  <div id="mcf-list"></div>
</div></div>
<div class="modal" id="mcf-publish"><div class="card" style="width:min(640px,100%)">
  <div class="top"><b id="mcf-pub-title">Publish</b><button class="btn" id="mcf-unpub">Unpublish</button><button class="btn" id="mcf-pub-close">Close</button></div>
  <div id="mcf-embed" style="padding:14px">
    ${postBox}
    ${S.share ? '<div id="mcf-shares" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px"><a class="btn primary" id="mcf-share" target="_blank" rel="noopener">Share it in a post</a><a class="btn" id="mcf-app" target="_blank" rel="noopener">Open it in Your apps</a></div>' : ''}
    <div class="hint">Anyone with the link can watch it:</div>
    <div style="display:flex;gap:6px;margin-top:6px"><input type="text" id="mcf-link" readonly><a class="btn" id="mcf-open" target="_blank" rel="noopener">Open</a></div>
    <div class="hint" style="margin-top:14px">Embed it in any site:</div>
    <textarea id="mcf-iframe" class="code" readonly spellcheck="false"></textarea>
    <div class="hint" style="margin-top:14px">${S.pubHint}</div>
  </div>
</div></div>
<script>
(function () {
  var FS = window.FlickerStudio, $ = function (s) { return document.querySelector(s); }, CFG = ${JSON.stringify(cfg).replace(/</g, '\\u003c')};
  if (!FS) return;
  var me = null, movieId = new URLSearchParams(location.search).get('movie'), dirty = false, saving = false, published = false;
  // made for a post: the post box that opened this tab is waiting for the movie (see ourstuff/public/posts.js)
  var forPost = (new URLSearchParams(location.search).get('for') || '').match(/^post\.([A-Za-z0-9]{6,40})$/), postTo = CFG.share && forPost ? forPost[1] : '';
  var chan = null, postSent = null, postAcked = false;
  if (postTo) { try { chan = new BroadcastChannel('os-flash2-post'); chan.onmessage = function (e) { postAck(e.data); }; } catch (x) {}
    window.addEventListener('storage', function (e) { if (e.key === 'os.flash2.ack' && e.newValue) try { postAck(JSON.parse(e.newValue)); } catch (x) {} }); }
  function postAck(d) {
    if (!d || d.ack !== postTo || !postSent || d.id !== postSent.id) return;
    postAcked = true; $('#mcf-post-msg').textContent = '✓ “' + postSent.name + '” is in your post. Go back to it and press Post.';
    $('#mcf-back').textContent = 'Back to my post'; $('#mcf-back').style.display = '';
  }
  function sendToPost(m) {
    postSent = { to: postTo, id: String(m.id), name: m.name || 'Your movie', t: Date.now() }; postAcked = false;
    $('#mcf-post').style.display = 'block'; $('#mcf-back').style.display = 'none'; $('#mcf-post-msg').textContent = 'Adding “' + postSent.name + '” to your post…';
    if (chan) chan.postMessage(postSent); else try { localStorage.setItem('os.flash2.post', JSON.stringify(postSent)); } catch (x) {}
    var sent = postSent;
    setTimeout(function () {
      if (postAcked || sent !== postSent) return; // (the post box was closed or reloaded: start a new post with it instead)
      $('#mcf-post-msg').textContent = 'Your post box isn’t open any more. Start a new post with “' + sent.name + '”:';
      $('#mcf-back').textContent = 'Put it in a new post'; $('#mcf-back').style.display = '';
    }, 1500);
  }

  function api(method, url, body) {
    var h = method === 'GET' ? {} : Object.assign({}, CFG.headers); if (body) h['Content-Type'] = 'application/json';
    return fetch(url, { method: method, credentials: 'include', headers: h, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; }); });
  }
  function canSave() { return !!me; }
  function status(t) { $('#mcf-status').textContent = t; $('#mcf-save').title = 'Save to your ' + CFG.site + ' account (Ctrl+S)' + (t ? ' · ' + t : ''); }
  function setMovie(id, isPub) {
    movieId = id; published = !!isPub;
    var u = new URL(location.href);
    if (id) u.searchParams.set('movie', id); else u.searchParams.delete('movie');
    history.replaceState({}, '', u);
    $('#mcf-publish-btn').textContent = published ? '● Published' : 'Publish';
  }

  // Header controls: the site's brand on the left, cloud actions next to Save project
  var header = document.querySelector('header');
  header.insertAdjacentHTML('afterbegin', ${JSON.stringify(S.brand)} + '<div class="sep"></div>');
  var anchor = $('#b-save');
  var html = '<div class="sep"></div>' +
    '<button class="btn" id="mcf-save" title="Save to your ' + CFG.site + ' account (Ctrl+S)">☁ Save</button>' +
    '<button class="btn" id="mcf-mine">My movies</button>' +
    '<button class="btn" id="mcf-publish-btn" title="Publish a link and embed code">Publish</button>' +
    '<span class="mcf-status" id="mcf-status"></span>';
  anchor.insertAdjacentHTML('afterend', html);

  FS.onChange = function () { if (movieId) { dirty = true; status('Unsaved changes'); } };

  // Video/audio is too big to live inside the movie: when signed in it goes to the account's
  // media storage (1 GB, shared by both sites) and the movie keeps the URL.
  // Resolves null when signed out so the studio falls back to embedding small files.
  FS.storeMedia = function (file) {
    if (!me || !/^(video|audio)[/]/.test(file.type)) return Promise.resolve(null);
    status('Uploading ' + file.name + '…');
    var req;
    if (CFG.upload === 'raw') {
      req = fetch('/api/flash/file?kind=' + file.type.split('/')[0] + '&name=' + encodeURIComponent(file.name), { method: 'POST', credentials: 'include', headers: Object.assign({ 'Content-Type': 'application/octet-stream' }, CFG.headers), body: file });
    } else {
      var fd = new FormData(); fd.append('files', file, file.name);
      req = fetch('/api/files/upload', { method: 'POST', credentials: 'include', body: fd });
    }
    return req.then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || ('Upload of ' + file.name + ' failed (HTTP ' + r.status + ')'));
        var u = CFG.upload === 'raw' ? j : j.uploaded && j.uploaded[0];
        if (!u || !u.url) throw new Error(file.name + ': this file type is not accepted for upload');
        status('Uploaded ' + file.name);
        return /^https?:/.test(u.url) ? u.url : location.origin + u.url;
      });
    });
  };

  function needAccount() {
    if (!me) { location.href = CFG.login + encodeURIComponent(location.pathname + location.search); return true; }
    if (me.hasUsername === false) { location.href = '/welcome'; return true; } // (our-stuff.ca: pick a username first)
    return false;
  }

  function save() {
    if (needAccount() || saving) return Promise.resolve(null);
    var p = FS.getProject(); saving = true; status('Saving…');
    var req = movieId ? api('PUT', '/api/flash/' + movieId, { name: p.name, data: p }) : api('POST', '/api/flash', { name: p.name, data: p });
    return req.then(function (m) { saving = false; dirty = false; setMovie(m.id, m.published); status('Saved ' + new Date().toLocaleTimeString()); FS.toast('Saved to your account'); return m; })
      .catch(function (e) { saving = false; status('Save failed'); FS.toast('Save failed: ' + e.message); return null; });
  }

  function openMovie(id) {
    status('Opening…');
    return api('GET', '/api/flash/' + id).then(function (m) {
      FS.loadProject(m.data); setMovie(m.id, m.published); dirty = false; status('Opened from cloud'); closeAll();
    }).catch(function (e) { status(''); FS.toast('Could not open: ' + e.message); setMovie(null); });
  }

  function closeAll() { document.querySelectorAll('.modal').forEach(function (m) { m.classList.remove('open'); }); }
  function esc(s) { return String(s || '').replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function showMine() {
    if (needAccount()) return;
    closeAll(); $('#mcf-movies').classList.add('open');
    var list = $('#mcf-list'); list.innerHTML = '<div class="mcf-empty">Loading…</div>';
    api('GET', '/api/flash').then(function (ms) {
      if (!ms.length) { list.innerHTML = '<div class="mcf-empty">No saved movies yet. Use ☁ Save to store this one.</div>'; return; }
      list.innerHTML = ms.map(function (m) {
        return '<div class="mcf-row" data-id="' + m.id + '"><span class="nm">' + esc(m.name) + '</span>' + (m.published ? '<span class="mcf-pub">published</span>' : '') +
          '<span class="when">' + new Date(m.updatedAt).toLocaleDateString() + '</span><button class="btn sm" data-del>Delete</button></div>';
      }).join('');
      list.querySelectorAll('.mcf-row').forEach(function (row) {
        row.querySelector('.nm').onclick = function () { openMovie(row.dataset.id); };
        var del = row.querySelector('[data-del]');
        del.onclick = function () {
          if (del.dataset.armed !== '1') { del.dataset.armed = '1'; del.textContent = 'Confirm'; return; }
          api('DELETE', '/api/flash/' + row.dataset.id).then(function () { if (row.dataset.id === movieId) setMovie(null); row.remove(); })
            .catch(function (e) { FS.toast('Could not delete: ' + e.message); del.dataset.armed = ''; del.textContent = 'Delete'; });
        };
      });
    }).catch(function (e) { list.innerHTML = '<div class="mcf-empty">' + esc(e.message) + '</div>'; });
  }

  function showPublish(m) {
    var link = location.origin + '/flash/play/' + m.id, p = FS.getProject();
    $('#mcf-pub-title').textContent = 'Published · ' + m.name;
    $('#mcf-link').value = link; $('#mcf-open').href = link;
    $('#mcf-iframe').value = '<iframe src="' + link + '" width="' + p.width + '" height="' + p.height + '" style="border:0;max-width:100%;aspect-ratio:' + p.width + ' / ' + p.height + ';height:auto" allow="autoplay; fullscreen" allowfullscreen></iframe>';
    if (CFG.share) { $('#mcf-share').href = CFG.share + m.id; $('#mcf-app').href = CFG.apps + m.id; $('#mcf-shares').style.display = postTo ? 'none' : 'flex'; }
    closeAll(); $('#mcf-publish').classList.add('open');
    if (postTo) sendToPost(m);
  }

  function publish() {
    if (needAccount()) return;
    (dirty || !movieId ? save() : Promise.resolve({ id: movieId })).then(function (m) {
      if (!m) return;
      return api('POST', '/api/flash/' + m.id + '/publish', { published: true }).then(function (r) { setMovie(r.id, true); showPublish(r); });
    }).catch(function (e) { FS.toast('Publish failed: ' + e.message); });
  }

  $('#mcf-save').onclick = save;
  $('#mcf-mine').onclick = showMine;
  $('#mcf-publish-btn').onclick = publish;
  $('#mcf-close').onclick = closeAll; $('#mcf-pub-close').onclick = closeAll;
  if (postTo) {
    $('#mcf-back').onclick = function () {
      if (!postSent) return;
      if (!postAcked) { location.href = CFG.share + encodeURIComponent(postSent.id); return; }
      try { if (window.opener) window.opener.focus(); } catch (x) {}
      window.close(); // (a tab the post box opened can close itself; otherwise say where the post is)
      setTimeout(function () { FS.toast('Your post is in the other tab — switch back to it and press Post'); }, 250);
    };
    $('#mcf-publish-btn').title = 'Publish it and put it in your post';
    setTimeout(function () { FS.toast('Making a movie for your post — press Publish when it’s ready and it goes straight into your post'); }, 600);
  }
  $('#mcf-unpub').onclick = function () {
    if (!movieId) return;
    api('POST', '/api/flash/' + movieId + '/publish', { published: false }).then(function () { setMovie(movieId, false); closeAll(); FS.toast('Unpublished — the link and embeds stop working'); })
      .catch(function (e) { FS.toast('Could not unpublish: ' + e.message); });
  };
  document.querySelectorAll('#mcf-movies, #mcf-publish').forEach(function (m) { m.addEventListener('pointerdown', function (e) { if (e.target === m) closeAll(); }); });
  window.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } }, true);
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  fetch('/api/me', { credentials: 'include' }).then(function (r) { return r.json(); }).then(function (j) {
    me = j.user;
    if (!me) status('Not signed in');
    else if (me.hasUsername === false) status('Pick a username to save');
    else status(me.name);
    if (movieId && canSave()) openMovie(movieId); else if (movieId) setMovie(null);
  }).catch(function () { status('Local autosave only'); });
})();
</script>`;
}

// ── our-stuff.ca's look: white panels, black type, our-stuff red (#d52b1e), like the rest of our-stuff.ca ──
const OS_RED = '#d52b1e', OS_RED_DARK = '#a51f16';
const OS_SKIN = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800;900&family=Fredoka:wght@600;700&display=swap">
<link rel="icon" href="/logo.svg" type="image/svg+xml">
<style>
/* our-stuff.ca skin over the Flash2 studio: white */
:root{color-scheme:light;--bg:#fff;--panel:#fff;--panel2:#f4f4f4;--line:#e3e3e3;--ink:#111;--dim:#666;--text:#111;--accent:${OS_RED};--accent2:#ef3b2c;--sel:#fde3e0;--tween:${OS_RED};--ok:#16a34a}
html,body{font-family:Nunito,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-weight:600}
header{background:#fff;box-shadow:inset 0 -3px 0 ${OS_RED};border-bottom:0}
.brand .logo{filter:none}
.brand b{background:none;-webkit-background-clip:border-box;background-clip:border-box;color:${OS_RED}}
.btn{border-radius:8px;font-weight:700;background:#fff;border-color:#d9d9d9}
@media (max-width:1760px){header .btn{padding:5px 8px;font-weight:600}header{gap:4px}.osf-word,.mcf-status{display:none}}
@media (max-width:1400px){header .btn{padding:5px 6px}header{gap:3px}header .sep{margin:0 2px}}
.btn:hover{background:#f2f2f2;border-color:#bdbdbd}
.btn.primary,.btn.primary:hover{background:${OS_RED};border-color:${OS_RED};color:#fff;font-weight:800;box-shadow:0 3px 0 ${OS_RED_DARK}}
.btn.primary:hover{filter:brightness(1.08)}
.btn.on,.tool.on,.chip.on{background:${OS_RED};border-color:${OS_RED};color:#fff}
.btn.oss{color:${OS_RED_DARK};border-color:#f3cdc7}.btn.oss:hover{color:${OS_RED}}
.tool:hover{background:#f2f2f2;color:#111}
#tools,#side,#timeline,#layers{background:#fff}
#stagewrap{background:#ececec}
input[type=text],input[type=number],select,textarea,input[type=color],#sw-width{background:#fff;border-color:#d6d6d6;color:#111}
.crumb{background:rgba(255,255,255,.94)}.crumb.cur{border-color:${OS_RED};background:#fde3e0;color:#111}
.libitem{border-bottom-color:#ececec}.libitem .ln::before{color:${OS_RED}}
.li{border-bottom-color:#efefef}.li:hover{background:#f7f7f7}.li .ic,.lthumb{background:#f1f1f1}
#lib-prev{background:#f6f6f6}#lib-prev .pn{background:rgba(255,255,255,.92)}
.lyr{border-bottom-color:#ececec}
#hud{background:rgba(255,255,255,.88)}
.modal{background:rgba(0,0,0,.42)}
.card{background:#fff;border-color:#e3e3e3;box-shadow:0 30px 80px rgba(0,0,0,.25)}
#playbox{background:#ececec}
#code-list button.on,#code-pop div.on{color:#111}
#code-list button.has::after{color:${OS_RED}}
details.api code,#code-ref button code{color:${OS_RED_DARK}}
#console .err,#code-status.bad{color:#c0362c}
#ex-hint.warn{color:#b45309}
/* the code editor itself stays dark, as code editors are, so its colours stay readable */
#code-box{background:#141519}#code-hi{color:#e4e5ea}#code-no b{background:${OS_RED}}
#code-in::selection{background:rgba(213,43,30,.45)}
#code-pop{border-color:#d6d6d6;box-shadow:0 8px 24px rgba(0,0,0,.18)}
#oss-note{background:#fff;border-color:#f3cdc7;box-shadow:0 10px 30px rgba(0,0,0,.15)}
#toast{background:#111;color:#fff;border-color:#111}
#mcf-list .mcf-row .nm:hover{color:${OS_RED}}
#mcf-list .mcf-pub{background:#fde3e0;color:${OS_RED_DARK};border-color:#f3cdc7}
.osf-brand{display:flex;align-items:center;gap:8px;text-decoration:none;color:#111;margin-right:4px;white-space:nowrap}
.osf-mark{width:28px;height:28px;border-radius:8px;background:${OS_RED};display:grid;place-items:center;transform:rotate(-7deg);box-shadow:0 2px 0 ${OS_RED_DARK};transition:transform .25s cubic-bezier(.3,1.6,.5,1);flex:none}
.osf-brand:hover .osf-mark{transform:rotate(8deg) scale(1.08)}
.osf-mark svg{width:18px;height:18px;fill:#fff}
.osf-word{font:700 17px/1 Fredoka,"Baloo 2","Trebuchet MS",system-ui,sans-serif;letter-spacing:-.2px}
.osf-word i{font-style:normal;color:${OS_RED}}
@media (prefers-reduced-motion:reduce){.osf-mark{transition:none}}
</style>
`;
// The editor paints its stage and timeline on canvases with fixed colours: recolour those two
// drawing routines only (never the player runtime, so exported movies stay exactly as made).
// One pass, so no colour is changed twice.
const CANVAS_COLOURS = {
  // stage
  '#1a1b1e': '#ececec', 'rgba(26,27,30,.62)': 'rgba(236,236,236,.72)', 'rgba(0,0,0,.55)': 'rgba(0,0,0,.18)', 'rgba(255,255,255,.12)': 'rgba(0,0,0,.14)',
  '#8f6bff': '#111111', '#c4b3ff': OS_RED_DARK, '#ef3340': OS_RED, 'rgba(239,51,64,': 'rgba(213,43,30,',
  // timeline
  '#222328': '#ffffff', '#2d2e33': '#f4f4f4', '#4a4c54': '#bdbdbd', '#8d8f98': '#8a8a8a', '#2e2026': '#fdeceb', '#383a40': '#d9d9d9', '#2e2f34': '#ececec',
  '#4b3d7a': '#f6c9c4', '#474951': '#dedede', '#36383e': '#f1f1f1', '#ececec': '#111111', '#ffbf46': '#b45309',
};
const CANVAS_RE = new RegExp(Object.keys(CANVAS_COLOURS).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
const CANVAS_PARTS = [
  ["c.setTransform(dpr, 0, 0, dpr, 0, 0); c.globalAlpha = 1; c.fillStyle = '#1a1b1e'", "if (drag && drag.mode === 'draw')"], // the stage
  ["c.fillStyle = '#222328'; c.fillRect(0, 0, W, H);", 'function scrollToFrame()'],                                         // the timeline
];
function recolourCanvas(html) {
  for (const [from, to] of CANVAS_PARTS) {
    const a = html.indexOf(from), b = a < 0 ? -1 : html.indexOf(to, a);
    if (b < 0) { console.warn('[flashStudio] canvas part not found:', from.slice(0, 40)); continue; }
    html = html.slice(0, a) + html.slice(a, b).replace(CANVAS_RE, m => CANVAS_COLOURS[m]) + html.slice(b);
  }
  return html;
}

function ourStuffSkin(html) {
  html = recolourCanvas(html)
    .replace('<stop offset="0" stop-color="#ef3340"/><stop offset="1" stop-color="#ff8a3d"/>', `<stop offset="0" stop-color="${OS_RED}"/><stop offset="1" stop-color="${OS_RED_DARK}"/>`)
    .replace('<b style="flex:1;color:#c4b3ff">', `<b style="flex:1;color:${OS_RED_DARK}">`); // a clip's name in Properties
  return html.replace('</head>', OS_SKIN + '</head>');
}

const skinned = { at: 0, html: null };
// the whole studio page for a site, or null when the editor file is missing
function studioPage(siteKey) {
  const html = studioHTML();
  if (!html) return null;
  let out = html.replace('<title>Flash2</title>', '<title>' + SITES[siteKey].title + '</title>');
  if (siteKey === 'ourstuff') {
    if (skinned.at !== cache.at) { skinned.html = ourStuffSkin(out); skinned.at = cache.at; }
    out = skinned.html;
  }
  const bar = cloudBarHTML(siteKey), i = out.lastIndexOf('</body>');
  return i < 0 ? out + bar : out.slice(0, i) + bar + out.slice(i);
}

module.exports = { studioHTML, studioPage, cloudBarHTML, SITES };
