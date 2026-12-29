// our-stuff.ca posts: the post card (front page, profiles, a post's own page) and the composer.
// Loaded before the page's own scripts; uses the shared OS helpers (views.js CLIENT) once called.
(function () {
  'use strict';
  const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.6l-1.3-1.2C5.8 15 2.6 12.1 2.6 8.5 2.6 5.6 4.9 3.4 7.7 3.4c1.6 0 3.2.8 4.3 2 1.1-1.2 2.7-2 4.3-2 2.8 0 5.1 2.2 5.1 5.1 0 3.6-3.2 6.5-8.1 10.9L12 20.6z"/></svg>';
  const MAX_WORDS = 2000, MAX_CHARS = 20000, MAX_IMAGES = 8, MAX_VIDEOS = 2, MAX_AUDIO = 3; // (checked again by the server: lib/posts.js)
  const words = s => (String(s || '').match(/\S+/g) || []).length, num = n => Number(n || 0).toLocaleString('en-CA');
  const esc = s => OS.esc(s);

  function ago(iso) {
    const s = (Date.now() - new Date(iso)) / 1000;
    if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    const d = Math.floor(s / 86400); if (d < 7) return d === 1 ? 'yesterday' : d + ' days ago';
    return new Date(iso).toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  }
  // #hashtags as links (the same rules as lib/tags.js)
  const TAG = /(^|[^\p{L}\p{N}\p{M}_&/#])#(?=[\p{N}_]*\p{L})([\p{L}\p{N}\p{M}_]{1,50})(?![\p{L}\p{N}\p{M}_])/gu;
  const tagURL = t => '/hashtag/' + encodeURIComponent(t.normalize('NFC').toLowerCase());
  function tagLinks(s) {
    let out = '', at = 0;
    for (const m of s.matchAll(TAG)) { const i = m.index + m[1].length; out += esc(s.slice(at, i)) + '<a class="htag" href="' + esc(tagURL(m[2])) + '">#' + esc(m[2]) + '</a>'; at = i + 1 + m[2].length; }
    return out + esc(s.slice(at));
  }
  const tagChips = list => (list && list.length ? '<div class="tagrow">' + list.map(t => '<a class="htag" href="' + esc(tagURL(t)) + '">#' + esc(t) + '</a>').join('') + '</div>' : '');
  // The words, safely: escaped, with web addresses made into links (line breaks are kept by the CSS)
  function textHTML(text) {
    return String(text || '').split(/(https?:\/\/[^\s<>"']+)/i).map((part, i) => {
      if (i % 2 === 0) return tagLinks(part);
      let end = /[.,;:!?)\]}…]+$/.exec(part), tail = '';
      if (end) { tail = end[0]; if (tail.includes(')') && part.slice(0, -tail.length).includes('(')) tail = tail.slice(tail.indexOf(')') + 1); part = tail ? part.slice(0, part.length - tail.length) : part; }
      const shown = part.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
      return '<a href="' + esc(part) + '" target="_blank" rel="noopener nofollow ugc">' + esc(shown.length > 48 ? shown.slice(0, 47) + '…' : shown) + '</a>' + esc(tail);
    }).join('');
  }
  function mediaHTML(media) {
    const pics = media.filter(m => m.type === 'image'), vids = media.filter(m => m.type === 'video');
    return (pics.length ? '<div class="pomedia n' + Math.min(pics.length, 3) + (pics.length > 1 && pics.length % 2 ? ' odd' : '') + '">' + pics.map((m, i) =>
        '<button type="button" class="popic" data-pic="' + esc(m.url) + '" aria-label="Open photo ' + (i + 1) + ' of ' + pics.length + '"><img src="' + esc(m.url) + '" alt="" loading="lazy"' + (pics.length === 1 ? ' width="' + m.w + '" height="' + m.h + '"' : '') + '></button>').join('') + '</div>' : '') +
      vids.map(m => '<video class="povid" src="' + esc(m.url) + '#t=0.1" controls playsinline preload="metadata" style="aspect-ratio:' + m.w + '/' + m.h + '"></video>').join('') +
      media.filter(m => m.type === 'audio').map(m => '<div class="potrack"><b>🎵 ' + esc(m.name) + '</b><audio src="' + esc(m.url) + '" controls preload="none" aria-label="' + esc(m.name) + '"></audio></div>').join('');
  }
  // one thing plays at a time
  document.addEventListener('play', e => { document.querySelectorAll('.potrack audio, .povid').forEach(x => { if (x !== e.target && !x.paused) x.pause(); }); }, true);
  function likeHTML(p) {
    const n = p.likes || 0, label = '<b data-like-count>' + num(n) + '</b> <span data-like-word>' + (n === 1 ? 'like' : 'likes') + '</span>';
    if (p.mine) return '<span class="likebtn own" title="Members who like your post">' + HEART + label + '</span>';
    if (!OS.me) return '<a class="likebtn" href="/login?return=' + encodeURIComponent(p.url) + '" title="Sign in to like this post">' + HEART + label + '</a>';
    return '<button type="button" class="likebtn' + (p.liked ? ' on' : '') + '" data-like="page" data-id="' + p.id + '" aria-pressed="' + !!p.liked + '" title="' + (p.liked ? 'You like this — click to unlike' : 'Like this') + '">' + HEART + label + '</button>';
  }
  // o: { full: the post's own page, why: label html }
  // a Flash2 app in a list: its picture and a button. (It's used on the post's or page's own page: in a list it would catch
  // the taps and swipes of someone scrolling past.)
  function appBox(p) {
    return '<a class="appbox" href="' + esc(p.url) + '"><span class="appshot ' + p.app.shape + '"><iframe src="' + esc(p.app.still) + '" loading="lazy" tabindex="-1" aria-hidden="true" scrolling="no"></iframe></span>' +
      '<span class="appsay"><span class="sub">⚡ Flash2 app</span><b>' + esc(p.app.name) + '</b><span class="btn sm primary">Open the app</span></span></a>';
  }
  function card(p, o) {
    o = o || {}; const by = p.owner || { username: '?', name: '?' }, when = new Date(p.createdAt), media = p.media || [];
    return '<article class="card fpost post" data-post="' + p.id + '">' + (o.why || '') +
      '<header class="fby"><a href="/' + esc(by.username) + '">' + OS.av({ id: '', name: by.name, username: by.username, picture: by.picture }) + '</a>' +
        '<div class="meta"><a class="pname" href="/' + esc(by.username) + '">' + esc(by.name) + '</a> <span class="puser">@' + esc(by.username) + '</span>' +
        '<div class="fwhen"><a href="' + esc(p.url) + '"><time datetime="' + when.toISOString() + '" title="' + when.toLocaleString('en-CA', { dateStyle: 'long', timeStyle: 'short' }) + '">' + ago(p.createdAt) + '</time></a>' + (p.editedAt ? ' · edited' : '') + '</div></div></header>' +
      (p.text ? '<div class="potext' + (o.full ? ' full' : '') + '">' + textHTML(p.text) + '</div>' + (o.full ? '' : '<button type="button" class="pomore" hidden>Show more</button>') : '') +
      mediaHTML(media) +
      (p.app && !o.full ? appBox(p) : p.src ? '<div class="fprev' + (p.app ? ' app-' + p.app.shape : '') + '" data-src="' + esc(p.src) + '"><a class="fposter" href="' + esc(p.url) + '"><span>⚡ ' + (p.app ? esc(p.app.name) : 'Flash2') + '</span></a></div>' +
        (o.full ? '<a class="sub pofull" href="' + esc(p.src) + '" target="_blank" rel="noopener">Open ' + (p.app ? 'the app' : 'it') + ' full screen ↗</a>' : '') : '') +
      '<footer class="ffoot">' + likeHTML(p) + '<button type="button" class="likebtn combtn" data-comments="' + p.id + '" aria-expanded="' + !!o.full + '" title="Comments"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H10l-5 4v-4H4z" stroke-linejoin="round"/></svg><b data-com-count>' + num(p.comments) + '</b> <span data-com-word>' + (p.comments === 1 ? 'comment' : 'comments') + '</span></button>' + '<span class="sub">' + num(p.views) + ' view' + (p.views === 1 ? '' : 's') + '</span>' +
        (o.full ? '' : '<a class="btn sm" href="' + esc(p.url) + '">Open →</a>') + '</footer><section class="coms" data-url="' + esc(p.url) + '" aria-label="Comments"' + (o.full ? '' : ' hidden') + '></section></article>';
  }
  // ── comments ──
  function comment(c) {
    const n = c.likes || 0, label = HEART + '<b data-like-count>' + num(n) + '</b><span data-like-word class="sr">' + (n === 1 ? 'like' : 'likes') + '</span>';
    return '<div class="com" data-com="' + c.id + '"><a href="/' + esc(c.by.username) + '">' + OS.av({ id: '', name: c.by.name, username: c.by.username, picture: c.by.picture }, 'sm') + '</a><div class="combody">' +
      '<div class="comhead"><a class="pname" href="/' + esc(c.by.username) + '">' + esc(c.by.name) + '</a> <span class="puser">@' + esc(c.by.username) + '</span> <time datetime="' + esc(c.at) + '" title="' + new Date(c.at).toLocaleString('en-CA', { dateStyle: 'long', timeStyle: 'short' }) + '">· ' + ago(c.at) + '</time></div>' +
      '<div class="comtext">' + textHTML(c.text) + '</div><div class="comacts">' +
      (c.mine ? '<span class="likebtn own" title="Members who like your comment">' + label + '</span>'
        : !OS.me ? '<a class="likebtn" href="/login?return=' + encodeURIComponent(location.pathname) + '" title="Sign in to like this comment">' + label + '</a>'
        : '<button type="button" class="likebtn' + (c.liked ? ' on' : '') + '" data-like="comment" data-id="' + c.id + '" aria-pressed="' + !!c.liked + '" title="' + (c.liked ? 'You like this — click to unlike' : 'Like this') + '">' + label + '</button>') +
      (c.canDelete ? '<button type="button" class="linkbtn" data-comdel>Delete</button>' : '') + (c.mine || !OS.me ? '' : '<button type="button" class="linkbtn" data-comrep>Report</button>') + '</div></div></div>';
  }
  function comments(card, focus) {
    const box = card.querySelector('.coms'), id = card.dataset.post, btn = card.querySelector('[data-comments]');
    box.hidden = false; btn.setAttribute('aria-expanded', 'true');
    if (box.dataset.on) { const i = box.querySelector('textarea'); if (focus && i) i.focus(); return; }
    box.dataset.on = 1;
    box.innerHTML = (OS.me ? '<form class="comform">' + OS.av({ id: '', name: OS.me.name, username: OS.me.username, picture: OS.me.picture }, 'sm') + '<textarea rows="1" maxlength="2000" placeholder="Write a comment…" aria-label="Write a comment"></textarea><button class="btn sm primary" disabled>Comment</button></form><p class="hint bad comerr" role="alert"></p>'
      : '<p class="sub"><a href="/login?return=' + encodeURIComponent(box.dataset.url) + '">Sign in</a> to comment.</p>') + '<div class="comlist"><p class="sub"><span class="spin"></span> Loading comments…</p></div><button type="button" class="linkbtn commore" hidden>Show older comments</button>';
    const list = box.querySelector('.comlist'), more = box.querySelector('.commore'), f = box.querySelector('form'); let next = '', shown = new Set();
    const total = n => { btn.querySelector('[data-com-count]').textContent = num(n); btn.querySelector('[data-com-word]').textContent = n === 1 ? 'comment' : 'comments'; };
    const none = () => { if (!list.querySelector('.com')) list.innerHTML = '<p class="sub comnone">No comments yet' + (OS.me ? ' — be the first.' : '.') + '</p>'; };
    async function load() {
      more.disabled = true;
      try {
        const j = await OS.api('GET', '/api/posts/' + id + '/comments' + (next ? '?before=' + next : ''));
        if (!next) { list.querySelectorAll('p').forEach(x => x.remove()); total(j.total); }
        list.insertAdjacentHTML('beforeend', j.comments.filter(c => !shown.has(c.id)).map(comment).join('')); j.comments.forEach(c => shown.add(c.id));
        next = j.next || ''; more.hidden = !next; none();
      } catch (x) { if (!list.querySelector('.com')) { list.innerHTML = '<p class="sub">' + esc(x.message) + '</p>'; more.textContent = 'Try again'; more.hidden = false; } else OS.toast(x.message); }
      more.disabled = false; if (next) more.textContent = 'Show older comments';
    }
    more.onclick = load; load();
    if (f) {
      const t = f.querySelector('textarea'), go = f.querySelector('button'), err = box.querySelector('.comerr');
      t.addEventListener('input', () => { err.textContent = ''; go.disabled = !t.value.trim(); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 220) + 'px'; });
      t.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!go.disabled) f.requestSubmit(); } });
      f.addEventListener('submit', async e => {
        e.preventDefault(); if (go.disabled) return; go.disabled = true; err.textContent = '';
        try { const j = await OS.api('POST', '/api/posts/' + id + '/comments', { text: t.value }); list.querySelectorAll('p').forEach(x => x.remove());
          shown.add(j.comment.id); list.insertAdjacentHTML('afterbegin', comment(j.comment)); total(j.total); t.value = ''; t.style.height = ''; }
        catch (x) { err.textContent = x.message; go.disabled = false; }
      });
      if (focus) t.focus();
    }
    list.addEventListener('click', async e => {
      const row = e.target.closest('[data-com]'); if (!row) return;
      if (e.target.closest('[data-comrep]')) return OS.report({ type: 'comment', commentId: row.dataset.com, what: 'this comment by ' + row.querySelector('.puser').textContent });
      const d = e.target.closest('[data-comdel]'); if (!d) return;
      if (!d.dataset.sure) { d.dataset.sure = 1; d.textContent = 'Click again to delete'; setTimeout(() => { delete d.dataset.sure; d.textContent = 'Delete'; }, 4000); return; }
      d.disabled = true;
      try { const j = await OS.api('DELETE', '/api/comments/' + row.dataset.com); row.remove(); total(j.total); none(); } catch (x) { OS.toast(x.message); d.disabled = false; }
    });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-comments]'); if (!b) return;
    const card = b.closest('.post'), box = card.querySelector('.coms');
    if (!box.hidden && box.dataset.on && !box.closest('#post')) { box.hidden = true; b.setAttribute('aria-expanded', 'false'); } else comments(card, true);
  });

  // After cards are in the page: offer "Show more" on the long ones
  function ready(root) {
    root.querySelectorAll('.potext:not(.full):not([data-seen])').forEach(t => { t.dataset.seen = 1; if (t.scrollHeight > t.clientHeight + 4) { t.classList.add('cut'); t.nextElementSibling.hidden = false; } });
  }
  // Movies play only while they're on screen (the front page has its own, for every kind of card)
  function live(root) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      const box = e.target, fr = box.querySelector('iframe');
      if (e.isIntersecting && !fr) { const f = document.createElement('iframe'); f.src = box.dataset.src; f.title = 'Flash2 app'; f.setAttribute('allow', 'autoplay; fullscreen'); box.appendChild(f); box.classList.add('live'); }
      else if (!e.isIntersecting && fr) { fr.remove(); box.classList.remove('live'); }
    }), { rootMargin: '150px 0px' });
    root.querySelectorAll('.fprev[data-src]').forEach(b => io.observe(b));
  }
  document.addEventListener('click', e => {
    const more = e.target.closest('.pomore');
    if (more) { const t = more.previousElementSibling, open = t.classList.toggle('open'); more.textContent = open ? 'Show less' : 'Show more'; if (!open) t.scrollIntoView({ block: 'nearest' }); return; }
    const pic = e.target.closest('.popic'); if (!pic) return;
    // photos open large, with arrows between the ones in the same post
    const all = [...pic.parentNode.children].map(b => b.dataset.pic); let i = all.indexOf(pic.dataset.pic);
    const v = document.createElement('div'); v.className = 'poview'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', 'Photo');
    v.innerHTML = '<img alt=""><button type="button" class="pvx" aria-label="Close">×</button>' + (all.length > 1 ? '<button type="button" class="pvp" aria-label="Previous photo">‹</button><button type="button" class="pvn" aria-label="Next photo">›</button>' : '');
    const show = d => { i = (i + d + all.length) % all.length; v.firstChild.src = all[i]; }, close = () => { v.remove(); document.removeEventListener('keydown', key); pic.focus(); };
    const key = ev => { if (ev.key === 'Escape') close(); if (all.length > 1 && ev.key === 'ArrowRight') show(1); if (all.length > 1 && ev.key === 'ArrowLeft') show(-1); };
    v.addEventListener('click', ev => { if (ev.target.closest('.pvp')) show(-1); else if (ev.target.closest('.pvn')) show(1); else if (ev.target !== v.firstChild) close(); });
    document.addEventListener('keydown', key); show(0); document.body.appendChild(v); v.querySelector('.pvx').focus();
  });

  // ── hashtag search, with Trending (this week) and Most popular (all time) ──
  // o: { limit, q, full: the /hashtags page }
  function tagPanel(el, o) {
    el.innerHTML = '<div class="tphead">' + (o.full ? '' : '<h2># Hashtags</h2>') + '<div class="chips" role="group" aria-label="Show"><button type="button" class="chip on" data-s="trending">🔥 Trending</button><button type="button" class="chip" data-s="popular">★ Most popular</button></div></div>' +
      '<form class="tpsearch" role="search"><span aria-hidden="true">#</span><input type="search" maxlength="60" placeholder="Search hashtags" aria-label="Search hashtags" autocomplete="off" autocapitalize="none" spellcheck="false"></form>' +
      '<div class="tplist" aria-live="polite"></div>' + (o.full ? '' : '<a class="sub tpall" href="/hashtags">All hashtags →</a>');
    const input = el.querySelector('input'), list = el.querySelector('.tplist'); let sort = 'trending', seq = 0, t, top = [];
    input.value = o.q || '';
    async function load(auto) {
      const my = ++seq, q = input.value.trim();
      try {
        let j = await OS.api('GET', '/api/tags?sort=' + sort + '&limit=' + o.limit + '&q=' + encodeURIComponent(q)); if (my !== seq) return;
        if (auto && !j.tags.length && !q) { sort = 'popular'; mark(); return load(); } // a quiet week: start on Most popular
        top = j.tags;
        list.innerHTML = top.length ? top.map((h, i) => '<a class="tpitem" href="' + esc(tagURL(h.tag)) + '">' + (q ? '' : '<i>' + (i + 1) + '</i>') + '<b>#' + esc(h.tag) + '</b><span>' + (sort === 'trending' && !q ? num(h.week) + ' new' : num(h.count) + (h.count === 1 ? ' post' : ' posts')) + '</span></a>').join('')
          : '<p class="sub tpnone">' + (q ? 'No hashtags match “' + esc(q) + '”.' : sort === 'trending' ? 'Nothing is trending this week yet.' : 'No hashtags yet — add one to a post, like <b>#halifax</b>.') + '</p>';
      } catch (x) { if (my === seq) list.innerHTML = '<p class="sub tpnone">' + esc(x.message) + '</p>'; }
    }
    const mark = () => el.querySelectorAll('[data-s]').forEach(b => { const on = b.dataset.s === sort; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    el.querySelector('.chips').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; sort = b.dataset.s; input.value = ''; mark(); load(); });
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 200); });
    el.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const w = input.value.trim().replace(/^#+/, ''); if (!w) return;
      // straight to the hashtag when it is one; otherwise the matches stay listed
      if (/^[\p{L}\p{N}\p{M}_]{1,50}$/u.test(w) && /\p{L}/u.test(w)) location.href = tagURL(w); else { clearTimeout(t); load(); } });
    mark(); load(true);
    return { reload: () => load() };
  }

  // ── the composer ──
  function shrink(file, max) { // photos are made web-sized in the browser (this also drops hidden details like location)
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(b => b ? resolve({ body: b, w: c.width, h: c.height }) : reject(new Error('Could not read “' + file.name + '”')), 'image/jpeg', 0.88); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('“' + file.name + '” isn’t an image this browser can open')); };
      img.src = url;
    });
  }
  function videoSize(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file), v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
      v.onloadedmetadata = () => { URL.revokeObjectURL(url); v.videoWidth ? resolve({ body: file, w: v.videoWidth, h: v.videoHeight }) : reject(new Error('“' + file.name + '” has no picture — is it an audio file?')); };
      v.onerror = () => { URL.revokeObjectURL(url); reject(new Error('“' + file.name + '” isn’t a video this browser can play — try an MP4')); };
      v.src = url;
    });
  }
  function checkMP3(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file), a = new Audio(); a.preload = 'metadata';
      a.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve({ body: file }); };
      a.onerror = () => { URL.revokeObjectURL(url); reject(new Error('“' + file.name + '” isn’t an MP3 this browser can play')); };
      a.src = url;
    });
  }
  function upload(kind, name, body, onPct, onXhr) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest(); onXhr(x);
      x.open('POST', '/api/posts/file?kind=' + kind + '&name=' + encodeURIComponent(name));
      x.setRequestHeader('X-OurStuff', '1'); x.setRequestHeader('Content-Type', body.type || 'application/octet-stream');
      x.upload.onprogress = e => { if (e.lengthComputable) onPct(Math.round(e.loaded / e.total * 100)); };
      x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch (e) {} x.status < 300 ? resolve(j) : reject(new Error(j.error || 'Upload failed — please try again')); };
      x.onerror = () => reject(new Error('Upload failed — check your connection and try again'));
      x.onabort = () => reject(new Error('')); x.send(body);
    });
  }
  // o: { post: one being edited, mce: Magic Cat Engine's address, onDone(result), focus }
  function composer(el, o) {
    const me = OS.me, P = o.post, first = (me.name || me.username).split(' ')[0], KEY = 'os.postdraft.' + me.id;
    let media = P ? P.media.map(m => Object.assign({}, m)) : [], movies = null, movieId = P ? P.movieId || '' : o.movie || '', busy = false, uid = 0;
    el.innerHTML = '<form class="card pocomp' + (P ? ' editing' : '') + '" novalidate><div class="porow">' + OS.av({ id: '', name: me.name, username: me.username, picture: me.picture }) +
        '<textarea name="text" rows="' + (P || o.focus ? 5 : 2) + '" aria-label="Your post" placeholder="What’s on your mind, ' + esc(first) + '?"></textarea></div>' +
      '<div class="poatt" hidden></div><div class="poaud" hidden><div class="poaulist"></div><label class="porights"><input type="checkbox"><span>I made this music or have permission to share it. Posting other people’s music is against <a href="/rules" target="_blank">our rules</a>.</span></label></div>' +
      '<div class="poflash" hidden><div class="pofh"><b>⚡ Add one of your Flash2 apps</b><button type="button" class="linkbtn" data-x>Remove</button></div>' +
        '<div class="pomovies" role="group" aria-label="Your apps"><p class="sub">Loading your apps…</p></div>' +
        '<div class="pofa"><a class="btn sm primary" href="/apps/new" target="_blank" data-ai>⚡ Make a new one with AI</a><button type="button" class="btn sm" data-build>✏️ Make one in the Flash2 studio</button><button type="button" class="btn sm" data-edit style="display:none">✏️ Edit it in the studio</button><button type="button" class="btn sm ghost" data-refresh>↻ Refresh list</button></div></div>' +
      '<div class="pobar"><label class="poadd" title="Add photos (up to ' + MAX_IMAGES + ')"><input type="file" accept="image/*" multiple><span aria-hidden="true">🖼</span> Photos</label>' +
        '<label class="poadd" title="Add videos (up to ' + MAX_VIDEOS + ', 100 MB each)"><input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" multiple><span aria-hidden="true">🎬</span> Video</label>' +
        '<label class="poadd" title="Add MP3s (up to ' + MAX_AUDIO + ', 20 MB each)"><input type="file" accept=".mp3,audio/mpeg" multiple><span aria-hidden="true">🎵</span> MP3</label>' +
        '<button type="button" class="poadd" data-flash aria-expanded="false" title="Add one of your Flash2 apps"><span aria-hidden="true">⚡</span> Flash2 app</button>' +
        '<span class="pocount" aria-live="polite"></span><button class="btn primary sm pogo">' + (P ? 'Save changes' : 'Post') + '</button></div><p class="hint bad poerr" role="alert"></p></form>';
    const f = el.firstChild, t = f.querySelector('textarea'), att = f.querySelector('.poatt'), fl = f.querySelector('.poflash'), sel = fl.querySelector('.pomovies'), flBtn = f.querySelector('[data-flash]'),
      count = f.querySelector('.pocount'), go = f.querySelector('.pogo'), err = f.querySelector('.poerr');
    const aud = f.querySelector('.poaud'), aulist = aud.querySelector('.poaulist'), rights = aud.querySelector('input[type=checkbox]'), fresh = () => media.some(m => m.type === 'audio' && !m.kept); // (tracks already in the post were confirmed before)
    const say = m => { err.textContent = m || ''; };
    function grow() { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, Math.round(innerHeight * 0.6)) + 'px'; }
    function state() {
      const n = words(t.value), over = n > MAX_WORDS || t.value.trim().length > MAX_CHARS, loading = media.some(m => m.pct != null);
      count.textContent = num(n) + ' / ' + num(MAX_WORDS) + ' words'; count.classList.toggle('over', over); count.classList.toggle('some', n > 0);
      go.disabled = busy || loading || over || !(t.value.trim() || media.length || movieId);
      go.textContent = busy ? (P ? 'Saving…' : 'Posting…') : loading ? 'Uploading…' : P ? 'Save changes' : 'Post';
    }
    function render() {
      const tracks = media.filter(m => m.type === 'audio'), seen = media.filter(m => m.type !== 'audio');
      aud.hidden = !tracks.length; rights.parentNode.hidden = !fresh(); if (!fresh()) rights.checked = false;
      aulist.innerHTML = tracks.map(m => '<div class="poaurow" data-id="' + m.id + '"' + (m !== tracks[0] ? ' style="margin-top:8px"' : '') + '><span aria-hidden="true">🎵</span><input type="text" maxlength="100" aria-label="Track name" value="' + esc(m.name) + '">' + (m.pct != null ? '<span class="sub popct2">' + m.pct + '%</span>' : '') + '<button type="button" class="airm" aria-label="Remove">×</button></div>').join('');
      att.hidden = !seen.length;
      att.innerHTML = seen.map(m => '<div class="poitem" data-id="' + m.id + '">' + (m.type === 'image' ? '<img src="' + esc(m.url || m.local) + '" alt="">' : '<video src="' + esc(m.url ? m.url + '#t=0.1' : m.local) + '" muted playsinline preload="metadata"></video><em>🎬</em>') +
        (m.pct != null ? '<span class="popct"><i class="spin"></i><b>' + m.pct + '%</b></span>' : '') + '<button type="button" class="airm" aria-label="Remove">×</button></div>').join('');
      state();
    }
    media.forEach(m => { m.id = ++uid; m.kept = true; });
    async function add(kind, files) {
      say(''); const max = kind === 'image' ? MAX_IMAGES : kind === 'audio' ? MAX_AUDIO : MAX_VIDEOS, problems = [];
      for (const file of files) {
        if (media.filter(m => m.type === kind).length >= max) { problems.push('You can add up to ' + max + (kind === 'image' ? ' photos' : kind === 'audio' ? ' MP3s' : ' videos') + '.'); break; }
        if (kind === 'video' && file.size > 100 * 1024 * 1024) { problems.push('“' + file.name + '” is over 100 MB.'); continue; }
        if (kind === 'audio' && file.size > 20 * 1024 * 1024) { problems.push('“' + file.name + '” is over 20 MB.'); continue; }
        const m = { id: ++uid, type: kind, pct: 0, name: kind === 'audio' ? file.name.replace(/\.mp3$/i, '').replace(/_+/g, ' ').trim().slice(0, 100) : '', local: URL.createObjectURL(file) }; media.push(m); render();
        try {
          const r = kind === 'image' ? await shrink(file, 2048) : kind === 'audio' ? await checkMP3(file) : await videoSize(file);
          if (m.gone) continue; m.w = r.w; m.h = r.h;
          const j = await upload(kind, file.name, r.body, n => { m.pct = n; const b = att.querySelector('[data-id="' + m.id + '"] .popct b'); if (b) b.textContent = n + '%'; const a = aulist.querySelector('[data-id="' + m.id + '"] .popct2'); if (a) a.textContent = n + '%'; }, x => { m.xhr = x; });
          if (!m.gone) { m.url = j.url; m.pct = null; }
        } catch (x) { media = media.filter(y => y !== m); if (x.message) problems.push(x.message); }
        URL.revokeObjectURL(m.local); render();
      }
      if (problems.length) say([...new Set(problems)].join(' '));
    }
    const pick = f.querySelectorAll('input[type=file]');
    pick[0].addEventListener('change', e => { const l = [...e.target.files]; e.target.value = ''; add('image', l); });
    pick[1].addEventListener('change', e => { const l = [...e.target.files]; e.target.value = ''; add('video', l); });
    pick[2].addEventListener('change', e => { const l = [...e.target.files]; e.target.value = ''; add('audio', l); });
    rights.addEventListener('change', () => { say(''); state(); });
    aulist.addEventListener('input', e => { const m = media.find(x => x.id === +e.target.closest('[data-id]').dataset.id); if (m) m.name = e.target.value; });
    t.addEventListener('paste', e => { const l = [...(e.clipboardData ? e.clipboardData.files : [])].filter(x => /^image\//.test(x.type)); if (l.length) { e.preventDefault(); add('image', l); } });
    [att, aulist].forEach(box => box.addEventListener('click', e => { if (!e.target.closest('.airm')) return; const id = +e.target.closest('[data-id]').dataset.id, m = media.find(x => x.id === id); if (!m) return;
      m.gone = true; if (m.pct != null && m.xhr) m.xhr.abort(); media = media.filter(x => x !== m); render(); }));
    // Flash2 movies: choose one, make one with AI (a new one is picked when they come back), or make or edit one in the
    // Flash2 studio in a new tab: when it's published there, the studio hands it back to this box (lib/flashStudio.js)
    let built = false;
    const box = Math.random().toString(36).slice(2, 12) + Date.now().toString(36), editBtn = fl.querySelector('[data-edit]');
    async function loadMovies() {
      try {
        const before = movies && new Set(movies.map(m => m.id)), j = await OS.api('GET', '/api/apps?ready=1'); movies = j.movies;
        const fresh = built && before && movies.find(m => !before.has(m.id));
        if (fresh) { movieId = fresh.id; built = false; OS.toast('“' + fresh.name + '” added to your post'); }
        if (movieId && !movies.some(m => m.id === movieId)) { if (P && movieId === P.movieId) movies.unshift({ id: movieId, name: 'The app in this post', src: o.mce + '/flash/play/' + movieId, still: o.mce + '/flash/play/' + movieId + '?still=1' }); else movieId = ''; }
        sel.innerHTML = movies.map(m => '<button type="button" class="pomovie" data-m="' + m.id + '" title="' + esc(m.name) + '"><span class="mstill"><iframe src="' + esc(m.still) + '" loading="lazy" tabindex="-1" aria-hidden="true" scrolling="no"></iframe></span><span>' + esc(m.name) + '</span></button>').join('') || '<p class="sub">You have no apps yet — make one with AI, or build one by hand.</p>';
        picked(); state(); const s = sel.querySelector('[aria-pressed=true]'); if (s && s.offsetTop > sel.clientHeight) sel.scrollTop = s.offsetTop - 10;
      } catch (x) { sel.innerHTML = '<p class="sub">Couldn’t load your apps — press Refresh.</p>'; }
    }
    function flash(open) { fl.hidden = !open; flBtn.setAttribute('aria-expanded', open); flBtn.classList.toggle('on', open); if (open && !movies) loadMovies(); if (!open) { movieId = ''; picked(); state(); } }
    function picked() {
      sel.querySelectorAll('[data-m]').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === movieId));
      const m = movieId && movies && movies.find(x => x.id === movieId); editBtn.style.display = !m || m.app ? 'none' : ''; // (apps the AI wrote are code, not timelines)
    }
    flBtn.addEventListener('click', () => { if (fl.hidden) flash(true); else if (!movieId) flash(false); });
    fl.querySelector('[data-x]').addEventListener('click', () => flash(false));
    fl.querySelector('[data-refresh]').addEventListener('click', loadMovies);
    sel.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; movieId = movieId === b.dataset.m ? '' : b.dataset.m; picked(); state(); });
    fl.querySelector('[data-ai]').addEventListener('click', () => { built = true; });
    function studio(id) {
      const to = '/flash?' + (id ? 'movie=' + encodeURIComponent(id) + '&' : '') + 'for=post.' + box;
      if (!window.open(to, '_blank')) location.href = to; // (the words are kept as a draft on this device)
    }
    fl.querySelector('[data-build]').addEventListener('click', () => studio(''));
    editBtn.addEventListener('click', () => { if (movieId) studio(movieId); });
    async function fromStudio(d) {
      if (!d || d.to !== box || typeof d.id !== 'string' || !/^[a-f0-9]{24}$/.test(d.id) || !el.isConnected) return;
      try { if (window.BroadcastChannel) new BroadcastChannel('os-flash2-post').postMessage({ ack: box, id: d.id }); else localStorage.setItem('os.flash2.ack', JSON.stringify({ ack: box, id: d.id, t: Date.now() })); } catch (x) {}
      movieId = d.id; built = false; fl.hidden = false; flBtn.setAttribute('aria-expanded', true); flBtn.classList.add('on');
      await loadMovies();
      if (movieId === d.id) { OS.toast('“' + (d.name || 'Your movie') + '” is in your post — press ' + go.textContent + ' when you’re ready'); f.scrollIntoView({ block: 'nearest' }); }
    }
    try { new BroadcastChannel('os-flash2-post').onmessage = e => fromStudio(e.data); } catch (x) {}
    window.addEventListener('storage', e => { if (e.key === 'os.flash2.post' && e.newValue) try { fromStudio(JSON.parse(e.newValue)); } catch (x) {} });
    const back = () => { if (!document.hidden && built && el.isConnected) loadMovies(); };
    window.addEventListener('focus', back); document.addEventListener('visibilitychange', back);
    // words, and a draft kept on this device until it's posted
    if (P) t.value = P.text; else { try { t.value = localStorage.getItem(KEY) || ''; } catch (x) {} if (o.tag && !t.value.toLowerCase().includes('#' + o.tag)) t.value = (t.value ? t.value.trimEnd() + ' ' : '') + '#' + o.tag + ' '; }
    t.addEventListener('input', () => { grow(); state(); say(''); if (!P) try { t.value ? localStorage.setItem(KEY, t.value) : localStorage.removeItem(KEY); } catch (x) {} });
    t.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!go.disabled) f.requestSubmit(); } });
    window.addEventListener('beforeunload', e => { if (media.some(m => m.pct != null)) e.preventDefault(); });
    f.addEventListener('submit', async e => {
      e.preventDefault(); if (go.disabled) return; say('');
      if (fresh() && !rights.checked) { say('Please tick the box to confirm you made this music or have permission to share it.'); rights.focus(); return; }
      busy = true; state();
      try {
        const body = { text: t.value, media: media.map(m => ({ url: m.url, w: m.w, h: m.h, name: m.name })), rights: rights.checked, movieId: movieId || null };
        const j = await OS.api(P ? 'PUT' : 'POST', P ? '/api/posts/' + P.id : '/api/posts', body);
        if (!P) { try { localStorage.removeItem(KEY); } catch (x) {} t.value = ''; media = []; flash(false); render(); grow(); }
        o.onDone(j);
      } catch (x) { say(x.message); }
      busy = false; state();
    });
    if (movieId) flash(true);
    render(); if (t.value) grow(); if (o.focus) t.focus();
    return { focus() { t.focus(); t.scrollIntoView({ block: 'center', behavior: 'smooth' }); } };
  }
  window.MCPosts = { card, appBox, comments, ready, live, composer, textHTML, words, tagChips, tagPanel };
})();
