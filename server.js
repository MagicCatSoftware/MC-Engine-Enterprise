require('dotenv').config();
const express    = require('express');
const multer     = require('multer');
const path       = require('path');
const fs         = require('fs');
const cors       = require('cors');
const session    = require('express-session');
const { MongoStore } = require('connect-mongo');
const passport   = require('passport');
const { Strategy: GoogleStrategy } = require('passport-google-oauth20');

const db              = require('./db');
const { connect: connectMongo, mongoose } = require('./db/mongoose');
const User            = require('./models/User');
const Project         = require('./models/Project');
const VarStore        = require('./models/VarStore');
const EXAMPLES        = require('./data/examples');
const BOARD_PROJECT   = require('./data/board-project');

const app    = express();
// nginx on the same machine forwards the visitor's address in X-Forwarded-For; trust only
// that local hop so req.ip is the real visitor (rate limits and AI network limits rely on it)
app.set('trust proxy', 'loopback');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const ADMIN_KEY = process.env.ADMIN_KEY || 'changeme';
const PORT      = process.env.PORT || 3000;
const BASE_URL  = process.env.BASE_URL || `http://localhost:${PORT}`;

// ── Public file storage (served before auth middleware) ───────────────────────
fs.mkdirSync(path.join(__dirname, 'public', 'media'), { recursive: true });
// SVG files (members' uploads, AI-drawn article pictures) can carry script; opened directly from this site it
// would run as magiccatengine.com. Served with a policy that lets them draw and nothing else.
app.use((req, res, next) => {
  if (/\.svgz?$/i.test(req.path)) res.set({ 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox", 'X-Content-Type-Options': 'nosniff' });
  next();
});
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '7d' }));

// ── Core middleware ────────────────────────────────────────────────────────────
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '20mb' }));

app.use(session({
  secret:            process.env.SESSION_SECRET || 'changeme-session',
  resave:            false,
  saveUninitialized: false,
  store:             MongoStore.create({ mongoUrl: process.env.MONGODB_URI }),
  cookie:            { maxAge: 30 * 24 * 60 * 60 * 1000, sameSite: 'lax' },
}));

// ── Passport / Google OAuth ────────────────────────────────────────────────────
passport.use(new GoogleStrategy(
  {
    clientID:     process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL:  BASE_URL + '/auth/google/callback',
  },
  async (accessToken, refreshToken, profile, done) => {
    try {
      let user = await User.findOne({ googleId: profile.id });
      if (!user) {
        user = await User.create({
          googleId: profile.id,
          email:    profile.emails[0].value,
          name:     profile.displayName,
          picture:  profile.photos?.[0]?.value,
        });
        await Project.create({ userId: user._id, name: 'My Profile', data: null, isProfile: true });
      }
      done(null, user);
    } catch (e) {
      done(e);
    }
  }
));

passport.serializeUser((user, done) => done(null, user._id.toString()));
passport.deserializeUser(async (id, done) => {
  try   { done(null, await User.findById(id)); }
  catch (e) { done(e); }
});

app.use(passport.initialize());
app.use(passport.session());
// Bans from admin.our-stuff.ca apply here too (shared accounts): banned networks and
// accounts are turned away, and the networks people use are recorded for staff
const moderation = require('./lib/moderation');
app.use(moderation.guard('magiccatengine'));

// ── Middleware ────────────────────────────────────────────────────────────────
function requireAdmin(req, res, next) {
  if (req.headers['x-admin-key'] !== ADMIN_KEY) {
    return res.status(401).json({ error: 'Invalid admin key' });
  }
  next();
}

// ── Named routes (registered before /:username wildcard) ─────────────────────
app.use('/auth',         require('./routes/auth'));
app.use('/api/projects', require('./routes/projects'));
app.use('/api/profile',  require('./routes/profile'));
app.use('/api/db',       require('./routes/db'));
app.use('/api/vars',     require('./routes/vars'));
app.use('/api/files',    require('./routes/files'));
app.use('/api/admin',    require('./routes/admin'));
app.use('/api/contact',    require('./routes/contact'));
app.use('/api/components', require('./routes/components'));
app.use('/api/ai',         require('./routes/ai'));
app.use('/api/board',      require('./routes/board'));
app.use('/api/flash',      require('./routes/flash'));
// The Flash2 API (/api/v1, keyed) and the keys for it (/api/keys); the manual is /developers
const flash2Api = require('./routes/flash2Api')({ baseUrl: BASE_URL, playerHTML: m => { const r = flickerRuntimeJS(m); return r ? flashPlayerHTML(m, r) : null; } });
app.use('/api/v1',   flash2Api.v1);
app.use('/api/v1',   flash2Api.onError); // (a body that isn't JSON fails before the API's routes)
app.use('/api/keys', flash2Api.keys);

app.get('/api/me', (req, res) => {
  if (!req.user) return res.json({ user: null });
  const u = req.user;
  const { isAdmin } = require('./middleware/auth');
  const { isCustom } = require('./lib/avatar');
  res.json({
    user: {
      id:                 u._id,
      name:               u.name,
      email:              u.email,
      picture:            u.picture,
      customPicture:      isCustom(u),
      username:           u.username,
      isAdmin:            isAdmin(u),
    },
  });
});

// ── Showcase pipe demo data (no auth — used by mce-pipe-demo.mce.json) ──────
app.get('/api/showcase/portfolio', (req, res) => {
  res.json([
    { _id: '1', title: 'Magic Cat Engine',    description: 'Visual no-code IDE for building interactive, database-driven profile pages.', tech: 'Node.js · MongoDB · Express', year: '2026' },
    { _id: '2', title: 'Weather Dashboard',   description: 'Real-time weather data visualization with animated charts and 7-day forecasts.', tech: 'React · D3.js · OpenWeather', year: '2025' },
    { _id: '3', title: 'Task Manager Pro',    description: 'Collaborative task management with live sync and offline-first architecture.', tech: 'Vue.js · Socket.io · IndexedDB', year: '2025' },
    { _id: '4', title: 'AI Portfolio Builder', description: 'GPT-powered portfolio page generator with custom theme support and export.', tech: 'Python · FastAPI · OpenAI', year: '2024' },
  ]);
});

