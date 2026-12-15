// magiccatengine.com/developers: the Flash2 API manual (docs/flash2-api.md, the one copy of it) and, for the signed-in
// member, their API keys (routes/flash2Api.js /api/keys). The manual is turned into HTML by the small reader below:
// headings, paragraphs, lists, tables, code blocks, `code`, **bold** and links — all that the manual uses.
const fs = require('fs');
const path = require('path');

const DOC = path.join(__dirname, '..', 'docs', 'flash2-api.md');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const slug = s => s.toLowerCase().replace(/<[^>]+>|&#\d+;/g, '').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');

function inline(t) {
  const codes = [];
  let s = esc(t).replace(/`([^`]+)`/g, (m, c) => '\u0000' + (codes.push('<code>' + c + '</code>') - 1) + '\u0000');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:]|$)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
  return s.replace(/\u0000(\d+)\u0000/g, (m, i) => codes[i]);
}

function render(md) {
  const lines = md.replace(/\r/g, '').split('\n'), out = [], toc = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) { const lang = l.slice(3).trim(), code = []; i++; while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]); i++; out.push(`<pre${lang ? ` data-lang="${esc(lang)}"` : ''}><button class="copy" type="button">Copy</button><code>${esc(code.join('\n'))}</code></pre>`); continue; }
    let m = /^(#{1,3})\s+(.*)$/.exec(l);
    if (m) { const n = m[1].length, h = inline(m[2]), id = slug(h); if (n === 2) toc.push({ id, h }); out.push(n === 1 ? `<h1>${h}</h1>` : `<h${n} id="${id}"><a href="#${id}">${h}</a></h${n}>`); i++; continue; }
    if (/^\|/.test(l)) {
      const rows = []; while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = r => r.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => inline(c.trim().replace(/\\\|/g, '|')));
      const head = cells(rows[0]), body = rows.slice(2).map(cells);
      out.push(`<div class="tw"><table><thead><tr>${head.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`); continue;
    }
    if ((m = /^(\s*)(-|\d+\.)\s+(.*)$/.exec(l))) {
      const ol = /\d/.test(m[2]), first = parseInt(m[2], 10) || 1, items = [];
      while (i < lines.length && (m = /^(\s*)(-|\d+\.)\s+(.*)$/.exec(lines[i]))) {
        let t = m[3]; i++;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*(-|\d+\.)\s/.test(lines[i])) t += ' ' + lines[i++].trim();
        items.push(`<li>${inline(t)}</li>`);
        if (i < lines.length && lines[i] === '' && /^(\s*)(-|\d+\.)\s/.test(lines[i + 1] || '')) i++;
        if (i < lines.length && /^```/.test(lines[i])) break;
      }
      out.push(ol ? `<ol${first > 1 ? ` start="${first}"` : ''}>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`); continue;
    }
    if (!l.trim()) { i++; continue; }
    const p = []; while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|```|\||\s*(-|\d+\.)\s)/.test(lines[i])) p.push(lines[i++].trim());
    out.push(`<p>${inline(p.join(' '))}</p>`);
  }
  return { html: out.join('\n'), toc };
}

let cache = null;
function manual() {
  let st; try { st = fs.statSync(DOC); } catch (e) { return { html: '<p>The manual is missing.</p>', toc: [] }; }
  if (!cache || cache.at !== +st.mtime) cache = Object.assign(render(fs.readFileSync(DOC, 'utf8')), { at: +st.mtime });
  return cache;
}

function developersPageHTML(user) {
  const { html, toc } = manual(), me = user ? { name: user.name || '', picture: user.picture || '' } : null;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Flash2 API — Magic Cat Engine</title>
<meta name="description" content="Make Flash2 movies and apps from a description, from your own programs. The Flash2 API manual and your API keys.">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:system-ui,-apple-system,sans-serif;background:#fff;color:#111;line-height:1.6}
a{color:#000}
nav{display:flex;align-items:center;gap:14px;padding:12px 32px;border-bottom:2px solid #000;position:sticky;top:0;background:#fff;z-index:10}
nav img{height:44px}
nav .t{font-weight:900;font-size:15px;letter-spacing:.02em;text-transform:uppercase}
nav .r{margin-left:auto;display:flex;gap:10px;align-items:center;font-size:13px}
nav .r img{width:26px;height:26px;border-radius:50%;border:1px solid #000;object-fit:cover}
.btn{display:inline-flex;align-items:center;gap:6px;padding:8px 18px;font-size:14px;font-weight:700;cursor:pointer;border:2px solid #000;background:#000;color:#fff;text-decoration:none;font-family:inherit}
.btn:hover{background:#333}.btn.o{background:#fff;color:#000}.btn.o:hover{background:#000;color:#fff}.btn.s{padding:5px 12px;font-size:12.5px}
.btn:disabled{opacity:.5;cursor:default}
.wrap{display:grid;grid-template-columns:220px minmax(0,1fr);gap:48px;max-width:1180px;margin:0 auto;padding:36px 32px 80px}
aside{position:sticky;top:92px;align-self:start;font-size:13.5px}
aside b{display:block;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#777;margin-bottom:8px}
aside a{display:block;padding:4px 0 4px 10px;border-left:2px solid #e5e5e5;text-decoration:none;color:#444}
aside a:hover{border-color:#000;color:#000}
main{min-width:0;max-width:820px}
main h1{font-size:44px;font-weight:900;letter-spacing:-1.5px;line-height:1.05;margin-bottom:16px}
main h2{font-size:26px;font-weight:900;letter-spacing:-.5px;margin:52px 0 14px;padding-top:18px;border-top:2px solid #000}
main h3{font-size:17px;font-weight:800;margin:30px 0 10px}
main h2 a,main h3 a{text-decoration:none}
main p,main li{font-size:15.5px;color:#222}
main p{margin:0 0 14px}
main ul,main ol{margin:0 0 16px 22px}main li{margin:5px 0}
main code{font-family:'JetBrains Mono',ui-monospace,Consolas,monospace;font-size:.88em;background:#f2f2f2;padding:1px 5px;border-radius:3px}
pre{position:relative;background:#0f0f14;color:#e9e9f1;padding:16px 18px;margin:0 0 18px;overflow-x:auto;border:2px solid #000;font-size:13px;line-height:1.55}
pre code{background:none!important;padding:0!important;color:inherit;font-size:13px!important}
pre .copy{position:absolute;top:8px;right:8px;font:600 11px system-ui;background:#2a2a35;color:#ddd;border:1px solid #444;padding:3px 9px;cursor:pointer}
pre .copy:hover{background:#3a3a48}
.tw{overflow-x:auto;margin:0 0 18px;border:2px solid #000}
table{border-collapse:collapse;width:100%;font-size:14px}
th,td{text-align:left;vertical-align:top;padding:8px 12px;border-bottom:1px solid #e3e3e3}
th{background:#f5f5f5;font-weight:800;font-size:12.5px;text-transform:uppercase;letter-spacing:.04em}
tr:last-child td{border-bottom:0}
.keys{border:2px solid #000;padding:22px 24px;margin:6px 0 8px;background:#fafafa}
.keys h2{border:0;margin:0 0 6px;padding:0;font-size:20px}
.keys p{font-size:14.5px;color:#444;margin-bottom:12px}
.krow{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #e3e3e3;font-size:14px}
.krow code{font-size:13px}.krow .m{color:#777;font-size:12.5px}.krow .btn{margin-left:auto}
.new{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.new input{flex:1;min-width:180px;padding:8px 12px;border:2px solid #000;font:inherit;font-size:14px}
.shown{margin-top:14px;padding:14px;border:2px solid #1baf7a;background:#effaf5}
.shown code{display:block;word-break:break-all;font-size:14px;background:#fff;padding:8px 10px;margin:8px 0;border:1px solid #cfe9dd}
.err{color:#b3261e;font-size:13.5px;margin-top:8px}
footer{border-top:2px solid #000;padding:20px 32px;text-align:center;color:#888;font-size:13px}
@media (max-width:860px){.wrap{grid-template-columns:1fr;padding:24px 18px 60px;gap:0}aside{display:none}nav{padding:10px 16px}nav .t{display:none}main h1{font-size:34px}}
</style></head><body>
<nav><a href="/"><img src="https://magiccatsoftware.ca/MCENGINELOGO.png" alt="Magic Cat Engine"></a><span class="t">Flash2 API</span>
<span class="r">${me ? `${me.picture ? `<img src="${esc(me.picture)}" alt="" referrerpolicy="no-referrer">` : ''}<span>${esc(me.name)}</span>` : `<a class="btn o s" href="/auth/google?return=/developers">Sign in with Google</a>`}<a class="btn s" href="/flash">Flash2 studio</a></span></nav>
<div class="wrap">
<aside><b>On this page</b><a href="#keys">Your API keys</a>${toc.map(t => `<a href="#${t.id}">${t.h}</a>`).join('')}</aside>
<main>
${html.replace(/(<h1>[\s\S]*?<\/h1>\s*(?:<p>[\s\S]*?<\/p>\s*|<ul>[\s\S]*?<\/ul>\s*)*?)(?=<h2)/, `$1<section class="keys" id="keys"><h2>Your API keys</h2>${me
    ? `<p>Each key acts as your Google account and uses your our-stuff.ca plan. A new key is shown <strong>once</strong>: copy it somewhere safe.</p><div id="klist">Loading…</div>
<div class="new"><input id="kname" maxlength="40" placeholder="What it's for (e.g. My website)"><button class="btn" id="kmake" type="button">Make a key</button></div><div id="kshow"></div><div class="err" id="kerr"></div>`
    : `<p>Sign in with Google to make a key. It's the same account you use on our-stuff.ca.</p><a class="btn" href="/auth/google?return=/developers">Sign in with Google</a>`}</section>`)}
</main></div>
<footer>Magic Cat Engine · Flash2 API v1</footer>
<script>
document.addEventListener('click', function (e) {
  var b = e.target.closest('pre .copy'); if (!b) return;
  navigator.clipboard.writeText(b.nextElementSibling.textContent).then(function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1500); });
});
${me ? `(function () {
  var list = document.getElementById('klist'), err = document.getElementById('kerr'), show = document.getElementById('kshow'), make = document.getElementById('kmake'), name = document.getElementById('kname');
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function when(d) { return d ? new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'never'; }
  function api(method, url, body) {
    return fetch(url, { method: method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-MCE': '1' }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j.error && j.error.message) || 'Something went wrong'); return j; }); });
  }
  function load() {
    api('GET', '/api/keys').then(function (j) {
      make.disabled = j.keys.length >= j.max;
      list.innerHTML = j.keys.length ? j.keys.map(function (k) {
        return '<div class="krow"><div><strong>' + esc(k.name) + '</strong> <code>' + esc(k.start) + '</code><div class="m">Made ' + when(k.created_at) + ' · last used ' + when(k.last_used_at) + '</div></div><button class="btn o s" data-revoke="' + k.id + '" type="button">Revoke</button></div>';
      }).join('') : '<p style="margin:0">You have no keys yet.</p>';
    }).catch(function (e) { list.textContent = e.message; });
  }
  make.onclick = function () {
    err.textContent = ''; make.disabled = true;
    api('POST', '/api/keys', { name: name.value }).then(function (k) {
      name.value = '';
      show.innerHTML = '<div class="shown"><strong>Your new key, “' + esc(k.name) + '”</strong> — copy it now. It won’t be shown again.<code id="knew">' + esc(k.key) + '</code><button class="btn s" type="button" id="kcopy">Copy key</button></div>';
      document.getElementById('kcopy').onclick = function () { navigator.clipboard.writeText(k.key); this.textContent = 'Copied'; };
      load();
    }).catch(function (e) { err.textContent = e.message; make.disabled = false; });
  };
  list.addEventListener('click', function (e) {
    var b = e.target.closest('[data-revoke]'); if (!b) return;
    if (!confirm('Revoke this key? Programs using it stop working at once.')) return;
    api('DELETE', '/api/keys/' + b.getAttribute('data-revoke')).then(function () { show.innerHTML = ''; load(); }).catch(function (e) { err.textContent = e.message; });
  });
  load();
})();` : ''}
</script>
</body></html>`;
}

module.exports = { developersPageHTML, render };