// ── Showcase contacts demo (live MongoDB — used by mce-db-write-demo.mce.json) ─
app.get('/api/showcase/contacts', async (req, res) => {
  try {
    const col  = mongoose.connection.db.collection('showcase_contacts');
    const docs = await col.find({}, { projection: { _id: 0, _ts: 0 } }).sort({ _ts: 1 }).toArray();
    res.json(docs);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/showcase/contacts', async (req, res) => {
  try {
    const { name, email, category, date } = req.body;
    if (!name) return res.status(400).json({ error: 'name required' });
    const col = mongoose.connection.db.collection('showcase_contacts');
    await col.insertOne({ name, email: email || '—', category: category || 'General', date: date || new Date().toLocaleDateString('en-US'), _ts: Date.now() });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Engine management (admin) ─────────────────────────────────────────────────
app.post('/api/engine/update', requireAdmin, upload.single('engine'), (req, res) => {
  const html    = req.file ? req.file.buffer.toString('utf8') : req.body.html;
  const version = req.body.version || new Date().toISOString().slice(0, 10);
  if (!html) return res.status(400).json({ error: 'Provide engine file or html field' });
  if (!html.includes('</body>')) return res.status(400).json({ error: 'Does not look like valid HTML' });
  const result = db.upsertEngine(html, version);
  console.log(`[engine] Updated to ${result.version}`);
  res.json({ ok: true, ...result });
});

app.get('/api/engine/version', (req, res) => {
  const e = db.getEngine();
  if (!e) return res.json({ version: null });
  res.json({ version: e.version, updated_at: e.updated_at });
});

// ── Component library catalogue ───────────────────────────────────────────────
app.get('/api/machines', (req, res) => {
  const machinesDir = path.join(__dirname, 'public', 'machines');
  try {
    const templates = fs.readdirSync(machinesDir)
      .filter(f => f.endsWith('.json'))
      .map(f => {
        try {
          const data = JSON.parse(fs.readFileSync(path.join(machinesDir, f), 'utf8'));
          return { id: f.replace('.json', ''), name: data.name || f, icon: data.icon || '📦', description: data.description || '', category: data.category || 'General' };
        } catch { return null; }
      })
      .filter(Boolean);
    res.json(templates);
  } catch { res.json([]); }
});

// ── Component library panel ───────────────────────────────────────────────────
function libraryPanelHTML() {
  return `
<style>
  #mce-lib-toggle{position:fixed;bottom:18px;left:18px;z-index:100000;width:38px;height:38px;border-radius:50%;background:#13131f;border:1px solid #444;color:#a78bfa;font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 14px rgba(0,0,0,.5)}
  #mce-lib-toggle:hover{background:#1e1e30;border-color:#a78bfa}
  #mce-lib-panel{display:none;position:fixed;bottom:66px;left:18px;z-index:100000;width:264px;max-height:480px;background:#111;border:1px solid #2e2e3e;border-radius:8px;box-shadow:0 4px 28px rgba(0,0,0,.6);font-family:system-ui,sans-serif;font-size:12px;color:#ccc;flex-direction:column;overflow:hidden}
  #mce-lib-panel.open{display:flex}
  .mcl-header{padding:10px 12px;background:#1a1a2e;border-bottom:1px solid #2e2e3e;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#a78bfa}
  .mcl-search{padding:7px 8px;border-bottom:1px solid #1a1a1a}
  .mcl-search input{width:100%;padding:5px 8px;background:#0d0d1a;border:1px solid #2a2a3e;border-radius:4px;color:#e2e8f0;font-size:11px;outline:none}
  .mcl-search input:focus{border-color:#a78bfa}
  .mcl-list{flex:1;overflow-y:auto;padding:6px}
  .mcl-cat{padding:4px 6px 2px;font-size:9px;text-transform:uppercase;letter-spacing:0.8px;color:#333;margin-top:4px}
  .mcl-item{display:flex;align-items:center;gap:9px;padding:8px 9px;border-radius:5px;border:1px solid #1a1a2a;margin-bottom:3px;background:#0d0d0d;cursor:grab;user-select:none;transition:border-color .12s,background .12s}
  .mcl-item:hover{border-color:#a78bfa;background:#0e0e1e}
  .mcl-item:active{cursor:grabbing}
  .mcl-icon{font-size:20px;width:26px;text-align:center;flex-shrink:0}
  .mcl-info{flex:1;min-width:0}
  .mcl-name{font-size:12px;font-weight:600;color:#e2e8f0}
  .mcl-desc{font-size:10px;color:#444;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
  .mcl-empty{padding:20px;text-align:center;color:#444;font-size:11px}
  #canvas-drop.mce-lib-over{border-color:#a78bfa!important;background:rgba(167,139,250,.04)!important}
</style>
<button id="mce-lib-toggle" title="Component Library">&#9707;</button>
<div id="mce-lib-panel">
  <div class="mcl-header">&#9707; Component Library</div>
  <div class="mcl-search"><input id="mcl-q" type="text" placeholder="Filter..."></div>
  <div class="mcl-list" id="mcl-list"><div class="mcl-empty">Loading...</div></div>
  <div class="mcl-header" style="cursor:pointer;border-top:1px solid #2e2e3e;border-bottom:none;margin-top:4px" onclick="document.getElementById('mcl-my-list').style.display=document.getElementById('mcl-my-list').style.display==='none'?'block':'none'">&#128190; My Components</div>
  <div id="mcl-my-list" style="display:none"><div class="mcl-empty" id="mcl-my-empty">Loading…</div></div>
  <div class="mcl-header" style="cursor:pointer;border-top:1px solid #2e2e3e;border-bottom:none;margin-top:4px" onclick="document.getElementById('mcl-flash-list').style.display=document.getElementById('mcl-flash-list').style.display==='none'?'block':'none'">&#9889; Flash2 Movies</div>
  <div id="mcl-flash-list" style="display:none;padding:6px"><div class="mcl-empty" id="mcl-flash-empty">Loading…</div></div>
</div>
<script>
(function() {
  var _tpls = [];
  var _dragId = null;

  function insertTemplate(tpl) {
    if (!tpl || !tpl.machines) return;
    var p = 'c' + Date.now() + '_';
    var map = {};
    Object.keys(tpl.machines).forEach(function(k) { map[k] = p + k; });
    Object.keys(tpl.machines).forEach(function(k) {
      var src = tpl.machines[k];
      var newId = map[k];
      MCE.machines[newId] = {
        id: newId, tag: src.type || src.tag || 'div', name: src.name || newId,
        text: src.text || '', css: JSON.parse(JSON.stringify(src.css || {})),
        attrs: src.attrs || {}, children: [],
        parentId: src.parentId ? (map[src.parentId] || null) : null,
        wires: JSON.parse(JSON.stringify(src.wires || [])),
        varWires: src.varWires || [], pipeBindings: src.pipeBindings || [],
        viewBinding: null, dbSource: null, emitOnInput: '', emitOnClick: '',
        transferOnClick: { fromId: '', eventName: '' },
        inputTransform: { filter: '', arg: '' }, outputTransform: { filter: '', arg: '' }
      };
    });
    Object.keys(tpl.machines).forEach(function(k) {
      var m = MCE.machines[map[k]];
      if (m.parentId && MCE.machines[m.parentId]) {
        MCE.machines[m.parentId].children.push(m.id);
      } else {
        MCE.rootOrder.push(m.id);
      }
    });
    if (tpl.events) Object.assign(MCE.events, tpl.events);
    if (tpl.pipes)  Object.assign(MCE.pipes,  tpl.pipes);
    UI.renderCanvas();
    if (UI.renderDOMTree) UI.renderDOMTree();
    if (typeof Logger !== 'undefined') Logger.ok('Added: ' + (tpl.name || 'component'));
    document.getElementById('mce-lib-panel').classList.remove('open');
  }

  // Put a Flash2 movie where the user is working: inside the selected container,
  // or right after the selected element (end of page only if nothing is selected),
  // then select it and scroll it into view in both the Canvas and Live tabs.
  var CONTAINER_TAGS = /^(div|section|main|article|aside|header|footer|nav|form|ul|ol|li|figure)$/;
  function placeFlashMovie(mv, w, h) {
    if (typeof UndoSystem !== 'undefined' && UndoSystem.push) UndoSystem.push();
    var id = 'c' + Date.now() + '_flash';
    MCE.machines[id] = {
      id: id, tag: 'iframe', name: 'Flash: ' + mv.name, text: '',
      css: { width: w + 'px', maxWidth: '100%', height: 'auto', aspectRatio: w + ' / ' + h, border: '0', display: 'block', margin: '24px 0' },
      attrs: { src: location.origin + '/flash/play/' + mv.id, title: mv.name, allow: 'autoplay; fullscreen', allowfullscreen: 'true', 'data-flash2': 'events pipes vars' }, // your own movie: full Flash2 bridge access
      children: [], parentId: null, wires: [], varWires: [], pipeBindings: [],
      viewBinding: null, dbSource: null, emitOnInput: '', emitOnClick: '',
      transferOnClick: { fromId: '', eventName: '' },
      inputTransform: { filter: '', arg: '' }, outputTransform: { filter: '', arg: '' }
    };
    var selId = MCE.selectedId, sel = selId && MCE.machines[selId], where;
    if (sel && CONTAINER_TAGS.test(sel.tag)) {
      MCE.machines[id].parentId = selId; sel.children.push(id); where = 'inside "' + sel.name + '"';
    } else if (sel && sel.parentId && MCE.machines[sel.parentId]) {
      var par = MCE.machines[sel.parentId];
      MCE.machines[id].parentId = par.id; par.children.splice(par.children.indexOf(selId) + 1, 0, id); where = 'after "' + sel.name + '"';
    } else if (sel) {
      MCE.rootOrder.splice(MCE.rootOrder.indexOf(selId) + 1, 0, id); where = 'after "' + sel.name + '"';
    } else {
      MCE.rootOrder.push(id); where = 'at the end of the page (select a section first to place it inside one)';
    }
    UI.renderCanvas();
    if (UI.renderDOMTree) UI.renderDOMTree();
    MachineSystem.select(id);
    var el = document.getElementById('mw_' + id);
    if (el && el.offsetParent) el.scrollIntoView({ block: 'center' });
    var lf = document.getElementById('live-canvas-frame');
    if (lf) {
      var reveal = function() { try { var t = lf.contentDocument.querySelector('[data-mce-id="' + id + '"]'); if (t) t.scrollIntoView({ block: 'center' }); } catch (e) {} };
      lf.addEventListener('load', reveal, { once: true });
      setTimeout(reveal, 400);
    }
    if (typeof Logger !== 'undefined') Logger.ok('Added Flash movie "' + mv.name + '" ' + where + ' — click Save to publish it');
    document.getElementById('mce-lib-panel').classList.remove('open');
  }

  function load(id) {
    fetch('/machines/' + id + '.json')
      .then(function(r) { return r.json(); })
      .then(insertTemplate)
      .catch(function(e) { console.error('Library load failed', e); });
  }

  function renderList(q) {
    var list = document.getElementById('mcl-list');
    var items = q ? _tpls.filter(function(t) {
      var s = q.toLowerCase();
      return (t.name||'').toLowerCase().indexOf(s) !== -1 || (t.description||'').toLowerCase().indexOf(s) !== -1 || (t.category||'').toLowerCase().indexOf(s) !== -1;
    }) : _tpls;
    if (!items.length) { list.innerHTML = '<div class="mcl-empty">No components found.</div>'; return; }
    var cats = {}, catOrder = [];
    items.forEach(function(t) {
      var c = t.category || 'General';
      if (!cats[c]) { cats[c] = []; catOrder.push(c); }
      cats[c].push(t);
    });
    var html = '';
    catOrder.forEach(function(c) {
      html += '<div class="mcl-cat">' + c + '</div>';
      cats[c].forEach(function(t) {
        html += '<div class="mcl-item" draggable="true" data-id="' + t.id + '">' +
          '<span class="mcl-icon">' + (t.icon || '&#9632;') + '</span>' +
          '<div class="mcl-info"><div class="mcl-name">' + t.name + '</div><div class="mcl-desc">' + (t.description||'') + '</div></div>' +
          '</div>';
      });
    });
    list.innerHTML = html;
    list.querySelectorAll('.mcl-item').forEach(function(el) {
      el.addEventListener('dragstart', function(e) { _dragId = el.dataset.id; e.dataTransfer.effectAllowed = 'copy'; });
      el.addEventListener('dragend',   function()  { _dragId = null; });
      el.addEventListener('click',     function()  { load(el.dataset.id); });
    });
  }

  document.addEventListener('dragover', function(e) {
    if (!_dragId) return;
    var canvas = document.getElementById('canvas-drop');
    if (!canvas || !canvas.contains(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    canvas.classList.add('mce-lib-over');
  }, true);

  document.addEventListener('dragleave', function(e) {
    if (!_dragId) return;
    var canvas = document.getElementById('canvas-drop');
    if (!canvas) return;
    if (!canvas.contains(e.relatedTarget)) canvas.classList.remove('mce-lib-over');
  }, true);

  document.addEventListener('drop', function(e) {
    if (!_dragId) return;
    var canvas = document.getElementById('canvas-drop');
    if (!canvas || !canvas.contains(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    canvas.classList.remove('mce-lib-over');
    var id = _dragId; _dragId = null;
    load(id);
  }, true);

  document.addEventListener('DOMContentLoaded', function() {
    document.getElementById('mcl-q').addEventListener('input', function() { renderList(this.value.trim()); });
    document.getElementById('mce-lib-toggle').addEventListener('click', function() {
      document.getElementById('mce-lib-panel').classList.toggle('open');
    });
    fetch('/api/machines')
      .then(function(r) { return r.json(); })
      .then(function(data) { _tpls = data; renderList(''); })
      .catch(function() { document.getElementById('mcl-list').innerHTML = '<div class="mcl-empty">Failed to load.</div>'; });
    // Load user components
    fetch('/api/components', { credentials: 'include' })
      .then(function(r) { return r.ok ? r.json() : []; })
      .then(function(comps) {
        var container = document.getElementById('mcl-my-list');
        var empty = document.getElementById('mcl-my-empty');
        if (!comps.length) { if (empty) empty.textContent = 'No saved components yet. Use "Save as Component" in the Props tab.'; return; }
        if (empty) empty.style.display = 'none';
        comps.forEach(function(c) {
          var div = document.createElement('div');
          div.className = 'mcl-item';
          div.style.cssText = 'display:flex;gap:6px;align-items:center;padding:6px 8px;cursor:pointer;border-radius:3px';
          div.title = c.description || c.name;
          var label = document.createElement('span');
          label.style.cssText = 'flex:1;font-size:11px;color:#e2e8f0';
          label.textContent = c.name;
          var del = document.createElement('button');
          del.style.cssText = 'padding:2px 6px;font-size:9px;border:1px solid #3a3a4e;background:#1a1a2a;color:#ccc;border-radius:3px;cursor:pointer';
          del.textContent = '✕';
          del.onclick = function(e) {
            e.stopPropagation();
            if (!confirm('Delete "' + c.name + '"?')) return;
            fetch('/api/components/' + c.id, { method: 'DELETE', credentials: 'include' }).then(function() { location.reload(); });
          };
          div.appendChild(label);
          div.appendChild(del);
          div.onclick = function() {
            if (typeof UI !== 'undefined' && UI.insertComponent) UI.insertComponent(c.data);
            else console.warn('insertComponent not available');
          };
          container.appendChild(div);
        });
      })
      .catch(function() {});
    // Flash2 movies — clicking one publishes it (so visitors can play it)
    // and inserts it as an <iframe> machine pointing at /flash/play/:id
    fetch('/api/flash', { credentials: 'include' })
      .then(function(r) { return r.ok ? r.json() : []; })
      .then(function(movies) {
        var container = document.getElementById('mcl-flash-list');
        var empty = document.getElementById('mcl-flash-empty');
        var studio = '<a href="/flash" target="_blank" style="color:#a78bfa">Flash2</a>';
        if (!movies.length) { empty.innerHTML = 'No movies yet. Make one in ' + studio + ' and save it with &#9729; Save.'; return; }
        empty.innerHTML = 'Click to add to your page &middot; ' + studio;
        movies.forEach(function(mv) {
          var div = document.createElement('div');
          div.className = 'mcl-item';
          var nm = document.createElement('div');
          nm.className = 'mcl-info';
          nm.innerHTML = '<div class="mcl-name"></div><div class="mcl-desc">' + (mv.published ? 'published' : 'will be published on insert') + '</div>';
          nm.firstChild.textContent = mv.name;
          div.innerHTML = '<span class="mcl-icon">&#127916;</span>';
          div.appendChild(nm);
          div.onclick = function() {
            if (div._busy) return;  // one click = one insert, even on a double-click
            div._busy = true;
            setTimeout(function() { div._busy = false; }, 1500);
            fetch('/api/flash/' + mv.id, { credentials: 'include' })
              .then(function(r) { return r.json(); })
              .then(function(full) {
                var w = (full.data && full.data.width) || 640, h = (full.data && full.data.height) || 400;
                return fetch('/api/flash/' + mv.id + '/publish', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{"published":true}' })
                  .then(function() {
                    placeFlashMovie(mv, w, h);
                  });
              })
              .catch(function(e) { console.error('Flash insert failed', e); });
          };
          container.appendChild(div);
        });
      })
      .catch(function() {});
  });
})();
<\/script>`;
}

// ── Cloud panel (user-aware) ──────────────────────────────────────────────────
function cloudPanelHTML() {
  return `
<style>
  #mce-cloud-toggle{position:fixed;bottom:18px;right:18px;z-index:100000;width:38px;height:38px;border-radius:50%;background:#13131f;border:1px solid #444;color:#a78bfa;font-size:19px;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 14px rgba(0,0,0,.5);line-height:1}
  #mce-cloud-toggle:hover{background:#1e1e30;border-color:#a78bfa}
  #mce-cloud-panel{display:none;position:fixed;bottom:66px;right:18px;z-index:100000;width:320px;max-height:520px;background:#111;border:1px solid #2e2e3e;border-radius:8px;box-shadow:0 4px 28px rgba(0,0,0,.6);font-family:system-ui,sans-serif;font-size:12px;color:#ccc;flex-direction:column;overflow:hidden}
  #mce-cloud-panel.open{display:flex}
  .mcec-header{padding:10px 12px;background:#1a1a2e;border-bottom:1px solid #2e2e3e;display:flex;align-items:center;gap:8px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#a78bfa}
  .mcec-proj-name{font-weight:400;color:#777;font-size:10px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right}
  .mcec-actions{padding:8px 10px;display:flex;gap:5px;border-bottom:1px solid #222;flex-wrap:wrap}
  .mcec-btn{padding:4px 11px;border-radius:4px;border:1px solid #3a3a4e;background:#1a1a2a;color:#ccc;font-size:11px;cursor:pointer;white-space:nowrap}
  .mcec-btn:hover{background:#252535;border-color:#a78bfa;color:#fff}
  .mcec-btn.primary{background:#a78bfa;color:#000;border-color:#a78bfa;font-weight:700}
  .mcec-btn.primary:hover{background:#c4b5fd}
  .mcec-btn.danger{border-color:#ef444466;color:#ef4444}
  .mcec-btn.danger:hover{background:#2a1010;border-color:#ef4444}
  .mcec-btn.green{background:#16a34a;color:#fff;border-color:#16a34a;font-weight:700}
  .mcec-btn.green:hover{background:#15803d}
  .mcec-list{flex:1;overflow-y:auto;padding:5px}
  .mcec-item{display:flex;align-items:center;gap:5px;padding:6px 8px;border-radius:4px;border:1px solid #1e1e2e;margin-bottom:3px;background:#0d0d0d}
  .mcec-item:hover{border-color:#333;background:#131320}
  .mcec-item-name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;color:#e2e8f0;font-size:12px}
  .mcec-item-name:hover{color:#a78bfa}
  .mcec-item-date{font-size:9px;color:#555;flex-shrink:0}
  .mcec-status{padding:5px 12px;font-size:10px;color:#666;border-top:1px solid #1e1e2e;min-height:24px}
  .mcec-empty{padding:24px;text-align:center;color:#555;font-size:11px}
  .mcec-user-bar{padding:8px 12px;background:#0d0d1a;border-bottom:1px solid #1e1e2e;display:flex;align-items:center;gap:8px;font-size:11px}
  .mcec-avatar{width:22px;height:22px;border-radius:50%;object-fit:cover}
  .mcec-user-name{flex:1;color:#e2e8f0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .mcec-sub-badge{font-size:9px;padding:1px 5px;border-radius:3px;background:#16a34a33;color:#4ade80;border:1px solid #16a34a55}
  .mcec-gate{padding:20px 16px;display:flex;flex-direction:column;gap:10px;align-items:center;text-align:center}
  .mcec-gate p{color:#888;font-size:11px;margin:0 0 4px}
  .mcec-gate h3{color:#e2e8f0;font-size:13px;margin:0 0 2px}
  .mcec-claim-row{display:flex;gap:6px;width:100%;padding:0 8px}
  .mcec-claim-row input{flex:1;padding:5px 8px;background:#0d0d1a;border:1px solid #3a3a4e;border-radius:4px;color:#e2e8f0;font-size:11px;outline:none}
  .mcec-claim-row input:focus{border-color:#a78bfa}
  .mcec-profile-link{font-size:10px;color:#a78bfa;text-decoration:none;padding:2px 0}
  .mcec-profile-link:hover{text-decoration:underline}
</style>
<button id="mce-cloud-toggle" title="Cloud Projects">&#9729;</button>
<div id="mce-cloud-panel">
  <div class="mcec-header">
    <span>&#9729; Cloud</span>
    <span class="mcec-proj-name" id="mcec-proj-name"></span>
  </div>
  <div id="mcec-user-bar" style="display:none" class="mcec-user-bar">
    <img id="mcec-avatar" class="mcec-avatar" src="" alt="">
    <span id="mcec-user-name" class="mcec-user-name"></span>
    <label class="mcec-btn" style="padding:2px 7px;font-size:10px;cursor:pointer" title="Change your profile picture (magiccatengine.com + our-stuff.ca)">Photo<input type="file" accept="image/*" hidden onchange="MCE_CLOUD.changePhoto(this)"></label>
    <button class="mcec-btn" id="mcec-photo-reset" style="padding:2px 7px;font-size:10px;display:none" title="Switch back to your Google photo" onclick="MCE_CLOUD.resetPhoto()">Google photo</button>
    <button class="mcec-btn" style="padding:2px 7px;font-size:10px" onclick="MCE_CLOUD.logout()">Sign out</button>
  </div>
  <div id="mcec-gate-login" class="mcec-gate" style="display:none">
    <h3>Save your work to the cloud</h3>
    <p>Sign in with Google to save projects and build your profile page.</p>
    <button class="mcec-btn primary" onclick="MCE_CLOUD.loginGoogle()">Sign in with Google</button>
  </div>
  <div id="mcec-gate-claim" class="mcec-gate" style="display:none">
    <h3>Claim your profile URL</h3>
    <p>Choose a username to get your own page at<br><strong>magiccatengine.com/username</strong></p>
    <div class="mcec-claim-row">
      <input id="mcec-claim-input" type="text" placeholder="username" maxlength="30" oninput="MCE_CLOUD.checkUsername(this.value)">
      <button class="mcec-btn primary" id="mcec-claim-btn" onclick="MCE_CLOUD.claimUsername()" disabled>Claim</button>
    </div>
  </div>
  <div id="mcec-panel-main" style="display:none;flex-direction:column;flex:1;overflow:hidden">
    <div id="mcec-profile-bar" style="display:none;padding:6px 12px;background:#0d1a0d;border-bottom:1px solid #1a2e1a;font-size:10px;color:#4ade80">
      Your profile: <a id="mcec-profile-url" class="mcec-profile-link" href="#" target="_blank"></a>
      &nbsp;·&nbsp;
      <label style="cursor:pointer;color:#888" title="Show your profile in the community gallery">
        <input type="checkbox" id="mcec-public-toggle" style="vertical-align:middle;accent-color:#a78bfa" onchange="MCE_CLOUD.setPublic(this.checked)">
        Public gallery
      </label>
    </div>
    <div class="mcec-actions">
      <button class="mcec-btn green" onclick="MCE_CLOUD.publish()" title="Save what's in the editor and make it your live profile">&#128640; Publish</button>
      <button class="mcec-btn primary" onclick="MCE_CLOUD.save()">Save</button>
      <button class="mcec-btn" onclick="MCE_CLOUD.saveAs()" title="Save as a new version">Save As…</button>
      <button class="mcec-btn" onclick="MCE_CLOUD.newProject()">New</button>
      <button class="mcec-btn" onclick="MCE_CLOUD.refresh()" title="Refresh">&#8635;</button>
      <button class="mcec-btn" onclick="MCE_CLOUD.openAI()" title="Build a profile with AI — saved as a new version">&#10024; AI</button>
      <button class="mcec-btn" onclick="MCE_CLOUD.versions()" title="All your saved versions — choose which one is your live profile">Versions</button>
    </div>
    <div class="mcec-list" id="mcec-list"><div class="mcec-empty">Loading…</div></div>
  </div>
  <div class="mcec-status" id="mcec-status"></div>
</div>
<script>
(function() {
  var _id      = null;
  var _user    = null;
  var _pristine = null; // the editor's starter demo as first shown — autosave leaves it alone until it's edited
  var _statusEl = document.getElementById('mcec-status');
  var _listEl   = document.getElementById('mcec-list');
  var _nameEl   = document.getElementById('mcec-proj-name');

  function status(msg, ok) {
    _statusEl.textContent = msg;
    _statusEl.style.color = ok === false ? '#ef4444' : ok === true ? '#22c55e' : '#888';
    if (ok !== undefined) setTimeout(function(){ _statusEl.textContent = ''; }, 3000);
  }

  function apiFetch(url, opts) {
    opts = opts || {};
    opts.credentials = 'include';
    if (opts.body && typeof opts.body === 'object' && !(opts.body instanceof FormData)) {
      opts.body = JSON.stringify(opts.body);
      opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers);
    }
    return fetch(url, opts);
  }

  function showPanel(id) {
    ['mcec-gate-login','mcec-gate-claim','mcec-panel-main']
      .forEach(function(x){ document.getElementById(x).style.display='none'; });
    var el = document.getElementById(id);
    if (el) el.style.display = id === 'mcec-panel-main' ? 'flex' : '';
  }

  function renderUserBar(user) {
    if (!user) { document.getElementById('mcec-user-bar').style.display='none'; return; }
    document.getElementById('mcec-user-bar').style.display='flex';
    document.getElementById('mcec-avatar').src   = user.picture || '';
    document.getElementById('mcec-user-name').textContent = user.name || user.email;
    document.getElementById('mcec-photo-reset').style.display = user.customPicture ? '' : 'none';
  }

  function renderProfileBar(user) {
    var bar = document.getElementById('mcec-profile-bar');
    if (user && user.username) {
      var url = window.location.origin + '/' + user.username;
      document.getElementById('mcec-profile-url').textContent = url;
      document.getElementById('mcec-profile-url').href = url;
      bar.style.display = '';
    } else {
      bar.style.display = 'none';
    }
  }

  async function loadUser() {
    try {
      var res = await apiFetch('/api/me');
      var j   = await res.json();
      _user = j.user;
    } catch(e) { _user = null; }

    renderUserBar(_user);

    if (!_user) { showPanel('mcec-gate-login'); return; }
    if (!_user.username) { showPanel('mcec-gate-claim'); return; }

    renderProfileBar(_user);
    showPanel('mcec-panel-main');
    MCE_CLOUD.refresh();
  }

  function mceData() {
    if (typeof MCE === 'undefined') return null;
    return {
      version:       MCE.version || '1.0.0',
      project:       Object.assign({}, MCE.project),
      rootOrder:     (MCE.rootOrder || []).slice(),
      machines:      Object.assign({}, MCE.machines),
      events:        Object.assign({}, MCE.events),
      pipes:         Object.assign({}, MCE.pipes),
      views:         Object.assign({}, MCE.views),
      loops:         Object.assign({}, MCE.loops),
      vars:          Object.assign({}, MCE.vars),
      logic:         Object.assign({}, MCE.logic),
      templates:     Object.assign({}, MCE.templates),
      css:           typeof MCE.css === 'string' ? MCE.css : '',
      runtimeStyle:  MCE.runtimeStyle || 'clean',
      dbCollections: (function() {
        if (typeof DB === 'undefined' || !DB._store) return (MCE.dbCollections || []).slice();
        var stripMeta = function(d) { var r = Object.assign({}, d); delete r._id; delete r._created; delete r._updated; return r; };
        return Object.keys(DB._store)
          .filter(function(n) { return n !== '_machines'; })
          .map(function(n) {
            var c = DB._store[n];
            var seed = c.isArray
              ? c.docs.map(stripMeta)
              : (c.single && c.single._id ? [stripMeta(c.single)] : []);
            return { name: n, isArray: !!c.isArray, seed: seed };
          });
      })(),
      _nextId:       MCE._nextId || 1
    };
  }

  function syncName() {
    var n = MCE && MCE.project && MCE.project.name;
    _nameEl.textContent = n || '';
  }

function mceSquarePhoto(file, size) {
  return new Promise(function (resolve, reject) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      var w = img.naturalWidth, h = img.naturalHeight, s = Math.min(w, h), c = document.createElement('canvas');
      c.width = c.height = size;
      var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, size, size); x.imageSmoothingQuality = 'high';
      // portrait photos: crop a little above centre, where faces usually are
      x.drawImage(img, (w - s) / 2, h > w ? (h - s) * 0.3 : (h - s) / 2, s, s, 0, 0, size, size);
      c.toBlob(function (b) { b ? resolve(b) : reject(new Error('Could not read that image')); }, 'image/jpeg', 0.88);
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("That file isn't an image this browser can open")); };
    img.src = url;
  });
}
function mceUploadPhoto(url, file, headers) {
  return mceSquarePhoto(file, 512).then(function (blob) {
    return fetch(url, { method: 'POST', credentials: 'include', headers: Object.assign({ 'Content-Type': 'image/jpeg' }, headers || {}), body: blob });
  }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Upload failed'); return j; }); });
}
  window.MCE_CLOUD = {
    loginGoogle: function() { window.location.href = '/auth/google'; },

    changePhoto: function(input) {
      if (!input.files[0]) return;
      status('Uploading photo…');
      mceUploadPhoto('/api/profile/avatar', input.files[0]).then(function(j) {
        document.getElementById('mcec-avatar').src = j.picture; input.value = ''; status('Photo updated', true);
        if (_user) { _user.picture = j.picture; _user.customPicture = true; renderUserBar(_user); } else loadUser();
      }, function(e) { status(e.message, false); input.value = ''; });
    },
    resetPhoto: function() {
      apiFetch('/api/profile/avatar', { method: 'DELETE' }).then(function(r) { return r.json(); }).then(function(j) {
        document.getElementById('mcec-avatar').src = j.picture || ''; status('Back to your Google photo', true);
        if (_user) { _user.picture = j.picture; _user.customPicture = false; renderUserBar(_user); } else loadUser();
      });
    },

    async logout() {
      await apiFetch('/auth/logout', { method: 'POST' });
      _user = null; _id = null;
      renderUserBar(null);
      showPanel('mcec-gate-login');
    },

    async setPublic(isPublic) {
      if (!_id) return status('Save a profile first', false);
      try {
        await apiFetch('/api/projects/' + _id, { method: 'PUT', body: JSON.stringify({ public: isPublic }) });
        status(isPublic ? 'Profile added to community gallery ✓' : 'Profile removed from gallery ✓', true);
      } catch(e) { status('Could not update', false); }
    },

    _checkTimer: null,
    checkUsername: function(val) {
      var btn = document.getElementById('mcec-claim-btn');
      btn.disabled = true;
      clearTimeout(MCE_CLOUD._checkTimer);
      var slug = val.toLowerCase().replace(/[^a-z0-9_-]/g,'');
      if (slug.length < 3) return;
      MCE_CLOUD._checkTimer = setTimeout(async function() {
        try {
          var res = await apiFetch('/api/profile/check/' + encodeURIComponent(slug));
          var j = await res.json();
          btn.disabled = !j.available;
          status(j.available ? slug + ' is available' : slug + ' is taken', j.available ? true : false);
        } catch(e) {}
      }, 400);
    },

    async claimUsername() {
      var val = document.getElementById('mcec-claim-input').value.trim().toLowerCase();
      if (!val) return;
      status('Claiming…');
      try {
        var res = await apiFetch('/api/profile/claim', { method: 'POST', body: { username: val } });
        var j = await res.json();
        if (!res.ok) return status(j.error, false);
        _user.username = j.username;
        renderProfileBar(_user);
        showPanel('mcec-panel-main');
        MCE_CLOUD.refresh();
        status('Username claimed: ' + j.username, true);
      } catch(e) { status('Error: ' + e.message, false); }
    },

    // Save what's in the editor (to the version that's open, or a new one) and make it live.
    // The previously live version stays in My profile versions.
    async publish() {
      if (typeof MCE === 'undefined' || !(MCE.rootOrder || []).length) return status('Nothing to publish yet — build something first', false);
      status('Publishing…');
      if (!(await MCE_CLOUD.save(true)) || !_id) return status('Could not save — please try again', false);
      try {
        var j = await makeLive(_id);
        status(j.url ? 'Live at magiccatengine.com' + j.url : 'Published!', true);
      } catch(e) { status('Error: ' + e.message, false); }
    },

    openAI: function() {
      document.getElementById('mce-cloud-panel').classList.remove('open');
      listProjects().then(function(list) {
        var ai = list.filter(function(p) { return p.source === 'ai' && p.aiPrompt; })[0];
        openAIBuilder(ai ? ai.aiPrompt : aiTemplate(), false, ai && ai.aiMedia);
      }, function() { openAIBuilder(aiTemplate(), false); });
    },
    versions: function() {
      document.getElementById('mce-cloud-panel').classList.remove('open');
      openVersions();
    },

    _hold: false, // set while a new version is being created, so autosave can't write into the old one
    async save(silent) {
      var data = mceData();
      if (!data) return silent ? null : status('MCE not ready', false);
      if (silent && MCE_CLOUD._hold) return false;
      if (silent && !_id && _pristine && _pristine === JSON.stringify([data.rootOrder, data.machines])) return false; // untouched starter demo
      if (!_id && !data.rootOrder.length) return silent ? false : status('Nothing to save yet', false); // don't create empty projects
      var name = (MCE.project && MCE.project.name) || 'Untitled';
      var ind = document.getElementById('autosave-status');
      if (!silent) status('Saving…');
      if (ind) ind.textContent = 'saving…';
      try {
        var res = await apiFetch(_id ? '/api/projects/' + _id : '/api/projects', {
          method: _id ? 'PUT' : 'POST',
          body: { name: name, data: data }
        });
        if (!res.ok) { var e = await res.json(); throw new Error(e.error || res.statusText); }
        var j = await res.json();
        _id = j.id;
        syncName();
        if (!silent) { status('Saved: ' + name, true); MCE_CLOUD.refresh(); }
        if (ind) { ind.textContent = 'Saved'; setTimeout(function() { if (ind.textContent === 'Saved') ind.textContent = ''; }, 2500); }
        return true;
      } catch(e) {
        if (!silent) status('Error: ' + e.message, false);
        if (ind) ind.textContent = '⚠ save failed';
        return false;
      }
    },

    async saveAs() {
      var name = prompt('Project name:', (MCE && MCE.project && MCE.project.name) || 'Untitled');
      if (!name) return;
      if (MCE && MCE.project) MCE.project.name = name;
      _id = null;
      syncName();
      await MCE_CLOUD.save();
    },

    newProject() {
      if (!confirm('Start a new project? Unsaved changes will be lost.')) return;
      _id = null;
      if (typeof UI !== 'undefined' && UI._loadJSON) {
        UI._loadJSON({ version:'1.0.0', project:{ name:'Untitled' }, rootOrder:[], machines:{}, events:{}, pipes:{}, views:{}, loops:{}, vars:{}, logic:{}, dbCollections:[], _nextId:1 });
      }
      syncName();
      status('New project ready', true);
    },

    async load(id) {
      status('Loading…');
      try {
        var res = await apiFetch('/api/projects/' + id);
        if (!res.ok) throw new Error('Not found');
        var j = await res.json();
        if (typeof UI === 'undefined' || !UI._loadJSON) return status('UI not ready', false);
        UI._loadJSON(j.data);
        _id = j.id;
        syncName();
        status('Loaded: ' + j.name, true);
        document.getElementById('mce-cloud-panel').classList.remove('open');
      } catch(e) { status('Error: ' + e.message, false); }
    },

    async delete(id, name) {
      if (!confirm('Delete "' + name + '"?')) return;
      try {
        var res = await apiFetch('/api/projects/' + id, { method: 'DELETE' });
        if (!res.ok) throw new Error('Failed');
        if (_id === id) { _id = null; _nameEl.textContent = ''; }
        status('Deleted', true);
        MCE_CLOUD.refresh();
      } catch(e) { status('Error: ' + e.message, false); }
    },

    async setProfile(id, name) {
      if (!confirm('Make "' + name + '" your live profile page? Your current one stays saved in Versions.')) return;
      try {
        await makeLive(id);
        status('Live profile updated', true);
      } catch(e) { status('Error: ' + e.message, false); }
    },

    async refresh() {
      try {
        var res = await apiFetch('/api/projects');
        if (res.status === 401 || res.status === 403) { loadUser(); return; }
        var list = await res.json();
        if (!list.length) {
          _listEl.innerHTML = '<div class="mcec-empty">No saved projects.<br>Click Save to create one.</div>';
          return;
        }
        // Sync the public toggle for the current profile project
        var profileProj = list.find(function(p) { return p.isProfile; });
        var tog = document.getElementById('mcec-public-toggle');
        if (tog && profileProj) tog.checked = !!profileProj.public;
        _listEl.innerHTML = list.map(function(p) {
          var d = p.updated_at ? new Date(p.updated_at).toLocaleDateString() : '';
          return '<div class="mcec-item" data-id="' + esc(p.id) + '" data-name="' + esc(p.name) + '">' +
            (p.source === 'ai' ? '<span title="Built with AI">&#10024;</span>' : '') +
            '<span class="mcec-item-name" data-act="load" title="Open in the editor">' + esc(p.name) + '</span>' +
            (p.isProfile
              ? '<span title="This is your live profile" style="font-size:9px;font-weight:800;letter-spacing:1px;color:#4ade80;border:1px solid #16a34a;border-radius:3px;padding:1px 4px">LIVE</span>'
              : '<button class="mcec-btn" style="padding:2px 5px;font-size:9px" data-act="profile" title="Make this your live profile"' + (p.empty ? ' disabled' : '') + '>Use as profile</button>') +
            '<span class="mcec-item-date">' + d + '</span>' +
            (p.isProfile ? '' : '<button class="mcec-btn danger" style="padding:2px 6px;font-size:10px" data-act="delete" title="Delete">&#215;</button>') +
          '</div>';
        }).join('');
      } catch(e) {
        _listEl.innerHTML = '<div class="mcec-empty" style="color:#ef4444">Failed to connect</div>';
      }
    }
  };

  _listEl.addEventListener('click', function(e) {
    var t = e.target.closest('[data-act]'), row = t && t.closest('[data-id]');
    if (!row || t.disabled) return;
    if (t.dataset.act === 'load') MCE_CLOUD.load(row.dataset.id);
    else if (t.dataset.act === 'profile') MCE_CLOUD.setProfile(row.dataset.id, row.dataset.name);
    else if (t.dataset.act === 'delete') MCE_CLOUD.delete(row.dataset.id, row.dataset.name);
  });

  document.getElementById('mce-cloud-toggle').addEventListener('click', function() {
    var panel = document.getElementById('mce-cloud-panel');
    panel.classList.toggle('open');
    if (panel.classList.contains('open')) {
      loadUser();
      syncName();
    }
  });

  // Handle post-OAuth redirects
  var params = new URLSearchParams(window.location.search);
  if (params.get('auth') === 'success') {
    history.replaceState({}, '', window.location.pathname);
    document.getElementById('mce-cloud-panel').classList.add('open');
    loadUser();
  }

  setTimeout(function() { syncName(); }, 800);

  // Note: there is intentionally no silent autosave-on-unload here anymore.
  // It used to PUT whatever was in memory the instant a tab closed/refreshed,
  // which repeatedly clobbered published profiles with stale/partial in-memory
  // state from old tabs. Saving is explicit now — the Save button only.

  // ── Profile versions + "Build your profile with AI" ─────────────────────────
  // Every AI build is saved as its own project (source 'ai'); work built by hand is saved
  // with Save / Save As / "Save the editor as a new version". Any saved version can be made
  // the live profile (POST /api/projects/:id/make-profile). Nothing is ever overwritten.
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var BTN = 'padding:10px 18px;border-radius:999px;font:600 14px system-ui,sans-serif;cursor:pointer;text-decoration:none;display:inline-block;border:1px solid #2a2a44;background:transparent;color:#cbd5e1;';
  var BTN_MAIN = BTN + 'background:#a78bfa;color:#0b0b18;border-color:#a78bfa;';
  var ROW = 'display:flex;gap:10px;flex-wrap:wrap;margin-top:12px';
  var TITLE = 'font-size:22px;font-weight:700;margin-bottom:6px';
  var SUB = 'color:#94a3b8;margin:0 0 14px;line-height:1.5';
  function when(d) { return new Date(d || Date.now()).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  function username() { return (_user && _user.username) || (window.MCE_PROFILE && window.MCE_PROFILE.username) || ''; }
  function aiTemplate() {
    var n = (_user && _user.name) || (window.MCE_PROFILE && window.MCE_PROFILE.name) || '[your name]';
    return ['Build me an animated Flash2 profile for our-stuff.ca.', '', 'My name: ' + n, 'What I do: [e.g. wedding photographer in Halifax]',
      'About me: [2–3 sentences about you, in your own words]', 'Show off: [projects, hobbies, favourite things, links]',
      'Style: [e.g. dark and minimal · bright and playful · cozy cabin · retro arcade]'].join(String.fromCharCode(10));
  }
  function overlay(id, width) {
    var old = document.getElementById(id); if (old) old.remove();
    var ov = document.createElement('div'); ov.id = id;
    ov.style.cssText = 'position:fixed;inset:0;z-index:100001;background:rgba(6,6,15,.82);backdrop-filter:blur(6px);display:grid;place-items:center;padding:16px;font:14px system-ui,sans-serif;color:#e2e8f0';
    ov.innerHTML = '<div style="width:min(' + (width || 640) + 'px,100%);max-height:calc(100vh - 32px);overflow:auto;box-sizing:border-box;background:#0f0f1e;border:1px solid #2a2a44;border-radius:16px;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,.5)"></div>';
    ov.addEventListener('click', function (e) { if (e.target === ov && !ov.dataset.busy) ov.remove(); });
    document.body.appendChild(ov);
    return ov;
  }
  function listProjects() {
    return apiFetch('/api/projects').then(function (r) { if (!r.ok) throw new Error('Please sign in again.'); return r.json(); });
  }
  function makeLive(id) {
    return apiFetch('/api/projects/' + id + '/make-profile', { method: 'POST' }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Could not change your profile.'); MCE_CLOUD.refresh(); return j; });
    });
  }
  function profileLinks() {
    var u = encodeURIComponent(username());
    return '<a target="_blank" rel="noopener" href="https://our-stuff.ca/' + u + '" style="' + BTN_MAIN + '">View on our-stuff.ca ↗</a>' +
      '<a target="_blank" rel="noopener" href="/' + u + '" style="' + BTN + '">magiccatengine.com/' + u + ' ↗</a>';
  }

  // Attachments are uploaded to the person's media as soon as they're picked (photos are
  // shrunk first, so phone pictures upload fast), then passed to the AI by URL.
  var ATT_MAX = { style: 1, images: 8, audio: 3, video: 2 };
  function shrinkImage(file, max) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('Could not read that image.')); }, 'image/jpeg', 0.86);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('“' + file.name + '” isn’t an image this browser can open — try a JPG or PNG.')); };
      img.src = url;
    });
  }
  function prepFile(kind, f) {
    if (kind === 'video') {
      if (f.size > 100 * 1024 * 1024) return Promise.reject(new Error('“' + f.name + '” is over 100 MB.'));
      return new Promise(function (resolve, reject) { // its picture size: the movie lays it out by it
        var url = URL.createObjectURL(f), v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
        v.onloadedmetadata = function () { URL.revokeObjectURL(url); if (!v.videoWidth) return reject(new Error('“' + f.name + '” has no picture.')); resolve({ blob: f, name: f.name, w: v.videoWidth, h: v.videoHeight }); };
        v.onerror = function () { URL.revokeObjectURL(url); reject(new Error('“' + f.name + '” isn’t a video this browser can play — try an MP4.')); };
        v.src = url;
      });
    }
    if (kind === 'audio') {
      if (f.size > 25 * 1024 * 1024) return Promise.reject(new Error('“' + f.name + '” is over 25 MB.'));
      return Promise.resolve({ blob: f, name: f.name });
    }
    if (/gif$/i.test(f.type) && f.size < 4 * 1024 * 1024) return Promise.resolve({ blob: f, name: f.name }); // keep animation
    return shrinkImage(f, kind === 'style' ? 1280 : 1600).then(function (b) { return { blob: b, name: f.name.replace(/[.][^.]*$/, '') + '.jpg' }; });
  }

  function openAIBuilder(prompt, autorun, media) {
    var ov = overlay('mce-ai-profile', 800), box = ov.firstChild, name = '', timer = null, uploading = 0, lastQuota = null, lastFlash = null;
    var att = { style: (media && media.style) || null, images: ((media && media.images) || []).slice(), audio: ((media && media.audio) || []).slice(), video: ((media && media.video) || []).slice() };
    var q = function (s) { return box.querySelector(s); };
    var slot = function (kind, title, help, btn, accept) {
      return '<div data-slot="' + kind + '" style="flex:1 1 210px;min-width:0;border:1px dashed #33335a;border-radius:12px;padding:12px;background:#0b0b18">' +
        '<div style="font-weight:700;font-size:13px;color:#e2e8f0">' + title + ' <span style="font-weight:400;color:#64748b">· optional</span></div>' +
        '<p style="margin:4px 0 8px;font-size:12px;color:#94a3b8;line-height:1.4">' + help + '</p>' +
        '<div class="mai-items" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px"></div>' +
        '<label style="' + BTN + 'padding:6px 12px;font-size:12px">' + btn + '<input type="file" accept="' + accept + '"' + (kind === 'style' ? '' : ' multiple') + ' hidden></label>' +
        '<div class="mai-up" style="font-size:12px;color:#94a3b8;margin-top:6px"></div></div>';
    };
    box.innerHTML = '<div style="' + TITLE + '">✨ Build your profile with AI</div>' +
      '<p style="' + SUB + '">Describe yourself, add photos, music, or a picture whose style you love — and the AI builds your profile as an animated Flash2 movie, with a phone version, a mini-game and a contact form. Every build is saved as a new version: your first one goes live, and after that you choose which version is your profile.</p>' +
      '<textarea class="mai-prompt" rows="7" maxlength="2000" style="width:100%;box-sizing:border-box;background:#06060f;color:#e2e8f0;border:1px solid #2a2a44;border-radius:10px;padding:12px;font:13px/1.5 system-ui,sans-serif;resize:vertical"></textarea>' +
      '<label style="display:block;margin-top:12px;font-weight:700;font-size:13px;color:#e2e8f0">🌐 Build it from your website <span style="font-weight:400;color:#64748b">· optional — the AI reads it and uses its words and pictures</span>' +
        '<input class="mai-site" type="url" inputmode="url" maxlength="300" placeholder="yourwebsite.com" style="display:block;width:100%;box-sizing:border-box;margin-top:6px;background:#06060f;color:#e2e8f0;border:1px solid #2a2a44;border-radius:10px;padding:10px 12px;font:13px system-ui,sans-serif"></label>' +
      '<div class="mai-att" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px">' +
        slot('style', '🎨 Style inspiration', 'A phone photo of a painting, a poster, fabric, a room… The AI takes its colours and mood.', 'Add a picture', 'image/*') +
        slot('images', '🖼 Photos', 'Up to 8. The AI places them on your page and writes captions.', 'Add photos', 'image/*') +
        slot('audio', '🎵 Music & audio', 'Up to 3 tracks (MP3, M4A, WAV, OGG), added as players.', 'Add audio', 'audio/*') +
        slot('video', '🎬 Videos', 'Up to 2 (MP4, MOV, WebM — 100 MB each), shown with tap-to-play.', 'Add videos', 'video/mp4,video/quicktime,video/webm') +
      '</div>' +
      '<div class="mai-progress" hidden style="margin-top:14px"><div style="height:6px;border-radius:3px;background:#1e1e36;overflow:hidden"><div class="mai-bar" style="height:100%;width:3%;background:linear-gradient(90deg,#a78bfa,#f472b6);transition:width .8s"></div></div><p class="mai-step" style="color:#cbd5e1;margin:10px 0 0"></p></div>' +
      '<p class="mai-err" style="color:#f87171;margin:10px 0 0"></p>' +
      '<div class="mai-acts" style="' + ROW + ';justify-content:flex-end">' +
        '<button class="mai-versions" style="' + BTN + '">My profile versions</button>' +
        '<span class="mai-quota" style="margin-right:auto;align-self:center;font-size:12px;color:#94a3b8"></span>' +
        '<button class="mai-cancel" style="' + BTN + '">Cancel</button>' +
        '<button class="mai-go" style="' + BTN_MAIN + '">✨ Build it</button></div>';
    q('.mai-prompt').value = prompt;
    q('.mai-site').value = (media && media.website) || '';
    q('.mai-cancel').onclick = function () { ov.remove(); };
    q('.mai-versions').onclick = function () { ov.remove(); openVersions(); };
    q('.mai-go').onclick = run;

    function upMsg(kind, t, bad) { var m = box.querySelector('[data-slot="' + kind + '"] .mai-up'); m.textContent = t; m.style.color = bad ? '#f87171' : '#94a3b8'; }
    function renderAtt() {
      ['style', 'images', 'audio', 'video'].forEach(function (k) {
        var list = k === 'style' ? (att.style ? [att.style] : []) : att[k], s = box.querySelector('[data-slot="' + k + '"]');
        s.querySelector('.mai-items').innerHTML = list.map(function (a, i) {
          var rm = '<button data-rm="' + k + ':' + i + '" title="Remove" style="position:absolute;top:3px;right:3px;width:20px;height:20px;border-radius:50%;border:0;background:rgba(0,0,0,.75);color:#fff;cursor:pointer;font-size:13px;line-height:20px;padding:0">×</button>';
          return k === 'audio' || k === 'video'
            ? '<div style="position:relative;display:flex;align-items:center;gap:6px;width:100%;box-sizing:border-box;padding:6px 30px 6px 8px;border:1px solid #2a2a44;border-radius:8px;font-size:12px"><span>' + (k === 'video' ? '🎬' : '🎵') + '</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(a.name) + '</span>' + rm + '</div>'
            : '<div style="position:relative;' + (k === 'style' ? 'width:100%;height:120px' : 'width:62px;height:62px') + ';border-radius:8px;overflow:hidden;border:1px solid #2a2a44"><img src="' + esc(a.url) + '" alt="' + esc(a.name) + '" title="' + esc(a.name) + '" style="width:100%;height:100%;object-fit:cover;display:block">' + rm + '</div>';
        }).join('');
        s.querySelector('label').style.display = list.length >= ATT_MAX[k] ? 'none' : '';
      });
    }
    box.querySelector('.mai-att').addEventListener('click', function (e) {
      var b = e.target.closest('[data-rm]'); if (!b) return;
      var p = b.dataset.rm.split(':');
      if (p[0] === 'style') att.style = null; else att[p[0]].splice(+p[1], 1);
      renderAtt();
    });
    box.querySelectorAll('[data-slot] input[type=file]').forEach(function (inp) {
      inp.onchange = function () {
        var k = inp.closest('[data-slot]').dataset.slot, files = Array.prototype.slice.call(inp.files || []);
        var room = ATT_MAX[k] - (k === 'style' ? (att.style ? 1 : 0) : att[k].length);
        inp.value = '';
        if (files.length > room) { files = files.slice(0, room); }
        if (!files.length) return;
        uploading++; upMsg(k, 'Uploading ' + files.length + (files.length > 1 ? ' files…' : ' file…'));
        var ready = [];
        Promise.all(files.map(function (f) { return prepFile(k, f); }))
          .then(function (r) {
            ready = r; var fd = new FormData();
            ready.forEach(function (r) { fd.append('files', r.blob, r.name); });
            return apiFetch('/api/files/upload', { method: 'POST', body: fd });
          })
          .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Upload failed.'); return j.uploaded || []; }); })
          .then(function (up) {
            if (!up.length) throw new Error('That file type isn’t supported.');
            up.forEach(function (u, i) {
              var item = { url: u.url, name: up.length === files.length ? files[i].name : u.name };
              if (k === 'video' && up.length === files.length && ready[i].w) { item.w = ready[i].w; item.h = ready[i].h; }
              if (k === 'style') att.style = item; else att[k].push(item);
            });
            upMsg(k, up.length < files.length ? 'Some files were skipped (unsupported type).' : '', up.length < files.length);
            renderAtt();
          })
          .catch(function (e) { upMsg(k, e.message, true); })
          .then(function () { uploading--; });
      };
    });
    renderAtt();
    showQuota();
    window.addEventListener('focus', function () { if (ov.isConnected && q('.mai-go') && q('.mai-go').disabled && !ov.dataset.busy) showQuota(); }); // (back from buying one)
    if (autorun) run();

    // "3 of 5 AI designs left today" — and no Build button once they're used up
    function showQuota(qt) {
      (qt ? Promise.resolve(qt) : apiFetch('/api/ai/quota').then(function (r) { return r.ok ? r.json() : null; })).then(function (qt) {
        var el = q('.mai-quota'), go = q('.mai-go');
        if (!qt || !el) return;
        if (qt.unlimited) { el.textContent = 'Unlimited AI designs (admin)'; return; }
        el.textContent = qt.text;
        if (!qt.remaining) el.innerHTML += ' · <a href="https://our-stuff.ca/plan" target="_blank" rel="noopener" style="color:#fbbf24">Plan and prices</a>';
        el.style.color = qt.remaining ? '#94a3b8' : '#fbbf24';
        go.disabled = !qt.remaining; go.style.opacity = qt.remaining ? '' : '.45'; go.style.cursor = qt.remaining ? 'pointer' : 'not-allowed';
      }, function () {});
    }

    function run() {
      var text = q('.mai-prompt').value.trim(), site = q('.mai-site').value.trim();
      att.website = site;
      if ((!text && !site) || q('.mai-go').disabled) return;
      if (!text) text = 'Build my profile from my website.';
      if (uploading) { q('.mai-err').textContent = 'Just a moment — your files are still uploading.'; return; }
      var steps = ['Reading your description…', 'Choosing colours and fonts…', 'Writing your About section…', 'Animating your Flash2 intro…', 'Designing your mini-game…', 'Making a phone version…', 'Adding your contact form…', 'Almost there…'];
      if (att.style) steps.unshift('Studying your style picture…');
      if (att.images.length) steps.splice(3, 0, 'Placing your photos…');
      if (att.audio.length) steps.splice(steps.length - 2, 0, 'Adding your music…');
      if (att.video.length) steps.splice(steps.length - 2, 0, 'Adding your videos…');
      if (site) steps.unshift('Reading your website…', 'Picking the best pictures from your website…');
      var hadLive = true;
      name = 'AI profile · ' + when();
      ov.dataset.busy = '1';
      q('.mai-err').textContent = ''; q('.mai-acts').style.display = 'none'; q('.mai-prompt').disabled = true; q('.mai-site').disabled = true; q('.mai-progress').hidden = false;
      q('.mai-att').style.cssText += ';opacity:.5;pointer-events:none';
      var t0 = Date.now();
      timer = setInterval(function () {
        var s = (Date.now() - t0) / 1000;
        q('.mai-bar').style.width = Math.min(92, 3 + s * 1.2) + '%';
        q('.mai-step').textContent = steps[Math.min(steps.length - 1, Math.floor(s / 10))];
      }, 500);
      listProjects().then(function (list) {
          hadLive = list.some(function (p) { return p.isProfile && !p.empty; });
          // number AI builds so versions made the same minute are easy to tell apart
          var n = list.reduce(function (m, p) { var x = /^AI profile ([0-9]+)/.exec(p.name); return x ? Math.max(m, +x[1]) : m; }, 0);
          name = 'AI profile ' + (n + 1) + ' · ' + when();
        }, function () {})
        .then(function () {
          return fetch('/api/ai/generate', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: text, mode: 'profile', media: att }) });
        })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'The AI builder is unavailable right now.'); return j; }); })
        .then(function (j) {
          lastQuota = j.quota || null; lastFlash = j.flash || null;
          // the new page is a new version: detach from whatever was open, and keep autosave out until it has its own id
          MCE_CLOUD._hold = true; _id = null;
          UI._loadJSON({ version: '1.0.0', project: { name: name }, rootOrder: j.rootOrder || [j.rootId], machines: j.machines, events: j.events || {}, pipes: j.pipes || {},
            views: j.views || {}, loops: j.loops || {}, vars: j.vars || {}, logic: {}, css: j.css || '', dbCollections: [], _nextId: 1 });
          return apiFetch('/api/projects', { method: 'POST', body: { name: name, data: mceData(), source: 'ai', aiPrompt: text, aiMedia: j.media || att } });
        })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error('Your page was built but could not be saved (' + (j.error || r.status) + '). Press Save in the ☁ panel to keep it.'); return j; }); })
        .then(function (j) {
          _id = j.id; MCE_CLOUD._hold = false; syncName(); MCE_CLOUD.refresh();
          // started on our-stuff.ca: they asked for their profile, so the new build goes live
          return hadLive && !aiBack ? 'draft' : makeLive(j.id).then(function () { return 'live'; });
        })
        .then(function (state) {
          clearInterval(timer); delete ov.dataset.busy;
          // ...and straight back to it on our-stuff.ca — no stop here
          if (aiBack) { var to = aiBack; aiBack = null; q('.mai-bar').style.width = '100%'; q('.mai-step').textContent = '🎉 Done — taking you to your profile…'; location.replace(to); return; }
          done(state, _id, text);
        })
        .catch(function (e) {
          clearInterval(timer); delete ov.dataset.busy; MCE_CLOUD._hold = false;
          q('.mai-progress').hidden = true; q('.mai-acts').style.display = 'flex'; q('.mai-prompt').disabled = false; q('.mai-site').disabled = false;
          q('.mai-att').style.opacity = ''; q('.mai-att').style.pointerEvents = '';
          q('.mai-err').textContent = e.message; q('.mai-go').textContent = 'Try again';
          showQuota();
        });
    }
    function done(state, id, text) {
      box.innerHTML = (state === 'live'
        ? '<div style="' + TITLE + '">🎉 Your profile is live</div><p style="' + SUB + '">Saved as <b>' + esc(name) + '</b> and set as your profile. Build more versions any time and pick the one you like best.</p><div style="' + ROW + '">' + profileLinks() + '</div>'
        : '<div style="' + TITLE + '">✨ New version saved</div><p style="' + SUB + '"><b>' + esc(name) + '</b> is open in the editor. Your live profile hasn’t changed — make this one live if you like it better.</p>' +
          '<div style="' + ROW + '"><button class="mai-live" style="' + BTN_MAIN + '">Use as my profile</button></div>') +
        (lastFlash ? '<div style="' + ROW + '"><a href="/flash?movie=' + esc(lastFlash.wide) + '" target="_blank" rel="noopener" style="' + BTN + ';text-decoration:none">⚡ Edit the animation in Flash2</a><a href="/flash?movie=' + esc(lastFlash.phone) + '" target="_blank" rel="noopener" style="' + BTN + ';text-decoration:none">⚡ Edit the phone version</a></div>' : '') +
        '<div style="' + ROW + '"><button class="mai-again" style="' + BTN + '">✨ Build another version</button><button class="mai-versions" style="' + BTN + '">My profile versions</button><button class="mai-edit" style="' + BTN + '">Keep editing</button></div>' +
        '<p class="mai-err" style="color:#f87171;margin:10px 0 0"></p>';
      q('.mai-again').onclick = function () { openAIBuilder(text, false, att); };
      if (lastQuota && !lastQuota.unlimited) {
        var left = lastQuota.remaining;
        q('.mai-err').style.color = left ? '#94a3b8' : '#fbbf24';
        q('.mai-err').textContent = left ? lastQuota.text + '.' : 'That was your last AI design for now. You can get more at our-stuff.ca/plan, and edit any version by hand.';
        if (!left) { q('.mai-again').disabled = true; q('.mai-again').style.opacity = '.45'; q('.mai-again').style.cursor = 'not-allowed'; }
      }
      q('.mai-versions').onclick = function () { ov.remove(); openVersions(); };
      q('.mai-edit').onclick = function () { ov.remove(); };
      if (q('.mai-live')) q('.mai-live').onclick = function () {
        this.disabled = true;
        makeLive(id).then(function () { done('live', id, text); }, function (e) { q('.mai-err').textContent = e.message; q('.mai-live').disabled = false; });
      };
    }
  }

  function openVersions() {
    var ov = overlay('mce-versions'), box = ov.firstChild, lastPrompt = '', lastMedia = null;
    box.innerHTML = '<div style="display:flex;align-items:center;gap:10px;margin-bottom:6px"><div style="' + TITLE + ';margin:0;flex:1">My profile versions</div><button class="mv-close" style="' + BTN + 'padding:6px 14px">Close</button></div>' +
      '<p style="' + SUB + '">Everything you’ve saved — pages the AI built and pages you made yourself. The <b style="color:#4ade80">LIVE</b> one is what people see at our-stuff.ca/' + esc(username()) + '.</p>' +
      '<div class="mv-list" style="display:flex;flex-direction:column;gap:8px"><p style="color:#64748b">Loading…</p></div>' +
      '<div style="' + ROW + ';margin-top:16px"><button class="mv-ai" style="' + BTN_MAIN + '">✨ Build a new version with AI</button><button class="mv-save" style="' + BTN + '">Save the editor as a new version</button></div>' +
      '<p class="mv-msg" style="color:#94a3b8;margin:10px 0 0;min-height:18px"></p>';
    var listEl = box.querySelector('.mv-list');
    function msg(t, bad) { var m = box.querySelector('.mv-msg'); m.textContent = t; m.style.color = bad ? '#f87171' : '#94a3b8'; }
    function render() {
      listProjects().then(function (list) {
        var ai = list.filter(function (p) { return p.source === 'ai' && p.aiPrompt; })[0];
        lastPrompt = ai ? ai.aiPrompt : ''; lastMedia = ai ? ai.aiMedia : null;
        if (!list.length) { listEl.innerHTML = '<p style="color:#64748b">Nothing saved yet — build one with AI, or make a page in the editor and save it.</p>'; return; }
        listEl.innerHTML = list.map(function (p) {
          var small = BTN + 'padding:6px 12px;font-size:13px;';
          return '<div data-id="' + esc(p.id) + '" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:12px 14px;border:1px solid ' + (p.isProfile ? '#16a34a' : '#2a2a44') + ';border-radius:12px;background:' + (p.isProfile ? '#0d1a12' : '#0b0b18') + '">' +
            '<div style="flex:1;min-width:190px"><div class="mv-name" style="font-weight:600;color:#e2e8f0">' + esc(p.name) + '</div>' +
            '<div style="font-size:12px;color:#64748b;margin-top:2px"' + (p.aiPrompt ? ' title="' + esc(p.aiPrompt) + '"' : '') + '>' +
              (p.source === 'ai' ? '✨ Built with AI' : '✋ Built by hand') + ' · ' + when(p.updated_at) + (p.empty ? ' · empty' : '') + (String(p.id) === String(_id) ? ' · <span style="color:#a78bfa">open now</span>' : '') + '</div></div>' +
            (p.isProfile ? '<span style="font-size:11px;font-weight:800;letter-spacing:1px;color:#4ade80;padding:5px 11px;border:1px solid #16a34a;border-radius:999px">LIVE</span>' : '') +
            '<button data-act="open" style="' + small + '"' + (p.empty ? ' disabled' : '') + '>Open</button>' +
            (p.isProfile ? '' :
              '<button data-act="live" style="' + small + 'border-color:#16a34a;color:#4ade80"' + (p.empty ? ' disabled' : '') + '>Use as my profile</button>' +
              '<button data-act="del" style="' + small + 'color:#f87171;border-color:#7f1d1d">Delete</button>') +
            '</div>';
        }).join('');
      }).catch(function (e) { listEl.innerHTML = '<p style="color:#f87171">' + esc(e.message) + '</p>'; });
    }
    listEl.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-act]');
      if (!b || b.disabled) return;
      var row = b.closest('[data-id]'), id = row.dataset.id, nm = row.querySelector('.mv-name').textContent;
      if (b.dataset.act === 'open') { ov.remove(); MCE_CLOUD.load(id); }
      else if (b.dataset.act === 'live') {
        b.disabled = true;
        makeLive(id).then(function () { msg('“' + nm + '” is now your live profile.'); render(); }, function (err) { msg(err.message, true); b.disabled = false; });
      } else if (b.dataset.act === 'del') {
        if (!b.dataset.sure) {
          b.dataset.sure = '1'; b.textContent = 'Really delete?';
          setTimeout(function () { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Delete'; } }, 4000);
          return;
        }
        apiFetch('/api/projects/' + id, { method: 'DELETE' }).then(function (r) {
          if (!r.ok) throw new Error('Could not delete that version.');
          if (String(_id) === String(id)) _id = null;
          msg('Deleted “' + nm + '”.'); render(); MCE_CLOUD.refresh();
        }).catch(function (err) { msg(err.message, true); });
      }
    });
    box.querySelector('.mv-close').onclick = function () { ov.remove(); };
    box.querySelector('.mv-ai').onclick = function () { ov.remove(); openAIBuilder(lastPrompt || aiTemplate(), false, lastMedia); };
    box.querySelector('.mv-save').onclick = function () {
      if (typeof MCE === 'undefined' || !(MCE.rootOrder || []).length) return msg('The editor is empty — build something first.', true);
      var nm = 'My page · ' + when(), prevName = MCE.project && MCE.project.name;
      if (MCE.project) MCE.project.name = nm;
      MCE_CLOUD._hold = true;
      apiFetch('/api/projects', { method: 'POST', body: { name: nm, data: mceData() } }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error(j.error || 'Could not save.');
          _id = j.id; MCE_CLOUD._hold = false; syncName(); msg('Saved as “' + nm + '”.'); render(); MCE_CLOUD.refresh();
        });
      }).catch(function (err) { MCE_CLOUD._hold = false; if (MCE.project) MCE.project.name = prevName; msg(err.message, true); });
    };
    render();
  }

  // engine.html's own DOMContentLoaded handler (registered earlier) has loaded the starter demo by now
  document.addEventListener('DOMContentLoaded', function () {
    if (!_id && typeof MCE !== 'undefined') _pristine = JSON.stringify([MCE.rootOrder, MCE.machines]);
  });

  // Arriving from our-stuff.ca with a prompt and uploads (see /ai-profile): open the builder with them
  // in — and when they asked for it there (auto), build it straight away
  // (once it's built, the member goes straight back to their profile on our-stuff.ca — see run())
  var aiBack = window.MCE_AI_PROFILE && window.MCE_AI_PROFILE.auto && window.MCE_AI_PROFILE.back || null;
  if (window.MCE_AI_PROFILE) window.addEventListener('load', function () { setTimeout(function () { var A = window.MCE_AI_PROFILE; openAIBuilder(A.prompt, !!A.auto, A.media); }, 150); });

  // Auto-restore last saved project on page load
  if (window.MCE_PROFILE && window.MCE_PROFILE.isOwner && window.MCE_PROFILE.data && window.MCE_PROFILE.projectId) {
    document.addEventListener('DOMContentLoaded', function() {
      if (typeof UI !== 'undefined' && UI._loadJSON) {
        UI._loadJSON(window.MCE_PROFILE.data);
        _id = window.MCE_PROFILE.projectId;
        syncName();
        var ind = document.getElementById('autosave-status');
        if (ind) { ind.textContent = 'Restored'; setTimeout(function() { if (ind.textContent === 'Restored') ind.textContent = ''; }, 2500); }
      }
    });
  }
})();
</script>
`;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function htmlEsc(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function injectBeforeBodyEnd(html, injection) {
  const idx = html.lastIndexOf('</body>');
  return idx === -1 ? html + injection : html.slice(0, idx) + injection + '\n</body>' + html.slice(idx + 7);
}

// ── Landing page ──────────────────────────────────────────────────────────────
function landingPageHTML(user) {
  const userData = user ? {
    name: user.name || '',
    picture: user.picture || '',
    customPicture: require('./lib/avatar').isCustom(user),
    username: user.username || '',
  } : null;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Magic Cat Engine — Build Your Profile Page</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:system-ui,-apple-system,sans-serif;background:#fff;color:#111;min-height:100vh;line-height:1.5}
a{color:inherit;text-decoration:none}
nav{display:flex;align-items:center;padding:14px 48px;border-bottom:2px solid #000;position:sticky;top:0;background:#fff;z-index:100}
.nav-logo{height:52px;width:auto}
.nav-right{margin-left:auto;display:flex;align-items:center;gap:10px}
.nav-user{display:flex;align-items:center;gap:8px;font-size:13px;color:#333}
.nav-user img{width:26px;height:26px;border-radius:50%;object-fit:cover;border:1px solid #000}
.btn{display:inline-flex;align-items:center;gap:8px;padding:10px 22px;border-radius:0;font-size:14px;font-weight:700;cursor:pointer;border:2px solid #000;transition:all .12s;white-space:nowrap;letter-spacing:.01em}
.btn-primary{background:#000;color:#fff}
.btn-primary:hover{background:#333}
.btn-outline{background:#fff;color:#000}
.btn-outline:hover{background:#000;color:#fff}
.btn-sm{padding:7px 16px;font-size:13px}
.btn-ghost{background:transparent;color:#555;font-size:13px;padding:7px 12px;border:none;cursor:pointer}
.btn-ghost:hover{color:#000}
hero{display:block;text-align:center;padding:90px 24px 72px;border-bottom:2px solid #000}
.hero-logo{height:180px;width:auto;margin-bottom:32px}
hero h1{font-size:54px;font-weight:900;line-height:1.05;letter-spacing:-2px;margin-bottom:22px;color:#000}
hero p{font-size:19px;color:#444;max-width:500px;margin:0 auto 36px;line-height:1.65}
.url-demo{display:inline-block;font-family:'JetBrains Mono',monospace;font-size:13px;background:#f5f5f5;border:2px solid #000;padding:6px 14px;color:#000;margin-bottom:36px}
.url-demo span{color:#666}
.features{display:grid;grid-template-columns:repeat(3,1fr);gap:0;max-width:980px;margin:0 auto;padding:0 24px 0;border-bottom:2px solid #000}
.card{background:#fff;border-right:2px solid #000;padding:32px 28px}
.card:last-child{border-right:none}
.card-icon{font-size:24px;margin-bottom:14px}
.card h3{font-size:15px;font-weight:800;margin-bottom:7px;color:#000;text-transform:uppercase;letter-spacing:.05em}
.card p{font-size:13px;color:#555;line-height:1.6}
.discover{max-width:900px;margin:0 auto;padding:56px 24px;border-bottom:2px solid #000}
.discover h2{font-size:30px;font-weight:900;letter-spacing:-1px;margin-bottom:8px;color:#000;text-align:center}
.discover>.sub{color:#555;font-size:15px;text-align:center;margin-bottom:28px}
.search-box{max-width:480px;margin:0 auto 20px}
.search-box input{width:100%;padding:12px 16px;border:2px solid #000;font-size:15px;outline:none;font-family:inherit}
.search-box input:focus{background:#f9f9f9}
.search-results{max-width:480px;margin:0 auto;display:flex;flex-direction:column;gap:8px;min-height:0}
.search-result{display:flex;align-items:center;gap:12px;padding:10px 14px;border:2px solid #000;text-decoration:none;color:#000}
.search-result:hover{background:#000;color:#fff}
.search-result img{width:32px;height:32px;border-radius:50%;object-fit:cover;flex-shrink:0;border:1px solid #ccc}
.search-result .sr-name{font-size:14px;font-weight:700}
.search-result .sr-handle{font-size:12px;color:#777;display:block}
.search-result:hover .sr-handle{color:#ccc}
.search-empty{text-align:center;color:#888;font-size:13px;padding:12px}
.discover-cta{text-align:center;margin-top:20px}
.story-section{max-width:760px;margin:0 auto;padding:70px 24px;border-bottom:2px solid #000}
.story-section h2{font-size:30px;font-weight:900;letter-spacing:-1px;margin-bottom:20px;color:#000}
.story-section p{font-size:16px;color:#333;line-height:1.75}
.howitworks{max-width:760px;margin:0 auto;padding:70px 24px 60px;border-bottom:2px solid #000}
.howitworks h2{font-size:30px;font-weight:900;letter-spacing:-1px;margin-bottom:10px;color:#000}
.howitworks>.intro{font-size:16px;color:#333;line-height:1.75;margin-bottom:36px}
.concept{margin-bottom:28px}
.concept h3{font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;margin-bottom:8px;color:#000;border-left:3px solid #000;padding-left:10px}
.concept p{font-size:15px;color:#333;line-height:1.75;padding-left:13px}
.philosophy{font-size:17px;font-style:italic;color:#000;line-height:1.7;margin-top:36px;padding-top:28px;border-top:2px solid #000;font-weight:600}
.pricing{text-align:center;padding:60px 24px 100px}
.pricing h2{font-size:34px;font-weight:900;margin-bottom:10px;letter-spacing:-1px;color:#000}
.pricing>.sub{color:#555;margin-bottom:40px;font-size:15px}
.price-box{display:inline-flex;flex-direction:column;align-items:center;background:#fff;border:2px solid #000;padding:40px 52px;min-width:320px}
.price-num{font-size:64px;font-weight:900;color:#000;letter-spacing:-3px}
.price-per{font-size:16px;color:#555;margin-bottom:28px}
.price-list{list-style:none;text-align:left;margin-bottom:32px;display:flex;flex-direction:column;gap:10px}
.price-list li{font-size:14px;color:#222;display:flex;align-items:center;gap:8px}
.price-list li::before{content:'✓';font-weight:900;color:#000;flex-shrink:0}
.setup-panel{max-width:420px;margin:0 auto;background:#fff;border:2px solid #000;padding:28px;text-align:left;display:none;margin-top:28px}
.setup-panel h3{font-size:16px;font-weight:800;margin-bottom:6px;color:#000}
.setup-panel p{font-size:13px;color:#555;margin-bottom:18px}
.claim-row{display:flex;gap:0}
.claim-row input{flex:1;background:#fff;border:2px solid #000;border-right:none;padding:9px 12px;color:#000;font-size:13px;outline:none;font-family:monospace}
.claim-row input:focus{background:#f9f9f9}
.claim-hint{font-size:11px;margin-top:7px;min-height:16px}
.claim-hint.ok{color:#166534}
.claim-hint.err{color:#991b1b}
footer{border-top:2px solid #000;padding:20px 48px;text-align:center;color:#888;font-size:13px}
@media(max-width:700px){
  nav{padding:12px 20px}
  .nav-logo{height:40px}
  hero h1{font-size:36px}
  hero{padding:52px 20px 48px}
  .hero-logo{height:120px}
  .features{grid-template-columns:1fr}
  .card{border-right:none;border-bottom:2px solid #000}
  .card:last-child{border-bottom:none}
  .price-box{padding:30px 28px;min-width:0;width:100%;max-width:380px}
  .story-section,.howitworks{padding:48px 20px}
}
</style>
</head>
<body>
<div style="background:#000;color:#fff;text-align:center;padding:8px 16px;font-size:13px;font-weight:700;letter-spacing:.02em">Be Advised: Site In Alpha</div>
<nav>
  <img src="https://magiccatsoftware.ca/MCENGINELOGO.png" alt="Magic Cat Engine" class="nav-logo">
  <div class="nav-right" id="nav-right">
    <span class="nav-user" id="nav-user-info" style="display:none">
      <img id="nav-avatar" src="" alt="">
      <span id="nav-name"></span>
      <label class="btn-ghost" style="cursor:pointer" title="Upload a new profile picture — it shows on magiccatengine.com and our-stuff.ca">Change photo<input type="file" accept="image/*" hidden onchange="MCELanding.changePhoto(this)"></label>
      <a href="#" class="btn-ghost" id="nav-photo-reset" style="display:none" onclick="MCELanding.resetPhoto(); return false;">Use Google photo</a>
    </span>
    <a id="nav-editor-btn" href="#" class="btn btn-primary btn-sm" style="display:none">Open Editor →</a>
    <a id="nav-signin-btn" href="/auth/google" class="btn btn-outline btn-sm">Sign in with Google</a>
    <button id="nav-signout-btn" class="btn-ghost" style="display:none" onclick="MCELanding.logout()">Sign out</button>
  </div>
</nav>

<hero>
  <img src="https://magiccatsoftware.ca/MCENGINELOGO.png" alt="Magic Cat Engine" class="hero-logo">
  <h1>Build your profile<br>with a visual engine</h1>
  <div class="url-demo"><span>magiccatengine.com/</span>yourname</div><br>
  <div id="hero-cta">
    <a href="/auth/google" class="btn btn-primary">Sign in with Google — it's free</a>
    <a href="/demo" class="btn btn-outline" style="margin-left:10px">Try the demo →</a>
    <a href="/gallery" class="btn btn-outline" style="margin-left:10px">Community →</a>
    <a href="/examples" class="btn btn-outline" style="margin-left:10px">100 Examples →</a>
    <a href="/flash" class="btn btn-outline" style="margin-left:10px">Flash2 →</a>
  </div>
</hero>

<div class="features">
  <div class="card">
    <div class="card-icon">🎛</div>
    <h3>Visual DB-Driven IDE</h3>
    <p>Drag, drop, and wire up databases, events, and logic. Build real interactive pages without writing code.</p>
  </div>
  <div class="card">
    <div class="card-icon">⚡</div>
    <h3>Your own URL</h3>
    <p>Claim <strong>magiccatengine.com/yourname</strong> and share your live profile with the world.</p>
  </div>
  <div class="card">
    <div class="card-icon">☁</div>
    <h3>Cloud Projects</h3>
    <p>Save unlimited projects, open on any device, and publish your profile page with a single click.</p>
  </div>
</div>

<div class="discover" id="discover">
  <h2>Find people</h2>
  <p class="sub">Search public profiles built with Magic Cat Engine.</p>
  <div class="search-box">
    <input id="user-search-input" type="text" placeholder="Search by name or username…" autocomplete="off" oninput="MCELanding.search(this.value)">
  </div>
  <div class="search-results" id="search-results"></div>
  <div class="discover-cta"><a href="/gallery" class="btn btn-outline btn-sm">Browse all public profiles →</a></div>
</div>

<div class="story-section" id="story">
  <h2>The Story</h2>
  <p>The story of Magic Cat Engine can't be told without telling a little bit about myself. The short story is I got very sick, psychologically, but found a way of building applications that was one hundred percent no code. I ended up in hospital, but the technology stayed with me, and with AI I tried to tackle it, but it wasn't until Claude Code produced a working demo that I finally realized I had a real find in the middle of misery and madness.</p>
</div>

<div class="howitworks" id="how-it-works">
  <h2>How It Works</h2>
  <p class="intro">Magic Cat Engine feels like a lot to take in, you're working with all these different languages at once. The idea is simple, keep it as close to no code as possible, but I did place a zone where people can put all the code they want in.</p>

  <div class="concept">
    <h3>Events</h3>
    <p>First you have events, events you create to be fired at different instances, any of the machines in the system can listen in for events and do something when that event is fired.</p>
  </div>

  <div class="concept">
    <h3>Database &amp; Pipes</h3>
    <p>Next you have the database and Pipes, pipes simply connect you right to the database. You create a pipe and that does a POST or a GET.</p>
  </div>

  <div class="concept">
    <h3>Machines</h3>
    <p>Then there are Machines. Every visual element you see on the page is a Machine — a button, a text input, an image, a list. Machines are the building blocks of everything. Each one can listen for events, respond to data coming through a pipe, or send out events of its own. They talk to each other through Wires.</p>
  </div>

  <div class="concept">
    <h3>Wires</h3>
    <p>Wires are how Machines share information. You connect one Machine to another and the data flows between them automatically. Change a value in one place and everything wired to it updates. No code required, no refresh needed. The idea was always that a person should be able to look at the screen and see the shape of how the application works, the way you might look at plumbing and understand where the water goes.</p>
  </div>

  <div class="concept">
    <h3>Loops</h3>
    <p>Loops came out of a simple problem — what do you do when you have a list of things? A list of products, a list of messages, a list of anything. A Loop takes a pipe, takes that data coming back, and automatically stamps out a Machine for each item. You design one, and the Loop handles the rest. It was one of those moments in development where something clicked into place so cleanly it almost felt like cheating.</p>
  </div>

  <div class="concept">
    <h3>Views</h3>
    <p>Views handle pages. When your application needs to show different screens depending on where the user is — a home page, a profile page, a settings page — Views manage that routing. The URL changes, the right content appears, and the whole thing stays inside that single file.</p>
  </div>

  <div class="concept">
    <h3>One File</h3>
    <p>And that single file is the point. Everything Magic Cat Engine produces is one standalone HTML file. No server required to run it, no framework to install, no dependencies to manage. You can put it on a USB stick. You can email it. You can open it ten years from now and it will still work. That felt important to me, especially building this the way I did — in hospital, on borrowed time, with no guarantee of infrastructure or stability. The output had to be something that could survive on its own.</p>
  </div>

  <div class="concept">
    <h3>Logic Panel</h3>
    <p>Finally there's the Logic Panel. This is where the no-code meets the can-code. The Logic Panel is a visual if-else system — you set up conditions, you define what happens when they're true, what happens when they're not. For most things that's enough. But if you need to go further, if you need to write actual JavaScript, there's a zone for that too. I didn't want to make a system that imprisoned people. I just wanted the door to be optional.</p>
  </div>

  <p class="philosophy">The whole thing is held together by one philosophy: the application should be readable by looking at it. Not at the source code, not at a terminal, not at a spreadsheet of configuration. At the screen itself. That was the dream I carried through some very dark places. I'm glad it made it out the other side.</p>
</div>

<div class="pricing" id="pricing">
  <h2>Free for everyone</h2>
  <p class="sub">No subscription, no credit card. Sign in and start building.</p>
  <div class="price-box featured">
    <div class="price-num">Free</div>
    <div class="price-per">everything included</div>
    <ul class="price-list">
      <li>Your own profile URL</li>
      <li>Full visual IDE access</li>
      <li>Instant publishing</li>
      <li>Flash2 animation studio</li>
      <li>Your profile on our-stuff.ca</li>
    </ul>
    <div id="pricing-cta" style="width:100%">
      <a href="/auth/google" class="btn btn-primary" style="width:100%;justify-content:center">Get started →</a>
    </div>
  </div>

  <div class="setup-panel" id="setup-panel" style="margin-top:28px">
    <h3 id="setup-title"></h3>
    <p id="setup-desc"></p>
    <div id="claim-form" style="display:none">
      <div class="claim-row">
        <input id="claim-input" type="text" placeholder="yourname" maxlength="30" oninput="MCELanding.checkSlug(this.value)">
        <button class="btn btn-primary btn-sm" id="claim-btn" onclick="MCELanding.claim()" disabled>Claim</button>
      </div>
      <div class="claim-hint" id="claim-hint"></div>
    </div>
  </div>
</div>

<footer>&copy; 2026 Magic Cat Software · <a href="/flash" style="text-decoration:underline">Flash2 studio</a> · <a href="/developers" style="text-decoration:underline">Flash2 API for developers</a></footer>

<script>
(function() {
  var USER = ${JSON.stringify(userData)};
  var _checkTimer = null;
  var _searchTimer = null;

  function esc(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function apiFetch(url, opts) {
    opts = Object.assign({ credentials: 'include' }, opts || {});
    if (opts.body && typeof opts.body === 'object') {
      opts.body = JSON.stringify(opts.body);
      opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    }
    return fetch(url, opts);
  }

  function renderNav() {
    if (!USER) return;
    document.getElementById('nav-signin-btn').style.display = 'none';
    document.getElementById('nav-signout-btn').style.display = '';
    var info = document.getElementById('nav-user-info');
    info.style.display = 'flex';
    if (USER.picture) document.getElementById('nav-avatar').src = USER.picture;
    if (USER.customPicture) document.getElementById('nav-photo-reset').style.display = '';
    document.getElementById('nav-name').textContent = USER.name || '';
    var btn = document.getElementById('nav-editor-btn');
    if (USER.username) {
      btn.href = '/develop/' + encodeURIComponent(USER.username);
      btn.textContent = 'Open Editor →';
      btn.style.display = '';
    } else {
      btn.href = '#';
      btn.textContent = 'Set up workspace →';
      btn.style.display = '';
      btn.addEventListener('click', function(e) { e.preventDefault(); MCELanding.showClaim(); });
    }
  }

  function renderHeroCTA() {
    var cta = document.getElementById('hero-cta');
    if (!USER) return;
    if (USER.username) {
      cta.innerHTML = '<a href="/develop/' + encodeURIComponent(USER.username) + '" class="btn btn-primary">Open your editor →</a>' +
        '<a href="/demo" class="btn btn-outline" style="margin-left:10px">Try the demo →</a>' +
        '<a href="/flash" class="btn btn-outline" style="margin-left:10px">Flash2 →</a>' +
        '<br><br><a href="/' + encodeURIComponent(USER.username) + '" class="btn btn-outline" style="margin-top:8px">View public profile →</a>';
    } else {
      cta.innerHTML = '<button class="btn btn-primary" onclick="MCELanding.showClaim()">Claim your username →</button>' +
        '<a href="/demo" class="btn btn-outline" style="margin-left:10px">Try the demo →</a>';
    }
  }

  function renderPricingCTA() {
    var cta = document.getElementById('pricing-cta');
    if (!USER) return;
    if (USER.username) {
      cta.innerHTML = '<a href="/develop/' + encodeURIComponent(USER.username) + '" class="btn btn-primary" style="width:100%;justify-content:center">Open your editor →</a>';
    } else {
      cta.innerHTML = '<button class="btn btn-primary" style="width:100%;justify-content:center" onclick="MCELanding.showClaim()">Claim your username →</button>';
    }
  }

function mceSquarePhoto(file, size) {
  return new Promise(function (resolve, reject) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      var w = img.naturalWidth, h = img.naturalHeight, s = Math.min(w, h), c = document.createElement('canvas');
      c.width = c.height = size;
      var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, size, size); x.imageSmoothingQuality = 'high';
      // portrait photos: crop a little above centre, where faces usually are
      x.drawImage(img, (w - s) / 2, h > w ? (h - s) * 0.3 : (h - s) / 2, s, s, 0, 0, size, size);
      c.toBlob(function (b) { b ? resolve(b) : reject(new Error('Could not read that image')); }, 'image/jpeg', 0.88);
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("That file isn't an image this browser can open")); };
    img.src = url;
  });
}
function mceUploadPhoto(url, file, headers) {
  return mceSquarePhoto(file, 512).then(function (blob) {
    return fetch(url, { method: 'POST', credentials: 'include', headers: Object.assign({ 'Content-Type': 'image/jpeg' }, headers || {}), body: blob });
  }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Upload failed'); return j; }); });
}
  window.MCELanding = {
    changePhoto: function(input) {
      if (!input.files[0]) return;
      mceUploadPhoto('/api/profile/avatar', input.files[0]).then(function() { location.reload(); }, function(e) { alert(e.message); input.value = ''; });
    },
    resetPhoto: function() {
      fetch('/api/profile/avatar', { method: 'DELETE', credentials: 'include' }).then(function() { location.reload(); });
    },
    logout: async function() {
      await apiFetch('/auth/logout', { method: 'POST' });
      location.href = '/';
    },

    showClaim: function() {
      var panel = document.getElementById('setup-panel');
      document.getElementById('setup-title').textContent = 'Choose your username';
      document.getElementById('setup-desc').textContent = 'Your profile page will live at magiccatengine.com/yourname. You can start building right away.';
      document.getElementById('claim-form').style.display = '';
      panel.style.display = 'block';
      panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },

    checkSlug: function(val) {
      var btn = document.getElementById('claim-btn');
      var hint = document.getElementById('claim-hint');
      btn.disabled = true;
      hint.textContent = '';
      hint.className = 'claim-hint';
      clearTimeout(_checkTimer);
      var slug = val.toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (slug.length < 3) { hint.textContent = slug.length ? 'At least 3 characters' : ''; return; }
      _checkTimer = setTimeout(async function() {
        try {
          var res = await apiFetch('/api/profile/check/' + encodeURIComponent(slug));
          var j = await res.json();
          if (j.available) {
            hint.textContent = slug + ' is available';
            hint.className = 'claim-hint ok';
            btn.disabled = false;
          } else {
            hint.textContent = slug + ' is taken';
            hint.className = 'claim-hint err';
          }
        } catch(e) {}
      }, 380);
    },

    claim: async function() {
      var val = document.getElementById('claim-input').value.trim().toLowerCase();
      if (!val) return;
      document.getElementById('claim-btn').disabled = true;
      try {
        var res = await apiFetch('/api/profile/claim', { method: 'POST', body: { username: val } });
        var j = await res.json();
        if (!res.ok) { alert(j.error || 'Failed'); return; }
        location.href = '/develop/' + encodeURIComponent(j.username);
      } catch(e) { alert('Error: ' + e.message); }
    },

    search: function(val) {
      var box = document.getElementById('search-results');
      clearTimeout(_searchTimer);
      var q = val.trim();
      if (!q) { box.innerHTML = ''; return; }
      _searchTimer = setTimeout(async function() {
        try {
          var res = await apiFetch('/api/profile/search?q=' + encodeURIComponent(q));
          var j = await res.json();
          var results = j.results || [];
          if (!results.length) { box.innerHTML = '<div class="search-empty">No public profiles found</div>'; return; }
          box.innerHTML = results.map(function(u) {
            var pic = u.picture
              ? '<img src="' + esc(u.picture) + '" onerror="this.style.display=\\'none\\'">'
              : '<div style="width:32px;height:32px;border-radius:50%;background:#eee;display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0">🐱</div>';
            return '<a class="search-result" href="/' + encodeURIComponent(u.username) + '">' + pic +
              '<span><span class="sr-name">' + esc(u.name || u.username) + '</span>' +
              '<span class="sr-handle">magiccatengine.com/' + esc(u.username) + '</span></span></a>';
          }).join('');
        } catch(e) {}
      }, 300);
    }
  };

  renderNav();
  renderHeroCTA();
  renderPricingCTA();

})();
</script>
</body>
</html>`;
}

// ── Landing page route (/) ────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(landingPageHTML(req.user || null));
});

// ── Community gallery ─────────────────────────────────────────────────────────
app.get('/gallery', async (req, res) => {
  const { isAdmin } = require('./middleware/auth');
  try {
    const projects = await Project.find({ public: true, isProfile: true })
      .populate('userId', 'username name picture')
      .sort('-updatedAt')
      .limit(48);
    const esc = s => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    const cards = projects.filter(p => p.userId && p.userId.username).map(p => {
      const u = p.userId;
      const pic = u.picture ? `<img src="${esc(u.picture)}" style="width:40px;height:40px;border-radius:50%;object-fit:cover;border:2px solid #222;flex-shrink:0" onerror="this.style.display='none'">` : `<div style="width:40px;height:40px;border-radius:50%;background:#2a2a2a;display:flex;align-items:center;justify-content:center;font-size:16px;color:#666;flex-shrink:0">🐱</div>`;
      return `<a href="/${esc(u.username)}" style="display:flex;flex-direction:column;background:#0d0d1a;border:1px solid #1e1e2e;border-radius:8px;padding:20px;text-decoration:none;color:inherit;transition:border-color .2s" onmouseover="this.style.borderColor='#a78bfa'" onmouseout="this.style.borderColor='#1e1e2e'">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">${pic}<div><div style="font-size:14px;font-weight:700;color:#e2e8f0">${esc(u.name || u.username)}</div><div style="font-size:11px;color:#666">magiccatengine.com/${esc(u.username)}</div></div></div>
        <div style="font-size:12px;color:#888;line-height:1.5;flex:1">${esc(p.name)}</div>
        <div style="font-size:10px;color:#444;margin-top:10px;text-transform:uppercase;letter-spacing:1px">View profile →</div>
      </a>`;
    }).join('');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Community — Magic Cat Engine</title>
<style>*{box-sizing:border-box;margin:0;padding:0}body{background:#06060f;color:#e2e8f0;font-family:system-ui,-apple-system,sans-serif;padding:40px 24px 80px}
h1{font-size:28px;font-weight:900;margin-bottom:6px}p.sub{color:#888;font-size:13px;margin-bottom:32px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px;max-width:1100px;margin:0 auto}
nav{display:flex;align-items:center;gap:16px;max-width:1100px;margin:0 auto 40px;font-size:13px}
nav a{color:#888;text-decoration:none}nav a:hover{color:#fff}
</style></head><body>
<nav><a href="/" style="font-weight:900;font-size:16px;color:#a78bfa">Magic Cat Engine</a><a href="/">Home</a><a href="/demo">Demo</a><a href="/examples">Examples</a><a href="/flash">Flash2</a></nav>
<div style="max-width:1100px;margin:0 auto"><h1>Community</h1><p class="sub">Public profiles built with Magic Cat Engine — click any card to see the live app.</p></div>
<div class="grid">${cards || '<p style="color:#666;text-align:center;grid-column:1/-1;padding:40px 0">No public profiles yet — be the first!</p>'}</div>
</body></html>`);
  } catch(e) { res.status(500).send('Error: ' + e.message); }
});

// ── Examples showcase ──────────────────────────────────────────────────────────
// Serves the engine's own runtime (machines/pipes/events/wires/views/logic/loops
// interpreter) as a standalone script, stripped of the editor-UI bootstrap, so the
// /examples page can embed real interactive Magic Cat Engine widgets in iframes —
// the same buildHTML/buildExportCSS/buildExportScript path the editor's own "Live"
// tab and Export button already use, just driven by data instead of the UI.
app.get('/mce-runtime.js', (req, res) => {
  const engine = db.getEngine();
  if (!engine) return res.status(503).send('// engine not seeded');
  const html = engine.html;
  const scriptStart = html.indexOf('<script>') + '<script>'.length;
  const scriptEnd = html.lastIndexOf('</script>');
  let js = html.slice(scriptStart, scriptEnd);
  const initMarker = "document.addEventListener('DOMContentLoaded'";
  const initIdx = js.lastIndexOf(initMarker);
  if (initIdx !== -1) js = js.slice(0, initIdx);
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.send(js);
});

function examplesPageHTML() {
  const esc = s => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const total = EXAMPLES.reduce((n, g) => n + g.items.length, 0);
  const live  = EXAMPLES.reduce((n, g) => n + g.items.filter(it => it.widget).length, 0);

  const WIDGETS = {};
  const sections = EXAMPLES.map((group, gi) => `
    <section class="ex-group">
      <h2>${esc(group.category)}</h2>
      <div class="ex-grid">
        ${group.items.map((it, ii) => {
          if (!it.widget) return `
          <div class="ex-card">
            <div class="ex-icon">${it.icon}</div>
            <div class="ex-title">${esc(it.title)}</div>
            <div class="ex-desc">${esc(it.desc)}</div>
          </div>`;
          const key = `g${gi}i${ii}`;
          WIDGETS[key] = it.widget;
          return `
          <div class="ex-card ex-card-live">
            <div class="ex-card-head">
              <div class="ex-icon">${it.icon}</div>
              <div>
                <div class="ex-title">${esc(it.title)} <span class="ex-live-badge">live</span></div>
                <div class="ex-desc">${esc(it.desc)}</div>
              </div>
            </div>
            <div class="ex-widget-host" data-widget-key="${key}"><div class="ex-widget-loading">loading widget…</div></div>
          </div>`;
        }).join('')}
      </div>
    </section>`).join('');

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>100 Examples — Magic Cat Engine</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#06060f;color:#e2e8f0;font-family:system-ui,-apple-system,sans-serif;padding:0 0 80px}
nav{display:flex;align-items:center;gap:16px;max-width:1100px;margin:0 auto;padding:24px;font-size:13px}
nav a{color:#888;text-decoration:none}
nav a:hover{color:#fff}
nav a.brand{font-weight:900;font-size:16px;color:#a78bfa}
header{max-width:1100px;margin:0 auto;padding:8px 24px 40px}
header h1{font-size:32px;font-weight:900;margin-bottom:8px}
header p{color:#888;font-size:14px;max-width:640px;line-height:1.6}
header .count{color:#a78bfa;font-weight:700}
.ex-group{max-width:1100px;margin:0 auto;padding:32px 24px 8px}
.ex-group h2{font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#a78bfa;margin-bottom:18px;border-bottom:1px solid #1e1e2e;padding-bottom:12px}
.ex-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px}
.ex-card{background:#0d0d1a;border:1px solid #1e1e2e;border-radius:8px;padding:18px;transition:border-color .2s}
.ex-card:hover{border-color:#a78bfa}
.ex-card-live{grid-column:span 2;min-width:0}
.ex-card-head{display:flex;gap:12px;margin-bottom:14px}
.ex-icon{font-size:22px;margin-bottom:10px;flex-shrink:0}
.ex-title{font-size:14px;font-weight:700;color:#e2e8f0;margin-bottom:6px;line-height:1.4}
.ex-live-badge{font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:.5px;color:#000;background:#a78bfa;border-radius:4px;padding:2px 6px;vertical-align:middle;margin-left:4px}
.ex-desc{font-size:12px;color:#888;line-height:1.5}
.ex-widget-host{border:1px solid #1e1e2e;border-radius:6px;overflow:hidden;min-height:250px;background:#06060f}
.ex-widget-host iframe{width:100%;border:0;display:block}
.ex-widget-loading{padding:16px;font-size:11px;color:#555;font-family:monospace}
@media(max-width:600px){header h1{font-size:26px}.ex-card-live{grid-column:span 1}}
</style></head><body>
<nav><a href="/" class="brand">Magic Cat Engine</a><a href="/">Home</a><a href="/demo">Demo</a><a href="/gallery">Community</a><a href="/examples">Examples</a><a href="/flash">Flash2</a></nav>
<header>
  <h1>100 things you can build</h1>
  <p>A running catalog of what Magic Cat Engine's machines, pipes, events, wires, views, and logic blocks can put together. <span class="count">${total} of 100</span> so far, <span class="count">${live} live</span> as working interactive widgets built with the engine itself — more converted regularly.</p>
</header>
${sections}
<script src="/mce-runtime.js"></script>
<script>
(function(){
  var WIDGETS = ${JSON.stringify(WIDGETS)};

  function renderWidget(host, example) {
    MCE.project   = { name: 'Example' };
    MCE.machines  = example.machines  || {};
    MCE.rootOrder = example.rootOrder || [];
    MCE.events    = example.events    || {};
    MCE.pipes     = example.pipes     || {};
    MCE.views     = example.views     || {};
    MCE.logic     = example.logic     || {};
    MCE.loops     = example.loops     || {};
    MCE.templates = example.templates || {};
    MCE.vars      = example.vars      || {};
    MCE.css       = example.css       || '';
    MCE._nextId   = example._nextId   || 1;

    DB._store = {};
    MockAPI._endpoints = {};
    (example.dbCollections || []).forEach(function(c) {
      DB.createCollection(c.name, c.isArray !== false);
      (c.seed || []).forEach(function(doc) { DB.insert(c.name, doc); });
    });
    Object.values(MCE.pipes).forEach(function(p) { MockAPI.registerPipeEndpoints(p); });

    var roots = MCE.rootOrder.filter(function(id) { return MCE.machines[id] && !MCE.machines[id].parentId; });
    var bodyHTML = roots.map(function(id) { return MachineSystem.buildHTML(id, true); }).join('\\n');
    var css = UI.buildExportCSS();
    var script = UI.buildExportScript();
    var srcdoc = '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>' + css + '*{box-sizing:border-box}body{margin:0}</style></head><body>' + bodyHTML + '<script>' + script + '<\\/script></body></html>';

    host.innerHTML = '';
    var iframe = document.createElement('iframe');
    iframe.style.height = '250px';
    iframe.setAttribute('scrolling', 'no');
    host.appendChild(iframe);
    iframe.srcdoc = srcdoc;
  }

  var hosts = document.querySelectorAll('.ex-widget-host');
  if (!('IntersectionObserver' in window)) {
    hosts.forEach(function(h) { var ex = WIDGETS[h.dataset.widgetKey]; if (ex) renderWidget(h, ex); });
    return;
  }
  var io = new IntersectionObserver(function(entries) {
    entries.forEach(function(entry) {
      if (!entry.isIntersecting) return;
      var h = entry.target;
      var ex = WIDGETS[h.dataset.widgetKey];
      if (ex) renderWidget(h, ex);
      io.unobserve(h);
    });
  }, { rootMargin: '200px' });
  hosts.forEach(function(h) { io.observe(h); });
})();
</script>
</body></html>`;
}

// The Flash2 API manual and the member's API keys (lib/developersPage.js, routes/flash2Api.js)
app.get(['/developers', '/developers/flash2-api', '/api'], (req, res) => {
  if (req.path !== '/developers') return res.redirect(301, '/developers');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(require('./lib/developersPage').developersPageHTML(req.user || null));
});

app.get('/examples', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(examplesPageHTML());
});

// ── Message board — a real MCEngine app, not a demo ────────────────────────────
// Same runtime as /examples (buildHTML + buildExportCSS + buildExportScript via
// /mce-runtime.js), with live:true pipes hitting the real /api/board/* routes.
// Rendered into a full-viewport iframe rather than directly on the page — the
// exported runtime relies on running inside a frame (window.parent references,
// _pubUser/_inEditorFrame detection) and silently no-ops when it IS the
// top-level document; this is the same srcdoc mechanism already proven by every
// /examples widget, just sized to fill the page instead of a small card.
// Public and unauthenticated by design — anyone can start a topic or reply;
// routes/board.js rate-limits writes and HTML-escapes everything before it
// reaches a loop template.
function boardPageHTML() {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Message Board — Magic Cat Engine</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;background:#06060f}
iframe{display:block;width:100%;height:100%;border:0}
</style></head><body>
<script src="/mce-runtime.js"></script>
<script>
(function(){
  var PROJECT = ${JSON.stringify(BOARD_PROJECT)};
  MCE.project   = { name: 'Message Board' };
  MCE.machines  = PROJECT.machines;
  MCE.rootOrder = PROJECT.rootOrder;
  MCE.events    = PROJECT.events;
  MCE.pipes     = PROJECT.pipes;
  MCE.views     = PROJECT.views;
  MCE.logic     = PROJECT.logic;
  MCE.loops     = PROJECT.loops;
  MCE.templates = PROJECT.templates || {};
  MCE.vars      = PROJECT.vars || {};
  MCE.css       = PROJECT.css || '';
  MCE._nextId   = PROJECT._nextId || 1;

  var roots = MCE.rootOrder.filter(function(id) { return MCE.machines[id] && !MCE.machines[id].parentId; });
  var bodyHTML = roots.map(function(id) { return MachineSystem.buildHTML(id, true); }).join('\\n');
  var css = UI.buildExportCSS();
  var script = UI.buildExportScript();
  var srcdoc = '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' + css + '*{box-sizing:border-box}html{margin:0;overflow-x:hidden}body{margin:0;overflow-x:hidden}</style></head><body>' + bodyHTML + '<script>' + script + '<\\/script></body></html>';

  var iframe = document.createElement('iframe');
  iframe.setAttribute('scrolling', 'yes');
  document.body.appendChild(iframe);
  iframe.srcdoc = srcdoc;
})();
</script>
</body></html>`;
}

app.get('/board', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(boardPageHTML());
});

// ── Flash2 (Flicker runtime) ────────────────────────────────────────────────────
// data/flicker-studio.html is the Flash2 animation editor — a Flash-style
// stage/timeline/movie-clip IDE in one file. /flash serves it with an MCEngine
// cloud bar injected (save to account, My movies, publish + embed code);
// /flash/play/:id and /flash/embed/:id.js serve published movies using the
// studio's own runtime (<script id="flicker-runtime">), so playback is exactly
// what the editor's "Test movie" shows. Published movies drop into MCEngine
// projects as an <iframe> machine via the component library's Flash section.
const FlashMovie = require('./models/FlashMovie');
const FLICKER_STUDIO = path.join(__dirname, 'data', 'flicker-studio.html');

function flickerStudioHTML() {
  try { return fs.readFileSync(FLICKER_STUDIO, 'utf8'); } catch { return null; }
}

// The player; movies with ActionScript on (data.as) get the ActionScript part too.
function flickerRuntimeJS(movie) {
  const html = flickerStudioHTML();
  const m = html && html.match(/<script id="flicker-runtime">([\s\S]*?)<\/script>/);
  const as = m && movie && movie.data && movie.data.as && html.match(/<script id="flicker-actionscript">([\s\S]*?)<\/script>/);
  return m ? m[1].trim() + (as ? '\n' + as[1].trim() : '') : null;
}

// JSON safe to drop inside a <script> block
function scriptJSON(v) {
  return JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

async function findPlayableMovie(req) {
  const m = await FlashMovie.findById(req.params.id).catch(() => null);
  if (!m || !m.data) return null; // (no data: an AI movie still being made)
  const isOwner = req.user && String(m.userId) === String(req.user._id);
  return (m.published || isOwner || require('./lib/handoff').checkView(String(m._id), req.query.pass)) ? m : null;
}

function flashCloudBarHTML() {
  return `
<style>
  header>*{flex:none}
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
  .mcf-empty{padding:28px;text-align:center;color:var(--dim)}
</style>
<div class="modal" id="mcf-movies"><div class="card" style="width:min(640px,100%)">
  <div class="top"><b>My movies</b><button class="btn" id="mcf-close">Close</button></div>
  <div id="mcf-list"></div>
</div></div>
<div class="modal" id="mcf-publish"><div class="card" style="width:min(640px,100%)">
  <div class="top"><b id="mcf-pub-title">Publish</b><button class="btn" id="mcf-unpub">Unpublish</button><button class="btn" id="mcf-pub-close">Close</button></div>
  <div id="mcf-embed" style="padding:14px">
    <div class="hint">Anyone with the link can watch it:</div>
    <div style="display:flex;gap:6px;margin-top:6px"><input type="text" id="mcf-link" readonly><a class="btn" id="mcf-open" target="_blank" rel="noopener">Open</a></div>
    <div class="hint" style="margin-top:14px">Embed it in any site:</div>
    <textarea id="mcf-iframe" class="code" readonly spellcheck="false"></textarea>
    <div class="hint" style="margin-top:14px">In the MCEngine editor, open the Component Library (&#9707;, bottom-left) → <b>Flash Movies</b> and click this movie to drop it into your project.</div>
  </div>
</div></div>
<script>
(function () {
  var FS = window.FlickerStudio, $ = function (s) { return document.querySelector(s); };
  if (!FS) return;
  var me = null, movieId = new URLSearchParams(location.search).get('movie'), dirty = false, saving = false, published = false;

  function api(method, url, body) {
    return fetch(url, { method: method, credentials: 'include', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; }); });
  }
  function canSave() { return !!me; }
  function status(t) { $('#mcf-status').textContent = t; $('#mcf-save').title = 'Save to your Magic Cat Engine account (Ctrl+S)' + (t ? ' · ' + t : ''); }
  function setMovie(id, isPub) {
    movieId = id; published = !!isPub;
    var u = new URL(location.href);
    if (id) u.searchParams.set('movie', id); else u.searchParams.delete('movie');
    history.replaceState({}, '', u);
    $('#mcf-publish-btn').textContent = published ? '● Published' : 'Publish';
  }

  // Header controls: MCEngine brand on the left, cloud actions next to Save project
  var header = document.querySelector('header');
  var brand = document.createElement('a'); brand.className = 'mcf-brand'; brand.href = '/'; brand.title = 'Magic Cat Engine'; brand.textContent = '🐱 MCEngine';
  header.insertBefore(brand, header.firstChild);
  var sep = document.createElement('div'); sep.className = 'sep'; header.insertBefore(sep, brand.nextSibling);
  var anchor = $('#b-save');
  var html = '<div class="sep"></div>' +
    '<button class="btn" id="mcf-save" title="Save to your Magic Cat Engine account (Ctrl+S)">☁ Save</button>' +
    '<button class="btn" id="mcf-mine">My movies</button>' +
    '<button class="btn" id="mcf-publish-btn" title="Publish a link and embed code">Publish</button>' +
    '<span class="mcf-status" id="mcf-status"></span>';
  anchor.insertAdjacentHTML('afterend', html);

  FS.onChange = function () { if (movieId) { dirty = true; status('Unsaved changes'); } };

  // Video/audio is too big to live inside the movie: when signed in it goes to the
  // account's MCEngine media storage (/api/files, 1 GB quota) and the movie keeps the URL.
  // Resolves null when signed out so the studio falls back to embedding small files.
  FS.storeMedia = function (file) {
    if (!me || !/^(video|audio)[/]/.test(file.type)) return Promise.resolve(null);
    var fd = new FormData(); fd.append('files', file, file.name);
    status('Uploading ' + file.name + '…');
    return fetch('/api/files/upload', { method: 'POST', credentials: 'include', body: fd }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || ('Upload of ' + file.name + ' failed (HTTP ' + r.status + ')'));
        var u = j.uploaded && j.uploaded[0];
        if (!u) throw new Error(file.name + ': this file type is not accepted for upload');
        status('Uploaded ' + file.name);
        return location.origin + u.url;
      });
    });
  };

  function needAccount() {
    if (!me) { location.href = '/auth/google?return=' + encodeURIComponent(location.pathname + location.search); return true; }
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
          api('DELETE', '/api/flash/' + row.dataset.id).then(function () { if (row.dataset.id === movieId) setMovie(null); row.remove(); });
        };
      });
    }).catch(function (e) { list.innerHTML = '<div class="mcf-empty">' + esc(e.message) + '</div>'; });
  }

  function showPublish(m) {
    var link = location.origin + '/flash/play/' + m.id, p = FS.getProject();
    $('#mcf-pub-title').textContent = 'Published · ' + m.name;
    $('#mcf-link').value = link; $('#mcf-open').href = link;
    $('#mcf-iframe').value = '<iframe src="' + link + '" width="' + p.width + '" height="' + p.height + '" style="border:0;max-width:100%;aspect-ratio:' + p.width + ' / ' + p.height + ';height:auto" allow="autoplay; fullscreen" allowfullscreen></iframe>';
    closeAll(); $('#mcf-publish').classList.add('open');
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
  $('#mcf-unpub').onclick = function () {
    if (!movieId) return;
    api('POST', '/api/flash/' + movieId + '/publish', { published: false }).then(function () { setMovie(movieId, false); closeAll(); FS.toast('Unpublished — the link and embeds stop working'); });
  };
  document.querySelectorAll('#mcf-movies, #mcf-publish').forEach(function (m) { m.addEventListener('pointerdown', function (e) { if (e.target === m) closeAll(); }); });
  window.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } }, true);
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  fetch('/api/me', { credentials: 'include' }).then(function (r) { return r.json(); }).then(function (j) {
    me = j.user;
    if (!me) status('Not signed in');
    else if (!canSave()) status('Local autosave only');
    else status(me.name);
    if (movieId && canSave()) openMovie(movieId); else if (movieId) setMovie(null);
  }).catch(function () { status('Local autosave only'); });
})();
</script>`;
}

// Google Fonts a movie asks for (AI-built movies list theirs in data.webfonts) — only known families
function flashWebFonts(movie) {
  const { HEAD_FONTS, BODY_FONTS } = require('./lib/flash2Profile');
  const list = ((movie.data && Array.isArray(movie.data.webfonts)) ? movie.data.webfonts : [])
    .filter(f => f && (HEAD_FONTS[f.family] || BODY_FONTS[f.family])).slice(0, 4);
  if (!list.length) return { link: '', families: [] };
  const fam = list.map(f => 'family=' + encodeURIComponent(f.family).replace(/%20/g, '+') +
    (Array.isArray(f.weights) && f.weights.length ? ':wght@' + [...new Set(f.weights.map(Number).filter(w => w >= 100 && w <= 900))].sort((a, b) => a - b).join(';') : '')).join('&');
  return { link: `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?${fam}&display=swap">`, families: list.map(f => f.family) };
}
function flashPlayerHTML(movie, runtime) {
  const wf = flashWebFonts(movie);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><!-- Google profile photos refuse hotlinks that send a referrer -->
${wf.link}
<title>${htmlEsc(movie.name)} — Flash2 · Magic Cat Engine</title>
<style>html,body{margin:0;height:100%;background:${/^#[0-9a-f]{3,8}$/i.test((movie.data && movie.data.bg) || '') ? movie.data.bg : '#111'};overflow:hidden}#stage{position:fixed;inset:0;display:grid;place-items:center;overflow:hidden}canvas{display:block${movie.data && movie.data.captureTouch ? ';touch-action:none' : ''}}</style>
</head><body>
<!-- the movie is sized from #stage (always exactly the frame), never from the page's content: in a frame,
     iPhone Safari can report the content's size as the window's, and a shrunken movie would stay shrunk -->
<div id="stage"><canvas id="movie" tabindex="0"></canvas></div>
<button id="snd" hidden style="position:fixed;right:10px;bottom:10px;z-index:2;font:600 12px system-ui,sans-serif;color:#fff;background:rgba(17,17,17,.82);border:1px solid #444;border-radius:16px;padding:6px 12px;cursor:pointer">🔇 Click for sound</button>
<script>
${runtime}
</script>
<script>
${flashIsApp(movie) ? `// what this person saved last time comes with the address, from the page around us (our-stuff.ca/apps/:id/run)
var saved = {}; try { saved = JSON.parse(decodeURIComponent((/[#&]save=([^&]*)/.exec(location.hash) || [])[1] || '%7B%7D')) || {}; } catch (e) {}
` : ''}var player = Flicker.embed('#movie', ${scriptJSON(movie.data)}, { fit: 'parent'${flashIsApp(movie) ? ', saved: saved' : ''} });
// re-fit whenever the frame changes size (or comes back into view)
if (window.ResizeObserver) new ResizeObserver(function () { player.resize(); }).observe(document.getElementById('stage'));
window.addEventListener('pageshow', function () { player.resize(); });
// the movie's web fonts: ask for them now (a canvas alone doesn't always start the download)
if (document.fonts && document.fonts.load) ${JSON.stringify(wf.families)}.forEach(function (f) { document.fonts.load('700 16px "' + f + '"'); document.fonts.load('400 16px "' + f + '"'); });
// Only grab keyboard focus when opened directly. Inside an iframe, focusing on
// load makes the host page scroll to the movie (e.g. jumping a profile to its
// bottom) — there, take focus on click instead, without scrolling.
var cv = document.getElementById('movie');
if (window.top === window) cv.focus();
else cv.addEventListener('pointerdown', function () { cv.focus({ preventScroll: true }); });
// Browsers keep sound off until the viewer interacts; offer a button when the movie has any
var snd = document.getElementById('snd');
if ((player.hasAutoMedia ? player.hasAutoMedia() : player.hasMedia()) && !player.audioOk) snd.hidden = false;
player.options.onAudioUnlock = function () { snd.hidden = true; };
snd.addEventListener('click', function () { player.unlockAudio(); });
</script>
</body></html>`;
}

// Apps the AI wrote from a member's prompt (lib/appBuilder.js) play shut in: the page counts as a site of its own
// (no account, no cookies, no storage) and can't send anything anywhere.
const flashIsApp = movie => !!(movie.data && movie.data.design && movie.data.design.kind === 'app');
const APP_CSP = "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data: blob:; media-src data: blob:; form-action 'none'; base-uri 'none'";

// One picture of a movie, for lists (?still=1): nothing plays and none of its scripts run
function flashStillHTML(movie, runtime) {
  const wf = flashWebFonts(movie);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
${wf.link}<title>${htmlEsc(movie.name)}</title>
<style>html,body{margin:0;height:100%;background:${/^#[0-9a-f]{3,8}$/i.test(movie.data.bg || '') ? movie.data.bg : '#111'};overflow:hidden}body{display:grid;place-items:center}canvas{display:block}</style></head><body><canvas id="movie"></canvas>
<script>
${runtime}
</script>
<script>
var P = ${scriptJSON(movie.data)}, cv = document.getElementById('movie'); P.symbols = P.symbols || {};
var total = Flicker.sceneLength(P), want = P.design && P.design.poster, frame = Math.max(0, Math.min(total - 1, typeof want === 'number' ? want : Math.floor(total / 2)));
function draw() {
  var d = window.devicePixelRatio || 1, s = Math.max(.02, Math.min(innerWidth / P.width, innerHeight / P.height)), c = cv.getContext('2d');
  cv.style.width = P.width * s + 'px'; cv.style.height = P.height * s + 'px'; cv.width = Math.round(P.width * s * d); cv.height = Math.round(P.height * s * d);
  c.setTransform(s * d, 0, 0, s * d, 0, 0); c.fillStyle = P.bg || '#fff'; c.fillRect(0, 0, P.width, P.height); Flicker.renderFrame(c, P, frame);
}
draw(); Flicker.onAssetLoad(draw); window.addEventListener('resize', draw);
if (document.fonts && document.fonts.load) Promise.all(${JSON.stringify(wf.families)}.map(function (f) { return document.fonts.load('700 16px "' + f + '"'); })).then(draw, draw);
</script></body></html>`;
}

app.get('/flash', (req, res) => {
  const html = flickerStudioHTML();
  if (!html) return res.status(503).send('Flash2 not installed');
  const titled = html.replace('<title>Flash2</title>', '<title>Flash2 — Magic Cat Engine</title>');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(injectBeforeBodyEnd(titled, flashCloudBarHTML()));
});
// "Build a Flash2 movie" from an our-stuff.ca post: opens the studio signed in as the member who
// clicked (a one-time signed pass, as for /ai-profile below), so the movie is saved to their account.
// ?movie=<id> opens one of their movies (our-stuff.ca/movies).
app.get('/flash/start', async (req, res, next) => {
  try {
    const asId = req.query.as ? require('./lib/handoff').verify(req.query.as) : null;
    if (asId && (!req.user || String(req.user._id) !== asId)) {
      const member = await User.findById(asId);
      if (member && !moderation.isBanned(member))
        await new Promise((ok, no) => req.login(member, { keepSessionInfo: true }, e => (e ? no(e) : ok())));
    }
    res.redirect('/flash' + (/^[a-f0-9]{24}$/i.test(String(req.query.movie || '')) ? '?movie=' + req.query.movie : ''));
  } catch (e) { next(e); }
});
app.get('/studio', (req, res) => res.redirect(301, '/flash'));

app.get('/flash/play/:id', async (req, res) => {
  const movie = await findPlayableMovie(req);
  if (!movie) return res.status(404).send('Movie not found or not published');
  const runtime = flickerRuntimeJS(movie);
  if (!runtime) return res.status(503).send('Flash runtime unavailable');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', movie.published ? 'public, max-age=60' : 'no-store');
  if (flashIsApp(movie)) res.setHeader('Content-Security-Policy', APP_CSP);
  res.send(req.query.still ? flashStillHTML(movie, runtime) : flashPlayerHTML(movie, runtime));
});

// Script-tag embed, same shape as the studio's "Embeddable .js" export:
//   <canvas id="movie"></canvas><script src=".../flash/embed/ID.js"></script>
//   <script>FlickerMovie.embed('#movie', { fit: 'parent' })</script>
// An app the AI wrote, in the little page that remembers what this visitor entered (in this browser) and plays the app
// shut in its own sandbox: what the Flash2 API's play links point to for apps (our-stuff.ca has its own, /apps/:id/run)
app.get('/flash/app/:id', async (req, res) => {
  const movie = await findPlayableMovie(req);
  if (!movie || !flashIsApp(movie)) return res.status(404).send('App not found or not published');
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(require('./lib/movies').runHTML(movie, BASE_URL, 'Magic Cat Engine'));
});

app.get('/flash/embed/:id.js', async (req, res) => {
  const movie = await findPlayableMovie(req);
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  if (!movie) return res.status(404).send('/* movie not found or not published */');
  const runtime = flickerRuntimeJS(movie);
  if (!runtime) return res.status(503).send('/* Flash runtime unavailable */');
  res.setHeader('Cache-Control', movie.published ? 'public, max-age=60' : 'no-store');
  res.send(`/*! ${String(movie.name).replace(/\*\//g, '')} — Flash2 · Magic Cat Engine */
${runtime}
var FlickerMovie = { data: ${scriptJSON(movie.data)}, embed: function (target, options) { return Flicker.embed(target, this.data, options); } };
`);
});

// ── Public sandbox demo (no auth, no cloud panel, no live DB) ─────────────────
// Serves the bare engine with the built-in starter project (loadStarterProject()
// only runs when window.MCE_PROFILE is unset, which is the case here). All pipes
// in that starter project default to live:false, so everything stays client-side
// mock data — nothing is saved, nothing hits the real API.
app.get('/demo', (req, res) => {
  const engine = db.getEngine();
  if (!engine) return res.status(503).send('Engine not seeded');

  const banner = `<script>window.MCE_DEMO_MODE = true;</script>
<div style="background:#a78bfa;color:#000;text-align:center;padding:8px 16px;font-size:13px;font-weight:700;letter-spacing:.02em;position:relative;z-index:100001">
  You're playing with a live demo — nothing here is saved.
  <a href="/" style="color:#000;text-decoration:underline;margin-left:8px">Sign up to keep your work &rarr;</a>
</div>`;

  const withBanner = engine.html.replace('<body>', '<body>' + banner);
  const html = injectBeforeBodyEnd(withBanner, libraryPanelHTML());
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(html);
});

// ── "Build your profile with AI" (from the our-stuff.ca front page) ──────────
// Holds the prompt in the session through Google sign-in and username claiming,
// then the editor picks it up and runs the AI builder.
// The two sites keep separate sign-ins, so our-stuff.ca sends a signed pass (?as=, lib/handoff.js)
// saying which member clicked: the build is for them, even if this browser is signed in to
// magiccatengine.com as someone else. Without a pass, a signed-in visitor is asked first.
const handoff = require('./lib/handoff');
app.get('/ai-profile', async (req, res, next) => {
  try {
    const prompt = String(req.query.prompt || '').trim().slice(0, 2000);
    if (prompt) {
      req.session.aiPrompt = prompt;
      // uploads chosen on our-stuff.ca (only files in the member's own media folder are used — see lib/aiDesign.js)
      req.session.aiMedia = aiMediaParam(req.query.media);
      req.session.aiAuto = req.query.auto === '1'; // build straight away, no second Build button
    }
    const asId = req.query.as ? handoff.verify(req.query.as) : null;
    if (asId && (!req.user || String(req.user._id) !== asId)) {
      const member = await User.findById(asId);
      if (member && !moderation.isBanned(member))
        await new Promise((ok, no) => req.login(member, { keepSessionInfo: true }, e => (e ? no(e) : ok())));
    }
    if (!req.user) return res.redirect('/auth/google?choose=1&return=' + encodeURIComponent('/ai-profile?confirmed=1'));
    if (!req.user.username) return res.redirect('/');   // claim a username; that lands in /develop/<name>
    if (!asId && !req.query.confirmed) return res.send(aiWhoPage(req.user));
    res.redirect('/develop/' + req.user.username);
  } catch (e) { next(e); }
});
// ?media= from our-stuff.ca -> { style, images, audio, video } with just urls, names (and video sizes)
function aiMediaParam(raw) {
  let m; try { m = JSON.parse(String(raw || '')); } catch (e) { return null; }
  if (!m || typeof m !== 'object') return null;
  const item = a => (a && typeof a.url === 'string' && a.url.length < 400 ? { url: a.url, name: String(a.name || '').slice(0, 120) } : null);
  const list = (v, n) => (Array.isArray(v) ? v.slice(0, n).map(item).filter(Boolean) : []);
  const out = { website: typeof m.website === 'string' ? m.website.trim().slice(0, 400) : '', style: item(m.style), images: list(m.images, 8), audio: list(m.audio, 3),
    video: (Array.isArray(m.video) ? m.video.slice(0, 2) : []).map(v => { const i = item(v); return i && Object.assign(i, { w: Math.max(16, Math.min(8192, +v.w || 1280)), h: Math.max(16, Math.min(8192, +v.h || 720)) }); }).filter(Boolean) };
  return out.website || out.style || out.images.length || out.audio.length || out.video.length ? out : null;
}
// "Use a different Google account": sign out here (keeping the prompt) and choose an account
app.get('/ai-profile/switch', (req, res, next) => {
  req.logout({ keepSessionInfo: true }, err => (err ? next(err) : res.redirect('/auth/google?choose=1&return=' + encodeURIComponent('/ai-profile?confirmed=1'))));
});
function aiWhoPage(u) {
  const pic = u.picture ? `<img src="${htmlEsc(u.picture)}" alt="" referrerpolicy="no-referrer" style="width:56px;height:56px;border-radius:50%;object-fit:cover">`
    : `<span style="width:56px;height:56px;border-radius:50%;background:#2a2a44;display:grid;place-items:center;font-size:24px;font-weight:700">${htmlEsc(((u.name || u.username || '?')[0] || '?').toUpperCase())}</span>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Whose profile? — Magic Cat Engine</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#06060f;color:#e2e8f0;font:15px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;padding:20px;box-sizing:border-box">
<div style="max-width:460px;width:100%;background:#0f0f1e;border:1px solid #2a2a44;border-radius:16px;padding:28px">
  <div style="font-size:22px;font-weight:700;margin-bottom:6px">✨ Whose profile is this for?</div>
  <p style="color:#94a3b8;margin:0 0 18px">You’re signed in to Magic Cat Engine as:</p>
  <div style="display:flex;align-items:center;gap:14px;margin-bottom:22px">${pic}<div><div style="font-weight:700;font-size:17px">${htmlEsc(u.name || u.username)}</div><div style="color:#94a3b8">@${htmlEsc(u.username)}${u.email ? ' · ' + htmlEsc(u.email) : ''}</div></div></div>
  <a href="/ai-profile?confirmed=1" style="display:block;text-align:center;padding:12px 18px;border-radius:999px;background:#a78bfa;color:#0b0b18;font-weight:700;text-decoration:none">Yes — build it for @${htmlEsc(u.username)}</a>
  <a href="/ai-profile/switch" style="display:block;text-align:center;padding:12px 18px;border-radius:999px;border:1px solid #2a2a44;color:#cbd5e1;font-weight:600;text-decoration:none;margin-top:10px">Use a different Google account</a>
</div></body></html>`;
}

// ── Editor route (/develop/:username) ────────────────────────────────────────
app.get('/develop/:username', async (req, res, next) => {
  try {
    const slug = req.params.username.toLowerCase();

    if (!req.user) {
      return res.redirect('/auth/google?return=' + encodeURIComponent('/develop/' + slug));
    }

    if (!req.user.username || req.user.username !== slug) {
      return res.status(403).send(`
        <html><body style="font:14px monospace;padding:40px;background:#06060f;color:#ef4444">
          <h2>Not your workspace</h2>
          <p style="color:#64748b;margin-top:12px">You are signed in as <strong style="color:#e2e8f0">${htmlEsc(req.user.name || req.user.email || '')}</strong>.</p>
          ${req.user.username
            ? `<p style="margin-top:12px"><a href="/develop/${htmlEsc(req.user.username)}" style="color:#a78bfa">Go to your editor →</a></p>`
            : `<p style="color:#64748b;margin-top:12px">You haven't claimed a username yet. <a href="/" style="color:#a78bfa">Get started →</a></p>`
          }
        </body></html>
      `);
    }

    const engine = db.getEngine();
    if (!engine) return res.status(503).send('Engine not seeded');

    const lastProject = await Project.findOne({ userId: req.user._id }, '_id name data').sort({ updatedAt: -1 });

    let aiProfile = null;
    if (req.session.aiPrompt) {
      aiProfile = { prompt: req.session.aiPrompt, media: req.session.aiMedia || null, auto: !!req.session.aiAuto,
        back: (process.env.OURSTUFF_PUBLIC_URL || 'https://our-stuff.ca') + '/' + encodeURIComponent(req.user.username) + '?built=1' }; // where to go once it's built
      delete req.session.aiPrompt; delete req.session.aiMedia; delete req.session.aiAuto;
    }

    const inject = `<script>
window.MCE_AI_PROFILE = ${scriptJSON(aiProfile)};
window.MCE_PROFILE = {
  username:    ${JSON.stringify(req.user.username)},
  name:        ${JSON.stringify(req.user.name || '')},
  picture:     ${JSON.stringify(req.user.picture || '')},
  isOwner:     true,
  data:        ${JSON.stringify(lastProject ? lastProject.data : null)},
  projectId:   ${JSON.stringify(lastProject ? String(lastProject._id) : null)},
  projectName: ${JSON.stringify(lastProject ? lastProject.name : null)}
};
</script>`;

    const withHead = engine.html.replace('</head>', inject + '\n</head>');
    const html = injectBeforeBodyEnd(withHead, libraryPanelHTML() + cloudPanelHTML());
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(html);
  } catch (e) { next(e); }
});

// ── Admin page ────────────────────────────────────────────────────────────────
function adminPageHTML() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Admin — Magic Cat Engine</title>
<style>
*{box-sizing:border-box;margin:0;padding:0;font-family:system-ui,-apple-system,sans-serif}
body{background:#06060f;color:#e2e8f0;padding:24px}
h1{font-size:20px;margin-bottom:16px}
.toolbar{display:flex;gap:8px;margin-bottom:16px}
input[type=text]{flex:1;max-width:320px;padding:8px 10px;background:#11111e;border:1px solid #2e2e3e;border-radius:5px;color:#e2e8f0;font-size:13px;outline:none}
input[type=text]:focus{border-color:#a78bfa}
button{padding:7px 14px;border-radius:5px;border:1px solid #3a3a4e;background:#1a1a2a;color:#ccc;font-size:12px;cursor:pointer}
button:hover{background:#252535;border-color:#a78bfa;color:#fff}
button.danger{border-color:#ef444466;color:#ef4444}
button.danger:hover{background:#2a1010;border-color:#ef4444}
table{width:100%;border-collapse:collapse;font-size:12px}
th,td{padding:8px 10px;border-bottom:1px solid #1e1e2e;text-align:left;white-space:nowrap}
th{color:#888;text-transform:uppercase;font-size:10px;letter-spacing:.04em}
tr:hover td{background:#0d0d1a}
.badge{padding:2px 7px;border-radius:3px;font-size:10px;border:1px solid}
.badge.active{color:#4ade80;border-color:#16a34a55;background:#16a34a22}
.badge.inactive{color:#888;border-color:#444;background:#1a1a1a}
.badge.on{color:#a78bfa;border-color:#a78bfa55;background:#a78bfa22}
.row-actions{display:flex;gap:5px}
.row-actions button{padding:4px 9px;font-size:11px}
.section{margin-top:36px}
.reserve-form{display:flex;gap:8px;margin-bottom:12px}
.reserve-form input{padding:7px 10px;background:#11111e;border:1px solid #2e2e3e;border-radius:5px;color:#e2e8f0;font-size:12px;outline:none}
.muted{color:#666;font-size:11px}
.status{margin-left:8px;font-size:12px}
.status.ok{color:#22c55e}
.status.err{color:#ef4444}
.pager{display:flex;gap:8px;align-items:center;margin-top:12px;font-size:12px;color:#888}
</style>
</head>
<body>
<h1>Magic Cat Engine — Admin</h1>

<div class="toolbar">
  <input type="text" id="q" placeholder="Search by email, username, or name...">
  <button onclick="Admin.search()">Search</button>
  <span class="status" id="status"></span>
</div>

<table>
  <thead>
    <tr>
      <th>Email</th><th>Name</th><th>Username</th><th>Joined</th><th>Actions</th>
    </tr>
  </thead>
  <tbody id="rows"><tr><td colspan="9" class="muted">Loading…</td></tr></tbody>
</table>
<div class="pager">
  <button onclick="Admin.prevPage()">&larr; Prev</button>
  <span id="page-info"></span>
  <button onclick="Admin.nextPage()">Next &rarr;</button>
</div>

<div class="section">
  <h1 style="font-size:16px">Reserved usernames</h1>
  <p class="muted" style="margin-bottom:10px">Block a username from public claim without assigning it to a user.</p>
  <div class="reserve-form">
    <input type="text" id="reserve-username" placeholder="username">
    <input type="text" id="reserve-reason" placeholder="reason (optional)">
    <button onclick="Admin.reserve()">Reserve</button>
  </div>
  <table>
    <thead><tr><th>Username</th><th>Reason</th><th>Reserved by</th><th>Date</th><th></th></tr></thead>
    <tbody id="reserved-rows"><tr><td colspan="5" class="muted">Loading…</td></tr></tbody>
  </table>
</div>

<div class="section">
  <h1 style="font-size:16px">AI design networks</h1>
  <p class="muted" style="margin-bottom:10px">Each network (IP address) gets 10 AI profile designs a day, shared by everyone on it. A network where more than 3 accounts use AI designs within 24 hours is blocked automatically for 7 days. Blocks only stop AI designs — the rest of the site still works. Trusted networks (schools, offices) skip these limits; each account still has its own allowance, set by its our-stuff.ca plan. Records are forgotten 30 days after the last activity.</p>
  <div class="reserve-form">
    <input type="text" id="net-ip" placeholder="IP address to block">
    <input type="text" id="net-reason" placeholder="reason (optional)">
    <button onclick="Admin.blockNet(null, 7)">Block 7 days</button>
    <button class="danger" onclick="Admin.blockNet(null, 0)">Block permanently</button>
  </div>
  <table>
    <thead><tr><th>Network</th><th>Designs (24 h)</th><th>Accounts (24 h)</th><th>Last design</th><th>Status</th><th></th></tr></thead>
    <tbody id="net-rows"><tr><td colspan="6" class="muted">Loading…</td></tr></tbody>
  </table>
</div>

<script>
(function() {
  var state = { q: '', page: 1, limit: 50 };

  function fmtDate(d) { return d ? new Date(d).toLocaleDateString() : '—'; }
  function status(msg, ok) {
    var el = document.getElementById('status');
    el.textContent = msg;
    el.className = 'status' + (ok === true ? ' ok' : ok === false ? ' err' : '');
    if (ok !== undefined) setTimeout(function(){ el.textContent=''; }, 2500);
  }
  function api(url, opts) {
    opts = Object.assign({ credentials: 'include' }, opts || {});
    if (opts.body && typeof opts.body === 'object') {
      opts.body = JSON.stringify(opts.body);
      opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    }
    return fetch(url, opts).then(function(r) {
      if (!r.ok) return r.json().then(function(j) { throw new Error(j.error || r.statusText); });
      return r.json();
    });
  }

  function userRow(u) {
    var tr = document.createElement('tr');

    function td(text) { var c = document.createElement('td'); c.textContent = text; return c; }
    tr.appendChild(td(u.email));
    tr.appendChild(td(u.name || '—'));
    tr.appendChild(td(u.username || '—'));

    tr.appendChild(td(fmtDate(u.createdAt)));

    var actionsTd = document.createElement('td');
    var actions = document.createElement('div');
    actions.className = 'row-actions';
    var setBtn = document.createElement('button');
    setBtn.textContent = 'Set username';
    setBtn.onclick = function() { Admin.setUsername(u.id, u.username); };
    actions.appendChild(setBtn);
    actionsTd.appendChild(actions);
    tr.appendChild(actionsTd);

    return tr;
  }

  window.Admin = {
    async load() {
      status('Loading…');
      try {
        var qs = new URLSearchParams({ q: state.q, page: state.page, limit: state.limit });
        var j = await api('/api/admin/users?' + qs.toString());
        var tbody = document.getElementById('rows');
        tbody.innerHTML = '';
        if (!j.users.length) {
          var tr = document.createElement('tr');
          var c = document.createElement('td'); c.colSpan = 5; c.className = 'muted'; c.textContent = 'No users found.';
          tr.appendChild(c); tbody.appendChild(tr);
        } else {
          j.users.forEach(function(u) { tbody.appendChild(userRow(u)); });
        }
        document.getElementById('page-info').textContent = 'Page ' + j.page + ' · ' + j.total + ' total';
        status('', undefined);
      } catch (e) { status('Error: ' + e.message, false); }
    },

    search() { state.q = document.getElementById('q').value.trim(); state.page = 1; Admin.load(); },
    nextPage() { state.page++; Admin.load(); },
    prevPage() { if (state.page > 1) { state.page--; Admin.load(); } },

    async setUsername(id, current) {
      var val = prompt('Set username (blank to clear):', current || '');
      if (val === null) return;
      try {
        await api('/api/admin/users/' + id + '/username', { method: 'POST', body: { username: val.trim() } });
        Admin.load();
      } catch (e) { status('Error: ' + e.message, false); }
    },

    async loadReserved() {
      try {
        var list = await api('/api/admin/reserved');
        var tbody = document.getElementById('reserved-rows');
        tbody.innerHTML = '';
        if (!list.length) {
          var tr = document.createElement('tr');
          var c = document.createElement('td'); c.colSpan = 5; c.className = 'muted'; c.textContent = 'No reserved usernames.';
          tr.appendChild(c); tbody.appendChild(tr);
          return;
        }
        list.forEach(function(r) {
          var tr = document.createElement('tr');
          [r.username, r.reason || '—', r.reservedBy || '—', fmtDate(r.createdAt)].forEach(function(text) {
            var td = document.createElement('td'); td.textContent = text; tr.appendChild(td);
          });
          var actionsTd = document.createElement('td');
          var btn = document.createElement('button');
          btn.className = 'danger'; btn.textContent = 'Release';
          btn.onclick = function() { Admin.releaseReserved(r.username); };
          actionsTd.appendChild(btn);
          tr.appendChild(actionsTd);
          tbody.appendChild(tr);
        });
      } catch (e) { status('Error: ' + e.message, false); }
    },

    async reserve() {
      var username = document.getElementById('reserve-username').value.trim();
      var reason   = document.getElementById('reserve-reason').value.trim();
      if (!username) return;
      try {
        await api('/api/admin/reserved', { method: 'POST', body: { username: username, reason: reason } });
        document.getElementById('reserve-username').value = '';
        document.getElementById('reserve-reason').value = '';
        Admin.loadReserved();
      } catch (e) { status('Error: ' + e.message, false); }
    },

    async releaseReserved(username) {
      try { await api('/api/admin/reserved/' + encodeURIComponent(username), { method: 'DELETE' }); Admin.loadReserved(); }
      catch (e) { status('Error: ' + e.message, false); }
    },

    async loadNets() {
      try {
        var list = await api('/api/admin/ai-networks');
        var tbody = document.getElementById('net-rows');
        tbody.innerHTML = '';
        if (!list.length) {
          var tr0 = document.createElement('tr'), c0 = document.createElement('td');
          c0.colSpan = 6; c0.className = 'muted'; c0.textContent = 'No AI designs from any network yet.';
          tr0.appendChild(c0); tbody.appendChild(tr0); return;
        }
        list.forEach(function(n) {
          var tr = document.createElement('tr');
          var st = n.trusted ? 'Trusted'
            : n.blocked ? 'Blocked ' + (n.blockedUntil === 'permanent' ? 'permanently' : 'until ' + new Date(n.blockedUntil).toLocaleString()) + ' — ' + (n.blockedBy === 'auto' ? 'automatic: ' : 'by ' + n.blockedBy + ': ') + n.blockedReason
            : 'OK';
          [n.key, String(n.designs24h), n.accounts24h.join(', ') || '—', n.lastAt ? new Date(n.lastAt).toLocaleString() : '—', st].forEach(function(text, i) {
            var td = document.createElement('td'); td.textContent = text;
            if (i === 2 || i === 4) td.style.whiteSpace = 'normal';
            if (i === 4) td.style.color = n.trusted ? '#a78bfa' : n.blocked ? '#ef4444' : '#4ade80';
            tr.appendChild(td);
          });
          var act = document.createElement('td'), box = document.createElement('div');
          box.className = 'row-actions';
          function b(label, fn, cls) { var x = document.createElement('button'); x.textContent = label; if (cls) x.className = cls; x.onclick = fn; box.appendChild(x); }
          if (n.blocked) b('Unblock', function() { Admin.netAction('unblock', { key: n.key }); });
          else {
            b('Block 7 days', function() { Admin.blockNet(n.key, 7); });
            b('Block permanently', function() { Admin.blockNet(n.key, 0); }, 'danger');
          }
          b(n.trusted ? 'Untrust' : 'Trust', function() { Admin.netAction('trust', { key: n.key, trusted: !n.trusted }); });
          act.appendChild(box); tr.appendChild(act);
          tbody.appendChild(tr);
        });
      } catch (e) { status('Error: ' + e.message, false); }
    },

    async blockNet(key, days) {
      var body = { days: days, reason: document.getElementById('net-reason').value.trim() };
      if (key) body.key = key; else { body.ip = document.getElementById('net-ip').value.trim(); if (!body.ip) return; }
      try {
        await api('/api/admin/ai-networks/block', { method: 'POST', body: body });
        document.getElementById('net-ip').value = ''; document.getElementById('net-reason').value = '';
        status('Network blocked', true); Admin.loadNets();
      } catch (e) { status('Error: ' + e.message, false); }
    },

    async netAction(kind, body) {
      try { await api('/api/admin/ai-networks/' + kind, { method: 'POST', body: body }); status('Done', true); Admin.loadNets(); }
      catch (e) { status('Error: ' + e.message, false); }
    }
  };

  document.getElementById('q').addEventListener('keydown', function(e) { if (e.key === 'Enter') Admin.search(); });
  Admin.load();
  Admin.loadReserved();
  Admin.loadNets();
})();
</script>
</body>
</html>`;
}

app.get('/admin', (req, res) => {
  const { isAdmin } = require('./middleware/auth');
  if (!req.user) return res.redirect('/auth/google?return=' + encodeURIComponent('/admin'));
  if (!isAdmin(req.user)) return res.status(403).send('Admin access required');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(adminPageHTML());
});

// ── Public profile pages /:username ──────────────────────────────────────────
// Keep this LAST so it doesn't shadow any named route above.
app.get('/:username', async (req, res, next) => {
  try {
    const slug = req.params.username.toLowerCase();

    const owner = await User.findOne({ username: slug }, '_id name picture username bannedUntil');
    if (owner && moderation.isBanned(owner) && !moderation.isStaff(req.user)) return res.status(404).send(`
      <html><body style="font:14px system-ui,sans-serif;padding:40px;background:#06060f;color:#e2e8f0">
        <h2>This account is suspended</h2>
        <p style="margin-top:12px"><a href="/" style="color:#a78bfa">&#8592; magiccatengine.com</a></p>
      </body></html>`);
    // direct visits count as profile views; inside our-stuff.ca's frame they were counted there
    if (owner && req.get('sec-fetch-dest') !== 'iframe') require('./lib/profileViews').countView(req, owner).catch(() => {});
    if (!owner) return res.status(404).send(`
      <html><body style="font:14px monospace;padding:40px;background:#06060f;color:#ef4444">
        <h2>Profile not found</h2>
        <p style="margin-top:12px;color:#64748b">No user has claimed <strong style="color:#e2e8f0">/${htmlEsc(slug)}</strong> yet.</p>
        <p style="margin-top:12px"><a href="/" style="color:#a78bfa">&#8592; magiccatengine.com</a></p>
      </body></html>
    `);

    const profile = await Project.findOne({ userId: owner._id, isProfile: true }, 'data');
    await renderPublicProject(req, res, owner, profile);
  } catch (e) { next(e); }
});

// A page or business on our-stuff.ca built in the editor: our-stuff.ca shows it in a frame from here
app.get('/embed/page/:id', async (req, res, next) => {
  try {
    const { Page } = require('./models/Page');
    const page = await Page.findById(req.params.id).catch(() => null);
    const owner = page && await User.findById(page.ownerId, '_id name picture username bannedUntil');
    const gone = !page || !owner || page.hidden || (moderation.isBanned(owner) && !moderation.isStaff(req.user)) ||
      (page.unpaid && !(req.user && String(req.user._id) === String(owner._id))) || // not published yet: its owner only
      !page.content || page.content.source !== 'project';
    if (gone) return res.status(404).send('<html><body style="font:15px system-ui,sans-serif;padding:40px;color:#555">This page isn’t available.</body></html>');
    const project = await Project.findOne({ _id: page.content.projectId, userId: owner._id }, 'data');
    await renderPublicProject(req, res, owner, project);
  } catch (e) { next(e); }
});

// Show a project full-page with no editor around it (public profiles and pages)
async function renderPublicProject(req, res, owner, profile) {
    const varStore = await VarStore.findOne({ userId: owner._id });
    const liveVars = varStore ? Object.fromEntries(varStore.vars) : {};
    const engine  = db.getEngine();
    if (!engine) return res.status(503).send('Engine not seeded');

    // No published content yet — show a placeholder
    if (!profile || !profile.data) {
      return res.send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${htmlEsc(owner.name || owner.username)} — Magic Cat Engine</title>
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:system-ui,sans-serif;background:#06060f;color:#e2e8f0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center;padding:40px}img{width:80px;height:80px;border-radius:50%;border:2px solid #a78bfa}h1{font-size:24px;font-weight:700}p{color:#64748b;font-size:15px}a{color:#a78bfa;text-decoration:none}a:hover{text-decoration:underline}</style>
</head>
<body>
${owner.picture ? `<img src="${htmlEsc(owner.picture)}" alt="">` : ''}
<h1>${htmlEsc(owner.name || owner.username)}</h1>
<p>This profile page hasn't been published yet.</p>
<a href="/">← magiccatengine.com</a>
</body></html>`);
    }

    // Hide all IDE chrome — only the preview iframe is visible
    const chromeCss = `<style>
#header,#left-panel,#right-panel,#log-panel,#canvas-toolbar,#canvas-view,#dom-view,.modal-overlay{display:none!important}
#app,#main-layout,#center-panel,#canvas-views{height:100vh!important;width:100%!important;overflow:hidden}
#preview-view{display:block!important;position:fixed!important;top:0!important;left:0!important;width:100vw!important;height:100vh!important;overflow-y:auto!important;z-index:99999}
#preview-frame{width:100%!important;min-height:100vh!important;border:none!important;display:block!important}
</style>`;

    const isOwner = !!(req.user && req.user._id.toString() === owner._id.toString());
    const inject = `<script>
window.MCE_PROFILE = {
  username: ${JSON.stringify(owner.username)},
  name:     ${JSON.stringify(owner.name || '')},
  picture:  ${JSON.stringify(owner.picture || '')},
  isOwner:  ${isOwner},
  data:     ${JSON.stringify(profile.data)}
};
window.MCE_LIVE_VARS = ${JSON.stringify(liveVars)};
window.MCE_PUBLIC_USERNAME = ${isOwner ? 'null' : JSON.stringify(owner.username)};
window.MCE_PUBLIC_VIEW = true; // IDE chrome is hidden; only the preview frame is shown
</script>${chromeCss}`;

    // Auto-load project data and trigger the engine's built-in preview renderer
    const autoRunJS = `<script>
(function(){
  var d = window.MCE_PROFILE && window.MCE_PROFILE.data;
  if(!d) return;
  // Normalize machine fields the engine assumes are always objects/arrays
  if(d.machines){
    Object.values(d.machines).forEach(function(m){
      if(!m.attrs)    m.attrs    = {};
      if(!m.css)      m.css      = {};
      if(!m.children) m.children = [];
      if(!m.wires)    m.wires    = [];
    });
  }
  // DOMContentLoaded listeners fire in registration order.
  // The engine's listener (registered earlier) runs UI.init()+loadStarterProject() first;
  // our listener runs after and overwrites with profile data.
  document.addEventListener('DOMContentLoaded', function(){
    // Merge live DB var values into project data for public vars
    if(window.MCE_LIVE_VARS && d.vars) {
      Object.keys(d.vars).forEach(function(k) {
        if(d.vars[k] && d.vars[k].public && MCE_LIVE_VARS[k] !== undefined) {
          d.vars[k].value = MCE_LIVE_VARS[k];
        }
      });
    }
    // Patch switchCanvasTab to a no-op while we call runPreview(),
    // preventing the runPreview→switchCanvasTab→runPreview mutual recursion.
    var origSwitch = UI.switchCanvasTab.bind(UI);
    UI.switchCanvasTab = function(){};
    UI._loadJSON(d);
    UI.runPreview();
    UI.switchCanvasTab = origSwitch;
  });
})();
<\/script>`;

    const withHead = engine.html.replace('</head>', inject + '\n</head>');
    const html = injectBeforeBodyEnd(withHead, autoRunJS);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(html);
}

// ── Global error handler ─────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[error]', err.message);
  res.status(500).json({ error: 'Internal server error' });
});

// ── Start ─────────────────────────────────────────────────────────────────────
(async () => {
  await connectMongo();
  app.listen(PORT, () => {
    console.log(`MCEngine listening on ${BASE_URL}`);
    if (ADMIN_KEY === 'changeme') console.warn('⚠  Set ADMIN_KEY in .env');
    if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET === 'changeme-session')
      console.warn('⚠  Set SESSION_SECRET in .env');
  });
})();
