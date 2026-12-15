// Page templates for our-stuff.ca. Server renders the shell; small vanilla scripts load
// data from /api/* and keep it live via the /api/stream event source. Everything a user
// typed is inserted with textContent / OS.esc on the client, never as raw HTML.

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

const CSS = `
:root{--bg:#fafafa;--card:#fff;--ink:#111;--dim:#6b6b6b;--faint:#9a9a9a;--line:#e8e8e8;--accent:#2f6bff;--accent-ink:#fff;--soft:#eef3ff;--ok:#16a34a;--danger:#d92d20;--radius:18px;--red:#d52b1e;--red-dark:#a51f16}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:var(--bg);color:var(--ink);font:17px/1.55 Nunito, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif}
a{color:inherit}
button,input,textarea{font:inherit;color:inherit}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.alphabar{height:30px;display:flex;align-items:center;justify-content:center;background:#000;color:#fff;font-weight:800;font-size:12.5px;letter-spacing:2px;text-align:center;padding:0 12px;white-space:nowrap;overflow:hidden}
nav{position:sticky;top:0;z-index:20;background:rgba(255,255,255,.92);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.nav{max-width:1100px;margin:0 auto;height:78px;padding:0 20px;display:flex;align-items:center;gap:16px}
.logo{display:flex;align-items:center;gap:12px;text-decoration:none;flex:none}
.logo .mark{width:48px;height:48px;border-radius:15px;background:var(--red);display:grid;place-items:center;transform:rotate(-7deg);box-shadow:0 4px 0 var(--red-dark);transition:transform .25s cubic-bezier(.3,1.6,.5,1)}
.logo:hover .mark{transform:rotate(8deg) scale(1.08)}
.logo .mark svg{width:31px;height:31px;fill:#fff}
.logo .word{display:flex;flex-direction:column;line-height:1}
.logo .wm{font-family:Fredoka, "Baloo 2", "Trebuchet MS", system-ui, sans-serif;font-weight:700;font-size:30px;letter-spacing:-.4px;color:#111}
.logo .ca{color:var(--red)}
.logo .tag{font-weight:800;font-size:10px;letter-spacing:1px;text-transform:uppercase;color:var(--dim);margin-top:5px}
.nsearch{flex:1;min-width:170px;max-width:420px;position:relative}
.nsearch input{width:100%;height:44px;font-size:16px;border:1px solid var(--line);background:#f4f4f4;border-radius:19px;padding:0 14px 0 36px;outline:none}
.nsearch input:focus{background:#fff;border-color:#c9d6ff}
.nsearch svg{position:absolute;left:13px;top:14px;width:16px;height:16px;color:var(--faint)}
.nlinks{margin-left:auto;display:flex;align-items:center;gap:4px}
.nl{position:relative;display:inline-flex;align-items:center;gap:7px;text-decoration:none;padding:9px 11px;border-radius:999px;font-weight:800;font-size:16px;color:#333;white-space:nowrap}
.nl:hover{background:#f1f1f1}
.nl.on{color:var(--accent)}
.nl .mob{display:none}
.me{position:relative}.mebtn{border:0;background:none;font:inherit;cursor:pointer;gap:4px;padding:5px 8px 5px 5px}.mebtn .caret{color:var(--dim);transition:transform .15s}.me.open .caret{transform:rotate(180deg)}.me.open .mebtn{background:#f1f1f1}
.medrop{position:absolute;right:0;top:calc(100% + 8px);width:250px;background:#fff;border:1px solid var(--line);border-radius:16px;box-shadow:0 12px 32px rgba(0,0,0,.14);padding:6px;z-index:40}
.crbtn{font-weight:800;background:var(--red);color:#fff;padding:8px 12px 8px 15px;margin:0 4px}.crbtn:hover,.me.open .crbtn{background:var(--red);color:#fff;filter:brightness(.92)}.crbtn .caret{color:#fff}.crdrop{width:190px}
.mehead{display:flex;align-items:center;gap:10px;padding:10px 10px 12px;border-bottom:1px solid var(--line);margin-bottom:6px}.mehead b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.medrop a{display:flex;align-items:center;gap:11px;padding:10px 12px;border-radius:10px;text-decoration:none;color:var(--ink);font-weight:700;font-size:15.5px}.medrop a:hover,.medrop a:focus{background:#f4f4f4;outline:none}
.medrop a[aria-current]{color:var(--red)}.medrop svg{width:19px;height:19px;flex:none;color:var(--dim)}.medrop a[aria-current] svg{color:var(--red)}.medrop hr{border:0;border-top:1px solid var(--line);margin:6px 0}.medrop [data-signout]{color:var(--dim);font-weight:600}
.anhead{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;flex-wrap:wrap}.anhead h1{font-size:30px}
.anctl{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.anctl select{height:40px;border:1px solid var(--line);border-radius:12px;padding:0 12px;font:inherit;font-weight:700;background:#fff;max-width:260px}
.kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-top:20px}
.kpi{padding:16px 18px;cursor:pointer;text-align:left;font:inherit;color:inherit;transition:border-color .15s,box-shadow .15s}.kpi:hover{border-color:#cfcfcf}.kpi.on{border-color:var(--red);box-shadow:0 0 0 3px #fde3e0}
.kpi .k{font-size:13px;font-weight:800;letter-spacing:.6px;text-transform:uppercase;color:var(--dim)}.kpi .v{font-family:Fredoka,"Baloo 2",system-ui,sans-serif;font-size:32px;font-weight:600;line-height:1.15;margin-top:4px}
.kpi .d{font-size:13px;font-weight:700;margin-top:2px}.kpi .d.up{color:var(--ok)}.kpi .d.down{color:var(--danger)}.kpi .d.flat{color:var(--faint)}.kpi .at{font-size:12.5px;color:var(--faint);margin-top:6px}
.chartcard{margin-top:14px;padding:18px 18px 10px}.chartcard .ct{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap}.chartcard h2{font-size:18px}
.chart{position:relative;margin-top:10px}.chart svg{display:block;width:100%;height:260px;overflow:visible}.chart .tip{position:absolute;pointer-events:none;background:#111;color:#fff;border-radius:10px;padding:6px 10px;font-size:13px;white-space:nowrap;transform:translate(-50%,-110%);display:none}
.angrid{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin-top:14px}.anbox{padding:18px}.anbox h2{font-size:17px;margin-bottom:12px}
.bars{display:flex;flex-direction:column;gap:9px}.bar{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;font-size:14.5px}.bar span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700}.bar b{color:var(--dim);font-weight:700}
.bar i{grid-column:1/-1;height:8px;border-radius:4px;background:#f1f1f1;overflow:hidden}.bar i em{display:block;height:100%;background:var(--red);border-radius:4px}
.hours{display:grid;grid-template-columns:repeat(24,1fr);align-items:end;gap:3px;height:110px}.hours i{display:block;background:#f6c9c4;border-radius:3px 3px 0 0;min-height:2px}.hours i.top{background:var(--red)}
.hlabels{display:grid;grid-template-columns:repeat(4,1fr);font-size:12px;color:var(--faint);margin-top:6px}.hlabels span:last-child{text-align:right}
.antable{margin-top:14px;overflow-x:auto}.antable table{width:100%;border-collapse:collapse;font-size:14.5px;min-width:720px}.antable th,.antable td{padding:11px 14px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}
.antable th{font-size:12px;letter-spacing:.6px;text-transform:uppercase;color:var(--dim)}.antable th:first-child,.antable td:first-child{text-align:left}.antable tr:last-child td{border-bottom:0}.antable td a{font-weight:800;color:var(--ink)}
.antable .grp{border-left:1px solid var(--line)}.annote{font-size:13.5px;color:var(--faint);margin-top:16px;line-height:1.6}
@media (max-width:900px){.kpis{grid-template-columns:repeat(3,1fr)}.angrid{grid-template-columns:1fr}}
@media (max-width:560px){.kpis{grid-template-columns:repeat(2,1fr)}.kpi .v{font-size:26px}.chart svg{height:200px}.anhead h1{font-size:24px}}
.badge{min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--danger);color:#fff;font-size:11px;font-weight:700;display:inline-grid;place-items:center}
.badge[hidden]{display:none}
.av{width:40px;height:40px;border-radius:50%;object-fit:cover;background:#dde5ff;color:#2b4bb3;display:inline-grid;place-items:center;font-weight:700;flex:none;position:relative}
.av.sm{width:32px;height:32px;font-size:13px}.av.lg{width:88px;height:88px;font-size:32px}.av.xl{width:112px;height:112px;font-size:40px}
.avwrap{position:relative;display:inline-flex;flex:none}
.dot{position:absolute;right:0;bottom:0;width:12px;height:12px;border-radius:50%;background:var(--ok);border:2px solid #fff}
.dot[hidden]{display:none}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:44px;padding:0 22px;border-radius:999px;font-size:16px;font-family:Fredoka, 'Baloo 2', 'Trebuchet MS', system-ui, sans-serif;letter-spacing:.2px;transition:transform .15s,background .15s;border:1px solid #111;background:#111;color:#fff;font-weight:600;cursor:pointer;text-decoration:none;white-space:nowrap}
.btn:hover,.btn.primary:hover,.btn.ghost:hover{background:#333;border-color:#333;color:#fff}
.btn.primary,.btn.ghost,.btn.danger{background:#111;border-color:#111;color:#fff}
.btn.sm{height:36px;padding:0 16px;font-size:14.5px;border-radius:999px}
.btn:active{transform:scale(.96)}
.btn[disabled]{opacity:.55;cursor:default}
/* "Sign in with Google" — Google Identity branding: dark theme, pill shape, Roboto Medium 14px, standard 4-colour G */
.gsi{position:relative;display:inline-flex;align-items:center;gap:10px;height:40px;padding:0 12px;border-radius:20px;background:#131314;border:1px solid #8e918f;color:#e3e3e3;font:500 14px/20px Roboto, Arial, sans-serif;letter-spacing:.25px;text-decoration:none;white-space:nowrap;cursor:pointer;overflow:hidden;flex:none;align-self:center}
.gsi svg{width:20px;height:20px;flex:none}
.gsi::after{content:"";position:absolute;inset:0;background:#e3e3e3;opacity:0;transition:opacity .218s}
.gsi:hover::after{opacity:.08}.gsi:active::after,.gsi:focus-visible::after{opacity:.12}
.gsi:hover{box-shadow:0 1px 2px rgba(60,64,67,.3),0 1px 3px 1px rgba(60,64,67,.15)}
.gsi span{position:relative}
.aibuild{padding:26px;margin-top:34px;background:linear-gradient(135deg,#fff 0%,#fff7f6 100%);border:1px solid #f3d4d0}
.aihead{display:flex;gap:16px;align-items:center}
.aihead h2{font-family:Fredoka, "Baloo 2", "Trebuchet MS", system-ui, sans-serif;font-size:28px;line-height:1.15}
.aisub{margin:12px 0 16px;max-width:680px}
.aispark{flex:none;width:52px;height:52px;border-radius:16px;background:var(--red);display:grid;place-items:center;font-size:26px;transform:rotate(-6deg);box-shadow:0 4px 0 var(--red-dark)}
#ai-prompt{width:100%;border:1px solid var(--line);border-radius:14px;padding:14px 16px;font:16px/1.6 Nunito, system-ui, sans-serif;background:#fff;resize:vertical;outline:none;min-height:200px}
#ai-prompt:focus{border-color:#b9c9ff;box-shadow:0 0 0 4px var(--soft)}
.peditor .aibuild{margin-top:18px}.peditor .aibuild .aihead h2{font-size:23px}.peditor .aibuild .aispark{width:44px;height:44px;font-size:22px}
.peditor #aiPrompt{width:100%;min-height:150px;font:15.5px/1.6 Nunito, system-ui, sans-serif}
.aiatt{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:12px}
.aislot{border:1px dashed #e6c2bd;border-radius:12px;padding:12px;background:#fff;display:flex;flex-direction:column;gap:6px;font-size:13.5px}
.aislot>span{color:var(--dim);line-height:1.4}.aislot .btn{align-self:flex-start;margin-top:auto}
.btn.small{padding:6px 14px;font-size:13.5px;min-height:0}
.aiitems{display:flex;flex-wrap:wrap;gap:6px}.aiitems:empty{display:none}
.aithumb{position:relative;width:58px;height:58px;border-radius:8px;overflow:hidden;border:1px solid var(--line)}.aithumb img{width:100%;height:100%;object-fit:cover;display:block}
.aislot[data-k=style] .aithumb{width:100%;height:96px}
.aitrack{position:relative;width:100%;padding:6px 28px 6px 8px;border:1px solid var(--line);border-radius:8px;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.airm{position:absolute;top:3px;right:3px;width:20px;height:20px;border-radius:50%;border:0;background:rgba(0,0,0,.7);color:#fff;font-size:13px;line-height:20px;padding:0;cursor:pointer}
@media (max-width:640px){.aiatt{grid-template-columns:1fr}}
.aiatt.four{grid-template-columns:repeat(4,minmax(0,1fr))}@media (max-width:900px){.aiatt.four{grid-template-columns:repeat(2,minmax(0,1fr))}}@media (max-width:520px){.aiatt.four{grid-template-columns:1fr}}
.aivid{position:relative;width:100%;height:84px;border-radius:8px;overflow:hidden;border:1px solid var(--line);background:#111}.aivid video{width:100%;height:100%;object-fit:cover;display:block}
.aivid em{position:absolute;left:6px;bottom:5px;right:30px;font-style:normal;font-size:11.5px;font-weight:700;color:#fff;text-shadow:0 1px 3px #000;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aiprogfile{height:4px;border-radius:2px;background:#f3d4d0;overflow:hidden;margin-top:4px}.aiprogfile i{display:block;height:100%;width:0;background:var(--red);transition:width .2s}
.aisite{margin-top:12px;padding:12px 14px;border:1px solid #f0d9d5;border-radius:12px;background:#fffaf9;display:flex;flex-direction:column;gap:6px}.aisite label{font-size:14.5px}.aisite .sub{font-size:13px}
.aisiterow{display:flex;gap:8px;flex-wrap:wrap}.aisiterow input{flex:1;min-width:200px;height:42px;border:1px solid var(--line);border-radius:10px;padding:0 12px;font-size:16px;outline:none;background:#fff}.aisiterow input:focus{border-color:#b9c9ff;box-shadow:0 0 0 3px var(--soft)}
.aisite .hint{margin:0;font-size:12.5px}
.aisignin{margin-top:12px;padding:12px 14px;border:1px dashed #e6c2bd;border-radius:12px;color:var(--dim);font-size:14.5px}
.aiprog{height:8px;margin-top:12px;border-radius:4px;background:#f3d4d0;overflow:hidden}.aiprog i{display:block;height:100%;width:0;background:var(--red);transition:width .4s}
.aiacts{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-top:14px}
.aiacts .hint{margin:0;min-height:0}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
@media (max-width:480px){.aibuild{padding:18px}.aihead h2{font-size:23px}.aispark{width:42px;height:42px;font-size:21px}.aiacts .btn{width:100%}}
.page{max-width:1100px;margin:0 auto;padding:32px 20px 80px}
.narrow{max-width:640px}
h1{font-family:Fredoka, "Baloo 2", "Trebuchet MS", system-ui, sans-serif;font-weight:700;font-size:40px;letter-spacing:-.5px;line-height:1.1}
h2{font-family:Fredoka, "Baloo 2", "Trebuchet MS", system-ui, sans-serif;font-weight:600;font-size:22px;letter-spacing:-.2px;margin-bottom:14px}
.sub{color:var(--dim)}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius)}
.hero{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:40px;align-items:center;padding:40px 0 36px}
.hero h1{font-size:60px;letter-spacing:-1px}
.rules .eyebrow{display:inline-flex;align-items:center;gap:8px;font-weight:800;font-size:14px;letter-spacing:1.2px;text-transform:uppercase;color:var(--red)}
.rules .eyebrow svg{width:18px;height:18px;fill:var(--red)}
.hero .eyebrow{display:inline-flex;align-items:center;gap:8px;font-weight:800;font-size:14px;letter-spacing:1.2px;text-transform:uppercase;color:var(--red);margin-bottom:14px}
.hero .eyebrow svg{width:18px;height:18px;fill:var(--red)}
.hero p{font-size:20px;color:var(--dim);margin:16px 0 26px;max-width:540px}
.hero .shot{aspect-ratio:4/3;border-radius:18px;background:linear-gradient(135deg,#2f6bff,#8a5cff 60%,#ff7a59);padding:22px;display:grid;gap:12px;align-content:center}
.hero .shot .card{padding:14px;display:flex;align-items:center;gap:12px;box-shadow:0 10px 30px rgba(0,0,0,.12)}
.bigsearch{position:relative;max-width:520px}
.bigsearch input{width:100%;height:58px;border-radius:999px;font-size:17px;border:1px solid var(--line);background:#fff;padding:0 18px 0 46px;font-size:16px;outline:none;box-shadow:0 1px 2px rgba(0,0,0,.04)}
.bigsearch input:focus{border-color:#b9c9ff;box-shadow:0 0 0 4px var(--soft)}
.bigsearch svg{position:absolute;left:16px;top:17px;width:18px;height:18px;color:var(--faint)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}
.person{padding:16px;display:flex;flex-direction:column;gap:10px;text-decoration:none;transition:border-color .15s,box-shadow .15s}
.person:hover{border-color:#cdd8ff;box-shadow:0 4px 18px rgba(47,107,255,.08)}
.prow{display:flex;align-items:center;gap:12px;min-width:0}
.pname{font-family:Fredoka, "Baloo 2", "Trebuchet MS", system-ui, sans-serif;font-weight:600;font-size:18px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.puser{color:var(--dim);font-size:14.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pill{font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px;background:#f1f1f1;color:#555;align-self:flex-start}
.pill.built{background:var(--soft);color:var(--accent)}
.pill.friend{background:#e8f7ee;color:var(--ok)}
.section{margin-top:36px}
.secthead{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:12px}
.list{display:flex;flex-direction:column}
.li{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--line);min-width:0}
.li:last-child{border-bottom:0}
.li .meta{flex:1;min-width:0}
.li .acts{display:flex;gap:6px;flex:none}
.empty{padding:28px 20px;text-align:center;color:var(--dim)}
.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%) translateY(20px);background:#111;color:#fff;padding:10px 16px;border-radius:10px;opacity:0;transition:.2s;pointer-events:none;z-index:50;max-width:90vw}
.toast.show{opacity:1;transform:translateX(-50%)}
.rpn{position:fixed;left:50%;top:84px;transform:translateX(-50%);z-index:60;display:flex;align-items:center;gap:12px;width:max-content;max-width:calc(100vw - 28px);padding:10px 8px 10px 18px;border-radius:16px;background:#111;color:#fff;box-shadow:0 8px 26px rgba(0,0,0,.28)}
.rpn div{min-width:0}.rpn b,.rpn span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rpn span{font-size:13.5px;color:#d0d0d0}.rpn button{border:0;cursor:pointer;color:#fff;font:inherit;flex:none}.rpn .go{background:#d52b1e;border-radius:999px;padding:8px 16px;font-weight:800}.rpn .x{background:none;width:34px;height:38px;font-size:22px}.rpn :focus-visible{outline:2px solid #fff;outline-offset:1px}
.muted{color:var(--faint)}
/* profile */
.phead{display:flex;align-items:center;gap:22px;padding:24px;flex-wrap:wrap}
.phead .who{flex:1;min-width:200px}
.phead h1{font-size:28px}
.pacts{display:flex;gap:8px;flex-wrap:wrap}
.pframe{margin-top:18px;border-radius:var(--radius);overflow:hidden;border:1px solid var(--line);background:#fff}
.pframe iframe{display:block;width:100%;height:calc(100vh - 120px);min-height:520px;border:0}
.pframe .bar{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 14px;border-bottom:1px solid var(--line);font-size:13px;color:var(--dim)}
.pframe.isflash{background:#111}.pframe.isflash .bar{background:#fff}
.pframe .pf-phone{display:none!important}
@media (max-width:760px){.pframe .pf-wide{display:none!important}.pframe a.pf-phone{display:inline!important}.pframe iframe.pf-phone{display:block!important}}
.cta{padding:40px 24px;text-align:center}
.cta p{color:var(--dim);margin:8px auto 18px;max-width:440px}
/* chat */
.chat{display:grid;grid-template-columns:330px minmax(0,1fr);height:calc(100vh - 78px - 30px)}
.convs{border-right:1px solid var(--line);background:#fff;overflow-y:auto}
.convs .hd{padding:18px 16px 10px;font-family:Fredoka, "Baloo 2", "Trebuchet MS", system-ui, sans-serif;font-weight:700;font-size:26px}
.conv{display:flex;gap:12px;align-items:center;padding:10px 16px;text-decoration:none;border-left:3px solid transparent}
.conv:hover{background:#f7f7f7}
.conv.on{background:var(--soft);border-left-color:var(--accent)}
.conv .meta{flex:1;min-width:0}
.conv .last{color:var(--dim);font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.conv.unread .last{color:var(--ink);font-weight:600}
.thread{display:flex;flex-direction:column;min-height:0;background:var(--bg)}
.thead{display:flex;align-items:center;gap:12px;padding:12px 18px;border-bottom:1px solid var(--line);background:#fff}
.thead .back{display:none}
.msgs{flex:1;overflow-y:auto;padding:18px;display:flex;flex-direction:column;gap:4px}
.msg{max-width:min(70%,520px);padding:9px 15px;border-radius:20px;font-size:16.5px;background:#fff;border:1px solid var(--line);white-space:pre-wrap;overflow-wrap:anywhere;align-self:flex-start}
.msg.me{align-self:flex-end;background:var(--accent);border-color:var(--accent);color:#fff}
.day{align-self:center;font-size:12px;color:var(--faint);margin:10px 0 4px}
.seen{align-self:flex-end;font-size:11.5px;color:var(--faint);margin-top:2px}
.compose{display:flex;gap:8px;padding:12px 14px;border-top:1px solid var(--line);background:#fff}
.compose textarea{flex:1;resize:none;border:1px solid var(--line);border-radius:20px;padding:9px 14px;max-height:140px;outline:none;line-height:1.4}
.compose textarea:focus{border-color:#b9c9ff}
.blank{display:grid;place-items:center;height:100%;color:var(--dim);text-align:center;padding:20px}
.field{display:flex;gap:8px;margin-top:14px}
.field input{flex:1;height:46px;border:1px solid var(--line);border-radius:10px;padding:0 14px;font-size:16px;outline:none;background:#fff}
.field input:focus{border-color:#b9c9ff;box-shadow:0 0 0 4px var(--soft)}
.hint{font-size:13.5px;margin-top:8px;min-height:20px}
.hint.bad{color:var(--danger)}.hint.good{color:var(--ok)}
@media (max-width:820px){
  .hero{grid-template-columns:1fr;padding-top:16px}.hero .shot{display:none}.hero h1{font-size:34px}
  .nsearch{display:none}.nl .lbl{display:none}.nl .mob{display:inline}
  .chat{grid-template-columns:1fr}.chat.open .convs{display:none}.chat:not(.open) .thread{display:none}
  .thead .back{display:inline-flex}
  .pframe iframe{height:calc(100vh - 100px)}
}
@media (max-width:1680px){nav.in .nl .lbl{display:none}nav.in .nl .mob{display:inline}nav.in .nl .badge{position:absolute;top:0;right:-1px;min-width:16px;height:16px;padding:0 4px;font-size:10px}}
@media (min-width:1681px){nav.in .nav{max-width:1680px}}
@media (max-width:1120px){nav.in .logo .tag{display:none}nav.in .nsearch{min-width:120px}}
@media (max-width:720px),(min-width:821px) and (max-width:960px){nav.in .logo .word{display:none}}
@media (max-width:1040px){nav.out .logo .tag{display:none}}
@media (max-width:640px){nav.in a.nl{padding:8px 7px}nav.in .nlinks{gap:0}}
@media (max-width:640px){.logo .tag{display:none}.logo .wm{font-size:25px}}
@media (max-width:820px){.hero h1{font-size:42px}h1{font-size:32px}}
@media (max-width:480px){nav.in .logo .word{display:none}.logo .mark{width:42px;height:42px;border-radius:13px}.logo .mark svg{width:27px;height:27px}.nav{height:66px}.chat{height:calc(100vh - 66px - 30px)}.nav{gap:8px;padding:0 12px}.nl{padding:8px 7px}.nlinks{gap:0}nav.in a.nl{padding:8px 5px}.crbtn{font-size:14px;padding:7px 8px 7px 10px;margin:0 2px;gap:2px}}
@media (max-width:480px){.li{flex-wrap:wrap}.li .meta{flex:1 1 150px}.li .acts{margin-left:auto}}
@media (max-width:520px){nav .nlrooms{display:none}}@media (max-width:940px){nav.out .nlrooms{display:none}}
@media (max-width:345px){nav.in a.nl[href="/get-started"]{display:none}}
@media (max-width:360px){nav.in a.nl{padding:8px 4px}.hero .btn{white-space:normal;height:auto;min-height:44px;padding:10px 18px;text-align:center}.nav{gap:4px;padding:0 8px}.nl{padding:8px 4px}.crbtn{padding:7px 6px 7px 9px;margin:0}nav.out .logo .wm{font-size:20px}nav.out .btn{padding:0 14px}.logo{gap:8px}}
.rules h1{margin:6px 0 8px}
.rulesintro{font-size:18px;margin-bottom:22px}
.rulesec{padding:22px 24px;margin-top:14px}
.rulesec h2{font-size:22px;margin-bottom:10px}
.rulesec ol{list-style:none;display:flex;flex-direction:column;gap:10px}
.rulesec li{display:flex;gap:12px;align-items:flex-start;line-height:1.5}
.rulesec li:target{background:#fff7e6;border-radius:10px;box-shadow:0 0 0 6px #fff7e6}
.rn{flex:none;width:28px;height:28px;border-radius:50%;background:#111;color:#fff;display:grid;place-items:center;font-family:Fredoka, "Baloo 2", "Trebuchet MS", system-ui, sans-serif;font-weight:700;font-size:14px;margin-top:-1px}
.rulesend{background:#fafafa}
.rulesend p{color:#333}
@media (max-width:480px){.rulesec{padding:18px 16px}}
.appeal h1{font-size:30px;margin:4px 0 12px}
.appeal p{margin-bottom:10px}
.aplist{display:flex;flex-direction:column;gap:10px;margin:18px 0}
.aphist{border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.aphist.overturned{border-color:#b7e6c8}
.aphead{display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap}
.apmsg{white-space:pre-wrap;color:#333;margin:8px 0 0}
.apreply{margin-top:12px;background:#f6f6f6;border-radius:10px;padding:10px 12px}
.apreply p{margin:4px 0 0;white-space:pre-wrap}
.apform{margin-top:20px;border-top:1px solid var(--line);padding-top:18px}
.apform h2{font-size:22px;margin-bottom:6px}
.apform label{display:block;font-weight:700;margin-top:14px}
.apform input,.apform textarea{display:block;width:100%;margin-top:6px;border:1px solid var(--line);border-radius:12px;padding:10px 12px;font-size:16px;outline:none;font-weight:400}
.apform input:focus,.apform textarea:focus{border-color:#111}
.apform .btn{margin-top:12px}
.apnote{margin-top:18px;padding:12px 14px;border-radius:12px;background:#f6f6f6;font-weight:600}
.apnote.ok{background:#e9f8ef;color:#15803d}
.pviews{display:inline-flex;align-items:center;gap:6px;margin-top:6px;font-size:14.5px;color:var(--dim)}
.pviews svg{width:18px;height:18px;fill:currentColor}
.pviews b{color:var(--ink)}
.likerow{margin-top:10px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.followbtn.on{background:#fff;color:var(--ink);border:1px solid var(--line)}
.fcount{font-size:14.5px;color:var(--dim)}.fcount b{color:var(--ink)}
/* our story */
.storypage{max-width:720px}
.storyeye{display:inline-flex;align-items:center;gap:8px;margin-top:10px;font-weight:800;font-size:14px;letter-spacing:1.2px;text-transform:uppercase;color:var(--red)}
.storyeye svg{width:18px;height:18px;fill:var(--red)}
.storytitle{font-size:44px;line-height:1.08;margin:12px 0 18px;letter-spacing:-.5px}
.storyby{display:inline-flex;align-items:center;gap:12px;text-decoration:none;color:inherit}.storyby>span{display:flex;flex-direction:column}.storyby b{font-size:17px}
.mission{margin:26px 0 8px;padding:22px 24px;background:linear-gradient(135deg,#fff 0%,#fff4f2 100%);border-color:#f3cdc7;border-left:5px solid var(--red)}
.mission p{margin:8px 0 0;font-family:Fredoka,"Baloo 2","Trebuchet MS",system-ui,sans-serif;font-size:23px;line-height:1.4;font-weight:600}
.storytext{margin-top:22px}
.storytext p{font-size:18.5px;line-height:1.75;margin:0 0 20px;color:#222}
.storytext p:first-child::first-letter{float:left;font-family:Fredoka,"Baloo 2",system-ui,sans-serif;font-weight:700;font-size:62px;line-height:.9;margin:6px 10px 0 0;color:var(--red)}
.storytext blockquote{margin:6px 0 26px;padding:4px 0 4px 20px;border-left:3px solid var(--red);font-family:Fredoka,"Baloo 2",system-ui,sans-serif;font-size:24px;line-height:1.35;color:#111}
.storysign{font-family:Fredoka,"Baloo 2",system-ui,sans-serif;font-size:22px!important;font-weight:600}
.storymore{padding:24px;margin:14px 0 10px}.storymore .sub{margin:6px 0 16px}
.storyacts{display:flex;gap:10px;flex-wrap:wrap}
@media (max-width:560px){.storytitle{font-size:32px}.mission p{font-size:19.5px}.storytext p{font-size:17px}.storytext blockquote{font-size:20px}}
.fgrid{margin-top:18px}.fitem{display:flex;flex-direction:column;gap:10px;padding:16px}
.fitem .pdesc{margin:0}.fmeta{display:flex;gap:12px;flex-wrap:wrap;font-size:13.5px;color:var(--dim)}
.facts{display:flex;gap:8px;margin-top:auto;flex-wrap:wrap}
.likebtn{display:inline-flex;align-items:center;gap:7px;padding:7px 15px 7px 12px;border-radius:999px;border:1px solid var(--line);background:#fff;font:inherit;font-size:15px;color:var(--ink);cursor:pointer;text-decoration:none;transition:background .15s,border-color .15s,color .15s}
.likebtn svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:2;transition:fill .15s}
.likebtn b{color:inherit}
button.likebtn:hover,a.likebtn:hover{border-color:#f3b4ae;color:var(--red)}
.likebtn.on{border-color:#f3b4ae;background:#fff4f2;color:var(--red)}.likebtn.on svg{fill:var(--red);stroke:var(--red)}
.likebtn.own{cursor:default;color:var(--dim)}.likebtn.own svg{fill:#f3b4ae;stroke:#e57f75}
.likebtn.pop svg{animation:likepop .4s ease}
@keyframes likepop{0%{transform:scale(1)}40%{transform:scale(1.4)}100%{transform:scale(1)}}
.plikes{color:var(--red)}
.pflag{display:flex;align-items:center;justify-content:space-between;gap:12px 16px;flex-wrap:wrap;margin-top:18px;padding:14px 18px;border:1px dashed #d8d8d8;border-radius:var(--radius);color:var(--dim);font-size:14.5px}
.flagbtn{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 16px;border-radius:999px;border:1px solid #f1b9b3;background:#fff;color:var(--danger);font-weight:800;font-size:14px;cursor:pointer;text-decoration:none;white-space:nowrap;font-family:inherit}
.flagbtn:hover{background:#fdecea;border-color:var(--danger)}
/* pages & businesses */
.dirhead{display:flex;align-items:flex-end;justify-content:space-between;gap:14px;flex-wrap:wrap}
.chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:14px}
/* posts */
.potext{white-space:pre-wrap;overflow-wrap:anywhere;font-size:17.5px;line-height:1.55;max-height:15.5em;overflow:hidden}.potext.full,.potext.open{max-height:none}.potext.cut:not(.open){-webkit-mask-image:linear-gradient(#000 78%,transparent);mask-image:linear-gradient(#000 78%,transparent)}
.potext a{color:var(--accent);text-decoration:none}.potext a:hover{text-decoration:underline}.potext.full{font-size:19px;line-height:1.6}
.pomore{align-self:flex-start;margin-top:-6px;background:none;border:0;padding:4px 0;font:inherit;font-weight:800;font-size:15px;color:var(--accent);cursor:pointer}.pomore[hidden]{display:none}
.fwhen a{text-decoration:none}.fwhen a:hover{text-decoration:underline}
.pomedia{display:grid;gap:4px;border-radius:14px;overflow:hidden;border:1px solid var(--line)}.pomedia.n2,.pomedia.n3{grid-template-columns:1fr 1fr}
.popic{display:block;border:0;padding:0;background:#f1f1f1;cursor:zoom-in;min-width:0}.popic img{display:block;width:100%;height:100%;object-fit:cover}.n2 .popic,.n3 .popic{aspect-ratio:1}.pomedia.odd .popic:first-child{grid-column:1/-1;aspect-ratio:16/9}
.n1 .popic img{height:auto;max-height:620px;object-fit:contain}
.potrack{border:1px solid var(--line);border-radius:14px;background:#fafafa;padding:12px 14px}.potrack b{display:block;margin-bottom:8px;overflow-wrap:anywhere}.potrack audio{display:block;width:100%;height:42px}
.poaud{margin-top:10px;display:grid;gap:8px}.poaud[hidden]{display:none}.poaurow{display:flex;align-items:center;gap:10px;border:1px solid var(--line);border-radius:12px;padding:8px 10px;background:#fafafa}.poaurow input[type=text]{flex:1;min-width:0;height:38px;border:1px solid var(--line);border-radius:10px;padding:0 10px;font:inherit;font-size:16px;background:#fff}.poaurow .airm{position:static;flex:none}.poaurow .sub{font-size:14px;white-space:nowrap}.porights{display:flex;gap:9px;align-items:flex-start;font-size:14.5px;line-height:1.4;cursor:pointer}.porights input{width:18px;height:18px;margin:1px 0 0;flex:none;accent-color:var(--red)}
.povid{display:block;width:100%;max-height:620px;border-radius:14px;background:#000}.pofull{align-self:flex-start;margin-top:-4px}
.poview{position:fixed;inset:0;z-index:70;background:rgba(0,0,0,.9);display:grid;place-items:center;padding:16px}.poview img{max-width:100%;max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);border-radius:8px}
.poview button{position:absolute;width:46px;height:46px;border:0;border-radius:50%;background:rgba(255,255,255,.16);color:#fff;font-size:28px;line-height:1;cursor:pointer}.poview button:hover{background:rgba(255,255,255,.3)}.pvx{top:14px;right:14px}.pvp{left:14px;top:50%;margin-top:-23px}.pvn{right:14px;top:50%;margin-top:-23px}
.pocomp{padding:16px 18px 12px;margin-top:16px}.porow{display:flex;gap:12px;align-items:flex-start}.porow textarea{flex:1;min-width:0;border:0;outline:none;background:none;resize:none;font-size:18px;line-height:1.5;padding:7px 0;min-height:44px}
.pocomp:focus-within{border-color:#bbb}
.poatt{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px;margin-top:10px}.poatt[hidden]{display:none}.poitem{position:relative;aspect-ratio:1;border-radius:12px;overflow:hidden;background:#eee}.poitem img,.poitem video{width:100%;height:100%;object-fit:cover;display:block}.poitem em{position:absolute;left:7px;bottom:5px;font-style:normal}
.poitem .airm{top:6px;right:6px;width:26px;height:26px;line-height:26px}.popct{position:absolute;inset:0;display:grid;place-items:center;align-content:center;gap:4px;background:rgba(255,255,255,.78);font-size:13px}.popct .spin{margin:0}
.poflash{margin-top:12px;padding:14px;border:1px solid var(--line);border-radius:14px;background:#fafafa}.poflash[hidden]{display:none}.pofh{display:flex;justify-content:space-between;align-items:center}.poflash .sub{font-size:14.5px}
.pomovies{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:12px 0;max-height:330px;overflow:auto;padding:3px}.pomovie{display:block;padding:0;border:0;background:none;font:inherit;text-align:left;cursor:pointer;min-width:0;color:var(--ink)}.pomovie>span{display:block;margin-top:5px;font-size:14px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pomovie[aria-pressed=true] .mstill{box-shadow:0 0 0 3px var(--red)}.pomovie[aria-pressed=true]>span{color:var(--red)}.pomovie:focus-visible{outline:none}.pomovie:focus-visible .mstill{box-shadow:0 0 0 3px var(--accent)}
.mstill{position:relative;display:block;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:#111;color:#ddd;text-decoration:none;font-size:14px;font-weight:700}.mstill iframe{position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:none}.mstill>span{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:8px}.mstill i{position:absolute;right:8px;bottom:8px;width:30px;height:30px;border-radius:50%;background:rgba(0,0,0,.62);color:#fff;font-style:normal;font-size:12px;display:grid;place-items:center}
.mgrid{margin-top:18px;grid-template-columns:repeat(auto-fill,minmax(250px,1fr))}.mcard{padding:12px 12px 14px;display:flex;flex-direction:column;align-items:flex-start;gap:3px}.mcard .mstill{width:100%;margin-bottom:8px}.mcard .pname{text-decoration:none;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mcard .btn{margin-top:8px}
.mvhead{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}.mvhead h1{overflow-wrap:anywhere}.mvname{font:inherit;font-size:24px;font-weight:700;padding:6px 12px;border:1px solid var(--line);border-radius:12px;width:min(480px,100%)}.mvacts{margin-top:14px}.gframe.tall iframe{aspect-ratio:9/16;max-width:420px;margin:0 auto;display:block}
.mlen{border:0;padding:0;margin:0 0 14px;display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.mlen.mshape{grid-template-columns:repeat(2,1fr)}.mlen legend{font-weight:700;margin-bottom:8px;padding:0}.mlen label{position:relative;display:block;margin:0;cursor:pointer}.mlen input{position:absolute;opacity:0;width:1px;height:1px}.mlen label span{display:block;padding:10px 14px;border:1px solid var(--line);border-radius:12px;font-size:14px;font-weight:400;color:var(--dim)}.mlen b{display:block;color:var(--ink);font-size:16px}.mlen input:checked+span{border-color:var(--red);box-shadow:inset 0 0 0 1px var(--red);background:#fff7f6}.mlen input:focus-visible+span{outline:2px solid var(--accent);outline-offset:2px}@media (max-width:520px){.mlen{grid-template-columns:1fr}}.pofa{display:flex;gap:8px;flex-wrap:wrap}
.pobar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:10px;padding-top:10px;border-top:1px solid var(--line)}
.poadd{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 12px;border:0;border-radius:999px;background:#f4f4f4;font:inherit;font-size:14.5px;font-weight:700;color:#333;cursor:pointer;white-space:nowrap}.poadd:hover{background:#eaeaea}.poadd.on{background:#fff1ef;color:var(--red)}.poadd input{position:absolute;width:1px;height:1px;opacity:0}.poadd:focus-within{outline:2px solid var(--accent);outline-offset:2px}
.pocount{margin-left:auto;font-size:13.5px;color:var(--dim);visibility:hidden;white-space:nowrap}.pocount.some{visibility:visible}.pocount.over{color:var(--danger);font-weight:800}.pogo:disabled{opacity:.45;cursor:default}.poerr{margin:6px 0 0;min-height:0}.poerr:empty{display:none}
.poacts{display:flex;align-items:center;gap:10px;margin-top:14px}.feedacts{flex-wrap:wrap}
@media (max-width:520px){.pocomp{padding:14px 14px 10px}.poadd{padding:0 10px;font-size:14px}.pobar{gap:5px}}
/* comments */
.combtn .sr,.com .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.coms{border-top:1px solid var(--line);padding-top:14px}.coms[hidden]{display:none}
.comform{display:flex;gap:10px;align-items:flex-start}.comform textarea{flex:1;min-width:0;min-height:40px;border:1px solid var(--line);border-radius:18px;background:#f6f6f6;padding:8px 14px;font-size:16px;line-height:1.4;resize:none;outline:none}.comform textarea:focus{background:#fff;border-color:#bbb}.comform .btn{flex:none;margin-top:2px}.comform .btn:disabled{opacity:.45;cursor:default}.comerr{min-height:0;margin:6px 0 0}.comerr:empty{display:none}
.comlist{display:flex;flex-direction:column;gap:14px;margin-top:14px}.com{display:flex;gap:10px}.combody{flex:1;min-width:0}.comhead{font-size:14px;color:var(--dim);line-height:1.35}.comhead .pname{font-size:15px;color:var(--ink);text-decoration:none}.comhead .pname:hover{text-decoration:underline}
.comtext{white-space:pre-wrap;overflow-wrap:anywhere;font-size:16px;line-height:1.5;margin-top:1px}.comtext a{color:var(--accent);text-decoration:none}.comtext a:hover{text-decoration:underline}
.comacts{display:flex;align-items:center;gap:12px;margin-top:4px}.comacts .likebtn{position:relative;padding:3px 11px 3px 8px;font-size:13.5px;gap:5px}.comacts .likebtn svg{width:16px;height:16px}.comacts .linkbtn{font-size:13px;padding:3px 0}.commore{align-self:flex-start;margin-top:8px}
@media (max-width:480px){.post .ffoot{gap:8px}.post .ffoot .likebtn{padding:7px 11px 7px 9px}.post .ffoot [data-like-word],.post .ffoot [data-com-word]{display:none}}
/* hashtags */
a.htag{color:var(--accent);text-decoration:none;font-weight:700}a.htag:hover{text-decoration:underline}
.tagrow{display:flex;flex-wrap:wrap;gap:6px 8px}.tagrow a.htag{background:var(--soft);border-radius:999px;padding:4px 12px;font-size:14.5px}.pview>.tagrow{margin-top:14px}
.tagpanel{padding:16px 18px;margin-top:16px}.tphead{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.tphead h2{font-size:21px;margin:0}.tphead .chips{margin:0}
.tpsearch{position:relative;margin:12px 0 10px}.tpsearch span{position:absolute;left:15px;top:9px;font-weight:800;color:var(--faint)}.tpsearch input{width:100%;height:44px;font-size:16px;border:1px solid var(--line);background:#f4f4f4;border-radius:19px;padding:0 14px 0 34px;outline:none}.tpsearch input:focus{background:#fff;border-color:#c9d6ff}
.tplist{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:2px 16px}.tpitem{display:flex;align-items:baseline;gap:9px;min-width:0;padding:7px 8px;border-radius:10px;text-decoration:none}.tpitem:hover,.tpitem:focus-visible{background:#f4f4f4}
.tpitem i{font-style:normal;font-size:13px;color:var(--faint);width:17px;text-align:right;flex:none}.tpitem b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tpitem span{margin-left:auto;flex:none;font-size:13.5px;color:var(--dim)}.tpnone{grid-column:1/-1;padding:4px 2px}.tpall{display:inline-block;margin-top:8px;font-size:14.5px}
.taghead h1{overflow-wrap:anywhere}
/* front page feed */
.feedpage{max-width:760px}
.feedhead{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;flex-wrap:wrap}
.feedhead h1{font-size:30px}.feedacts{display:flex;gap:8px}
.alphavid{margin:18px 0 4px;border-radius:16px;overflow:hidden;background:#000;box-shadow:0 6px 24px rgba(0,0,0,.12)}.alphavid video{display:block;width:100%;max-height:70vh;background:#000}
.feedtabs{margin:16px 0 4px}.chip.on{background:var(--ink);border-color:var(--ink);color:#fff}
.feed{display:flex;flex-direction:column;gap:18px;margin-top:14px}
.fpost{padding:16px 18px;display:flex;flex-direction:column;gap:12px}
.freason{align-self:flex-start;font-size:12.5px;font-weight:800;padding:3px 10px;border-radius:999px;margin-bottom:-4px}
.freason.liked{background:#fff1ef;color:var(--red)}.freason.popular{background:#fff5e6;color:#b45309}.freason.admin{background:#eef3ff;color:#2f4fb8}
.fby{display:flex;align-items:center;gap:10px}.fby .meta{min-width:0}.fby .pname{text-decoration:none}.fby .pname:hover{text-decoration:underline}
.fwhen{font-size:13.5px;color:var(--dim)}
.ftitle{display:flex;align-items:center;gap:12px;text-decoration:none;color:inherit}.ftitle:hover .fname{text-decoration:underline}
.fname{font-family:Fredoka,"Baloo 2","Trebuchet MS",system-ui,sans-serif;font-weight:700;font-size:21px;line-height:1.2}
.fdesc{margin:0;color:#333;line-height:1.55;overflow-wrap:anywhere}
.fprev{position:relative;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:#111;border:1px solid var(--line)}
.fprev iframe{position:absolute;inset:0;width:100%;height:100%;border:0;display:block}
.fposter,.fprev.empty{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:#cfcfcf;text-decoration:none;font-weight:700;font-size:14px}
.fprev.empty{position:relative;aspect-ratio:auto;height:96px;flex-direction:row;gap:14px;background:linear-gradient(135deg,#fafafa,#f1f1f1);color:var(--dim)}
.fprev.empty .plogo{width:52px!important;height:52px!important;font-size:22px!important}
.fposter .plogo,.fprev.empty .plogo{width:64px;height:64px;font-size:28px}
.fprev.live .fposter{display:none}
.fprev.app-tall{aspect-ratio:2/3;width:min(100%,480px,calc((100vh - 150px) * 2 / 3));margin:0 auto}
.appbox{position:relative;display:flex;align-items:center;gap:16px;padding:12px;border:1px solid var(--line);border-radius:14px;background:#fafafa;color:var(--ink);text-decoration:none}.appbox:hover{border-color:#bbb}
.appshot{position:relative;flex:none;overflow:hidden;border-radius:10px;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.14)}.appshot.tall{width:130px;aspect-ratio:2/3}.appshot.wide{width:min(260px,46%);aspect-ratio:16/9}.appshot iframe{position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:none}
.appsay{min-width:0;display:grid;gap:8px;justify-items:start}.appsay b{font:600 20px/1.2 Fredoka,system-ui,sans-serif;overflow-wrap:anywhere}.appsay .sub{font-size:14px}
.agrid{margin-top:18px;grid-template-columns:repeat(auto-fill,minmax(230px,1fr))}.acard{padding:0;overflow:hidden;display:flex;flex-direction:column;text-decoration:none;color:var(--ink);min-width:0}.acard:hover{border-color:#bbb}.acard .shot{height:270px;background:#eceef1;display:grid;place-items:center;overflow:hidden}.acard .appshot.tall{width:160px}.acard .appshot.wide{width:calc(100% - 28px)}.acard .ainfo{padding:12px 16px 16px;display:grid;gap:3px}.acard b{font:600 18px/1.25 Fredoka,system-ui,sans-serif;overflow-wrap:anywhere}.acard p{font-size:14.5px;color:var(--dim);overflow-wrap:anywhere}
.mstill.app{aspect-ratio:1;background:#eceef1}.mstill.app iframe{inset:10px;width:calc(100% - 20px);height:calc(100% - 20px)}.gframe.app-tall{background:#eceef1}.gframe.app-tall iframe{aspect-ratio:2/3;width:min(100%,480px,calc((100vh - 170px) * 2 / 3));margin:0 auto}
.ffoot{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.ffoot .btn{margin-left:auto}
.feedmore{text-align:center;color:var(--dim);padding:26px 0 10px}
.spin{display:inline-block;width:16px;height:16px;border:2px solid #ddd;border-top-color:var(--red);border-radius:50%;animation:spin .8s linear infinite;vertical-align:-3px;margin-right:6px}
@keyframes spin{to{transform:rotate(360deg)}}
@media (max-width:520px){nav.out .getstarted{display:none}.feedhead h1{font-size:24px}.fpost{padding:14px}}
.chip{border:1px solid #d8d8d8;background:#fff;border-radius:999px;padding:6px 13px;font-weight:700;font-size:13.5px;cursor:pointer;color:#333}
.chip.on{background:#111;border-color:#111;color:#fff}
.plogo{width:48px;height:48px;border-radius:14px;background:#111;color:#fff;display:inline-grid;place-items:center;font-family:Fredoka, "Baloo 2", system-ui, sans-serif;font-weight:700;font-size:20px;flex:none;overflow:hidden;object-fit:cover}
.plogo img{width:100%;height:100%;object-fit:cover}
.plogo.lg{width:72px;height:72px;font-size:28px;border-radius:18px}
.plogo.xl{width:96px;height:96px;font-size:38px;border-radius:24px}
.pcard{display:flex;flex-direction:column;gap:10px;text-decoration:none;padding:18px}
.pcard:hover{border-color:#bbb}
.pdesc{color:#555;font-size:14.5px;line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.pmeta{display:flex;gap:12px;color:var(--faint);font-size:13px;font-weight:700;margin-top:auto}
.kindtag{font-size:12.5px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:var(--red)}
.pview .pviews{gap:6px}
.pagedesc{margin-top:16px;font-size:17px}
.hiddenbox{padding:14px 18px;margin-bottom:14px;background:#fdecea;border-color:#f7c1bb;color:#7a1a12}
.feebox{display:flex;flex-direction:column;gap:4px;padding:16px 18px;margin:14px 0;background:#fff8e6;border-color:#f1dca6}
.feebox b{font-size:16.5px}.feebox span{color:var(--dim)}.feebox .eacts{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.feebox .eacts .hint{margin:0;min-height:0}
.feebox.due{background:#fff4f2;border-color:#f3cdc7}.feebox.good{background:#eefaf1;border-color:#bfe5c9}
.costline{font-size:14px}.payopts{display:flex;flex-direction:column;gap:10px;margin:16px 0 12px}.payopts .btn{justify-content:center;text-align:center}
.plancard{padding:26px;margin-top:18px}.plancard .btn.ghost,.payopts .btn.ghost{background:#fff;color:var(--ink);border:1px solid #cfcfcf}.planprice{font-size:44px;font-weight:800;line-height:1;margin:6px 0 2px}.planprice small{font-size:16px;font-weight:400;color:var(--dim)}
.planlist{list-style:none;margin:16px 0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px 18px}.planlist li{position:relative;padding-left:24px}.planlist li::before{content:'✓';color:var(--ok);font-weight:800;position:absolute;left:0}
.planrow{display:grid;grid-template-columns:1fr auto;gap:4px 16px;align-items:center;padding:14px 0;border-top:1px solid var(--line)}.planrow:first-of-type{border-top:0}.planrow b{display:block}.planrow .sub{margin:0;font-size:14px}
.planbar{height:6px;border-radius:9px;background:#ececec;overflow:hidden;margin-top:8px;max-width:340px}.planbar i{display:block;height:100%;background:var(--ok)}
.bizinfo{margin-top:16px;padding:20px 22px}
.bdesc{font-size:17px;margin-bottom:14px}
.bgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px 22px}
.bgrid>div{display:flex;flex-direction:column;gap:2px}
.bgrid b{font-size:12px;letter-spacing:1px;text-transform:uppercase;color:var(--faint)}
.bhours table{border-collapse:collapse;font-size:14.5px}
.bhours th{text-align:left;font-weight:700;padding:1px 14px 1px 0}
.bizcontact{margin-top:18px;padding:20px 22px}
.bizcontact h2{font-size:22px}
.bizcontact label,.peditor label{display:block;font-weight:700;margin-top:12px}
.bizcontact input,.bizcontact textarea,.peditor input:not([type=radio]):not([type=checkbox]):not([type=file]),.peditor textarea,.peditor select{display:block;width:100%;margin-top:6px;border:1px solid var(--line);border-radius:12px;padding:10px 12px;font-size:16px;outline:none;background:#fff;font-weight:400}
.bizcontact .btn{margin-top:12px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}
.peditor h1{margin:6px 0 8px}
.gideas{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:10px}.gideas .sub{font-size:14px;margin-right:2px}.gideas .chip{font-size:13px;padding:5px 11px}
.gbuild{display:flex;gap:18px;align-items:flex-start;margin-top:16px;padding:22px 24px}.gbuild h2{font-size:22px}.gspin{font-size:40px;animation:gbob 1.2s ease-in-out infinite}
@keyframes gbob{0%,100%{transform:translateY(0) rotate(-6deg)}50%{transform:translateY(-8px) rotate(6deg)}}.gbuild .aiprog{max-width:520px}
.gfail{margin-top:16px;padding:18px 22px;border-color:#f3b4ae;background:#fff4f2}.gfail p{margin:6px 0 12px;color:#7a1a12}
.gframe iframe{aspect-ratio:16/9;height:auto!important;min-height:0!important;max-height:calc(100vh - 120px)}
.ghow{margin-top:12px;padding:14px 18px;display:flex;gap:12px;flex-wrap:wrap}.ghow span{color:var(--dim)}
.gtools textarea{display:block;width:100%;margin-top:10px;border:1px solid var(--line);border-radius:12px;padding:10px 12px;font:16px/1.5 Nunito, system-ui, sans-serif;resize:vertical}
.arteditor textarea[name=text]{min-height:340px;font:17px/1.65 Nunito, system-ui, sans-serif}
.artpics{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;margin-top:12px}.artpics:empty{display:none}
.artpic{display:flex;flex-direction:column;gap:6px}.artimg{position:relative;aspect-ratio:4/3;border-radius:12px;overflow:hidden;border:2px solid var(--line);background:#f4f4f4}
.artpic.cover .artimg{border-color:var(--red)}.artimg img{width:100%;height:100%;object-fit:cover;display:block}
.artstar{position:absolute;left:6px;top:6px;width:30px;height:30px;border-radius:50%;border:0;background:rgba(255,255,255,.92);color:var(--red);font-size:17px;line-height:30px;padding:0;cursor:pointer}
.artpic .airm{top:6px;right:6px;width:24px;height:24px;line-height:24px}
.artdraw{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px}.artdraw select{height:34px;border:1px solid var(--line);border-radius:10px;padding:0 8px;font:inherit;background:#fff}
.peditor .artdraw select{display:inline-block;width:auto;margin:0;padding:0 8px}
.aibadge{position:absolute;left:6px;bottom:6px;background:rgba(17,17,17,.78);color:#fff;font-size:11.5px;font-weight:800;padding:2px 8px;border-radius:999px}
.artpic.isai .artimg{background:#fff}.artpic.isai .artimg img{object-fit:contain}
.artbusy{position:absolute;inset:0;display:grid;place-items:center;align-content:center;gap:6px;background:rgba(255,255,255,.82);font-weight:800;font-size:13px}
.artredo{display:flex;gap:6px}.peditor .artredo input{margin:0;padding:6px 9px;font-size:13px;min-width:0}.artredo .btn{white-space:nowrap}.peditor input.artcap{margin-top:0;padding:7px 10px;font-size:14px}
.artai{display:flex!important;gap:8px;align-items:flex-start;margin-top:0!important;font-weight:400!important;line-height:1.45}.artai input{margin-top:4px}
.arthead{padding:24px 26px}.arthead h1{font-size:38px;line-height:1.12;margin:6px 0 8px}.artdek{font-size:19px;color:var(--dim);margin:0 0 14px}
.artby{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.artby .pname{font-weight:800;color:var(--ink);text-decoration:none}.artacts{margin-left:auto;display:flex;gap:8px;align-items:center}
.artframe iframe{aspect-ratio:16/9;height:auto!important;min-height:0!important;max-height:calc(100vh - 120px)}
@media (max-width:760px){.artframe iframe.pf-phone{aspect-ratio:400/720;max-height:none}.arthead h1{font-size:28px}.artacts{margin-left:0}}
.artsources{margin-top:16px;padding:18px 22px}.artsources h2{font-size:21px;margin-bottom:6px}.artsources .sub{font-weight:400;font-size:15px}
.artsrc{margin:6px 0 0;padding-left:28px;display:flex;flex-direction:column;gap:9px}.artsrc li{line-height:1.4}.artsrc li::marker{color:var(--red);font-weight:800}
.artsrc a{font-weight:800;color:var(--ink);text-decoration:none}.artsrc a:hover{color:var(--red);text-decoration:underline}.artsrc span{display:block;color:var(--dim);font-size:14px}
.arttext{margin-top:16px;padding:16px 22px}.arttext summary{cursor:pointer;font-weight:800}.arttext article{max-width:720px;margin:14px auto 6px;font-size:18px;line-height:1.7}
.worddrop{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center;border-style:dashed;border-width:2px}.worddrop>div:first-child{flex:1 1 320px}.worddrop h2{margin:0 0 4px}.worddrop p{margin:0}.worddrop .aiprog,.worddrop .hint{flex:1 1 100%;margin:0}.worddrop .hint:empty{display:none}.worddrop.over{border-color:var(--red);background:#fff4f2}.worddrop.busy .btn{opacity:.5;pointer-events:none}
.artclean{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px}.artclean .hint{margin:0}.artchanges{margin-top:10px;padding:12px 14px;border:1px solid var(--line);border-radius:12px}.artchanges summary,.artmarks summary{cursor:pointer;font-weight:800}.artchanges ul{margin:10px 0;padding-left:20px;max-height:300px;overflow:auto}.artchanges li{margin:6px 0}.artchanges li span{display:block;color:var(--dim);font-size:14px;overflow-wrap:anywhere}.artmarks ul{margin:8px 0 0;padding-left:20px}
.artno{position:absolute;left:6px;bottom:6px;background:rgba(0,0,0,.65);color:#fff;font-size:12px;font-weight:700;border-radius:8px;padding:2px 7px}
.arttable{overflow-x:auto;margin:20px 0}.arttable table{border-collapse:collapse;width:100%;font-size:16px;line-height:1.45}.arttable caption{font-weight:800;text-align:left;padding-bottom:8px}.arttable th{background:var(--red);color:#fff;text-align:left}.arttable th,.arttable td{padding:8px 12px;border-bottom:1px solid var(--line);vertical-align:top;overflow-wrap:normal}.arttable tbody tr:nth-child(odd){background:#f7f7f7}.arttext blockquote{margin:20px 0;padding:12px 18px;border-left:5px solid var(--red);background:#fff4f2;border-radius:8px}.arttext h3{font-size:21px;margin:26px 0 8px}.arttext article ul,.arttext article ol{margin:0 0 16px;padding-left:26px}
.arttext h2{font-size:26px;margin:34px 0 12px;padding-left:14px;border-left:5px solid var(--red);line-height:1.2}.arttext p{margin:0 0 16px}.arttext figure{margin:20px 0}.arttext img{border-radius:12px;display:block;margin:0 auto;max-width:100%;height:auto}.arttext article{overflow-wrap:anywhere}.arttext figcaption{color:var(--dim);font-size:15px;text-align:center;margin-top:6px}
.esec{padding:20px 22px;margin-top:16px}
.esec h2{font-size:21px}
.slugrow{display:flex;align-items:center;margin-top:6px;border:1px solid var(--line);border-radius:12px;background:#fff;overflow:hidden}
.slugrow span{padding:0 4px 0 12px;color:var(--dim);font-weight:600;white-space:nowrap}
.peditor .slugrow input{border:0;margin:0;padding-left:0;border-radius:0}
.srcopts{display:grid;gap:8px;margin-top:12px}
.srcopt{display:grid!important;grid-template-columns:auto 1fr;gap:0 10px;align-items:center;padding:12px 14px;border:1px solid var(--line);border-radius:14px;cursor:pointer;margin:0!important}
.srcopt span{grid-column:2;color:var(--dim);font-weight:400;font-size:14px}
.srcopt:has(input:checked){border-color:#111;background:#f6f6f6}
.picker{margin-top:12px}
.picker a{display:inline-block;margin-top:6px;font-size:14px;font-weight:700}
.logorow{display:flex;align-items:center;gap:14px;margin-top:12px}
.hours{display:grid;gap:6px;margin-top:6px}
.hrow{display:grid;grid-template-columns:96px 1fr auto 1fr auto;gap:8px;align-items:center;font-size:14.5px}
.peditor .hrow input[type=time]{margin:0;padding:6px 8px}
.hrow label{margin:0;font-weight:600;display:flex;gap:4px;align-items:center}
.eacts{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:18px}
.linkbtn.danger{color:var(--danger);margin-left:auto}
.addr{margin-top:8px}
@media (max-width:560px){.two{grid-template-columns:1fr}.hrow{grid-template-columns:1fr 1fr;}.hrow>span:first-child{grid-column:1/-1;font-weight:800}.hrow>span:nth-child(3){display:none}}
.osmodal{position:fixed;inset:0;z-index:60;background:rgba(17,17,17,.45);display:grid;place-items:center;padding:16px}
.osbox{background:#fff;border-radius:var(--radius);padding:24px;width:min(480px,100%);max-height:calc(100vh - 32px);overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.25)}
.osbox h2{font-family:Fredoka, "Baloo 2", "Trebuchet MS", system-ui, sans-serif;font-size:24px;margin-bottom:6px}
.osbox textarea{width:100%;border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-top:12px;outline:none;resize:vertical;font-size:16px}
.rplist{display:flex;flex-direction:column;gap:4px;margin-top:14px}
.rpopt{display:flex;gap:10px;align-items:center;padding:9px 12px;border:1px solid var(--line);border-radius:12px;cursor:pointer;font-weight:600}
.rpopt:has(input:checked){border-color:#111;background:#f6f6f6}
.rpacts{display:flex;gap:8px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap}
.warnmsg{white-space:pre-wrap;background:#fff7e6;border:1px solid #f5d48a;border-radius:12px;padding:12px 14px;margin:12px 0;font-weight:600}
.linkbtn{background:none;border:0;padding:6px 4px;color:var(--dim);font-size:14px;font-weight:600;cursor:pointer;text-decoration:underline}
.linkbtn:hover{color:var(--danger)}
.msgrep{align-self:flex-start;margin:-2px 0 4px 6px;font-size:12.5px;padding:3px 10px;border-radius:999px;border:1px solid var(--line);background:#fff;color:var(--danger);font-weight:700;cursor:pointer}
.msg:not(.me){cursor:pointer}
.foot{max-width:1100px;margin:0 auto;padding:28px 20px 40px;display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;color:var(--dim);font-size:14.5px;border-top:1px solid var(--line)}
.foot b{font-family:Fredoka, "Baloo 2", "Trebuchet MS", system-ui, sans-serif;font-weight:600;color:#111;font-size:17px}
.foot b span{color:var(--red)}
.foot svg{width:16px;height:16px;fill:var(--red);vertical-align:-2px}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

const GOOGLE_G = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
const googleButton = (href, text) => `<a class="gsi" href="${esc(href)}">${GOOGLE_G}<span>${esc(text)}</span></a>`;

// cache-buster for /chatdock.js and .css (static files are cached for 7 days)
const ASSET_V = Date.now().toString(36);

const ICON_SEARCH ='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';

// Client helpers shared by every page
const CLIENT = `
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
const OS = {
  me: window.VIEWER,
  esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); },
  async api(method, url, body) {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: Object.assign({ 'X-OurStuff': '1' }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j.code === 'LOGIN') location.href = '/login?return=' + encodeURIComponent(location.pathname);
      if (j.code === 'BANNED' || j.code === 'IP_BANNED') location.reload(); // shows the suspension page, with its appeal link
      if (j.offer) OS.paywall(j);
      throw Object.assign(new Error(j.error || 'Request failed'), { pay: j.pay });
    }
    return j;
  },
  av(u, cls) {
    const initial = OS.esc(((u.name || u.username || '?').trim()[0] || '?').toUpperCase());
    const img = u.picture ? '<img class="av ' + (cls || '') + '" src="' + OS.esc(u.picture) + '" alt="" referrerpolicy="no-referrer" onerror="this.outerHTML=\\'<span class=&quot;av ' + (cls || '') + '&quot;>' + initial + '</span>\\'">' : '<span class="av ' + (cls || '') + '">' + initial + '</span>';
    return '<span class="avwrap" data-presence="' + OS.esc(u.id) + '">' + img + '<span class="dot"' + (u.online ? '' : ' hidden') + '></span></span>';
  },
  toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 2600); },
  notice(title, text, button, go) { // stays 20 seconds
    const old = document.querySelector('.rpn'); if (old) old.remove();
    const n = document.createElement('div'); n.className = 'rpn'; n.setAttribute('role', 'status'); n.innerHTML = '<div><b>' + OS.esc(title) + '</b>' + (text ? '<span>' + OS.esc(text) + '</span>' : '') + '</div><button type="button" class="go">' + OS.esc(button) + '</button><button type="button" class="x" aria-label="Close">×</button>'; document.body.appendChild(n);
    const t = setTimeout(() => n.remove(), 20000), shut = () => { clearTimeout(t); n.remove(); }; n.querySelector('.x').onclick = shut; n.querySelector('.go').onclick = () => { shut(); go(); };
  },
  _h: {}, on(ev, fn) { (OS._h[ev] = OS._h[ev] || []).push(fn); },
  emit(ev, d) { (OS._h[ev] || []).forEach(fn => { try { fn(d); } catch (e) { console.error(e); } }); },
  _bseq: 0,
  async badges() {
    if (!OS.me || !OS.me.hasUsername) return;
    const my = ++OS._bseq; // only the newest refresh may paint (responses can arrive out of order)
    try { const j = await OS.api('GET', '/api/me'); if (my === OS._bseq) { OS.setBadge('b-msg', j.unread); OS.setBadge('b-fr', j.requests); OS.setBadge('b-in', j.inbox); } } catch (e) {}
  },
  setBadge(id, n) { const b = document.getElementById(id); if (b) { b.textContent = n > 99 ? '99+' : n; b.hidden = !n; } },
  ago(d) { const s = (Date.now() - new Date(d)) / 1000; if (s < 60) return 'now'; if (s < 3600) return Math.floor(s / 60) + 'm'; if (s < 86400) return Math.floor(s / 3600) + 'h'; if (s < 604800) return Math.floor(s / 86400) + 'd'; return new Date(d).toLocaleDateString(); },
  relButtons(u) {
    if (!OS.me) return '<button class="btn sm primary" data-go="/login?return=/' + OS.esc(u.username) + '">Add friend</button>';
    if (u.relation === 'self') return '';
    if (u.relation === 'friends') return '<button class="btn sm" data-go="/messages/' + OS.esc(u.username) + '">Message</button>';
    if (u.relation === 'requested') return '<button class="btn sm" data-act="remove" data-u="' + OS.esc(u.username) + '">Requested</button>';
    if (u.relation === 'incoming') return '<button class="btn sm primary" data-act="accept" data-u="' + OS.esc(u.username) + '">Accept</button>';
    return '<button class="btn sm primary" data-act="request" data-u="' + OS.esc(u.username) + '">Add friend</button>';
  },
  // Wire Add friend / Accept / Requested(cancel) buttons anywhere inside root
  wireFriendButtons(root, after) {
    root.addEventListener('click', async e => {
      const go = e.target.closest('[data-go]'); if (go) { e.preventDefault(); e.stopPropagation(); location.href = go.dataset.go; return; }
      const b = e.target.closest('[data-act]'); if (!b) return; e.preventDefault(); e.stopPropagation();
      const act = b.dataset.act, u = b.dataset.u; b.disabled = true;
      try {
        const r = await OS.api('POST', '/api/friends/' + act, { username: u });
        OS.toast(act === 'request' ? (r.relation === 'friends' ? 'You are now friends with @' + u : 'Friend request sent to @' + u) : act === 'accept' ? 'You are now friends with @' + u : 'Removed');
        if (after) after(u, r.relation, b); OS.badges();
      } catch (err) { OS.toast(err.message); b.disabled = false; }
    });
  },
};
// a plain "Sign in" link brings you back to the page you were on
if (location.pathname !== '/' && location.pathname !== '/welcome') document.querySelectorAll('a[href="/login"]').forEach(a => { a.href = '/login?return=' + encodeURIComponent(location.pathname + location.search); });
document.querySelectorAll('[data-signout]').forEach(a => a.addEventListener('click', async e => { e.preventDefault(); await OS.api('POST', '/api/logout').catch(() => {}); location.href = '/'; }));
// the menus in the top bar: Create, and the account menu under the profile photo
document.querySelectorAll('.nlinks .me').forEach(me => {
  const btn = me.querySelector('.mebtn'), menu = me.querySelector('.medrop'), items = () => [...menu.querySelectorAll('[role=menuitem]')];
  const set = open => { menu.hidden = !open; btn.setAttribute('aria-expanded', open); me.classList.toggle('open', open); };
  btn.addEventListener('click', e => { const open = menu.hidden; set(open); if (open && e.detail === 0) items()[0].focus(); });
  document.addEventListener('click', e => { if (!me.contains(e.target)) set(false); });
  me.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !menu.hidden) { set(false); btn.focus(); }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !menu.hidden) { e.preventDefault(); const l = items(), i = l.indexOf(document.activeElement), down = e.key === 'ArrowDown'; l[i < 0 ? (down ? 0 : l.length - 1) : (i + (down ? 1 : l.length - 1)) % l.length].focus(); }
  });
});
if (OS.me && OS.me.hasUsername && window.EventSource) {
  const es = new EventSource('/api/stream' + (window.ROOM_ID ? '?room=' + window.ROOM_ID : ''));
  es.addEventListener('open', () => OS.emit('live', true)); es.addEventListener('error', () => OS.emit('live', false));
  ['message', 'friends', 'read', 'presence', 'contact', 'game', 'movie', 'comment', 'room', 'radio', 'streamlive'].forEach(t => es.addEventListener(t, e => OS.emit(t, JSON.parse(e.data))));
  OS.on('contact', c => { OS.badges(); OS.toast('New message from ' + c.name + ' via your profile'); });
  OS.on('game', g => { if (location.pathname === g.url) return; OS.toast(g.failed ? '🎮 “' + g.name + '” couldn’t be made — open it to try again' : '🎮 “' + g.name + '” is ' + (g.changed ? 'updated' : 'ready to play') + '!'); });
  OS.on('movie', m => { if (location.pathname === m.url) return; OS.toast(m.failed ? '⚡ “' + m.name + '” couldn’t be made — open it in your apps to try again' : '⚡ “' + m.name + '” is ' + (m.changed ? 'updated' : 'ready') + ' — it’s in your apps!'); });
  OS.on('comment', c => OS.toast('💬 ' + c.name + ' commented on ' + (c.on || 'your post') + ': “' + c.preview + '”'));
  OS.on('streamlive', s => { if (!location.pathname.startsWith(s.url)) OS.notice(s.name + ' is live', s.title, 'Watch', () => { location.href = s.url; }); });
  // (the chat dock, when present, shows new messages itself)
  OS.on('message', m => { if (m.to === OS.me.id && !location.pathname.startsWith('/messages/' + m.user.username)) { OS.badges(); if (!OS.chatDock) OS.toast('New message from @' + m.user.username); } });
  OS.on('friends', f => { OS.badges(); if (f.type === 'request') OS.toast('@' + f.user.username + ' sent you a friend request'); if (f.type === 'accepted') OS.toast('@' + f.user.username + ' accepted your friend request'); });
  OS.on('read', () => OS.badges());
  OS.on('presence', p => document.querySelectorAll('[data-presence="' + p.id + '"] .dot').forEach(d => d.hidden = !p.online));
}
OS.badges();

// ── Likes: any like button (views.js likeButton) on any page ──
OS.showLike = function (b, liked, n) {
  b.classList.toggle('on', liked); b.setAttribute('aria-pressed', String(liked));
  b.querySelector('[data-like-count]').textContent = Number(n).toLocaleString('en-CA');
  b.querySelector('[data-like-word]').textContent = n === 1 ? 'like' : 'likes';
  b.title = liked ? 'You like this — click to unlike' : 'Like this';
};
document.addEventListener('click', async e => {
  const b = e.target.closest('button[data-like]'); if (!b || b.dataset.busy) return;
  const on = !b.classList.contains('on'), before = +b.querySelector('[data-like-count]').textContent.replace(/[^0-9]/g, '') || 0;
  b.dataset.busy = '1'; OS.showLike(b, on, Math.max(0, before + (on ? 1 : -1))); // show it straight away
  if (on) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  try { const j = await OS.api('POST', '/api/likes', { kind: b.dataset.like, id: b.dataset.id, on }); OS.showLike(b, j.liked, j.likes); }
  catch (x) { OS.showLike(b, !on, before); OS.toast(x.message); }
  delete b.dataset.busy;
});

// ── Following a profile: any button[data-follow] (pages and businesses have their own Follow button) ──
document.addEventListener('click', async e => {
  const b = e.target.closest('button[data-follow]'); if (!b || b.dataset.busy) return;
  const on = !b.classList.contains('on'), row = b.closest('.likerow, .fitem') || document;
  const show = (following, n) => {
    b.classList.toggle('on', following); b.classList.toggle('primary', !following); b.setAttribute('aria-pressed', String(following));
    b.textContent = following ? 'Following ✓' : '+ Follow';
    const c = row.querySelector('[data-follow-count]'), w = row.querySelector('[data-follow-word]');
    if (c && n != null) { c.textContent = Number(n).toLocaleString('en-CA'); if (w) w.textContent = n === 1 ? 'follower' : 'followers'; }
  };
  b.dataset.busy = '1'; show(on);
  try { const j = await OS.api('POST', '/api/follows', { id: b.dataset.follow, on }); show(j.following, j.followers); if (on) OS.toast('Following — see everything you follow on your Following page'); }
  catch (x) { show(!on); OS.toast(x.message); }
  delete b.dataset.busy;
});

// ── Reporting (flags go to admin.our-stuff.ca) ──
OS.REASONS = [['spam', 'Spam or scam'], ['harassment', 'Harassment or bullying'], ['hate', 'Hate speech or symbols'], ['sexual', 'Nudity or sexual content'], ['violence', 'Violence or threats'], ['impersonation', 'Pretending to be someone else'], ['copyright', 'Copyright — music or work shared without permission'], ['other', 'Something else']];
OS.modal = function (html) {
  const m = document.createElement('div'); m.className = 'osmodal'; m.innerHTML = '<div class="osbox" role="dialog" aria-modal="true">' + html + '</div>';
  document.body.appendChild(m);
  const close = () => m.remove();
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
  return { el: m, close };
};
// Something that has to be paid for: the plan, or just one. It's paid in a new tab, so nothing written here is lost.
OS.paywall = function (j) {
  const o = j.offer, d = OS.modal('<h2>' + (o.plan ? 'Get the plan' + (o.one ? ', or just this one' : '') : 'Buy one more') + '</h2><p class="sub">' + OS.esc(j.error || j.text) + '</p>' +
    '<div class="payopts">' + (o.plan ? '<a class="btn primary" target="_blank" href="/plan/pay/plan">Get the plan · ' + o.plan + ' a month</a>' : '') + (o.one ? '<a class="btn ' + (o.plan ? 'ghost' : 'primary') + '" target="_blank" href="/plan/pay/' + j.pay + '">Buy one ' + OS.esc(o.name) + ' · ' + o.one + '</a>' : '') + '</div>' +
    '<p class="hint" id="pwsay" role="status">Prices are in Canadian dollars. You pay with Stripe in a new tab. <a href="/plan" target="_blank">What’s in the plan?</a></p><div class="rpacts"><button type="button" class="linkbtn" data-close>Not now</button></div>');
  const say = d.el.querySelector('#pwsay'), kind = j.pay === 'plan' ? '' : j.pay; let t;
  const look = async () => {
    if (!d.el.isConnected) { if (OS.paywallClosed) { const f = OS.paywallClosed; OS.paywallClosed = null; f(); } return; }
    if (d.paying && !document.hidden) try { const s = await (await fetch('/api/plan?check=1', { credentials: 'same-origin' })).json(); if (kind ? s.items && s.items[kind].left > 0 : s.active) { say.className = 'hint good'; say.textContent = '✓ All set. Close this and press the button again.'; d.el.querySelector('.payopts').remove(); d.el.querySelector('[data-close]').textContent = 'Close'; d.paying = false; } } catch (x) {}
    setTimeout(look, d.paying ? 3000 : 400);
  };
  d.el.querySelector('.payopts').addEventListener('click', e => { if (!e.target.closest('a')) return; d.paying = true; say.textContent = 'Pay in the new tab, then come back here. What you’ve written is safe.'; });
  look();
};
// opts: { type: 'profile' | 'message', username, messageId, what }
OS.report = function (opts) {
  const d = OS.modal('<h2>Report ' + OS.esc(opts.what) + '</h2><p class="sub">Reports are private — the person won’t know who sent it. Our team reviews every report against our <a href="/rules" target="_blank">rules</a>.</p>' +
    '<form id="rpf"><div class="rplist">' + OS.REASONS.map(r => '<label class="rpopt"><input type="radio" name="reason" value="' + r[0] + '"> ' + OS.esc(r[1]) + '</label>').join('') + '</div>' +
    '<textarea name="note" rows="3" maxlength="1000" placeholder="Anything else we should know? (optional)"></textarea>' +
    '<p class="hint bad" id="rperr"></p><div class="rpacts"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">Send report</button></div></form>');
  d.el.querySelector('#rpf').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, reason = (f.querySelector('input[name=reason]:checked') || {}).value;
    if (!reason) { d.el.querySelector('#rperr').textContent = 'Pick a reason.'; return; }
    f.querySelector('.primary').disabled = true;
    try { await OS.api('POST', '/api/reports', { type: opts.type, username: opts.username, messageId: opts.messageId, pageId: opts.pageId, commentId: opts.commentId, roomId: opts.roomId, roomMessageId: opts.roomMessageId, stationId: opts.stationId, streamId: opts.streamId, streamNoteId: opts.streamNoteId, reason, note: f.note.value }); d.close(); OS.toast('Thanks — your report was sent to our team.'); }
    catch (err) { d.el.querySelector('#rperr').textContent = err.message; f.querySelector('.primary').disabled = false; }
  });
};
// Warnings from the team: shown until the person says they've read them
if (OS.me && OS.me.hasUsername) OS.api('GET', '/api/warnings').then(function show(list) {
  if (!list.length) return;
  const w = list[0], d = OS.modal('<h2>⚠️ A message from the our-stuff.ca team</h2><p class="warnmsg">' + OS.esc(w.message) + '</p>' +
    '<p class="sub">Please keep our-stuff.ca friendly and safe — see our <a href="/rules" target="_blank">rules</a>. Repeated problems can lead to your account being suspended.</p><div class="rpacts"><a class="linkbtn" href="/appeal?w=' + w.id + '" target="_blank" rel="noopener" style="margin-right:auto">Think this is a mistake? Appeal</a><button class="btn primary" id="wack">I understand</button></div>');
  d.el.addEventListener('click', e => { if (e.target === d.el) e.stopImmediatePropagation(); }, true); // must be acknowledged
  d.el.querySelector('#wack').onclick = async () => { await OS.api('POST', '/api/warnings/' + w.id + '/ack').catch(() => {}); d.close(); show(list.slice(1)); };
}).catch(() => {});
// Appeal decisions: shown once, on the next visit after a moderator decides
if (OS.me && OS.me.hasUsername) OS.api('GET', '/api/appeals/updates').then(function show(list) {
  if (!list.length) return;
  const a = list[0], won = a.status === 'overturned';
  const what = a.kind === 'warning' ? 'warning' : a.kind === 'ban' ? 'suspension' : 'network block';
  const d = OS.modal('<h2>' + (won ? '✅ Your appeal was accepted' : 'Your appeal was reviewed') + '</h2>' +
    '<p>' + (won ? 'Our moderators took another look and withdrew the ' + what + '. Thanks for explaining.' : 'Our moderators took another look, and the ' + what + ' stays in place.') + '</p>' +
    (a.response ? '<p class="warnmsg" style="background:#f6f6f6;border-color:#e0e0e0;font-weight:600">' + OS.esc(a.response) + '</p>' : '') +
    '<div class="rpacts"><a class="linkbtn" href="/rules" style="margin-right:auto">Our rules</a><button class="btn primary" id="apok">OK</button></div>');
  d.el.querySelector('#apok').onclick = async () => { await OS.api('POST', '/api/appeals/' + a.id + '/seen').catch(() => {}); d.close(); show(list.slice(1)); };
}).catch(() => {});
`;

const FOOTER = `<footer class="foot"><b>our-stuff<span>.ca</span></b><span><svg class="leaf" viewBox="-2015 -2000 4030 4030" aria-hidden="true"><path d="m-90 2030 45-863a95 95 0 0 0-111-98l-859 151 116-320a65 65 0 0 0-20-73l-941-762 212-99a65 65 0 0 0 34-79l-186-572 542 115a65 65 0 0 0 73-38l105-247 423 454a65 65 0 0 0 111-57l-204-1052 327 189a65 65 0 0 0 91-27l332-652 332 652a65 65 0 0 0 91 27l327-189-204 1052a65 65 0 0 0 111 57l423-454 105 247a65 65 0 0 0 73 38l542-115-186 572a65 65 0 0 0 34 79l212 99-941 762a65 65 0 0 0-20 73l116 320-859-151a95 95 0 0 0-111 98l45 863z"/></svg> A Canadian Social Media Experience</span><span>Profiles built with <a href="https://magiccatengine.com" target="_blank" rel="noopener">Magic Cat Engine</a></span><a href="/our-story">Our story</a><a href="/posts">Posts</a><a href="/hashtags">Hashtags</a><a href="/chatrooms">Chatrooms</a><a href="/streams">Streams</a><a href="/radio">Radio</a><a href="/apps">Apps</a><a href="/pages">Pages</a><a href="/business">Businesses</a><a href="/articles">Articles</a><a href="/games">Games</a><a href="/plan">Plan &amp; prices</a><a href="/rules">Rules</a></footer>`;

function avatarHTML(u, cls) {
  const initial = esc(((u.name || u.username || '?').trim()[0] || '?').toUpperCase());
  return u.picture ? `<img class="av ${cls || ''}" src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer">` : `<span class="av ${cls || ''}">${initial}</span>`;
}

// Link previews (Facebook, X, iMessage…): the logo with its statement, on every page
const SHARE_IMG = (process.env.OURSTUFF_BASE_URL || 'https://our-stuff.ca') + '/og-image.png?v=1';
const SHARE_DESC = 'our-stuff.ca — A Canadian Social Media Experience. Find people, add friends and chat — profiles built with Magic Cat Engine.';
// room: the chatroom this page shows (joined over the page's one live connection); asset: the page's own /<asset>.js and .css
function layout({ title, viewer, active, body, script, bodyClass, noFooter, posts, room, asset }) {
  const nav = `<nav class="${viewer && viewer.hasUsername ? 'in' : 'out'}"><div class="nav">
    <a class="logo" href="/" aria-label="our-stuff.ca — A Canadian Social Media Experience"><span class="mark"><svg viewBox="-2015 -2000 4030 4030" aria-hidden="true"><path d="m-90 2030 45-863a95 95 0 0 0-111-98l-859 151 116-320a65 65 0 0 0-20-73l-941-762 212-99a65 65 0 0 0 34-79l-186-572 542 115a65 65 0 0 0 73-38l105-247 423 454a65 65 0 0 0 111-57l-204-1052 327 189a65 65 0 0 0 91-27l332-652 332 652a65 65 0 0 0 91 27l327-189-204 1052a65 65 0 0 0 111 57l423-454 105 247a65 65 0 0 0 73 38l542-115-186 572a65 65 0 0 0 34 79l212 99-941 762a65 65 0 0 0-20 73l116 320-859-151a95 95 0 0 0-111 98l45 863z"/></svg></span><span class="word"><span class="wm">our-stuff<span class="ca">.ca</span></span><span class="tag">A Canadian Social Media Experience</span></span></a>
    <form class="nsearch" action="/search" role="search">${ICON_SEARCH}<input name="q" type="search" placeholder="Search people" aria-label="Search people" autocomplete="off"></form>
    <div class="nlinks">${viewer && viewer.hasUsername ? `
      <a class="nl${active === 'start' ? ' on' : ''}" href="/get-started" title="Get started — build your profile with AI, friends and Discover"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l2.2 5.3L20 9l-4.4 3.8L17 19l-5-3-5 3 1.4-6.2L4 9l5.8-.7z"/></svg><span class="lbl">Get started</span></a>
      <a class="nl${active === 'following' ? ' on' : ''}" href="/following" title="Everything you follow — profiles, pages and businesses"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-6-4-6 4z"/></svg><span class="lbl">Following</span></a>
      <a class="nl${active === 'friends' ? ' on' : ''}" href="/friends" title="Friends"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 14.6c2.6.2 4.3 1.9 5 4.9"/></svg><span class="lbl">Friends</span><span class="badge" id="b-fr" hidden></span></a>
      <a class="nl${active === 'messages' ? ' on' : ''}" href="/messages" title="Messages"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/></svg><span class="lbl">Messages</span><span class="badge" id="b-msg" hidden></span></a>
      <a class="nl nlrooms${active === 'rooms' ? ' on' : ''}" href="/chatrooms" title="Chatrooms — find a room, or start one"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h13v9H8l-5 4z"/><path d="M19 9h2v11l-4-3h-6v-1"/></svg><span class="lbl">Chatrooms</span></a>
      <a class="nl nlrooms${active === 'streams' ? ' on' : ''}" href="/streams" title="Streams — watch live video, or go live"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h12v12H3z"/><path d="M15 10.5l6-3.5v10l-6-3.5z"/></svg><span class="lbl">Streams</span></a>
      <a class="nl nlrooms${active === 'radio' ? ' on' : ''}" href="/radio" title="Radio — listen to members’ stations"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h16v10H4z"/><path d="M7 10l10-6"/><circle cx="15.5" cy="15" r="2.2"/><path d="M7.5 13.5h3M7.5 16.5h3"/></svg><span class="lbl">Radio</span></a>
      <a class="nl${active === 'inbox' ? ' on' : ''}" href="/inbox" title="Inbox — messages from your profile's contact form"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 6h18v12H3z"/><path d="M3 7l9 6 9-6"/></svg><span class="lbl">Inbox</span><span class="badge" id="b-in" hidden></span></a>
      <div class="me" id="create"><button type="button" class="nl mebtn crbtn" aria-haspopup="menu" aria-expanded="false" aria-controls="createmenu">Create<svg class="caret" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
        <div class="medrop crdrop" id="createmenu" role="menu" aria-label="Create" hidden>
          <a role="menuitem" href="/posts/new"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v12H10l-5 4v-4H4z"/><path d="M8 8.5h8M8 12h5"/></svg>Post</a>
          <a role="menuitem" href="/articles/new"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M13 20h7"/></svg>Article</a>
          <a role="menuitem" href="/business/new"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v10h16V10"/><path d="M3 10l2-6h14l2 6z"/><path d="M10 20v-5h4v5"/></svg>Business</a>
          <a role="menuitem" href="/pages/new"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>Page</a>
          <a role="menuitem" href="/games/new"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="11" rx="5.5"/><path d="M7 10.5v4M5 12.5h4M15.5 11.5h.01M18 13.5h.01"/></svg>Game</a>
          <a role="menuitem" href="/apps/new"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M16.5 13.5v6M13.5 16.5h6"/></svg>Flash2 app</a>
          <a role="menuitem" href="/chatrooms/new"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h13v9H8l-5 4z"/><path d="M19 9h2v11l-4-3h-6v-1"/></svg>Chatroom</a>
          <a role="menuitem" href="/streams/new"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h12v12H3z"/><path d="M15 10.5l6-3.5v10l-6-3.5z"/></svg>Live stream</a>
          <a role="menuitem" href="/radio/new"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h16v10H4z"/><path d="M7 10l10-6"/><circle cx="15.5" cy="15" r="2.2"/><path d="M7.5 13.5h3M7.5 16.5h3"/></svg>Radio station</a>
        </div></div>
      <div class="me" id="me"><button type="button" class="nl mebtn${active === 'analytics' || active === 'movies' ? ' on' : ''}" aria-haspopup="menu" aria-expanded="false" aria-controls="memenu" title="Your account">${avatarHTML(viewer, 'sm')}<svg class="caret" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
        <div class="medrop" id="memenu" role="menu" hidden>
          <div class="mehead">${avatarHTML(viewer, 'sm')}<div style="min-width:0"><b>${esc(viewer.name)}</b><div class="puser">@${esc(viewer.username)}</div></div></div>
          <a role="menuitem" href="/${esc(viewer.username)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.2 4.2-6.5 8-6.5s7 2.3 8 6.5"/></svg>Your profile</a>
          <a role="menuitem" href="/chatrooms"${active === 'rooms' ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h13v9H8l-5 4z"/><path d="M19 9h2v11l-4-3h-6v-1"/></svg>Chatrooms</a>
          <a role="menuitem" href="/streams"${active === 'streams' ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h12v12H3z"/><path d="M15 10.5l6-3.5v10l-6-3.5z"/></svg>Streams</a>
          <a role="menuitem" href="/radio"${active === 'radio' ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h16v10H4z"/><path d="M7 10l10-6"/><circle cx="15.5" cy="15" r="2.2"/><path d="M7.5 13.5h3M7.5 16.5h3"/></svg>Radio</a>
          <a role="menuitem" href="/apps/mine"${active === 'movies' ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M16.5 13.5v6M13.5 16.5h6"/></svg>Your apps</a>
          <a role="menuitem" href="/analytics"${active === 'analytics' ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>Analytics</a>
          <a role="menuitem" href="/plan"${active === 'plan' ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18v12H3z"/><path d="M3 10h18M7 15h4"/></svg>Your plan</a>
          <hr><a role="menuitem" href="#" data-signout><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 4h4v16h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h10"/></svg>Sign out</a>
        </div></div>`
      : viewer ? `<a class="nl" href="/get-started">Get started</a><a class="nl" href="#" data-signout>Sign out</a>` : `<a class="nl nlrooms${active === 'rooms' ? ' on' : ''}" href="/chatrooms">Chatrooms</a><a class="nl nlrooms${active === 'streams' ? ' on' : ''}" href="/streams">Streams</a><a class="nl nlrooms${active === 'radio' ? ' on' : ''}" href="/radio">Radio</a><a class="nl getstarted${active === 'start' ? ' on' : ''}" href="/get-started">Get started</a>` + googleButton(active === 'start' ? '/login?return=%2Fget-started' : '/login', 'Sign in')}
    </div></div></nav>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${SHARE_DESC}">
<meta property="og:type" content="website"><meta property="og:site_name" content="our-stuff.ca"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${SHARE_DESC}">
<meta property="og:image" content="${SHARE_IMG}"><meta property="og:image:secure_url" content="${SHARE_IMG}"><meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="our-stuff.ca — A Canadian Social Media Experience">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${SHARE_DESC}"><meta name="twitter:image" content="${SHARE_IMG}"><meta name="twitter:image:alt" content="our-stuff.ca — A Canadian Social Media Experience">
<link rel="icon" href="/logo.svg" type="image/svg+xml"><link rel="alternate icon" href="/logo-96.png"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito:wght@400;600;700;800&family=Roboto:wght@500&display=swap"><style>${CSS}</style>${viewer && viewer.hasUsername ? `<link rel="stylesheet" href="/chatdock.css?v=${ASSET_V}">` : ''}${asset ? `<link rel="stylesheet" href="/${asset}.css?v=${ASSET_V}">` : ''}</head>
<body${bodyClass ? ` class="${bodyClass}"` : ''}><div class="alphabar" role="note">SITE IS IN ALPHA PRODUCTION</div>${nav}${body}${noFooter ? '' : FOOTER}<div class="toast" id="toast" role="status" aria-live="polite"></div>
${posts ? `<script src="/posts.js?v=${ASSET_V}"></script>` : ''}<script>window.VIEWER = ${json(viewer)};${room ? `window.ROOM_ID = ${json(room)};` : ''}${CLIENT}</script><script src="/radio-player.js?v=${ASSET_V}"></script>${asset ? `<script src="/${asset}.js?v=${ASSET_V}"></script>` : ''}${script ? `<script>${script}</script>` : ''}${viewer && viewer.hasUsername ? `<script src="/chatdock.js?v=${ASSET_V}"></script>` : ''}</body></html>`;
}

// Person cards (search, discover). Rendered client-side from /api/search results.
const PEOPLE_JS = `
function personCard(u) {
  return '<a class="card person" href="/' + OS.esc(u.username) + '"><div class="prow">' + OS.av(u) +
    '<div style="min-width:0"><div class="pname">' + OS.esc(u.name) + '</div><div class="puser">@' + OS.esc(u.username) + '</div></div></div>' +
    '<div class="prow" style="justify-content:space-between"><span class="pill' + (u.relation === 'friends' ? ' friend' : u.hasProfile ? ' built' : '') + '">' +
    (u.relation === 'friends' ? 'Friend' : u.relation === 'self' ? 'You' : u.hasProfile ? 'Profile' : 'Member') + '</span>' + OS.relButtons(u) + '</div></a>';
}
function renderPeople(el, list, emptyMsg) {
  el.innerHTML = list.length ? list.map(personCard).join('') : '<div class="card empty" style="grid-column:1/-1">' + emptyMsg + '</div>';
}
`;

// "Build your profile with AI": a fill-in-the-blanks prompt that hands off to Magic Cat
// Engine's AI builder (magiccatengine.com/ai-profile → sign in → editor builds + saves it).
const AI_PROMPT = `Build me an animated Flash2 profile for our-stuff.ca.

My name: [your name]
What I do: [e.g. wedding photographer in Halifax]
About me: [2–3 sentences about you, in your own words]
Show off: [projects, hobbies, favourite things, links]
Style: [e.g. dark and minimal · bright and playful · cozy cabin — or add a picture you love next]`;

function aiBuildSection(signedIn) {
  return `<section class="section card aibuild" id="ai-build">
      <div class="aihead"><span class="aispark" aria-hidden="true">✨</span><h2>Build your profile with AI</h2></div>
      <p class="sub aisub">Fill in the <b>[brackets]</b>, add <b>your photos</b>, <b>music</b> and <b>videos</b> — and a <b>picture whose style you love</b>, like a phone photo of a painting — and Magic Cat Engine's AI builds your whole profile as an animated <b>Flash2 movie</b>: an intro, your about, your stuff, your media, a mini-game and a contact form, with a phone version too.</p>
      <label for="ai-prompt" class="sr">Describe your profile</label>
      <textarea id="ai-prompt" rows="8" maxlength="1500" spellcheck="true">${esc(AI_PROMPT)}</textarea>
      ${siteField('', '', 'profile')}
      ${signedIn ? `<div class="aiatt four" id="aiAtt">
        <div class="aislot" data-k="style"><b>🎨 Style picture</b><span>A painting, a poster, fabric, a room… the AI takes its colours and mood.</span><div class="aiitems"></div>
          <label class="btn small">Add a picture<input type="file" accept="image/*" hidden></label></div>
        <div class="aislot" data-k="images"><b>🖼 Photos</b><span>Up to 8 — shown in a gallery, with captions.</span><div class="aiitems"></div>
          <label class="btn small">Add photos<input type="file" accept="image/*" multiple hidden></label></div>
        <div class="aislot" data-k="audio"><b>🎵 Music</b><span>Up to 3 tracks (MP3, M4A, WAV, OGG), with play buttons.</span><div class="aiitems"></div>
          <label class="btn small">Add music<input type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg" multiple hidden></label></div>
        <div class="aislot" data-k="video"><b>🎬 Videos</b><span>Up to 2 (MP4, MOV or WebM, 100 MB each) — tap to play.</span><div class="aiitems"></div>
          <label class="btn small">Add videos<input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" multiple hidden></label></div>
      </div><p class="hint" id="aiUp"></p>`
      : `<div class="aisignin">📸 🎵 🎬 <a href="/login?return=%2Fget-started%23ai-build">Sign in</a> to add your photos, music and videos to your profile.</div>`}
      <div class="aiacts"><button class="btn primary" id="ai-go">✨ Build my profile with AI</button>
        <span class="hint" id="ai-hint">${signedIn ? 'Magic Cat Engine builds it for you, start to finish' : 'Your first one is free · you’ll sign in with Google first'}</span></div>
    </section>`;
}
function aiBuildScript(mce) {
  return `
  (function () {
    const ta = document.getElementById('ai-prompt'), go = document.getElementById('ai-go'), hint = document.getElementById('ai-hint'), START = ta.value;
    if (OS.me && OS.me.hasUsername) OS.api('GET', '/api/pages/ai-quota').then(q => { if (!hint.classList.contains('bad')) hint.textContent = q.text; }, () => {});
    // click a [placeholder] to select it, ready to type over
    ta.addEventListener('click', () => {
      const v = ta.value, p = ta.selectionStart, a = v.lastIndexOf('[', p), b = v.indexOf(']', a);
      if (a !== -1 && b !== -1 && a < p && p <= b + 1 && v.lastIndexOf(']', p - 1) < a) ta.setSelectionRange(a, b + 1);
    });
    ${SITE_JS}
    go.addEventListener('click', async () => {
      let v = ta.value.trim();
      if (!siteOk()) { hint.textContent = 'That website address doesn’t look right — try something like example.com'; hint.className = 'hint bad'; siteIn.focus(); return; }
      if (siteVal() && v === START.trim()) v = 'Build my profile from my website.'; // the website says it all
      if (v === START.trim() || (/\\[your name\\]/.test(v) && !siteVal())) {
        hint.textContent = 'Fill in at least your name and a little about you first — or give the AI your website to read.'; hint.className = 'hint bad';
        const a = v.indexOf('['); ta.focus(); if (a !== -1) ta.setSelectionRange(a, v.indexOf(']', a) + 1);
        return;
      }
      if (uploading) { hint.textContent = 'Just a moment — your files are still uploading.'; hint.className = 'hint bad'; return; }
      if (OS.me && OS.me.hasUsername) { const q = await OS.api('GET', '/api/pages/ai-quota').catch(() => null); if (q && q.offer) { hint.textContent = q.text; hint.className = 'hint bad'; OS.paywall(q); return; } }
      go.disabled = true; go.textContent = 'Opening Magic Cat Engine…';
      // signed in here: send a pass saying who you are, so it's built in your account — not whoever
      // this browser happens to be signed in as on magiccatengine.com
      let as = '';
      if (OS.me && OS.me.hasUsername) { try { as = (await OS.api('POST', '/api/ai-handoff')).token; } catch (x) {} }
      // the uploads go along (they're already in this member's media folder, which Magic Cat Engine shares),
      // and auto=1 has Magic Cat Engine build it straight away
      const short = a => ({ url: a.url, name: String(a.name || '').slice(0, 60) });
      const files = att && (att.style || att.images.length || att.audio.length || att.video.length);
      const media = files || siteVal() ? Object.assign({ website: siteVal() }, files ? { style: att.style ? short(att.style) : null, images: att.images.map(short), audio: att.audio.map(short),
        video: att.video.map(a => Object.assign(short(a), { w: a.w, h: a.h })) } : {}) : null;
      try { sessionStorage.removeItem('os-ai-att'); } catch (x) {}
      location.href = ${json(mce)} + '/ai-profile?prompt=' + encodeURIComponent(v) + (media ? '&media=' + encodeURIComponent(JSON.stringify(media)) : '') + '&auto=1' + (as ? '&as=' + encodeURIComponent(as) : '');
    });

    // ── attachments (signed-in members): a style picture, photos, music and videos ──
    const box = document.getElementById('aiAtt'), upMsg = document.getElementById('aiUp');
    const ATT_MAX = { style: 1, images: 8, audio: 3, video: 2 };
    let att = null, uploading = 0;
    if (!box) return;
    att = { style: null, images: [], audio: [], video: [] };
    try { const s = JSON.parse(sessionStorage.getItem('os-ai-att') || 'null'); if (s && Array.isArray(s.images)) att = Object.assign(att, s); } catch (x) {} // survives a reload
    const keep = () => { try { sessionStorage.setItem('os-ai-att', JSON.stringify(att)); } catch (x) {} };
    function renderAtt() {
      box.querySelectorAll('.aislot').forEach(s => {
        const k = s.dataset.k, list = k === 'style' ? (att.style ? [att.style] : []) : att[k];
        const rm = i => '<button type="button" class="airm" data-rm="' + k + ':' + i + '" title="Remove">×</button>';
        s.querySelector('.aiitems').innerHTML = list.map((a, i) => k === 'audio' ? '<div class="aitrack">🎵 ' + OS.esc(a.name) + rm(i) + '</div>'
          : k === 'video' ? '<div class="aivid"><video src="' + OS.esc(a.url) + '#t=0.5" muted playsinline preload="metadata"></video><em>🎬 ' + OS.esc(a.name) + '</em>' + rm(i) + '</div>'
          : '<div class="aithumb"><img src="' + OS.esc(a.url) + '" alt="' + OS.esc(a.name) + '" title="' + OS.esc(a.name) + '">' + rm(i) + '</div>').join('');
        s.querySelector('label').style.display = list.length >= ATT_MAX[k] ? 'none' : '';
      });
      keep();
    }
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-rm]'); if (!b) return;
      const p = b.dataset.rm.split(':'); if (p[0] === 'style') att.style = null; else att[p[0]].splice(+p[1], 1);
      renderAtt();
    });
    // photos are shrunk in the browser first (max 1600px, 1280px for the style picture)
    function shrink(file, max) {
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file), img = new Image();
        img.onload = () => {
          URL.revokeObjectURL(url);
          const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
          c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
          const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
          c.toBlob(b => b ? resolve(b) : reject(new Error('Could not read that image')), 'image/jpeg', 0.88);
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('“' + file.name + '” isn’t an image this browser can open')); };
        img.src = url;
      });
    }
    // a video's picture size (the movie lays it out by it)
    function videoSize(file) {
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file), v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
        v.onloadedmetadata = () => { URL.revokeObjectURL(url); v.videoWidth ? resolve({ w: v.videoWidth, h: v.videoHeight, d: v.duration }) : reject(new Error('“' + file.name + '” has no picture — is it an audio file?')); };
        v.onerror = () => { URL.revokeObjectURL(url); reject(new Error('“' + file.name + '” isn’t a video this browser can play — try an MP4')); };
        v.src = url;
      });
    }
    function send(kind, file, body, type, onProgress) {
      return new Promise((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open('POST', '/api/pages/ai-file?kind=' + kind + '&name=' + encodeURIComponent(file.name));
        x.setRequestHeader('X-OurStuff', '1'); x.setRequestHeader('Content-Type', type);
        x.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
        x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch (e) {} x.status < 300 ? resolve(j) : reject(new Error(j.error || 'Upload failed')); };
        x.onerror = () => reject(new Error('Upload failed — check your connection'));
        x.send(body);
      });
    }
    async function upload(k, file, onProgress) {
      if (k === 'audio') {
        if (file.size > 20 * 1024 * 1024) throw new Error('“' + file.name + '” is over 20 MB');
        return send('audio', file, file, file.type || 'application/octet-stream', onProgress);
      }
      if (k === 'video') {
        if (file.size > 100 * 1024 * 1024) throw new Error('“' + file.name + '” is over 100 MB');
        const sz = await videoSize(file);
        const j = await send('video', file, file, file.type || 'video/mp4', onProgress);
        return Object.assign(j, { w: sz.w, h: sz.h });
      }
      return send('image', file, await shrink(file, k === 'style' ? 1280 : 1600), 'image/jpeg', onProgress);
    }
    box.querySelectorAll('.aislot input[type=file]').forEach(inp => inp.addEventListener('change', async () => {
      const slot = inp.closest('.aislot'), k = slot.dataset.k, room = ATT_MAX[k] - (k === 'style' ? (att.style ? 1 : 0) : att[k].length);
      const files = [...inp.files].slice(0, room); inp.value = ''; if (!files.length) return;
      uploading++; upMsg.className = 'hint';
      const bar = document.createElement('div'); bar.className = 'aiprogfile'; bar.innerHTML = '<i></i>'; slot.querySelector('.aiitems').after(bar);
      const problems = [];
      for (let n = 0; n < files.length; n++) {
        upMsg.textContent = 'Uploading ' + (files.length > 1 ? (n + 1) + ' of ' + files.length + ' — ' : '') + files[n].name + '…';
        try { const j = await upload(k, files[n], p => { bar.firstChild.style.width = Math.round((n + p) / files.length * 100) + '%'; }); if (k === 'style') att.style = j; else att[k].push(j); renderAtt(); }
        catch (x) { problems.push(x.message); }
      }
      bar.remove(); uploading--; upMsg.textContent = problems.join(' · '); upMsg.className = 'hint' + (problems.length ? ' bad' : '');
    }));
    renderAtt();
  })();`;
}

// our-stuff.ca/get-started — what used to be the front page: the welcome, the AI profile builder,
// friend requests and friends, and Discover
function getStarted({ viewer, mce, signinFailed }) {
  const signedIn = viewer && viewer.hasUsername;
  const body = `<main class="page">
    ${signedIn ? `<h1>Hi, ${esc(viewer.name.split(' ')[0])}</h1><p class="sub" style="margin-top:6px">Find people, chat with friends, and see what they've built.</p>
      <form class="bigsearch" action="/search" style="margin-top:20px">${ICON_SEARCH}<input name="q" type="search" placeholder="Search people by name or username" aria-label="Search people" autocomplete="off"></form>
      <section class="section" id="req-sec" hidden><div class="secthead"><h2>Friend requests</h2></div><div class="card list" id="requests"></div></section>
      <section class="section"><div class="secthead"><h2>Friends</h2><a class="sub" href="/friends">Manage</a></div><div class="grid" id="friends"></div></section>`
    : `<section class="hero"><div>
        <div class="eyebrow"><svg viewBox="-2015 -2000 4030 4030" aria-hidden="true"><path d="m-90 2030 45-863a95 95 0 0 0-111-98l-859 151 116-320a65 65 0 0 0-20-73l-941-762 212-99a65 65 0 0 0 34-79l-186-572 542 115a65 65 0 0 0 73-38l105-247 423 454a65 65 0 0 0 111-57l-204-1052 327 189a65 65 0 0 0 91-27l332-652 332 652a65 65 0 0 0 91 27l327-189-204 1052a65 65 0 0 0 111 57l423-454 105 247a65 65 0 0 0 73 38l542-115-186 572a65 65 0 0 0 34 79l212 99-941 762a65 65 0 0 0-20 73l116 320-859-151a95 95 0 0 0-111 98l45 863z"/></svg> A Canadian Social Media Experience</div>
        <h1>Your corner of the internet, built by you.</h1>
        <p>Make your profile with Magic Cat Engine, then find friends, add them and chat — all on our-stuff.ca. <a href="/our-story">Read our story →</a></p>
        <form class="bigsearch" action="/search">${ICON_SEARCH}<input name="q" type="search" placeholder="Search people by name or username" aria-label="Search people" autocomplete="off"></form>
        <div style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap;align-items:center">${googleButton('/login?return=%2Fget-started', 'Sign in with Google')}<a class="btn" href="${esc(mce)}" target="_blank" rel="noopener">Build a profile on Magic Cat Engine ↗</a></div>
        ${signinFailed ? '<p class="hint bad">Sign-in didn\'t complete. Please try again.</p>' : ''}
      </div><div class="shot" aria-hidden="true">
        <div class="card"><span class="av">A</span><div><b>Ada</b><div class="puser">@ada · built a profile</div></div><span class="pill friend" style="margin-left:auto">Friend</span></div>
        <div class="card"><span class="av" style="background:#ffe3d6;color:#b54708">M</span><div><b>Marcus</b><div class="puser">"See you at 8?"</div></div><span class="badge" style="margin-left:auto">2</span></div>
        <div class="card"><span class="av" style="background:#e6f6ec;color:#15803d">J</span><div><b>Jun</b><div class="puser">@jun</div></div><span class="btn sm primary" style="margin-left:auto">Add friend</span></div>
      </div></section>`}
    ${aiBuildSection(signedIn)}
    <section class="section"><div class="secthead"><h2>Discover</h2><span class="sub">Profiles built with Magic Cat Engine</span></div><div class="grid" id="discover"></div></section>
  </main>`;
  const script = `${PEOPLE_JS}
  ${aiBuildScript(mce)}
  const disc = document.getElementById('discover');
  OS.wireFriendButtons(disc, () => loadDiscover());
  async function loadDiscover() { const j = await OS.api('GET', '/api/search'); renderPeople(disc, j.results.filter(u => u.relation !== 'self'), 'No profiles yet — be the first: <a href="${esc(mce)}" target="_blank" rel="noopener">build yours on Magic Cat Engine</a>.'); }
  loadDiscover();
  ${signedIn ? `
  const fr = document.getElementById('friends'), rq = document.getElementById('requests');
  OS.wireFriendButtons(rq, () => loadFriends()); OS.wireFriendButtons(fr, () => loadFriends());
  async function loadFriends() {
    const j = await OS.api('GET', '/api/friends');
    renderPeople(fr, j.friends.map(u => Object.assign(u, { relation: 'friends' })), 'No friends yet. <a href="/search">Find people</a> and add them.');
    document.getElementById('req-sec').hidden = !j.incoming.length;
    rq.innerHTML = j.incoming.map(u => '<div class="li">' + OS.av(u) + '<div class="meta"><a class="pname" href="/' + OS.esc(u.username) + '" style="text-decoration:none">' + OS.esc(u.name) + '</a><div class="puser">@' + OS.esc(u.username) + ' wants to be friends</div></div><div class="acts"><button class="btn sm primary" data-act="accept" data-u="' + OS.esc(u.username) + '">Accept</button><button class="btn sm" data-act="remove" data-u="' + OS.esc(u.username) + '">Decline</button></div></div>').join('');
  }
  loadFriends(); OS.on('friends', loadFriends);` : ''}`;
  return layout({ title: 'Get started — our-stuff.ca', viewer, active: 'start', body, script });
}

// The front page: an endless feed of the newest pages and businesses — who made each one and when,
// with a live preview (only while it's on screen) and its likes. Loads 12 at a time from /api/feed.
function home({ viewer, mce, signinFailed, tab, tag }) {
  const signedIn = viewer && viewer.hasUsername;
  const body = `<main class="page feedpage">
    ${tag ? `<p><a class="sub" href="/hashtags">← Hashtags</a></p>
    <div class="feedhead taghead"><div><h1>#${esc(tag)}</h1><p class="sub">Everything on our-stuff.ca with this hashtag.</p></div>
      <div class="feedacts"><a class="btn sm" href="/posts/new?tag=${encodeURIComponent(tag)}">+ Post with #${esc(tag.length > 20 ? tag.slice(0, 19) + '…' : tag)}</a></div></div>
    <div class="chips" id="tsort" role="group" aria-label="Sort"><button class="chip on" data-o="new">Latest</button><button class="chip" data-o="top">Popular</button></div>` : `<div class="feedhead">
      <div><h1>${signedIn ? 'Hi, ' + esc(viewer.name.split(' ')[0]) + ' — here’s what’s new' : 'Fresh on our-stuff.ca'}</h1>
        <p class="sub">Posts, pages, articles and games, made by people all around.</p></div>
      <div class="feedacts">${signedIn ? '<a class="btn sm primary" href="/posts/new" id="newpost">+ Post</a><a class="btn sm" href="/pages/new">+ Page</a><a class="btn sm" href="/business/new">+ Business</a><a class="btn sm" href="/articles/new">+ Article</a><a class="btn sm" href="/games/new">+ Game</a><a class="btn sm" href="/apps/new">+ Flash2 app</a>' : '<a class="btn primary" href="/get-started">Get started</a>'}</div>
    </div>`}
    ${signinFailed ? '<p class="hint bad">Sign-in didn\'t complete. Please try again.</p>' : ''}
    ${signedIn && !tag ? '<div id="composer"></div>' : ''}
    ${tag ? '' : '<section class="card tagpanel" id="tagpanel" aria-label="Hashtags"></section>'}
    ${tab || tag ? '' : '<figure class="alphavid"><video src="/our-stuff-alpha-video.mp4#t=0.1" controls playsinline preload="metadata" aria-label="our-stuff.ca alpha video"></video></figure>'}
    <div class="chips feedtabs" id="ftabs" role="tablist"><button class="chip${tab ? '' : ' on'}" data-k="">All</button><button class="chip${tab === 'post' ? ' on' : ''}" data-k="post">Posts</button><button class="chip" data-k="page">Pages</button><button class="chip" data-k="business">Businesses</button><button class="chip" data-k="article">Articles</button><button class="chip" data-k="game">Games</button></div>
    <div class="feed" id="feed"></div>
    <div class="feedmore" id="fmore"><span class="spin" aria-hidden="true"></span> Loading…</div>
  </main>`;
  const script = `
  const HEART = ${json(HEART)}, ME = OS.me ? OS.me.id : null;
  const feed = document.getElementById('feed'), more = document.getElementById('fmore');
  const TAG = ${json(tag || '')}; let sort = 'new';
  let kind = ${json(tab || '')}, next = null, loading = false, done = false, seq = 0;
  // this visit's mix (see lib/feedMix.js): fresh each time you come, steady while you scroll
  const newSeed = () => Math.random().toString(36).slice(2, 10).padEnd(6, '0');
  let SEED = newSeed();
  const WHY = { liked: '♥ Loved this week', popular: '🔥 Popular this week', admin: '⭐ From the our-stuff.ca team' };
  function ago(iso) {
    const s = (Date.now() - new Date(iso)) / 1000;
    if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    const d = Math.floor(s / 86400); if (d < 7) return d === 1 ? 'yesterday' : d + ' days ago';
    return new Date(iso).toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  }
  function likeHTML(p) {
    const n = p.likes || 0, label = '<b data-like-count>' + n.toLocaleString('en-CA') + '</b> <span data-like-word>' + (n === 1 ? 'like' : 'likes') + '</span>';
    if (p.mine) return '<span class="likebtn own" title="Members who like your page">' + HEART + label + '</span>';
    if (!ME) return '<a class="likebtn" href="/login?return=' + encodeURIComponent(p.url) + '" title="Sign in to like this page">' + HEART + label + '</a>';
    return '<button type="button" class="likebtn' + (p.liked ? ' on' : '') + '" data-like="page" data-id="' + p.id + '" aria-pressed="' + !!p.liked + '" title="' + (p.liked ? 'You like this — click to unlike' : 'Like this') + '">' + HEART + label + '</button>';
  }
  function post(p) {
    const said = (p.description || '').toLowerCase(), chips = p.kind === 'post' ? '' : MCPosts.tagChips((p.tags || []).filter(t => !said.includes('#' + t)).slice(0, 6));
    if (p.kind === 'post') return MCPosts.card(p, { why: WHY[p.why] ? '<div class="freason ' + p.why + '">' + WHY[p.why] + '</div>' : '' });
    const o = p.owner || { username: '?', name: '?' }, biz = p.kind === 'business';
    const logo = p.logo ? '<img class="plogo" src="' + OS.esc(p.logo) + '" alt="">' : '<span class="plogo">' + OS.esc((p.name.trim()[0] || '?').toUpperCase()) + '</span>';
    const when = new Date(p.createdAt), why = WHY[p.why];
    return '<article class="card fpost">' + (why ? '<div class="freason ' + p.why + '">' + why + '</div>' : '') +
      '<header class="fby"><a href="/' + OS.esc(o.username) + '">' + OS.av({ id: '', name: o.name, username: o.username, picture: o.picture }) + '</a>' +
        '<div class="meta"><a class="pname" href="/' + OS.esc(o.username) + '">' + OS.esc(o.name) + '</a> <span class="puser">@' + OS.esc(o.username) + '</span>' +
        '<div class="fwhen">' + (p.kind === 'article' ? 'wrote an article' : p.kind === 'game' ? 'made a game' : 'created a ' + (biz ? 'business' : 'page')) + ' · <time datetime="' + when.toISOString() + '" title="' + when.toLocaleString('en-CA', { dateStyle: 'long', timeStyle: 'short' }) + '">' + ago(p.createdAt) + '</time></div></div></header>' +
      '<a class="ftitle" href="' + OS.esc(p.url) + '">' + logo + '<div style="min-width:0"><div class="fname">' + OS.esc(p.name) + '</div><div class="puser">' + (biz ? 'Business' + (p.category ? ' · ' + OS.esc(p.category) : '') : p.kind === 'article' ? 'Article · ' + (p.minutes || 1) + ' min read' : p.kind === 'game' ? '🎮 Game' + (p.category ? ' · ' + OS.esc(p.category) : '') : 'Page') + ' · our-stuff.ca' + OS.esc(p.url) + '</div></div></a>' +
      (p.description ? '<p class="fdesc">' + MCPosts.textHTML(p.description) + '</p>' : '') + chips +
      (p.app ? MCPosts.appBox(p) : p.src ? '<div class="fprev" data-src="' + OS.esc(p.src) + '"><a class="fposter" href="' + OS.esc(p.url) + '">' + logo + '<span>' + (p.kind === 'game' ? '🎮 Play' : p.source === 'flash' ? '⚡ Flash2' : 'Magic Cat Engine page') + '</span></a></div>'
        : '<a class="fprev empty" href="' + OS.esc(p.url) + '">' + logo + '<span>' + (biz ? 'Visit the business →' : 'Coming soon') + '</span></a>') +
      '<footer class="ffoot">' + likeHTML(p) + '<span class="sub">' + p.followers + ' follower' + (p.followers === 1 ? '' : 's') + '</span><a class="btn sm" href="' + OS.esc(p.url) + '">Open →</a></footer>' +
    '</article>';
  }
  // live previews: a movie plays only while its post is on screen (and is unloaded when it scrolls away)
  const playing = new IntersectionObserver(entries => entries.forEach(e => {
    const box = e.target, fr = box.querySelector('iframe');
    if (e.isIntersecting && !fr) { const f = document.createElement('iframe'); f.src = box.dataset.src; f.title = 'Preview'; f.setAttribute('allow', 'autoplay; fullscreen'); f.tabIndex = -1; box.appendChild(f); box.classList.add('live'); }
    else if (!e.isIntersecting && fr) { fr.remove(); box.classList.remove('live'); }
  }), { rootMargin: '150px 0px', threshold: 0.25 });
  async function load() {
    if (loading || done) return; loading = true; const my = seq;
    try {
      const j = await OS.api('GET', '/api/feed?kind=' + kind + '&seed=' + (next ? next.seed : SEED) + '&page=' + (next ? next.page : 0) + (TAG ? '&tag=' + encodeURIComponent(TAG) + '&sort=' + sort : ''));
      if (my !== seq) return;
      const wrap = document.createElement('div'); wrap.innerHTML = j.items.map(post).join('');
      wrap.querySelectorAll('.fprev[data-src]').forEach(b => playing.observe(b));
      const fresh = [...wrap.children].filter(c => !(c.dataset.post && feed.querySelector('[data-post="' + c.dataset.post + '"]'))); // (not the one they just posted, again)
      fresh.forEach(c => feed.appendChild(c)); MCPosts.ready(feed);
      next = j.next; done = !j.next;
      if (done && TAG) more.innerHTML = feed.children.length ? 'That’s everything with #' + OS.esc(TAG) + ' 🍁' : 'Nothing here with #' + OS.esc(TAG) + ' yet — <a href="/posts/new?tag=' + encodeURIComponent(TAG) + '">be the first to post</a>!';
      else if (done) more.innerHTML = feed.children.length ? 'You’re all caught up — that’s everything on our-stuff.ca right now 🍁' + (ME ? ' · <a href="/posts/new">Post something</a>' : ' · <a href="/get-started">Get started</a>')
        : 'Nothing here yet — ' + (ME ? '<a href="/posts/new">write the first post</a>' : '<a href="/get-started">get started</a>') + '!';
    } catch (x) { more.innerHTML = 'Couldn’t load more. <button class="linkbtn" id="fretry">Try again</button>'; document.getElementById('fretry').onclick = () => { more.innerHTML = '<span class="spin"></span> Loading…'; load(); }; }
    finally { if (my === seq) loading = false; }
    if (!done && more.getBoundingClientRect().top < innerHeight + 600) load(); // short pages: keep filling the screen
  }
  new IntersectionObserver(e => { if (e[0].isIntersecting) load(); }, { rootMargin: '600px 0px' }).observe(more);
  document.getElementById('ftabs').addEventListener('click', e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    document.querySelectorAll('#ftabs .chip').forEach(c => c.classList.toggle('on', c === b));
    kind = b.dataset.k; next = null; done = false; loading = false; seq++; SEED = newSeed(); // a fresh mix for each tab
    feed.querySelectorAll('.fprev[data-src]').forEach(x => playing.unobserve(x)); feed.innerHTML = '';
    more.innerHTML = '<span class="spin" aria-hidden="true"></span> Loading…'; load();
  });
  load();
  const tsort = document.getElementById('tsort');
  if (tsort) tsort.addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (!b) return; sort = b.dataset.o; tsort.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === b)); document.querySelector('#ftabs .chip.on').click(); });
  const tpEl = document.getElementById('tagpanel'), tp = tpEl && MCPosts.tagPanel(tpEl, { limit: 8 });
  // write a post right here; it shows at the top of the feed as soon as it's posted
  const comp = document.getElementById('composer');
  if (comp) {
    const c = MCPosts.composer(comp, { mce: ${json(mce)}, onDone(j) {
      if (kind && kind !== 'post') document.querySelector('#ftabs [data-k=""]').click();
      const w = document.createElement('div'); w.innerHTML = post(j.item); const el = w.firstElementChild;
      const box = el.querySelector('.fprev[data-src]'); if (box) playing.observe(box);
      feed.prepend(el); MCPosts.ready(feed); OS.toast('Posted! It’s live on our-stuff.ca'); if (tp) tp.reload();
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } });
    document.getElementById('newpost').onclick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); c.focus(); };
  }`;
  return layout({ title: tag ? '#' + tag + ' — our-stuff.ca' : tab === 'post' ? 'Posts — our-stuff.ca' : 'our-stuff.ca — A Canadian Social Media Experience', viewer, active: 'home', body, script, posts: true });
}

function search({ viewer, q, mce }) {
  const body = `<main class="page">
    <form class="bigsearch" action="/search">${ICON_SEARCH}<input name="q" type="search" value="${esc(q)}" placeholder="Search people by name or username" aria-label="Search people" autofocus autocomplete="off"></form>
    <section class="section"><div class="secthead"><h2 id="sh">${q ? 'Results' : 'Discover'}</h2><span class="sub" id="sc"></span></div><div class="grid" id="results"></div></section></main>`;
  const script = `${PEOPLE_JS}
  const el = document.getElementById('results'), input = document.querySelector('.bigsearch input');
  let seq = 0;
  async function run(q) {
    const my = ++seq, j = await OS.api('GET', '/api/search?q=' + encodeURIComponent(q)); if (my !== seq) return;
    document.getElementById('sh').textContent = q ? 'Results' : 'Discover';
    document.getElementById('sc').textContent = q ? j.results.length + (j.results.length === 1 ? ' person' : ' people') : 'Profiles built with Magic Cat Engine';
    renderPeople(el, j.results, q ? 'No one matches “' + OS.esc(q) + '”.' : 'No profiles yet.');
  }
  OS.wireFriendButtons(el, () => run(input.value.trim()));
  let t; input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { const q = input.value.trim(); history.replaceState(null, '', q ? '/search?q=' + encodeURIComponent(q) : '/search'); run(q); }, 220); });
  run(${json(q)});`;
  return layout({ title: q ? `“${q}” — our-stuff.ca search` : 'Search — our-stuff.ca', viewer, active: 'search', body, script });
}

function welcome({ viewer, suggestion }) {
  const body = `<main class="page narrow"><div class="card" style="padding:32px;margin-top:24px">
    <div style="display:flex;align-items:center;gap:14px">${avatarHTML(viewer, 'lg')}<div><h1 style="font-size:26px">Welcome, ${esc((viewer.name || '').split(' ')[0] || 'friend')}</h1><p class="sub">Pick your username. It's your address on both sites.</p></div></div>
    <form id="uf" style="margin-top:22px" novalidate>
      <label for="un" class="sub" style="font-size:13.5px">our-stuff.ca/<b id="pv">${esc(suggestion)}</b> · magiccatengine.com/<b id="pv2">${esc(suggestion)}</b></label>
      <div class="field"><input id="un" name="username" value="${esc(suggestion)}" maxlength="30" autocomplete="off" autocapitalize="none" spellcheck="false" required><button class="btn primary" id="go" style="height:46px">Continue</button></div>
      <div class="hint" id="hint"></div>
    </form></div></main>`;
  const script = `
  const un = document.getElementById('un'), hint = document.getElementById('hint'), go = document.getElementById('go'); let t, ok = false;
  async function check() {
    const v = un.value.trim().toLowerCase(); document.getElementById('pv').textContent = v || '…'; document.getElementById('pv2').textContent = v || '…';
    if (!v) { hint.textContent = ''; ok = false; return; }
    const j = await OS.api('GET', '/api/username/check/' + encodeURIComponent(v)).catch(() => ({ ok: false, problem: 'Could not check' }));
    if (un.value.trim().toLowerCase() !== v) return;
    ok = j.ok; hint.className = 'hint ' + (j.ok ? 'good' : 'bad'); hint.textContent = j.ok ? '@' + v + ' is available' : j.problem;
  }
  un.addEventListener('input', () => { clearTimeout(t); t = setTimeout(check, 250); }); check();
  document.getElementById('uf').addEventListener('submit', async e => {
    e.preventDefault(); go.disabled = true;
    try { const j = await OS.api('POST', '/api/username', { username: un.value.trim().toLowerCase() }); location.href = j.next || '/'; }
    catch (err) { hint.className = 'hint bad'; hint.textContent = err.message; go.disabled = false; }
  });`;
  return layout({ title: 'Pick your username — our-stuff.ca', viewer, body, script });
}

function friends({ viewer }) {
  const body = `<main class="page narrow">
    <h1>Friends</h1>
    <section class="section" id="in-sec"><h2>Requests</h2><div class="card list" id="incoming"></div></section>
    <section class="section"><h2>Your friends</h2><div class="card list" id="friends"></div></section>
    <section class="section" id="out-sec"><h2>Sent requests</h2><div class="card list" id="outgoing"></div></section>
    <p class="sub" style="margin-top:24px">Looking for someone? <a href="/search">Search people</a>.</p></main>`;
  const script = `
  function row(u, acts, sub) { return '<div class="li">' + OS.av(u) + '<div class="meta"><a class="pname" href="/' + OS.esc(u.username) + '" style="text-decoration:none">' + OS.esc(u.name) + '</a><div class="puser">@' + OS.esc(u.username) + (sub ? ' · ' + sub : '') + '</div></div><div class="acts">' + acts + '</div></div>'; }
  const B = (act, u, label, cls) => '<button class="btn sm ' + (cls || '') + '" data-act="' + act + '" data-u="' + OS.esc(u.username) + '">' + label + '</button>';
  async function load() {
    const j = await OS.api('GET', '/api/friends');
    document.getElementById('incoming').innerHTML = j.incoming.length ? j.incoming.map(u => row(u, B('accept', u, 'Accept', 'primary') + B('remove', u, 'Decline'))).join('') : '<div class="empty">No pending requests</div>';
    document.getElementById('friends').innerHTML = j.friends.length ? j.friends.map(u => row(u, '<a class="btn sm" href="/messages/' + OS.esc(u.username) + '">Message' + (u.unread ? ' <span class="badge">' + u.unread + '</span>' : '') + '</a>' + B('remove', u, 'Remove', 'ghost danger'), u.online ? 'online' : '')).join('') : '<div class="empty">No friends yet — <a href="/search">find people</a></div>';
    document.getElementById('outgoing').innerHTML = j.outgoing.length ? j.outgoing.map(u => row(u, B('remove', u, 'Cancel'), 'waiting')).join('') : '<div class="empty">None</div>';
    document.getElementById('out-sec').hidden = !j.outgoing.length;
  }
  ['incoming', 'friends', 'outgoing'].forEach(id => OS.wireFriendButtons(document.getElementById(id), load));
  load(); OS.on('friends', load); OS.on('message', load);`;
  return layout({ title: 'Friends — our-stuff.ca', viewer, active: 'friends', body, script });
}

function messages({ viewer, with: withUser }) {
  const body = `<div class="chat${withUser ? ' open' : ''}" id="chat">
    <aside class="convs"><div class="hd">Messages</div><div id="convs"></div></aside>
    <section class="thread" id="thread">${withUser ? '' : '<div class="blank"><div><h2>Your messages</h2><p>Pick a conversation, or message a friend from the <a href="/friends">Friends</a> page.</p></div></div>'}</section>
  </div>`;
  const script = `
  let current = ${json(withUser)}, other = null, oldest = null, more = false, sending = false;
  const convEl = document.getElementById('convs'), thread = document.getElementById('thread');
  async function loadConvs() {
    const [conv, fr] = await Promise.all([OS.api('GET', '/api/conversations'), OS.api('GET', '/api/friends')]);
    const seen = new Set(conv.map(c => c.user.username));
    // friends you haven't talked to yet go at the bottom so you can start a chat
    const extra = fr.friends.filter(f => !seen.has(f.username)).map(f => ({ user: f, last: null, unread: 0 }));
    const all = conv.concat(extra);
    convEl.innerHTML = all.length ? all.map(c => '<a class="conv' + (c.user.username === current ? ' on' : '') + (c.unread ? ' unread' : '') + '" href="/messages/' + OS.esc(c.user.username) + '" data-u="' + OS.esc(c.user.username) + '">' + OS.av(c.user) +
      '<div class="meta"><div style="display:flex;justify-content:space-between;gap:8px"><b class="pname">' + OS.esc(c.user.name) + '</b><span class="muted" style="font-size:12px">' + (c.last ? OS.ago(c.last.at) : '') + '</span></div>' +
      '<div class="last">' + (c.last ? (c.last.from === OS.me.id ? 'You: ' : '') + OS.esc(c.last.body) : 'Say hi 👋') + '</div></div>' + (c.unread ? '<span class="badge">' + c.unread + '</span>' : '') + '</a>').join('')
      : '<div class="empty">No conversations yet. Add friends to start chatting.</div>';
  }
  convEl.addEventListener('click', e => { const a = e.target.closest('.conv'); if (!a) return; e.preventDefault(); open(a.dataset.u, true); });
  window.addEventListener('popstate', () => { const m = location.pathname.match(/^\\/messages\\/([^/]+)/); open(m ? decodeURIComponent(m[1]) : null, false); });
  const dayOf = d => new Date(d).toDateString();
  function bubbles(list) {
    let html = '', lastDay = oldest ? null : '';
    list.forEach(m => {
      if (dayOf(m.at) !== lastDay) { lastDay = dayOf(m.at); html += '<div class="day">' + new Date(m.at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + '</div>'; }
      html += '<div class="msg' + (m.from === OS.me.id ? ' me' : '') + '" data-id="' + m.id + '" title="' + new Date(m.at).toLocaleString() + '">' + OS.esc(m.body) + '</div>';
    });
    return html;
  }
  function seenLine(list) {
    const mine = list.filter(m => m.from === OS.me.id); const last = mine[mine.length - 1];
    const el = document.getElementById('seen'); if (!el) return;
    el.textContent = last && last.readAt && list[list.length - 1].id === last.id ? 'Seen ' + OS.ago(last.readAt) : '';
  }
  let shown = [];
  async function open(username, push) {
    current = username; document.getElementById('chat').classList.toggle('open', !!username);
    if (push) history.pushState(null, '', username ? '/messages/' + encodeURIComponent(username) : '/messages');
    convEl.querySelectorAll('.conv').forEach(a => a.classList.toggle('on', a.dataset.u === username));
    if (!username) { thread.innerHTML = '<div class="blank"><div><h2>Your messages</h2><p>Pick a conversation.</p></div></div>'; return; }
    thread.innerHTML = '<div class="blank">Loading…</div>';
    let j; try { j = await OS.api('GET', '/api/messages/' + encodeURIComponent(username)); } catch (e) { thread.innerHTML = '<div class="blank">' + OS.esc(e.message) + '</div>'; return; }
    if (current !== username) return;
    other = j.user; shown = j.messages; more = j.more; oldest = shown.length ? shown[0].at : null;
    thread.innerHTML = '<div class="thead"><a class="btn sm ghost back" href="/messages" aria-label="Back">←</a>' + OS.av(other, 'sm') +
      '<div style="flex:1;min-width:0"><a class="pname" href="/' + OS.esc(other.username) + '" style="text-decoration:none">' + OS.esc(other.name) + '</a><div class="puser">@' + OS.esc(other.username) + '</div></div><a class="btn sm" href="/' + OS.esc(other.username) + '">Profile</a></div>' +
      '<div class="msgs" id="msgs">' + (more ? '<button class="btn sm" id="older" style="align-self:center">Load earlier</button>' : '') + bubbles(shown) + '<div class="seen" id="seen"></div></div>' +
      (j.friends ? '<form class="compose" id="cf"><textarea id="tx" rows="1" maxlength="2000" placeholder="Message @' + OS.esc(other.username) + '" aria-label="Message"></textarea><button class="btn primary" id="sendb">Send</button></form>'
        : '<div class="compose" style="justify-content:center;color:var(--dim)">You can message @' + OS.esc(other.username) + ' once you\\'re friends.</div>');
    const box = document.getElementById('msgs'); box.scrollTop = box.scrollHeight; seenLine(shown);
    // tap someone else's message to report it
    box.addEventListener('click', e => {
      const chip = e.target.closest('.msgrep');
      if (chip) { OS.report({ type: 'message', messageId: chip.dataset.id, what: 'this message' }); return; }
      const m = e.target.closest('.msg:not(.me)');
      box.querySelectorAll('.msgrep').forEach(x => x.remove());
      if (m && m.dataset.id) m.insertAdjacentHTML('afterend', '<button class="msgrep" data-id="' + m.dataset.id + '">⚑ Report message</button>');
    });
    thread.querySelector('.back').addEventListener('click', e => { e.preventDefault(); open(null, true); });
    const older = document.getElementById('older'); if (older) older.onclick = loadOlder;
    const tx = document.getElementById('tx');
    if (tx) {
      tx.focus();
      tx.addEventListener('input', () => { tx.style.height = 'auto'; tx.style.height = Math.min(140, tx.scrollHeight) + 'px'; });
      tx.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); document.getElementById('cf').requestSubmit(); } });
      document.getElementById('cf').addEventListener('submit', send);
    }
    markRead(); loadConvs();
  }
  async function loadOlder() {
    const j = await OS.api('GET', '/api/messages/' + encodeURIComponent(current) + '?before=' + encodeURIComponent(oldest));
    const box = document.getElementById('msgs'), h = box.scrollHeight; more = j.more;
    if (!j.messages.length) return;
    oldest = null; const html = bubbles(j.messages); oldest = j.messages[0].at; shown = j.messages.concat(shown);
    document.getElementById('older').insertAdjacentHTML('afterend', html); if (!more) document.getElementById('older').remove();
    box.scrollTop = box.scrollHeight - h;
  }
  async function send(e) {
    e.preventDefault(); const tx = document.getElementById('tx'), body = tx.value.trim(); if (!body || sending) return;
    sending = true; document.getElementById('sendb').disabled = true;
    try { const m = await OS.api('POST', '/api/messages/' + encodeURIComponent(current), { body }); tx.value = ''; tx.style.height = 'auto'; append(m); }
    catch (err) { OS.toast(err.message); }
    finally { sending = false; const b = document.getElementById('sendb'); if (b) b.disabled = false; tx.focus(); }
  }
  function append(m) {
    if (shown.some(x => x.id === m.id)) return;
    const box = document.getElementById('msgs'); if (!box) return;
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    const prev = shown[shown.length - 1]; shown.push(m);
    const html = (!prev || dayOf(prev.at) !== dayOf(m.at) ? '<div class="day">Today</div>' : '') + '<div class="msg' + (m.from === OS.me.id ? ' me' : '') + '" data-id="' + m.id + '">' + OS.esc(m.body) + '</div>';
    document.getElementById('seen').insertAdjacentHTML('beforebegin', html); seenLine(shown);
    if (atBottom || m.from === OS.me.id) box.scrollTop = box.scrollHeight;
  }
  function markRead() { if (current && document.visibilityState === 'visible') OS.api('POST', '/api/messages/' + encodeURIComponent(current) + '/read').then(r => { if (r.read) { OS.badges(); loadConvs(); } }).catch(() => {}); }
  document.addEventListener('visibilitychange', markRead);
  OS.on('message', m => {
    if (other && (m.from === other.id || m.to === other.id)) { append(m); if (m.from === other.id) markRead(); }
    loadConvs();
  });
  OS.on('read', r => { if (other && r.by === other.id) { shown.forEach(m => { if (m.from === OS.me.id && !m.readAt) m.readAt = r.at; }); seenLine(shown); } loadConvs(); });
  OS.on('friends', () => { loadConvs(); if (current) open(current, false); });
  loadConvs(); if (current) open(current, false);`;
  return layout({ title: 'Messages — our-stuff.ca', viewer, active: 'messages', body, script, noFooter: true });
}

// our-stuff.ca/our-story — the founder's mission statement and story (Adom's own words)
const MISSION = 'To bring the creative, animated web back to life — giving everyone, whoever they are and whatever they’re facing, the tools to build beautiful multimedia pages again, with Flash2 and Magic Cat Engine, made possible with AI.';
const STORY = [
  'When I was seventeen, I began studying Adobe Flash. Under my father’s guidance, I worked on projects for the Ontario Ministry of Education. It was long hours and hard work, but I began learning advanced web development. My whole life I wanted to know software programming, and at Curriculum Services Canada, I got to do that.',
  'As you know, Steve Jobs wasn’t a fan of Flash, and with the iPhone, Flash was killed in all its glory. I really felt terrible about this. I watched as the internet formed into a large collection of websites that looked basically the same. It’s like the art community lost a software program that once let them wield Photoshop and After Effects to create beautiful multimedia experiences.',
  'Flash forward to when my mother resigned her midwifery position at the IWK Hospital in Nova Scotia, Canada. I felt, despite being stricken with illness, that I needed to work. I studied JavaScript and PHP and began to become familiar with databases and dynamic content.',
  'Unfortunately, my sickness took over, and I ended up in the mental hospital in Dartmouth, Nova Scotia, called East Coast Forensic Hospital. There, I finally convinced them to let me have a computer in my cement room, and I continued studying JavaScript, among many other things. I knew I had an idea for a software product that would combine all the languages of web development, so I studied Node.js and Express.',
  'It wasn’t until I realized I could code with AI that I was able to work around my disabilities and create real software products. I eventually created Magic Cat Engine, which lets users work with databases, HTML5, and JavaScript in the same environment without leaving the browser. Then I used Claude.ai to create Flash2, the backbone of this social media application, our-stuff.ca.',
  'Bringing Flash back from the grave has been a dream of mine: getting it working in Canvas, animations, and old-school Flash development. I’m very happy to bring this all to you, thanks to AI. I’m writing this in the middle of all the controversy and fear around artificial intelligence, and I suppose I got it to create something I really wanted. Thank you.',
];
function story({ viewer, author }) {
  const a = author || { username: 'adom', name: 'Adom Patchett', picture: '' };
  const body = `<main class="page narrow storypage">
    <div class="eyebrow storyeye"><svg viewBox="-2015 -2000 4030 4030" aria-hidden="true"><path d="m-90 2030 45-863a95 95 0 0 0-111-98l-859 151 116-320a65 65 0 0 0-20-73l-941-762 212-99a65 65 0 0 0 34-79l-186-572 542 115a65 65 0 0 0 73-38l105-247 423 454a65 65 0 0 0 111-57l-204-1052 327 189a65 65 0 0 0 91-27l332-652 332 652a65 65 0 0 0 91 27l327-189-204 1052a65 65 0 0 0 111 57l423-454 105 247a65 65 0 0 0 73 38l542-115-186 572a65 65 0 0 0 34 79l212 99-941 762a65 65 0 0 0-20 73l116 320-859-151a95 95 0 0 0-111 98l45 863z"/></svg> Our story</div>
    <h1 class="storytitle">Bringing Flash back from the grave.</h1>
    <a class="storyby" href="/${esc(a.username)}">${avatarHTML(a, 'lg')}<span><b>${esc(a.name)}</b><span class="sub">Founder of our-stuff.ca · creator of Magic Cat Engine and Flash2</span></span></a>
    <section class="card mission"><div class="kindtag">Our mission</div><p>${esc(MISSION)}</p></section>
    <article class="storytext">
      ${STORY.map((p, i) => i === 1 ? `<p>${esc(p)}</p><blockquote>“It’s like the art community lost a software program that once let them create beautiful multimedia experiences.”</blockquote>` : `<p>${esc(p)}</p>`).join('\n      ')}
      <p class="storysign">— ${esc(a.name)}</p>
    </article>
    <section class="card storymore"><h2>Make something beautiful</h2>
      <p class="sub">Flash2 is open source and free for everyone. Build an animated profile, a page for your project or a page for your business.</p>
      <div class="storyacts"><a class="btn primary" href="/get-started">Get started</a><a class="btn" href="https://magiccatengine.com/flash" target="_blank" rel="noopener">Try Flash2 ↗</a><a class="btn" href="https://github.com/MagicCatSoftware/Flash2" target="_blank" rel="noopener">Flash2 on GitHub ↗</a><a class="btn" href="https://magiccatengine.com" target="_blank" rel="noopener">Magic Cat Engine ↗</a></div>
    </section>
  </main>`;
  return layout({ title: 'Our story — our-stuff.ca', viewer, active: 'story', body });
}

// our-stuff.ca/following — everything the member follows: profiles, pages and businesses
// Analytics: views, visitors, likes, follows and messages for the member's profile, pages and businesses
// (data from /api/analytics, see lib/analytics.js). Charts are plain SVG drawn here.
function analytics({ viewer }) {
  const body = `<main class="page">
    <div class="anhead"><div><h1>Analytics</h1><p class="sub" style="margin-top:4px">How people find and use your profile, pages and businesses.</p></div>
      <div class="anctl"><select id="an-item" aria-label="Show"><option value="all">Everything</option></select>
        <div class="chips" id="an-days" role="tablist"><button class="chip" data-d="7">7 days</button><button class="chip on" data-d="30">30 days</button><button class="chip" data-d="90">90 days</button><button class="chip" data-d="365">1 year</button></div></div></div>
    <div id="an-body"><div class="feedmore"><span class="spin" aria-hidden="true"></span> Loading…</div></div>
  </main>`;
  const script = `
  const M = [['visitors', 'Visitors', 'People who visited (each counts once a day)'], ['views', 'Views', 'Every visit, including repeat visits'], ['likes', 'New likes', 'Likes received'], ['follows', 'New followers', 'Follows received'], ['messages', 'Messages', 'Contact-form messages']];
  let days = 30, item = 'all', metric = 'visitors', D = null;
  const $ = id => document.getElementById(id), fmt = n => Number(n || 0).toLocaleString('en-CA');
  const dayLabel = (d, long) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-CA', long ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric' });
  function delta(now, before) {
    if (!before && !now) return '<div class="d flat">—</div>';
    if (!before) return '<div class="d up">new</div>';
    const p = Math.round((now - before) / before * 100);
    return '<div class="d ' + (p > 0 ? 'up' : p < 0 ? 'down' : 'flat') + '">' + (p > 0 ? '▲ ' : p < 0 ? '▼ ' : '') + Math.abs(p) + '% vs previous ' + days + ' days</div>';
  }
  function bars(list, total) {
    if (!list.length || !total) return '<div class="empty" style="padding:12px 0">No visitors yet.</div>';
    return '<div class="bars">' + list.map(([k, v]) => '<div class="bar"><span>' + OS.esc(k) + '</span><b>' + fmt(v) + ' · ' + (v / total < 0.005 ? '&lt;1' : Math.round(v / total * 100)) + '%</b><i><em style="width:' + Math.max(2, v / list[0][1] * 100) + '%"></em></i></div>').join('') + '</div>';
  }
  function chart() {
    const s = D.series, W = Math.max(280, $('an-chart').clientWidth), H = W < 560 ? 200 : 260, L = 44, R = 12, T = 14, B = 30, vals = s.map(x => x[metric] || 0), max = Math.max(4, ...vals);
    // four whole-number steps: 1, 2, 5, 10, 20, 50…
    const raw = max / 4, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].map(f => f * mag).find(s => s >= raw && s >= 1) || 1, top = step * 4;
    const x = i => L + (s.length === 1 ? (W - L - R) / 2 : i * (W - L - R) / (s.length - 1)), y = v => T + (H - T - B) * (1 - v / top);
    let g = '';
    for (let k = 0; k <= 4; k++) { const v = top * k / 4, yy = y(v); g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" stroke="#eee"/><text x="' + (L - 8) + '" y="' + (yy + 4) + '" text-anchor="end" font-size="12" fill="#9a9a9a">' + (Math.round(v * 10) / 10) + '</text>'; }
    const every = Math.ceil(s.length / Math.max(3, Math.floor(W / 110)));
    s.forEach((p, i) => { if (i % every === 0 || (i === s.length - 1 && i % every >= every / 2)) g += '<text x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="12" fill="#9a9a9a">' + dayLabel(p.day) + '</text>'; });
    const pts = s.map((p, i) => x(i) + ',' + y(vals[i])).join(' ');
    const area = 'M' + x(0) + ',' + y(0) + ' L' + pts.split(' ').join(' L') + ' L' + x(s.length - 1) + ',' + y(0) + ' Z';
    const dots = s.length <= 31 ? s.map((p, i) => '<circle cx="' + x(i) + '" cy="' + y(vals[i]) + '" r="3.5" fill="#fff" stroke="#d52b1e" stroke-width="2"/>').join('') : '';
    $('an-chart').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="height:' + H + 'px" role="img" aria-label="' + M.find(m => m[0] === metric)[1] + ' per day">' +
      '<defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d52b1e" stop-opacity=".22"/><stop offset="1" stop-color="#d52b1e" stop-opacity="0"/></linearGradient></defs>' + g +
      '<path d="' + area + '" fill="url(#ag)"/><polyline points="' + pts + '" fill="none" stroke="#d52b1e" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' + dots +
      '<line id="an-cur" y1="' + T + '" y2="' + (H - B) + '" stroke="#111" stroke-dasharray="3 3" visibility="hidden"/></svg><div class="tip" id="an-tip"></div>';
    const svg = $('an-chart').querySelector('svg'), tip = $('an-tip'), cur = $('an-cur');
    const at = e => { const r = svg.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width * W; return Math.max(0, Math.min(s.length - 1, Math.round((fx - L) / ((W - L - R) / Math.max(1, s.length - 1))))); };
    svg.addEventListener('pointermove', e => {
      const i = at(e), r = svg.getBoundingClientRect(); cur.setAttribute('x1', x(i)); cur.setAttribute('x2', x(i)); cur.setAttribute('visibility', 'visible');
      tip.style.display = 'block'; tip.style.left = (x(i) / W * r.width) + 'px'; tip.style.top = (y(vals[i]) / H * r.height) + 'px';
      tip.innerHTML = '<b>' + fmt(vals[i]) + '</b> ' + M.find(m => m[0] === metric)[1].toLowerCase() + ' · ' + dayLabel(s[i].day, true);
    });
    svg.addEventListener('pointerleave', () => { tip.style.display = 'none'; cur.setAttribute('visibility', 'hidden'); });
  }
  function render() {
    const t = D.totals, p = D.prev, hrsMax = Math.max(...D.hour), fromLabel = D.since ? dayLabel(D.since, true) : null;
    const refT = D.ref.reduce((a, r) => a + r[1], 0), dev = Object.entries(D.device).sort((a, b) => b[1] - a[1]), devT = dev.reduce((a, r) => a + r[1], 0);
    const DEV = { mobile: '📱 Phone', desktop: '💻 Computer', tablet: '📟 Tablet' }, SITE = { ourstuff: 'our-stuff.ca', mce: 'magiccatengine.com' };
    const site = Object.entries(D.site).sort((a, b) => b[1] - a[1]), siteT = site.reduce((a, r) => a + r[1], 0);
    const who = [['Members (signed in)', t.members], ['Guests', t.guests]].filter(r => r[1]).sort((a, b) => b[1] - a[1]);
    const at = { visitors: 'All time: ' + fmt(D.allTime.views), views: null, likes: 'Now: ' + fmt(D.allTime.likes) + (D.allTime.likes === 1 ? ' like' : ' likes'), follows: 'Now: ' + fmt(D.allTime.followers) + (D.allTime.followers === 1 ? ' follower' : ' followers'), messages: item === 'all' ? 'All time: ' + fmt(D.messagesAllTime) : null };
    $('an-body').innerHTML =
      '<div class="kpis">' + M.map(m => '<button type="button" class="card kpi' + (m[0] === metric ? ' on' : '') + '" data-m="' + m[0] + '" title="' + m[2] + '"><div class="k">' + m[1] + '</div><div class="v">' + fmt(t[m[0]]) + '</div>' + delta(t[m[0]], p[m[0]]) +
        (at[m[0]] ? '<div class="at">' + at[m[0]] + '</div>' : '') + '</button>').join('') + '</div>' +
      '<div class="card chartcard"><div class="ct"><h2>' + M.find(m => m[0] === metric)[1] + ' per day</h2><span class="sub" style="font-size:13.5px">' + dayLabel(D.series[0].day, true) + ' – ' + dayLabel(D.series[D.series.length - 1].day, true) + '</span></div><div class="chart" id="an-chart"></div></div>' +
      '<div class="angrid">' +
        '<div class="card anbox"><h2>Where visitors come from</h2>' + bars(D.ref, refT) + '</div>' +
        '<div class="card anbox"><h2>Devices</h2>' + bars(dev.map(r => [DEV[r[0]] || r[0], r[1]]), devT) + '<h2 style="margin-top:20px">Who visits</h2>' + bars(who, t.visitors) + '</div>' +
        '<div class="card anbox"><h2>Busiest times of day</h2>' + (hrsMax ? '<div class="hours">' + D.hour.map((v, h) => '<i class="' + (v === hrsMax ? 'top' : '') + '" style="height:' + Math.max(2, v / hrsMax * 100) + '%" title="' + (h % 12 || 12) + (h < 12 ? ' am' : ' pm') + ': ' + fmt(v) + ' views"></i>').join('') + '</div><div class="hlabels"><span>12 am</span><span>6 am</span><span>12 pm</span><span>6 pm</span></div>' : '<div class="empty" style="padding:12px 0">No views yet.</div>') + '</div>' +
        '<div class="card anbox"><h2>Which site</h2>' + bars(site.map(r => [SITE[r[0]] || r[0], r[1]]), siteT) + '<p class="sub" style="font-size:13.5px;margin-top:12px">Your profile can be seen on both our-stuff.ca and magiccatengine.com.</p></div>' +
      '</div>' +
      '<h2 style="margin-top:26px">Your profile, pages & businesses</h2><div class="card antable"><table><thead><tr><th>Name</th><th>Visitors</th><th>Views</th><th>Likes</th><th>Follows</th><th>Messages</th><th class="grp">All-time visitors</th><th>Likes now</th><th>Followers now</th></tr></thead><tbody>' +
        D.items.map(i => { const r = i.range || {}; return '<tr><td><a href="' + OS.esc(i.url) + '">' + OS.esc(i.name) + '</a> <span class="kindtag" style="margin-left:6px">' + (i.kind === 'profile' ? 'Profile' : i.kind === 'business' ? 'Business' : i.kind === 'article' ? 'Article' : i.kind === 'game' ? 'Game' : i.kind === 'post' ? 'Post' : 'Page') + '</span>' + (i.note ? ' <span class="sub" style="font-size:12.5px">(' + OS.esc(i.note) + ')</span>' : '') + '</td>' +
          '<td>' + fmt(r.visitors) + '</td><td>' + fmt(r.views) + '</td><td>' + fmt(r.likes) + '</td><td>' + fmt(r.follows) + '</td><td>' + fmt(r.messages) + '</td><td class="grp">' + fmt(i.views) + '</td><td>' + fmt(i.likes) + '</td><td>' + fmt(i.followers) + '</td></tr>'; }).join('') +
      '</tbody></table></div>' +
      '<p class="annote">' + (fromLabel ? 'Daily analytics started on ' + fromLabel + '; the all-time totals go back further. ' : 'Daily analytics start with your next visitor; the all-time totals go back further. ') +
        'Visitors count once a day each. Your own visits, bots and link previews (like Facebook’s) never count. Days and hours are in Atlantic time. We never show who visited — only totals.</p>';
    chart();
  }
  let seq = 0;
  async function load() {
    const my = ++seq; $('an-body').style.opacity = .5; $('an-body').dataset.state = 'loading';
    let r;
    try { r = await OS.api('GET', '/api/analytics?days=' + days + '&item=' + encodeURIComponent(item)); }
    catch (e) { if (my !== seq) return; $('an-body').style.opacity = 1; $('an-body').innerHTML = '<div class="empty">' + OS.esc(e.message) + '</div>'; return; }
    if (my !== seq) return; // a newer choice was made while this one loaded
    D = r; $('an-body').dataset.state = 'ready';
    const sel = $('an-item');
    if (sel.options.length === 1) D.items.forEach(i => sel.add(new Option((i.kind === 'profile' ? 'Profile — ' : i.kind === 'business' ? 'Business — ' : i.kind === 'article' ? 'Article — ' : i.kind === 'game' ? 'Game — ' : i.kind === 'post' ? 'Post — ' : 'Page — ') + i.name, i.id)));
    $('an-body').style.opacity = 1; render();
  }
  $('an-days').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (!b) return; days = +b.dataset.d; document.querySelectorAll('#an-days .chip').forEach(c => c.classList.toggle('on', c === b)); load(); });
  $('an-item').addEventListener('change', e => { item = e.target.value; load(); });
  $('an-body').addEventListener('click', e => { const k = e.target.closest('[data-m]'); if (!k || !D) return; metric = k.dataset.m; render(); });
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => D && chart(), 150); });
  load();`;
  return layout({ title: 'Analytics — our-stuff.ca', viewer, active: 'analytics', body, script });
}

function following({ viewer }) {
  const body = `<main class="page">
    <h1>Following</h1>
    <p class="sub" style="margin-top:6px">Everything you follow on our-stuff.ca — profiles, pages and businesses. Follow more from any profile or page.</p>
    <div class="chips" id="ftabs"><button class="chip on" data-t="">All <span></span></button><button class="chip" data-t="profile">Profiles <span></span></button><button class="chip" data-t="page">Pages <span></span></button><button class="chip" data-t="business">Businesses <span></span></button><button class="chip" data-t="station">Radio <span></span></button></div>
    <div class="grid fgrid" id="flist"><div class="card empty" style="grid-column:1/-1"><span class="spin"></span> Loading…</div></div>
  </main>`;
  const script = `
  const list = document.getElementById('flist'); let items = [], tab = '';
  function ago(iso) { const d = Math.floor((Date.now() - new Date(iso)) / 864e5); return d < 1 ? 'today' : d === 1 ? 'yesterday' : d < 30 ? d + ' days ago' : new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }); }
  const plural = (n, w) => n.toLocaleString('en-CA') + ' ' + w + (n === 1 ? '' : 's');
  function card(it) {
    const n = '<span data-follow-count>' + it.followers.toLocaleString('en-CA') + '</span> <span data-follow-word>' + (it.followers === 1 ? 'follower' : 'followers') + '</span>';
    if (it.type === 'profile') return '<div class="card fitem"><a class="prow" href="' + OS.esc(it.url) + '" style="text-decoration:none;color:inherit">' + OS.av({ id: it.id, name: it.name, username: it.username, picture: it.picture }) +
      '<div style="min-width:0"><div class="pname">' + OS.esc(it.name) + '</div><div class="puser">@' + OS.esc(it.username) + ' · ' + (it.hasProfile ? 'Profile' : 'No profile yet') + '</div></div></a>' +
      '<div class="fmeta"><span>' + n + '</span><span class="plikes">♥ ' + it.likes + '</span><span>followed ' + ago(it.followedAt) + '</span></div>' +
      '<div class="facts"><a class="btn sm" href="' + OS.esc(it.url) + '">View profile</a><button type="button" class="btn sm followbtn on" data-follow="' + it.id + '">Following ✓</button></div></div>';
    const radio = it.type === 'station', count = radio ? plural(it.followers, 'subscriber') : n;
    const logo = it.logo ? '<img class="plogo" src="' + OS.esc(it.logo) + '" alt="">' : '<span class="plogo">' + OS.esc((it.name.trim()[0] || '?').toUpperCase()) + '</span>';
    return '<div class="card fitem"><a class="prow" href="' + OS.esc(it.url) + '" style="text-decoration:none;color:inherit">' + logo +
      '<div style="min-width:0"><div class="pname">' + OS.esc(it.name) + '</div><div class="puser">' + (radio ? 'Radio · ' + OS.esc(it.category) : it.type === 'business' ? 'Business' + (it.category ? ' · ' + OS.esc(it.category) : '') : 'Page') + ' · by @' + OS.esc(it.owner.username) + '</div></div></a>' +
      (it.description ? '<p class="pdesc">' + OS.esc(it.description) + '</p>' : '') +
      '<div class="fmeta"><span>' + count + '</span>' + (radio ? '' : '<span class="plikes">♥ ' + it.likes + '</span>') + '<span>' + (radio ? 'subscribed ' : 'followed ') + ago(it.followedAt) + '</span></div>' +
      '<div class="facts"><a class="btn sm" href="' + OS.esc(it.url) + '">' + (radio ? 'Listen' : 'Open') + '</a>' + (radio ? '' : '<button type="button" class="btn sm followbtn on" data-page-follow="' + it.id + '">Following ✓</button>') + '</div></div>';
  }
  function render() {
    const counts = { '': items.length, profile: 0, page: 0, business: 0, station: 0 }; items.forEach(i => counts[i.type]++);
    document.querySelectorAll('#ftabs .chip').forEach(c => { c.classList.toggle('on', c.dataset.t === tab); c.querySelector('span').textContent = counts[c.dataset.t] ? '· ' + counts[c.dataset.t] : ''; });
    const shown = items.filter(i => !tab || i.type === tab);
    list.innerHTML = shown.length ? shown.map(card).join('') : '<div class="card empty" style="grid-column:1/-1">' + (items.length
      ? 'You’re not following any ' + (tab === 'profile' ? 'profiles' : tab === 'business' ? 'businesses' : tab === 'station' ? 'radio stations' : 'pages') + ' yet.'
      : 'You’re not following anything yet. <a href="/">See what’s new on the front page</a> or <a href="/search">find people</a>, then press <b>Follow</b>.') + '</div>';
  }
  document.getElementById('ftabs').addEventListener('click', e => { const c = e.target.closest('[data-t]'); if (!c) return; tab = c.dataset.t; render(); });
  // pages and businesses: their own follow API (profiles use the shared button[data-follow] handler)
  list.addEventListener('click', async e => {
    const b = e.target.closest('button[data-page-follow]'); if (!b || b.dataset.busy) return;
    const on = !b.classList.contains('on'); b.dataset.busy = '1';
    try {
      const j = await OS.api('POST', '/api/pages/' + b.dataset.pageFollow + (on ? '/follow' : '/unfollow'));
      b.classList.toggle('on', j.following); b.classList.toggle('primary', !j.following); b.textContent = j.following ? 'Following ✓' : '+ Follow';
      const c = b.closest('.fitem').querySelector('[data-follow-count]'), w = b.closest('.fitem').querySelector('[data-follow-word]');
      c.textContent = j.followers.toLocaleString('en-CA'); w.textContent = j.followers === 1 ? 'follower' : 'followers';
    } catch (x) { OS.toast(x.message); }
    delete b.dataset.busy;
  });
  OS.api('GET', '/api/following').then(j => { items = j.items; render(); }, x => { list.innerHTML = '<div class="card empty" style="grid-column:1/-1">' + OS.esc(x.message) + '</div>'; });`;
  return layout({ title: 'Following — our-stuff.ca', viewer, active: 'following', body, script });
}

// The like button for a profile or a page / business. Your own: just the count. Signed out: a sign-in link.
const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.6l-1.3-1.2C5.8 15 2.6 12.1 2.6 8.5 2.6 5.6 4.9 3.4 7.7 3.4c1.6 0 3.2.8 4.3 2 1.1-1.2 2.7-2 4.3-2 2.8 0 5.1 2.2 5.1 5.1 0 3.6-3.2 6.5-8.1 10.9L12 20.6z"/></svg>';
function likeButton({ kind, id, likes, liked, own, viewer, returnTo }) {
  const n = Number(likes || 0), label = `<b data-like-count>${n.toLocaleString('en-CA')}</b> <span data-like-word>${n === 1 ? 'like' : 'likes'}</span>`;
  const what = kind === 'profile' ? 'profile' : 'page';
  if (own) return `<span class="likebtn own" title="Members who like your ${what}">${HEART}${label}</span>`;
  if (!viewer) return `<a class="likebtn" href="/login?return=${encodeURIComponent(returnTo)}" title="Sign in to like this ${what}">${HEART}${label}</a>`;
  return `<button type="button" class="likebtn${liked ? ' on' : ''}" data-like="${kind}" data-id="${esc(id)}" aria-pressed="${!!liked}" title="${liked ? 'You like this — click to unlike' : 'Like this'}">${HEART}${label}</button>`;
}

function profile({ viewer, user, mce }) {
  const self = user.relation === 'self';
  const body = `<main class="page">
    <div class="card phead">
      <span class="avwrap" data-presence="${esc(user.id)}">${avatarHTML(user, 'xl')}<span class="dot"${user.online ? '' : ' hidden'}></span></span>
      <div class="who"><h1>${esc(user.name)}</h1><div class="sub">@${esc(user.username)}${user.relation === 'friends' ? ' · <span style="color:var(--ok);font-weight:600">Friends</span>' : ''}</div>
        <div class="pviews" title="People who visited this profile (each person counts once a day)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5C6.5 5 2.7 9.4 1.5 12c1.2 2.6 5 7 10.5 7s9.3-4.4 10.5-7C21.3 9.4 17.5 5 12 5zm0 11.5A4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 0 1 0 9zm0-7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/></svg><b>${Number(user.views || 0).toLocaleString('en-CA')}</b> profile ${user.views === 1 ? 'view' : 'views'}</div>
        <div class="likerow">${likeButton({ kind: 'profile', id: user.id, likes: user.likes, liked: user.liked, own: self, viewer, returnTo: '/' + user.username })}
          ${self ? '' : !viewer ? `<a class="btn sm followbtn" href="/login?return=${encodeURIComponent('/' + user.username)}">+ Follow</a>`
            : `<button type="button" class="btn sm followbtn${user.following ? ' on' : ' primary'}" data-follow="${esc(user.id)}" aria-pressed="${!!user.following}">${user.following ? 'Following ✓' : '+ Follow'}</button>`}
          <span class="fcount"><b data-follow-count>${Number(user.followers || 0).toLocaleString('en-CA')}</b> <span data-follow-word>${user.followers === 1 ? 'follower' : 'followers'}</span></span></div></div>
      <div class="pacts" id="pacts"></div>
    </div>
    ${user.hasProfile
      ? `<div class="pframe"><div class="bar"><span>Built with Magic Cat Engine</span><a href="${esc(mce)}/${esc(user.username)}" target="_blank" rel="noopener">Open full page ↗</a></div>
         <iframe src="${esc(mce)}/${esc(user.username)}" title="${esc(user.name)}'s profile" allow="autoplay; fullscreen"></iframe></div>`
      : `<div class="card cta" style="margin-top:18px">${self
        ? `<h2>Your profile page is empty</h2><p>Build it with Magic Cat Engine — drag-and-drop pages, apps and Flash2 movies. It shows up here for everyone who visits our-stuff.ca/${esc(user.username)}.</p><a class="btn primary" href="${esc(mce)}/develop/${esc(user.username)}" target="_blank" rel="noopener">Build my profile ↗</a>`
        : `<h2>${esc(user.name.split(' ')[0])} hasn't built a profile yet</h2><p>You can still add them as a friend and chat.</p>`}</div>`}
    <section class="section" id="pposts" hidden><div class="secthead"><h2>${self ? 'Your posts' : 'Posts'}</h2>${self ? '<a class="btn sm" href="/posts/new">+ Post</a>' : ''}</div><div id="pplist"></div><button type="button" class="btn" id="ppmore" style="margin-top:14px" hidden>Show older posts</button></section>
    <section class="section" id="ppages" hidden><div class="secthead"><h2>${self ? 'Your pages, businesses, articles & games' : 'Pages, businesses, articles & games'}</h2>${self ? '<span class="row" style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn sm" href="/pages/new">+ Page</a><a class="btn sm" href="/business/new">+ Business</a><a class="btn sm" href="/articles/new">+ Article</a><a class="btn sm" href="/games/new">+ Game</a></span>' : ''}</div><div class="grid" id="ppgrid"></div></section>
    ${self ? '' : `<div class="pflag" id="report">
      <span>See something on this profile that breaks our <a href="/rules">rules</a>? Let our moderators know — reports are private.</span>
      ${viewer ? '<button class="flagbtn" id="flagbtn" type="button">⚑ Report this profile</button>' : `<a class="flagbtn" href="/login?return=${encodeURIComponent('/' + user.username + '#report')}">⚑ Sign in to report</a>`}
    </div>`}
  </main>`;
  const script = `
  let rel = ${json(user.relation)}; const U = ${json({ username: user.username, customPicture: !!user.customPicture })}, MCE = ${json(mce)};
  // just built with AI on Magic Cat Engine and sent back here
  if (/[?&]built=1/.test(location.search)) { history.replaceState(null, '', location.pathname); if (rel === 'self') setTimeout(() => OS.toast('🎉 Your new profile is live!'), 300); }
  const box = document.getElementById('pacts');
  function render() {
    const u = OS.esc(U.username);
    box.innerHTML = rel === 'self' ? '<a class="btn primary" href="' + OS.esc(MCE) + '/develop/' + u + '" target="_blank" rel="noopener">Edit in Magic Cat Engine ↗</a>' +
        '<label class="btn" title="Upload a new profile picture — it shows on our-stuff.ca and magiccatengine.com">Change photo<input type="file" accept="image/*" hidden data-photo></label>' +
        (U.customPicture ? '<button class="btn" data-photo-reset title="Switch back to your Google photo">Use my Google photo</button>' : '')
      : !OS.me ? '<a class="btn primary" href="/login?return=/' + u + '">Sign in to add friend</a>'
      : rel === 'friends' ? '<a class="btn primary" href="/messages/' + u + '">Message</a><button class="btn ghost danger" data-act="remove" data-u="' + u + '">Unfriend</button>'
      : rel === 'requested' ? '<button class="btn" data-act="remove" data-u="' + u + '">Cancel request</button>'
      : rel === 'incoming' ? '<button class="btn primary" data-act="accept" data-u="' + u + '">Accept friend request</button><button class="btn" data-act="remove" data-u="' + u + '">Decline</button>'
      : '<button class="btn primary" data-act="request" data-u="' + u + '">Add friend</button>';
  }
  render();
  // their pages and businesses
  Promise.all(['page', 'business', 'article', 'game'].map(k => OS.api('GET', '/api/pages?kind=' + k + '&owner=' + encodeURIComponent(U.username)))).then(([pg, bz, ar, gm]) => {
    const all = bz.concat(pg, ar, gm), sec = document.getElementById('ppages');
    if (!all.length && rel !== 'self') return;
    sec.hidden = false;
    document.getElementById('ppgrid').innerHTML = all.length ? all.map(p => '<a class="card pcard" href="' + OS.esc(p.url) + '"><div class="prow">' +
      (p.logo ? '<img class="plogo" src="' + OS.esc(p.logo) + '" alt="">' : '<span class="plogo">' + OS.esc((p.name.trim()[0] || '?').toUpperCase()) + '</span>') +
      '<div style="min-width:0"><div class="pname">' + OS.esc(p.name) + '</div><div class="puser">' + (p.kind === 'business' ? 'Business' + (p.category ? ' · ' + OS.esc(p.category) : '') : p.kind === 'article' ? 'Article · ' + (p.minutes || 1) + ' min read' : p.kind === 'game' ? '🎮 Game' + (p.category ? ' · ' + OS.esc(p.category) : '') : 'Page') + '</div></div></div>' +
      '<div class="pmeta"><span class="plikes">♥ ' + (p.likes || 0) + '</span><span>' + p.followers + ' follower' + (p.followers === 1 ? '' : 's') + '</span></div></a>').join('')
      : '<div class="card empty" style="grid-column:1/-1">Make a page for a project, club or Flash2 app — or a page for your business.</div>';
  }).catch(() => {});
  // their posts, newest first
  (function () {
    const sec = document.getElementById('pposts'), list = document.getElementById('pplist'), more = document.getElementById('ppmore'); let before = '';
    const load = () => OS.api('GET', '/api/posts?owner=' + encodeURIComponent(U.username) + '&before=' + encodeURIComponent(before)).then(j => {
      if (!j.items.length) return; sec.hidden = false;
      const w = document.createElement('div'); w.className = 'feed'; w.innerHTML = j.items.map(p => MCPosts.card(p)).join(''); list.appendChild(w); MCPosts.ready(w); MCPosts.live(w);
      before = j.next || ''; more.hidden = !j.next;
    }).catch(x => OS.toast(x.message));
    more.onclick = load; load();
  })();
  // the report bar beneath the profile
  const flag = document.getElementById('flagbtn');
  if (flag) flag.addEventListener('click', () => OS.report({ type: 'profile', username: U.username, what: '@' + U.username + '’s profile' }));
  OS.wireFriendButtons(box, (u, r) => { rel = r; render(); });
  box.addEventListener('change', async e => {
    const f = e.target.closest('[data-photo]'); if (!f || !f.files[0]) return;
    OS.toast('Uploading your photo…');
    try { await mceUploadPhoto('/api/avatar', f.files[0], { 'X-OurStuff': '1' }); location.reload(); }
    catch (err) { OS.toast(err.message); f.value = ''; }
  });
  box.addEventListener('click', async e => {
    if (!e.target.closest('[data-photo-reset]')) return;
    try { await OS.api('DELETE', '/api/avatar'); location.reload(); } catch (err) { OS.toast(err.message); }
  });
  OS.on('friends', f => { if (f.user.username !== U.username) return; rel = f.type === 'request' ? 'incoming' : f.type === 'accepted' ? 'friends' : 'none'; render(); });`;
  return layout({ title: `${user.name} (@${user.username}) — our-stuff.ca`, viewer, body, script, posts: true });
}

function inbox({ viewer, mce }) {
  const body = `<main class="page narrow">
    <div class="secthead" style="align-items:center"><h1>Inbox</h1><button class="btn sm" id="allread" hidden>Mark all read</button></div>
    <p class="sub" style="margin-top:6px">Messages people send with the contact form on your profile (<a href="${esc(mce)}/${esc(viewer.username)}" target="_blank" rel="noopener">magiccatengine.com/${esc(viewer.username)}</a> and our-stuff.ca/${esc(viewer.username)}). New ones appear here the moment they arrive.</p>
    <section class="section"><div class="card list" id="inbox"><div class="empty">Loading…</div></div></section></main>`;
  const script = `
  const box = document.getElementById('inbox');
  function when(d) { const t = new Date(d); return t.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: t.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) + ' · ' + t.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
  function row(m) {
    const reply = 'mailto:' + encodeURIComponent(m.email) + '?subject=' + encodeURIComponent('Re: your message');
    return '<article class="li" data-id="' + m.id + '" style="flex-direction:column;align-items:stretch;gap:8px' + (m.read ? '' : ';background:var(--soft)') + '">' +
      '<div style="display:flex;gap:12px;align-items:center"><span class="av sm">' + OS.esc((m.name.trim()[0] || '?').toUpperCase()) + '</span>' +
      '<div class="meta"><div class="pname">' + OS.esc(m.name) + (m.read ? '' : ' <span class="badge" style="background:var(--accent)">new</span>') + '</div>' +
      '<div class="puser">' + OS.esc(m.email) + ' · ' + when(m.at) + (m.via ? ' · via ' + OS.esc(m.via) : '') + '</div></div></div>' +
      '<div style="white-space:pre-wrap;overflow-wrap:anywhere;padding-left:44px">' + OS.esc(m.message) + '</div>' +
      '<div class="acts" style="padding-left:44px"><a class="btn sm" href="' + reply + '">Reply by email</a>' + (m.read ? '' : '<button class="btn sm" data-read>Mark read</button>') + '<button class="btn sm" data-del>Delete</button></div></article>';
  }
  async function load() {
    const list = await OS.api('GET', '/api/inbox');
    box.innerHTML = list.length ? list.map(row).join('') : '<div class="empty">No messages yet. When someone uses the contact form on your profile, it shows up here.</div>';
    document.getElementById('allread').hidden = !list.some(m => !m.read);
  }
  box.addEventListener('click', async e => {
    const art = e.target.closest('[data-id]'); if (!art) return; const id = art.dataset.id;
    if (e.target.closest('[data-read]')) { await OS.api('POST', '/api/inbox/' + id + '/read'); load(); OS.badges(); }
    const del = e.target.closest('[data-del]');
    if (del) {
      if (del.dataset.armed !== '1') { del.dataset.armed = '1'; del.textContent = 'Delete for good?'; return; }
      await OS.api('DELETE', '/api/inbox/' + id); load(); OS.badges();
    }
  });
  document.getElementById('allread').onclick = async () => { await OS.api('POST', '/api/inbox/read-all'); load(); OS.badges(); };
  OS.on('contact', load);
  load();`;
  return layout({ title: 'Inbox — our-stuff.ca', viewer, active: 'inbox', body, script });
}

function notFound({ viewer, message }) {
  return layout({ title: 'Not found — our-stuff.ca', viewer, body: `<main class="page narrow"><div class="card cta" style="margin-top:40px"><h1>${esc(message ? 'Oops' : 'Nobody here')}</h1><p>${esc(message || "That page or username doesn't exist. Maybe search for them?")}</p><a class="btn primary" href="/search">Search people</a></div></main>` });
}

// ── Community rules (our-stuff.ca/rules) ──────────────────────────────────────
const RULES = [
  ['The basics', [
    'No breaking laws of the country you live in while using this application.',
    'No bullying.',
    'No racism.',
    'No sexism.',
    'No anti-semitism.',
    'No homophobia.',
    'No pornography.',
  ]],
  ['Safety & respect', [
    'No threats of violence, and no encouraging others to commit violence.',
    'No harassment, stalking, or repeatedly contacting someone who has asked you to stop.',
    'No hate based on religion, ethnicity, nationality, disability, age, or gender identity.',
    'No content that sexualizes minors in any way. Violations are reported to authorities.',
    'No encouraging or glorifying self-harm or suicide.',
  ]],
  ['Privacy', [
    'No posting other people’s private information (addresses, phone numbers, private photos) without their consent.',
    'No sharing intimate images of anyone without their consent.',
  ]],
  ['Honesty & identity', [
    'No impersonating another person, brand, or organization.',
    'No fake accounts or using multiple accounts to dodge a ban.',
    'No deliberately spreading false information meant to harm or mislead, such as fake emergencies or health hoaxes.',
  ]],
  ['Platform integrity', [
    'No spam, scams, phishing, or pyramid schemes.',
    'No posting malware or malicious links.',
    'No bots or automated posting without permission.',
    'No buying or selling followers, likes, or accounts.',
    'No posting content you don’t own the rights to.',
  ]],
  ['Community conduct', [
    'No graphic violence or gore without a content warning. Gore posted for shock value is not allowed at all.',
    'No selling illegal goods, weapons, or drugs.',
    'No brigading, which means organizing groups to pile on or mass-report a person.',
    'Respect moderator decisions. If you disagree, use the appeal process instead of reposting removed content.',
  ]],
  ['A catch-all closer', [
    'Treat others the way you’d want to be treated. Our moderators may remove content or accounts that go against the spirit of these rules, even when no specific rule covers it.',
  ]],
];

function rules({ viewer }) {
  let n = 0;
  const sections = RULES.map(([title, items]) => `<section class="card rulesec">
      <h2>${esc(title)}</h2>
      <ol start="${n + 1}">${items.map(r => { n++; return `<li id="rule-${n}"><span class="rn">${n}</span><span>${esc(r).replace('the appeal process', '<a href="#appeals">the appeal process</a>')}</span></li>`; }).join('')}</ol>
    </section>`).join('');
  const body = `<main class="page narrow rules">
    <div class="eyebrow"><svg viewBox="-2015 -2000 4030 4030" aria-hidden="true"><path d="m-90 2030 45-863a95 95 0 0 0-111-98l-859 151 116-320a65 65 0 0 0-20-73l-941-762 212-99a65 65 0 0 0 34-79l-186-572 542 115a65 65 0 0 0 73-38l105-247 423 454a65 65 0 0 0 111-57l-204-1052 327 189a65 65 0 0 0 91-27l332-652 332 652a65 65 0 0 0 91 27l327-189-204 1052a65 65 0 0 0 111 57l423-454 105 247a65 65 0 0 0 73 38l542-115-186 572a65 65 0 0 0 34 79l212 99-941 762a65 65 0 0 0-20 73l116 320-859-151a95 95 0 0 0-111 98l45 863z"/></svg> Community rules</div>
    <h1>Rules</h1>
    <p class="sub rulesintro">our-stuff.ca is a place to share what you make and connect with people. To keep it friendly and safe for everyone, these rules apply to your profile, your messages, and everything else you do here.</p>
    ${sections}
    <section class="card rulesec rulesend">
      <h2>If someone breaks the rules</h2>
      <p>Use <b>Report</b> on their profile, or tap a message they sent you and choose <b>⚑ Report message</b>. Reports are private, and our moderators review every one. Depending on what happened, moderators may remove content, send a warning, or suspend an account, for a while or permanently.</p>
    </section>
    <section class="card rulesec rulesend" id="appeals">
      <h2>Appeals</h2>
      <p>If you think a moderator got it wrong, you can appeal. Use the <b>Appeal</b> link on the warning message, or on the page you see if your account is suspended or your network is blocked. Tell us what happened, and a moderator will take another look and reply to you there. If your appeal is accepted, the warning or suspension is withdrawn straight away. You can appeal each decision up to three times.</p>
    </section>
  </main>`;
  return layout({ title: 'Rules — our-stuff.ca', viewer, body });
}

// ── Appeal page (our-stuff.ca/appeal) ─────────────────────────────────────────
function appeal({ viewer, state }) {
  const fmt = d => new Date(d).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
  let inner;
  if (state.error) {
    inner = state.error === 'expired'
      ? `<h1>This appeal link has expired</h1><p class="sub">Appeal links work for 14 days. Visit <a href="/">our-stuff.ca</a> again (or sign in) to get a new one from the suspension page.</p>`
      : `<h1>Nothing to appeal</h1><p class="sub">We couldn’t find that decision. It may already have been withdrawn.</p>`;
  } else {
    const what = state.kind === 'warning' ? 'warning' : state.kind === 'ban' ? 'account suspension' : 'network block';
    const until = state.context.until === 'permanent' ? 'permanently' : state.context.until ? 'until ' + fmt(state.context.until) : '';
    const decision = state.kind === 'warning'
      ? `<p>On ${esc(fmt(state.context.at))}, our moderators sent you this warning:</p><p class="warnmsg">${esc(state.context.text)}</p>`
      : `<p>${state.kind === 'ban' ? 'Your account was suspended' : 'Access from your network was blocked'} ${esc(until)}${state.context.at ? ' on ' + esc(fmt(state.context.at)) : ''}.</p>${state.context.reason ? `<p class="warnmsg">Reason: ${esc(state.context.reason)}</p>` : ''}`;
    const history = state.appeals.map(a => `<div class="aphist ${a.status}">
        <div class="aphead"><b>Your appeal · ${esc(fmt(a.at))}</b><span class="pill ${a.status === 'open' ? '' : a.status === 'overturned' ? 'friend' : 'built'}">${a.status === 'open' ? 'Being reviewed' : a.status === 'overturned' ? 'Accepted' : 'Decision stands'}</span></div>
        <p class="apmsg">${esc(a.message)}</p>
        ${a.status !== 'open' ? `<div class="apreply"><b>Moderator’s reply${a.decidedAt ? ' · ' + esc(fmt(a.decidedAt)) : ''}</b><p>${esc(a.response || (a.status === 'overturned' ? 'We took another look and withdrew this decision.' : 'We took another look and the decision stands.'))}</p></div>` : ''}
      </div>`).join('');
    const form = state.canAppeal ? `<form id="apf" class="apform">
        <h2>${state.appeals.length ? 'Appeal again' : 'Tell us what happened'}</h2>
        <p class="sub">Explain why you think this ${esc(what)} is a mistake. Be specific — a moderator who wasn’t involved will read it. Please check <a href="/rules" target="_blank">our rules</a> first.</p>
        ${state.kind === 'ip' ? `<label>Your email <span class="muted">(so we can reply)</span><input name="email" type="email" required maxlength="200" autocomplete="email"></label>
        <label>Your our-stuff.ca username, if you have one <span class="muted">(optional)</span><input name="username" maxlength="40" autocomplete="username"></label>` : ''}
        <label>Your appeal<textarea name="message" rows="6" minlength="20" maxlength="2000" required placeholder="What happened, and why should we take another look?"></textarea></label>
        <p class="hint bad" id="aperr"></p>
        <button class="btn primary" id="apgo">Send appeal</button>
      </form>`
      : !state.active ? `<div class="apnote ok">✅ This ${esc(what)} has been withdrawn — there’s nothing more to do.</div>`
      : state.appeals.some(a => a.status === 'open') ? `<div class="apnote">Our moderators are reviewing your appeal. Their reply will appear on this page${state.kind === 'warning' ? ', and you’ll see it next time you visit our-stuff.ca' : ''}.${state.token ? ' Bookmark this page to check back.' : ''}</div>`
      : `<div class="apnote">You’ve used all ${state.appeals.length} appeals for this decision.</div>`;
    inner = `<div class="eyebrow">Appeal</div><h1>Appeal your ${esc(what)}</h1>${decision}${history ? `<div class="aplist">${history}</div>` : ''}${form}`;
  }
  const body = `<main class="page narrow rules appeal"><div class="card rulesec">${inner}</div></main>`;
  const script = `
  const f = document.getElementById('apf');
  if (f) f.addEventListener('submit', async e => {
    e.preventDefault(); const err = document.getElementById('aperr'), b = document.getElementById('apgo'); err.textContent = ''; b.disabled = true;
    try {
      await OS.api('POST', '/api/appeals', { t: ${json(state.token || null)}, warningId: ${json(state.warningId || null)}, message: f.message.value, email: f.email ? f.email.value : '', username: f.username ? f.username.value : '' });
      location.reload();
    } catch (x) { err.textContent = x.message; b.disabled = false; }
  });`;
  return layout({ title: 'Appeal — our-stuff.ca', viewer, body, script });
}

// ── Pages and businesses ──────────────────────────────────────────────────────
const KIND_TXT = {
  page: { one: 'page', many: 'pages', Title: 'Pages', path: '/pages', blurb: 'Pages people made for their projects, clubs, art and Flash2 apps.' },
  business: { one: 'business', many: 'businesses', Title: 'Businesses', path: '/business', blurb: 'Local shops, makers and services — find them, follow them and get in touch.' },
  game: { one: 'game', many: 'games', Title: 'Games', path: '/games', blurb: 'Games made by people all around — each one designed by AI from a member’s idea, and playable right here.', a: 'a game', create: 'Make a game' },
  article: { one: 'article', many: 'articles', Title: 'Articles', path: '/articles', blurb: 'Stories, guides and thoughts from people all around — each one an interactive Flash2 read.', a: 'an article', create: 'Write an article' },
};
function pageDirectory({ viewer, kind, categories, category }) {
  const K = KIND_TXT[kind], other = kind === 'page' ? 'business' : 'page';
  const body = `<main class="page">
    <div class="dirhead"><div><h1>${K.Title}</h1><p class="sub">${esc(K.blurb)}</p></div>
      <a class="btn primary" href="${viewer ? K.path + '/new' : '/login?return=' + encodeURIComponent(K.path + '/new')}">${K.create ? (kind === 'game' ? '🎮 ' : '✍️ ') + K.create : '+ Create a ' + K.one}</a></div>
    <form class="bigsearch" id="ds" style="margin-top:18px">${ICON_SEARCH}<input name="q" type="search" placeholder="Search ${K.many}" aria-label="Search ${K.many}" autocomplete="off"></form>
    ${kind === 'business' || kind === 'game' ? `<div class="chips" id="cats"><button class="chip${category ? '' : ' on'}" data-cat="">All</button>${categories.map(c => `<button class="chip${c === category ? ' on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
    <section class="section"><div class="grid" id="dir"><div class="card empty" style="grid-column:1/-1">Loading…</div></div></section>
    <p class="sub" style="margin-top:26px">Looking for ${KIND_TXT[other].many}? <a href="${KIND_TXT[other].path}">Browse ${KIND_TXT[other].many} →</a></p>
  </main>`;
  const script = `
  const KIND = ${json(kind)}; let cat = ${json(category || '')}, q = '', seq = 0;
  const dir = document.getElementById('dir');
  function card(p) {
    const logo = p.logo ? '<img class="plogo" src="' + OS.esc(p.logo) + '" alt="">' : '<span class="plogo">' + OS.esc((p.name.trim()[0] || '?').toUpperCase()) + '</span>';
    return '<a class="card pcard" href="' + OS.esc(p.url) + '"><div class="prow">' + logo + '<div style="min-width:0"><div class="pname">' + OS.esc(p.name) + '</div>' +
      '<div class="puser">' + (p.category ? OS.esc(p.category) + ' · ' : '') + 'by @' + OS.esc(p.owner ? p.owner.username : '?') + '</div></div></div>' +
      (p.description ? '<p class="pdesc">' + OS.esc(p.description) + '</p>' : '') +
      '<div class="pmeta"><span class="plikes">♥ ' + (p.likes || 0) + '</span>' + (KIND === 'article' ? '<span>' + (p.minutes || 1) + ' min read</span>' : KIND === 'game' ? '<span>🎮 play</span>' : '<span>' + p.followers + ' follower' + (p.followers === 1 ? '' : 's') + '</span>') +
      '<span>' + p.views + ' view' + (p.views === 1 ? '' : 's') + '</span>' + (p.ready ? '' : '<span>coming soon</span>') + '</div></a>';
  }
  async function load() {
    const my = ++seq, j = await OS.api('GET', '/api/pages?kind=' + KIND + '&q=' + encodeURIComponent(q) + '&category=' + encodeURIComponent(cat)); if (my !== seq) return;
    dir.innerHTML = j.length ? j.map(card).join('') : '<div class="card empty" style="grid-column:1/-1">' + (q || cat ? 'Nothing matches.' : 'None yet — be the first!') + '</div>';
  }
  document.getElementById('ds').addEventListener('submit', e => { e.preventDefault(); });
  let t; document.querySelector('#ds input').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { q = e.target.value.trim(); load(); }, 250); });
  const cats = document.getElementById('cats');
  if (cats) cats.addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (!b) return; cat = b.dataset.cat; cats.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === b)); history.replaceState(null, '', cat ? '?category=' + encodeURIComponent(cat) : location.pathname); load(); });
  load();`;
  return layout({ title: K.Title + ' — our-stuff.ca', viewer, body, script });
}

// "Build it from my website" — shared by the profile builder and the page / business editor.
// The AI reads the site (lib/siteScan.js) and uses its words and pictures.
function siteField(value, suggest, what) {
  return `<div class="aisite"><label for="aiSite">🌐 <b>Build it from your website</b> <span class="sub">· optional — the AI reads it and uses its words and pictures</span></label>
    <div class="aisiterow"><input id="aiSite" type="url" inputmode="url" autocomplete="url" maxlength="300" placeholder="yourwebsite.com" value="${esc(value)}" aria-describedby="aiSiteHelp">
      ${suggest && !value ? `<button type="button" class="btn small" id="aiSiteUse" data-url="${esc(suggest)}">Use ${esc(suggest.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '').slice(0, 40))}</button>` : ''}</div>
    <span class="hint" id="aiSiteHelp">We read the home page and a few others (about, menu, services, contact…). With a website you can leave the description short — the AI fills in your ${esc(what)} from it.</span></div>`;
}
const SITE_JS = `
  const siteIn = document.getElementById('aiSite'), siteUse = document.getElementById('aiSiteUse');
  if (siteUse) siteUse.onclick = () => { siteIn.value = siteUse.dataset.url; siteUse.remove(); siteIn.dispatchEvent(new Event('input')); };
  const siteVal = () => (siteIn ? siteIn.value.trim() : '');
  const siteOk = () => !siteVal() || /^(https?:\\/\\/)?[^\\s\\/.]+(\\.[^\\s\\/.]+)+(\\/\\S*)?$/i.test(siteVal());`;

function pageEditor({ viewer, kind, page, categories, days, mce, cost }) {
  const K = KIND_TXT[kind], biz = kind === 'business', info = page ? page.info : { hours: [] };
  const hoursRows = days.map((d, i) => { const h = (info.hours || []).find(x => x.day === i) || {};
    return `<div class="hrow" data-day="${i}"><span>${esc(d)}</span><input type="time" name="open" value="${esc(h.open || '')}" aria-label="${esc(d)} opens"><span>–</span><input type="time" name="close" value="${esc(h.close || '')}" aria-label="${esc(d)} closes"><label><input type="checkbox" name="closed"${h.closed ? ' checked' : ''}> Closed</label></div>`; }).join('');
  const bizFields = biz ? `
      <section class="card esec"><h2>Business details</h2><p class="sub">Shown on an info card above your page.</p>
        <div class="logorow"><span class="plogo lg" id="logoPrev">${info.logo ? `<img src="${esc(info.logo)}" alt="">` : esc((page ? page.name : '?').trim()[0] || '?')}</span>
          ${page ? `<label class="btn">Upload logo<input type="file" accept="image/*" hidden id="logoIn"></label>` : '<span class="sub">You can add a logo after creating it.</span>'}</div>
        <label>Category<select name="category">${categories.map(c => `<option${c === info.category ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <label>Address<input name="address" maxlength="200" value="${esc(info.address || '')}" placeholder="123 Water St, Halifax, NS"></label>
        <div class="two"><label>Phone<input name="phone" maxlength="40" value="${esc(info.phone || '')}" placeholder="902-555-0123"></label>
          <label>Website<input name="website" maxlength="200" value="${esc(info.website || '')}" placeholder="example.com"></label></div>
        <label>Public email <span class="muted">(optional — the contact form works without it)</span><input name="email" type="email" maxlength="200" value="${esc(info.email || '')}"></label>
        <label>Opening hours <span class="muted">(leave a day empty to not show it)</span></label><div class="hours">${hoursRows}</div>
      </section>` : '';
  const contentSec = page ? `
      <section class="card esec"><h2>What your ${K.one} shows</h2><p class="sub">Pick one of your Flash2 apps or a page you built in Magic Cat Engine — you can switch any time.</p>
        <div class="srcopts">
          <label class="srcopt"><input type="radio" name="source" value="flash"${page.content.source === 'flash' ? ' checked' : ''}><b>⚡ A Flash2 app</b><span>Plays full-width on your ${K.one}.</span></label>
          <label class="srcopt"><input type="radio" name="source" value="project"${page.content.source === 'project' ? ' checked' : ''}><b>🐈 A Magic Cat Engine page</b><span>Any page you built or made with AI in the editor.</span></label>
          <label class="srcopt"><input type="radio" name="source" value="none"${page.content.source === 'none' ? ' checked' : ''}><b>Nothing yet</b><span>${biz ? 'Just the info card for now.' : 'Shows “coming soon”.'}</span></label>
        </div>
        <div id="pickFlash" class="picker" hidden><label>App<select name="movieId"></select></label>
          <label>On phones <span style="color:var(--dim);font-weight:400">(optional — a phone-shaped one to show there instead)</span><select name="phoneMovieId"></select></label><a href="/apps/new" target="_blank">Make a new Flash2 app ↗</a></div>
        <div id="pickProject" class="picker" hidden><label>Magic Cat Engine page<select name="projectId"></select></label><a href="${esc(mce)}/develop/${esc(viewer.username)}" target="_blank" rel="noopener">Build one in Magic Cat Engine ↗</a></div>
        <button type="button" class="linkbtn" id="refresh">↻ Refresh my apps and pages</button>
      </section>` : '';
  const aiTpl = biz
    ? 'What we do: [e.g. family bakery — sourdough, pastries and custom cakes]\nOur story: [a few sentences in your own words]\nShow off: [your menu, services, products or specials]\nLinks: [Instagram, Facebook…]\nStyle: [e.g. warm and rustic · bold and modern · bright and playful]'
    : 'What it’s about: [e.g. a Saturday hiking club in Cape Breton]\nThe story: [a few sentences in your own words]\nShow off: [events, projects, highlights, how to join]\nLinks: [Instagram, website…]\nStyle: [e.g. outdoorsy and earthy · neon and bold · soft pastels]';
  const aiSec = `
      <section class="card esec aibuild" id="aisec"><div class="aihead"><span class="aispark" aria-hidden="true">✨</span><h2>${page && page.content.source !== 'none' ? 'Rebuild it with AI' : 'Build it with AI'} <span class="muted" style="font-weight:400;font-size:15px">· optional</span></h2></div>
        <p class="sub">Describe your ${K.one} and the AI turns it into an animated <b>Flash2 movie</b> — an intro, your story, your ${biz ? 'menu or services' : 'highlights'}, a mini-game and a contact form, with a phone version too.${biz ? ' Your address, phone and hours from below are added automatically.' : ''}${page && page.content.source !== 'none' ? ' It replaces what your ' + K.one + ' shows now (your old movies stay in Flash2).' : ''}</p>
        <label for="aiPrompt" class="sr">Describe your ${K.one}</label>
        <textarea id="aiPrompt" rows="6" maxlength="2000" spellcheck="true" data-tpl="${esc(aiTpl)}">${esc((page && page.aiPrompt) || aiTpl)}</textarea>
        ${siteField((page && page.aiMedia && page.aiMedia.website) || '', info.website || '', K.one)}
        <div class="aiatt four" id="aiAtt">
          <div class="aislot" data-k="style"><b>🎨 Style picture</b><span>A photo of a painting, a poster${biz ? ', your shop sign' : ''}… the AI takes its colours and mood.</span><div class="aiitems"></div>
            <label class="btn small">Add a picture<input type="file" accept="image/*" hidden></label></div>
          <div class="aislot" data-k="images"><b>🖼 Photos</b><span>Up to 8 — shown in a gallery, with captions.</span><div class="aiitems"></div>
            <label class="btn small">Add photos<input type="file" accept="image/*" multiple hidden></label></div>
          <div class="aislot" data-k="audio"><b>🎵 Music</b><span>Up to 3 tracks (MP3, M4A, WAV, OGG), with play buttons.</span><div class="aiitems"></div>
            <label class="btn small">Add music<input type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg" multiple hidden></label></div>
          <div class="aislot" data-k="video"><b>🎬 Videos</b><span>Up to 2 (MP4, MOV or WebM, 100 MB each)${biz ? ' — a tour, a how-it’s-made, an ad' : ''} — tap to play.</span><div class="aiitems"></div>
            <label class="btn small">Add videos<input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" multiple hidden></label></div>
        </div>
        <p class="hint" id="aiUp"></p>
        <div class="aiprog" id="aiProg" hidden><i></i></div><p class="hint" id="aiStep"></p>
        <div class="aiacts">${page ? `<button type="button" class="btn primary" id="aiGo">✨ Build with AI</button>` : ''}<span class="hint" id="aiHint">${page ? '' : 'Leave it as is to skip'}</span></div>
      </section>`;
  const body = `<main class="page narrow peditor">
    <p><a class="sub" href="${page ? esc(page.url) : K.path}">← ${page ? 'Back to ' + esc(page.name) : K.Title}</a></p>
    <h1>${page ? 'Edit ' + esc(page.name) : 'Create a ' + K.one}</h1>
    ${page ? '' : `<p class="sub">${biz ? 'Give your business its own page on our-stuff.ca, with an info card, a contact form, followers and a spot in the business directory.' : 'Make a page for a project, a club, your art or a Flash2 app.'}</p>`}
    <form id="pf" novalidate>
      <section class="card esec"><h2>Basics</h2>
        <label>Name<input name="name" maxlength="80" required value="${page ? esc(page.name) : ''}" placeholder="${biz ? 'Maple Street Bakery' : 'Harbour Paintings'}"></label>
        ${page ? `<p class="sub addr">Address: <a href="${esc(page.url)}">our-stuff.ca${esc(page.url)}</a></p>`
          : `<label>Address<div class="slugrow"><span>our-stuff.ca${K.path}/</span><input name="slug" maxlength="40" required autocapitalize="none" spellcheck="false"></div></label><p class="hint" id="slugHint"></p>`}
        <label>${biz ? 'About the business' : 'Short description'} <span class="sub" style="font-weight:400">· add #hashtags so people can find it</span><textarea name="description" rows="3" maxlength="600" placeholder="${biz ? 'Fresh sourdough and pastries every morning since 2015.' : 'What is this page about?'}">${esc(info.description || '')}</textarea></label>
      </section>
      ${page ? aiSec + contentSec + bizFields : bizFields + aiSec}
      <p class="hint bad" id="err"></p>
      <div class="eacts"><button class="btn primary" id="save">${page ? 'Save' : 'Create ' + K.one}</button>${page ? '' : `<span class="sub costline">${esc(cost || '')}${cost && cost !== 'Free for admins' ? ' · <a href="/plan" target="_blank">Your plan</a>' : ''}</span>`}${page ? `<a class="btn ghost" href="${esc(page.url)}">View ${K.one}</a><button type="button" class="linkbtn danger" id="del">Delete ${K.one}</button>` : ''}</div>
    </form>
  </main>`;
  const script = `
  const KIND = ${json(kind)}, PAGE = ${json(page)}, BIZ = ${json(biz)};
  const f = document.getElementById('pf'), err = document.getElementById('err');
  function infoFromForm() {
    const i = { description: f.description.value };
    if (!BIZ) return i;
    ['category', 'address', 'phone', 'website', 'email'].forEach(k => { i[k] = f[k].value; });
    i.hours = [...document.querySelectorAll('.hrow')].map(r => ({ open: r.querySelector('[name=open]').value, close: r.querySelector('[name=close]').value, closed: r.querySelector('[name=closed]').checked }));
    return i;
  }
  if (!PAGE) {
    // address follows the name until they edit it themselves
    let touched = false, t; const hint = document.getElementById('slugHint');
    const slugify = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    f.name.addEventListener('input', () => { if (!touched) { f.slug.value = slugify(f.name.value); check(); } });
    f.slug.addEventListener('input', () => { touched = true; f.slug.value = f.slug.value.toLowerCase(); check(); });
    function check() { clearTimeout(t); t = setTimeout(async () => { const s = f.slug.value; if (!s) { hint.textContent = ''; return; }
      const j = await OS.api('GET', '/api/pages/check?kind=' + KIND + '&slug=' + encodeURIComponent(s)).catch(() => ({}));
      hint.textContent = j.ok ? '✓ our-stuff.ca' + (KIND === 'business' ? '/business/' : '/pages/') + s + ' is available' : (j.problem || ''); hint.className = 'hint ' + (j.ok ? 'good' : 'bad'); }, 300); }
  }
  if (PAGE) {
    const pickF = document.getElementById('pickFlash'), pickP = document.getElementById('pickProject');
    function showPick() { const s = (f.querySelector('[name=source]:checked') || {}).value; pickF.hidden = s !== 'flash'; pickP.hidden = s !== 'project'; }
    f.addEventListener('change', e => { if (e.target.name === 'source') showPick(); });
    async function sources() {
      const j = await OS.api('GET', '/api/pages/sources');
      f.movieId.innerHTML = j.movies.length ? j.movies.map(m => '<option value="' + m.id + '"' + (m.id === PAGE.content.movieId ? ' selected' : '') + '>' + OS.esc(m.name) + (m.published ? '' : ' (will be published)') + '</option>').join('') : '<option value="">You have no Flash2 apps yet</option>';
      f.phoneMovieId.innerHTML = '<option value="">Same as above</option>' + j.movies.map(m => '<option value="' + m.id + '"' + (m.id === PAGE.content.phoneMovieId ? ' selected' : '') + '>' + OS.esc(m.name) + (m.published ? '' : ' (will be published)') + '</option>').join('');
      f.projectId.innerHTML = j.projects.length ? j.projects.map(p => '<option value="' + p.id + '"' + (p.id === PAGE.content.projectId ? ' selected' : '') + '>' + OS.esc(p.name) + (p.isProfile ? ' (your profile)' : '') + (p.ai ? ' ✨' : '') + '</option>').join('') : '<option value="">You have no Magic Cat Engine pages yet</option>';
    }
    document.getElementById('refresh').onclick = () => sources().then(() => OS.toast('Lists updated'));
    sources(); showPick();
    const logoIn = document.getElementById('logoIn');
    if (logoIn) logoIn.addEventListener('change', async () => {
      if (!logoIn.files[0]) return; OS.toast('Uploading logo…');
      try { const j = await mceUploadPhoto('/api/pages/' + PAGE.id + '/logo', logoIn.files[0], { 'X-OurStuff': '1' }); document.getElementById('logoPrev').innerHTML = '<img src="' + OS.esc(j.logo) + '" alt="">'; OS.toast('Logo updated'); }
      catch (x) { OS.toast(x.message); } logoIn.value = '';
    });
    const del = document.getElementById('del');
    del.onclick = async () => {
      if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Click again to delete for good'; setTimeout(() => { delete del.dataset.sure; del.textContent = 'Delete ' + (BIZ ? 'business' : 'page'); }, 4000); return; }
      await OS.api('DELETE', '/api/pages/' + PAGE.id); location.href = BIZ ? '/business' : '/pages';
    };
  }
  // ── Build it with AI ──
  const aiTa = document.getElementById('aiPrompt'), AI_START = aiTa.dataset.tpl, aiHint = document.getElementById('aiHint');
  ${SITE_JS}
  aiTa.addEventListener('click', () => { // click a [placeholder] to select it, ready to type over
    const v = aiTa.value, p = aiTa.selectionStart, a = v.lastIndexOf('[', p), b = v.indexOf(']', a);
    if (a !== -1 && b !== -1 && a < p && p <= b + 1 && v.lastIndexOf(']', p - 1) < a) aiTa.setSelectionRange(a, b + 1);
  });
  // ── attachments: a style picture, photos and music (kept with the page, so a rebuild keeps them) ──
  const ATT_MAX = { style: 1, images: 8, audio: 3, video: 2 }, upMsg = document.getElementById('aiUp');
  const saved = PAGE && PAGE.aiMedia;
  const att = { style: saved && saved.style || null, images: (saved && saved.images || []).map(i => ({ url: i.url, name: i.name })), audio: (saved && saved.audio || []).map(a => ({ url: a.url, name: a.name })),
    video: (saved && saved.video || []).map(v => ({ url: v.url, name: v.name, w: v.w, h: v.h })) };
  let uploading = 0;
  const hasAtt = () => !!(att.style || att.images.length || att.audio.length || att.video.length);
  function renderAtt() {
    document.querySelectorAll('.aislot').forEach(s => {
      const k = s.dataset.k, list = k === 'style' ? (att.style ? [att.style] : []) : att[k];
      const rm = i => '<button type="button" class="airm" data-rm="' + k + ':' + i + '" title="Remove">×</button>';
      s.querySelector('.aiitems').innerHTML = list.map((a, i) => k === 'audio'
        ? '<div class="aitrack">🎵 ' + OS.esc(a.name) + rm(i) + '</div>'
        : k === 'video' ? '<div class="aivid"><video src="' + OS.esc(a.url) + '#t=0.5" muted playsinline preload="metadata"></video><em>🎬 ' + OS.esc(a.name) + '</em>' + rm(i) + '</div>'
        : '<div class="aithumb"><img src="' + OS.esc(a.url) + '" alt="' + OS.esc(a.name) + '" title="' + OS.esc(a.name) + '">' + rm(i) + '</div>').join('');
      s.querySelector('label').style.display = list.length >= ATT_MAX[k] ? 'none' : '';
    });
  }
  document.getElementById('aiAtt').addEventListener('click', e => {
    const b = e.target.closest('[data-rm]'); if (!b) return;
    const p = b.dataset.rm.split(':'); if (p[0] === 'style') att.style = null; else att[p[0]].splice(+p[1], 1);
    renderAtt();
  });
  // photos are shrunk in the browser first (max 1600px, or 1280px for the style picture) — quicker to send, cheaper for the AI to look at
  function shrink(file, max) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(b => b ? resolve(b) : reject(new Error('Could not read that image')), 'image/jpeg', 0.88);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file isn’t an image this browser can open')); };
      img.src = url;
    });
  }
  // a video's picture size (the movie lays it out by it)
  function videoSize(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file), v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
      v.onloadedmetadata = () => { URL.revokeObjectURL(url); v.videoWidth ? resolve({ w: v.videoWidth, h: v.videoHeight }) : reject(new Error('“' + file.name + '” has no picture — is it an audio file?')); };
      v.onerror = () => { URL.revokeObjectURL(url); reject(new Error('“' + file.name + '” isn’t a video this browser can play — try an MP4')); };
      v.src = url;
    });
  }
  function sendVideo(file, bar) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open('POST', '/api/pages/ai-file?kind=video&name=' + encodeURIComponent(file.name));
      x.setRequestHeader('X-OurStuff', '1'); x.setRequestHeader('Content-Type', file.type || 'video/mp4');
      x.upload.onprogress = e => { if (e.lengthComputable && bar) bar.style.width = Math.round(e.loaded / e.total * 100) + '%'; };
      x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch (e) {} x.status < 300 ? resolve(j) : reject(new Error(j.error || 'Upload failed')); };
      x.onerror = () => reject(new Error('Upload failed — check your connection'));
      x.send(file);
    });
  }
  async function sendFile(k, file, slot) {
    if (k === 'video') {
      if (file.size > 100 * 1024 * 1024) throw new Error('“' + file.name + '” is over 100 MB');
      const sz = await videoSize(file);
      const prog = document.createElement('div'); prog.className = 'aiprogfile'; prog.innerHTML = '<i></i>'; slot.querySelector('.aiitems').after(prog);
      try { return Object.assign(await sendVideo(file, prog.firstChild), sz); } finally { prog.remove(); }
    }
    const audio = k === 'audio';
    if (audio && file.size > 20 * 1024 * 1024) throw new Error('“' + file.name + '” is over 20 MB');
    const body = audio ? file : await shrink(file, k === 'style' ? 1280 : 1600);
    const r = await fetch('/api/pages/ai-file?kind=' + (audio ? 'audio' : 'image') + '&name=' + encodeURIComponent(file.name), { method: 'POST', credentials: 'same-origin',
      headers: { 'X-OurStuff': '1', 'Content-Type': audio ? (file.type || 'application/octet-stream') : 'image/jpeg' }, body });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Upload failed');
    return j;
  }
  document.querySelectorAll('.aislot input[type=file]').forEach(inp => inp.addEventListener('change', async () => {
    const k = inp.closest('.aislot').dataset.k, room = ATT_MAX[k] - (k === 'style' ? (att.style ? 1 : 0) : att[k].length);
    const files = [...inp.files].slice(0, room); inp.value = ''; if (!files.length) return;
    uploading++; upMsg.className = 'hint'; upMsg.textContent = 'Uploading ' + files.length + (files.length > 1 ? ' files…' : ' file…');
    const problems = [];
    for (const f of files) {
      if (files.length > 1 || k === 'video') upMsg.textContent = 'Uploading ' + f.name + '…';
      try { const j = await sendFile(k, f, inp.closest('.aislot')); if (k === 'style') att.style = j; else att[k].push(j); renderAtt(); }
      catch (x) { problems.push(x.message); }
    }
    uploading--; upMsg.textContent = problems.join(' · '); upMsg.className = 'hint' + (problems.length ? ' bad' : '');
  }));
  renderAtt();
  // only the lines they actually filled in count (or attachments on their own)
  const aiWanted = () => hasAtt() || !!siteVal() || (aiTa.value.trim() !== AI_START.trim() && aiTa.value.split('\\n').some(l => l.indexOf('[') === -1 && l.split(':').slice(1).join(':').trim().length > 2));
  OS.api('GET', '/api/pages/ai-quota').then(q => {
    if (q.unlimited) return;
    aiHint.textContent = q.text + (PAGE ? '' : ' · leave it as is to skip');
  }, () => {});
  async function runAI(id) {
    const prog = document.getElementById('aiProg'), bar = prog.firstElementChild, step = document.getElementById('aiStep');
    const steps = ['Reading your description…', 'Choosing colours and fonts…', 'Writing your story…', 'Animating your Flash2 intro…', 'Designing your mini-game…', 'Making a phone version…', 'Almost there…'];
    if (att.style) steps.unshift('Studying your style picture…');
    if (att.images.length) steps.splice(3, 0, 'Placing your photos…');
    if (att.audio.length) steps.splice(steps.length - 1, 0, 'Adding your music…');
    if (att.video.length) steps.splice(steps.length - 1, 0, 'Adding your videos…');
    if (siteVal()) steps.unshift('Reading your website…', 'Picking the best pictures from your website…');
    prog.hidden = false; aiTa.disabled = true; const t0 = Date.now();
    const timer = setInterval(() => { const s = (Date.now() - t0) / 1000; bar.style.width = Math.min(92, 4 + s * 3) + '%'; step.textContent = steps[Math.min(steps.length - 1, Math.floor(s / 4))]; }, 400);
    try { const j = await OS.api('POST', '/api/pages/' + id + '/ai', { prompt: aiTa.value === AI_START ? '' : aiTa.value, media: Object.assign({}, att, { website: siteVal() }) }); bar.style.width = '100%'; step.textContent = '✓ Done — opening your ' + (BIZ ? 'business' : 'page') + '…'; return j; }
    finally { clearInterval(timer); }
  }
  function aiFailed(x) { document.getElementById('aiProg').hidden = true; aiTa.disabled = false; const s = document.getElementById('aiStep'); s.textContent = x.message; s.className = 'hint bad'; }
  const aiGo = document.getElementById('aiGo');
  if (aiGo) aiGo.onclick = async () => {
    if (uploading) { aiFailed(new Error('Just a moment — your files are still uploading.')); return; }
    if (!siteOk()) { aiFailed(new Error('That website address doesn’t look right — try something like example.com')); siteIn.focus(); return; }
    if (!aiWanted()) { aiFailed(new Error('Fill in a few of the [brackets] first — or give the AI your website to read.')); return; }
    aiGo.disabled = true; document.getElementById('save').disabled = true; document.getElementById('aiStep').className = 'hint';
    try {
      await OS.api('PUT', '/api/pages/' + PAGE.id, { name: f.name.value, info: infoFromForm() }); // the AI uses their latest details
      const j = await runAI(PAGE.id); location.href = j.url;
    } catch (x) { aiFailed(x); aiGo.disabled = false; document.getElementById('save').disabled = false; }
  };
  f.addEventListener('submit', async e => {
    e.preventDefault(); err.textContent = '';
    if (uploading) { err.textContent = 'Just a moment — your files are still uploading.'; return; }
    const b = document.getElementById('save'); b.disabled = true;
    try {
      if (!PAGE) {
        const wantAI = aiWanted();
        const j = await OS.api('POST', '/api/pages', { kind: KIND, name: f.name.value, slug: f.slug.value, info: infoFromForm(), ai: wantAI ? { prompt: aiTa.value === AI_START ? '' : aiTa.value, media: Object.assign({}, att, { website: siteVal() }) } : null });
        if (wantAI) {
          b.textContent = 'Building with AI…';
          try { const a = await runAI(j.page.id); location.href = a.url; }
          catch (x) { aiFailed(x); const on = () => { location.href = j.edit; }; if (x.pay) OS.paywallClosed = on; else setTimeout(on, 3500); } // it's created — retry from its settings
          return;
        }
        location.href = j.edit; return;
      }
      const src = (f.querySelector('[name=source]:checked') || {}).value || 'none';
      const j = await OS.api('PUT', '/api/pages/' + PAGE.id, { name: f.name.value, info: infoFromForm(), content: { source: src, movieId: f.movieId.value, phoneMovieId: f.phoneMovieId.value, projectId: f.projectId.value } });
      OS.toast('Saved'); setTimeout(() => { location.href = j.url; }, 500);
    } catch (x) { err.textContent = x.message; b.disabled = false; }
  });`;
  return layout({ title: (page ? 'Edit ' + page.name : 'Create a ' + K.one) + ' — our-stuff.ca', viewer, body, script });
}

// ── Games: describe one; Claude designs it as a Flash2 game, test-plays it and it goes live ──
const GAME_IDEAS = ['A frog hops across a busy highway and a river of logs to get home',
  'Defend the moon from falling asteroids that split into smaller pieces', 'A cat on a skateboard jumps over garbage cans and collects fish',
  'Match three maple leaves in a row before the timer runs out', 'A lighthouse keeper guides boats past rocks in a storm', 'Pop the balloons but never the bees'];
function gameEditor({ viewer, cost }) {
  const body = `<main class="page narrow peditor gameeditor">
    <p><a class="sub" href="/games">← Games</a></p>
    <h1>Make a game</h1>
    <p class="sub">Describe the game you want and Claude designs it as a <b>Flash2</b> game — graphics, sounds, controls for keyboard <b>and</b> touch, a title screen and a high score. It test-plays it and fixes bugs before it goes live. You can ask for changes afterwards.</p>
    <form id="gf" novalidate>
      <section class="card esec"><h2>Your idea</h2>
        <label>What’s the game?<textarea name="prompt" rows="6" maxlength="2000" required placeholder="A penguin slides down a snowy mountain, dodging trees and collecting fish. It gets faster and faster…"></textarea></label>
        <div class="gideas"><span class="sub">Need an idea?</span>${GAME_IDEAS.map(i => `<button type="button" class="chip" data-idea="${esc(i)}">${esc(i.split(' ').slice(0, 5).join(' '))}…</button>`).join('')}</div>
        <p class="hint">Say who you play, what you do, how you win or lose, and the look you want. The more you describe, the better it gets.</p>
      </section>
      <section class="card esec"><h2>Name &amp; address</h2>
        <label>Name<input name="name" maxlength="60" required placeholder="Penguin Slide"></label>
        <label>Address<div class="slugrow"><span>our-stuff.ca/games/</span><input name="slug" maxlength="40" required autocapitalize="none" spellcheck="false"></div></label><p class="hint" id="slugHint"></p>
      </section>
      <p class="hint bad" id="err"></p>
      <div class="eacts"><button class="btn primary" id="go">🎮 Make my game</button><span class="sub costline">${esc(cost || '')}${cost && cost !== 'Free for admins' ? ' · <a href="/plan" target="_blank">Your plan</a>' : ''}</span></div>
      <p class="hint">It takes a few minutes, and up to 10 AI changes afterwards are included.</p>
    </form>
  </main>`;
  const script = `
  const f = document.getElementById('gf'), err = document.getElementById('err');
  document.querySelector('.gideas').addEventListener('click', e => { const b = e.target.closest('[data-idea]'); if (!b) return; f.prompt.value = b.dataset.idea + '.'; f.prompt.focus(); });
  let touched = false, t; const hint = document.getElementById('slugHint');
  const slugify = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  f.name.addEventListener('input', () => { if (!touched) { f.slug.value = slugify(f.name.value); check(); } });
  f.slug.addEventListener('input', () => { touched = true; f.slug.value = f.slug.value.toLowerCase(); check(); });
  function check() { clearTimeout(t); t = setTimeout(async () => { const s = f.slug.value; if (!s) { hint.textContent = ''; return; }
    const j = await OS.api('GET', '/api/pages/check?kind=game&slug=' + encodeURIComponent(s)).catch(() => ({}));
    hint.textContent = j.ok ? '✓ our-stuff.ca/games/' + s + ' is available' : (j.problem || ''); hint.className = 'hint ' + (j.ok ? 'good' : 'bad'); }, 300); }
  const GO = document.getElementById('go').textContent;
  f.addEventListener('submit', async e => {
    e.preventDefault(); err.textContent = '';
    if (f.prompt.value.trim().length < 15) { err.textContent = 'Describe your game a little more — what do you do, and how do you win?'; f.prompt.focus(); return; }
    if (f.name.value.trim().length < 2) { err.textContent = 'Give your game a name.'; f.name.focus(); return; }
    const go = document.getElementById('go'); go.disabled = true; go.textContent = 'Starting…';
    try { const j = await OS.api('POST', '/api/games', { name: f.name.value, slug: f.slug.value, prompt: f.prompt.value }); location.href = j.url; }
    catch (x) { err.textContent = x.message; go.disabled = false; go.textContent = GO; }
  });`;
  return layout({ title: 'Make a game — our-stuff.ca', viewer, body, script });
}

function gameView({ viewer, mine, game, owner, src }) {
  const g = game, fmt = n => Number(n || 0).toLocaleString('en-CA');
  const when = new Date(g.createdAt).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Halifax' });
  const building = g.status === 'building', failed = g.status === 'failed';
  const progress = `<section class="card gbuild" id="gbuild"${building ? '' : ' hidden'}><div class="gspin" aria-hidden="true">🎮</div><div><h2>${g.ready ? 'Making your change…' : 'Making your game…'}</h2>
      <p class="sub" id="gstep">${esc(g.step || 'Designing your game…')}</p><div class="aiprog"><i id="gbar"></i></div>
      <p class="hint">This takes a few minutes — Claude designs it, test-plays it and fixes any bugs it finds. You can leave this page; we’ll let you know when it’s ready.</p></div></section>`;
  const failBox = failed ? `<section class="card gfail"><b>${g.ready ? 'That change didn’t work out' : 'Your game couldn’t be made'}</b><p>${esc(g.error)}</p>
      ${mine ? `<button class="btn primary" id="retry">${g.ready ? 'OK' : '↻ Try again'}</button>` : ''}</section>` : '';
  const player = g.ready && src ? `<div class="pframe isflash gframe"><div class="bar"><span>🎮 Click or tap the game to play</span><span><button type="button" class="linkbtn" id="fs">⛶ Full screen</button> · <a href="${esc(src)}" target="_blank" rel="noopener">Open on its own ↗</a></span></div>
      <iframe id="gplay" src="${esc(src)}" title="${esc(g.name)} — game" allow="autoplay; fullscreen" allowfullscreen></iframe></div>
      ${g.howToPlay ? `<div class="card ghow"><b>How to play</b><span>${esc(g.howToPlay)}</span></div>` : ''}${tagRow(g.tags)}` : '';
  const tools = mine && g.ready ? `<section class="card esec gtools"><h2>✨ Change it with AI</h2><p class="sub">Say what you’d like different — “make it harder”, “add a boss at level 5”, “make the frog purple”. Each game comes with 10 AI changes.</p>
      <textarea id="chg" rows="3" maxlength="1500" placeholder="Make the cars faster after level 3, and add a timer"></textarea>
      <div class="eacts"><button class="btn primary" id="chgGo"${building ? ' disabled' : ''}>Change it</button>${g.canUndo ? '<button class="btn ghost" id="undo">↶ Undo the last change</button>' : ''}<button type="button" class="linkbtn danger" id="del">Delete game</button></div>
      ${g.changes.length ? `<p class="hint">Recent changes: ${g.changes.slice().reverse().map(c => '“' + esc(c.request.slice(0, 80)) + '”').join(' · ')}</p>` : ''}
      <p class="hint" style="margin-top:8px">Your idea: “${esc(g.prompt.slice(0, 300))}”</p></section>` : mine && !g.ready && !building ? `<div class="eacts" style="margin-top:12px"><button type="button" class="linkbtn danger" id="del">Delete game</button></div>` : '';
  const body = `<main class="page pview gameview">
    ${g.hidden ? `<div class="card hiddenbox"><b>This game was removed by our moderators</b> and only you can see it.${g.hiddenReason ? ' Reason: ' + esc(g.hiddenReason) : ''} If you think this is a mistake, <a href="/rules#appeals">see how appeals work</a>.</div>` : ''}
    <header class="card arthead">
      <div class="kindtag">Game${g.genre ? ' · ' + esc(g.genre) : ''}</div>
      <h1>${esc(g.name)}</h1>
      ${g.description ? `<p class="artdek">${esc(g.description)}</p>` : ''}
      <div class="artby"><a href="/${esc(owner.username)}">${avatarHTML(owner, 'sm')}</a><div><a class="pname" href="/${esc(owner.username)}">${esc(owner.name)}</a> <span class="puser">@${esc(owner.username)}</span>
        <div class="fwhen"><time datetime="${new Date(g.createdAt).toISOString()}">${esc(when)}</time>${g.ready ? ' · ' + fmt(g.views) + ' play' + (g.views === 1 ? '' : 's') : ''}</div></div>
        <div class="artacts">${g.ready ? likeButton({ kind: 'page', id: g.id, likes: g.likes, liked: g.liked, own: mine, viewer, returnTo: g.url }) : ''}</div></div>
    </header>
    ${mine ? progress : ''}${mine ? failBox : ''}${player}${tools}
    <p class="sub" style="margin-top:22px"><a href="/games">More games →</a>${viewer ? ' · <a href="/games/new">Make your own</a>' : ''}</p>
    ${mine || !g.ready ? '' : `<div class="pflag" id="report"><span>See something here that breaks our <a href="/rules">rules</a>? Let our moderators know — reports are private.</span>
      ${viewer ? '<button class="flagbtn" id="flagbtn" type="button">⚑ Report this game</button>' : `<a class="flagbtn" href="/login?return=${encodeURIComponent(g.url + '#report')}">⚑ Sign in to report</a>`}</div>`}
  </main>`;
  const script = `
  const GM = ${json({ id: g.id, name: g.name, url: g.url, building, ready: g.ready })};
  const flag = document.getElementById('flagbtn');
  if (flag) flag.onclick = () => OS.report({ type: 'page', pageId: GM.id, what: 'the game “' + GM.name + '”' });
  const fs = document.getElementById('fs');
  if (fs) fs.onclick = () => { const fr = document.getElementById('gplay'); (fr.requestFullscreen || fr.webkitRequestFullscreen || function () {}).call(fr); };
  // while it's being made: show progress, and open it when it's done
  if (GM.building) {
    const t0 = Date.now(), bar = document.getElementById('gbar'), step = document.getElementById('gstep');
    const tick = setInterval(() => { const s = (Date.now() - t0) / 1000; bar.style.width = Math.min(94, 4 + 90 * (1 - Math.exp(-s / 150))) + '%'; }, 500);
    const poll = async () => {
      try { const j = await OS.api('GET', '/api/games/' + GM.id + '/status');
        if (j.step) step.textContent = j.step;
        if (j.status !== 'building') { clearInterval(tick); bar.style.width = '100%'; location.reload(); return; } } catch (x) {}
      setTimeout(poll, 3000);
    };
    setTimeout(poll, 2500);
  }
  const retry = document.getElementById('retry');
  if (retry) retry.onclick = async () => { if (GM.ready) { location.reload(); return; } retry.disabled = true;
    try { await OS.api('POST', '/api/games/' + GM.id + '/change', {}); location.reload(); } catch (x) { OS.toast(x.message); retry.disabled = false; } };
  const chgGo = document.getElementById('chgGo');
  if (chgGo) chgGo.onclick = async () => { const v = document.getElementById('chg').value.trim(); if (v.length < 5) { OS.toast('Say what you’d like to change.'); return; }
    chgGo.disabled = true; try { await OS.api('POST', '/api/games/' + GM.id + '/change', { request: v }); location.reload(); } catch (x) { OS.toast(x.message); chgGo.disabled = false; } };
  const undo = document.getElementById('undo');
  if (undo) undo.onclick = async () => { undo.disabled = true; try { await OS.api('POST', '/api/games/' + GM.id + '/undo'); location.reload(); } catch (x) { OS.toast(x.message); undo.disabled = false; } };
  const del = document.getElementById('del');
  if (del) del.onclick = async () => {
    if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Click again to delete for good'; setTimeout(() => { delete del.dataset.sure; del.textContent = 'Delete game'; }, 4000); return; }
    await OS.api('DELETE', '/api/pages/' + GM.id); location.href = '/games';
  };`;
  return layout({ title: g.name + ' — a game on our-stuff.ca', viewer, body, script });
}

// ── Articles: write it (words + pictures); the AI lays it out as a Flash2 movie in our-stuff.ca's look ──
function articleEditor({ viewer, article, cost }) {
  const a = article;
  const body = `<main class="page narrow peditor arteditor">
    <p><a class="sub" href="${a ? esc(a.url) : '/articles'}">← ${a ? 'Back to the article' : 'Articles'}</a></p>
    <h1>${a ? 'Edit your article' : 'Write an article'}</h1>
    <p class="sub">Write it your way and add your pictures. The AI turns it into an interactive <b>Flash2</b> read in our-stuff.ca’s own style — a cover, pages to flip through, your pictures, tables, charts and a few pull quotes. It tidies up leftovers and repeats, but <b>never writes a word of its own</b>.</p>
    <form id="af" novalidate>
      <section class="card esec worddrop" id="wordBox"><div><h2>📄 ${a ? 'Replace it with a Word document' : 'Have it in Microsoft Word?'}</h2>
        <p class="sub">Add your <b>.docx</b> file (or drop it here). Headings, tables, charts, pictures, lists, quotes, links and footnotes all come across, and you can change anything before it’s published.</p></div>
        <label class="btn primary" id="wordBtn">Choose a Word file<input type="file" accept=".docx,.docm,.doc,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden></label>
        <div class="aiprog" id="wordProg" hidden><i></i></div><div class="hint" id="wordMsg" role="status"></div></section>
      <section class="card esec"><h2>The article</h2>
        <label>Title<input name="title" maxlength="120" required value="${a ? esc(a.title) : ''}" placeholder="A slow weekend on the Halifax waterfront"></label>
        ${a ? `<p class="sub addr">Address: <a href="${esc(a.url)}">our-stuff.ca${esc(a.url)}</a></p>`
          : `<label>Address<div class="slugrow"><span>our-stuff.ca/articles/</span><input name="slug" maxlength="40" required autocapitalize="none" spellcheck="false"></div></label><p class="hint" id="slugHint"></p>`}
        <label>Summary <span class="sub" style="font-weight:400">· optional — one line under the title (the AI writes one if you don’t)</span><input name="dek" maxlength="200" value="${a ? esc(a.dek) : ''}" placeholder="Fog, ferries and far too many fish and chips."></label>
        <label>Your words<textarea name="text" rows="18" maxlength="80000" required placeholder="Start writing… Leave a blank line between paragraphs.">${a ? esc(a.text) : ''}</textarea></label>
        <p class="hint" id="wc">Leave a blank line between paragraphs. Start a line with <b>#</b> for a heading of your own, like <b># The harbour</b>. Add <b>#hashtags</b> (no space after the #) so people can find it.</p>
        <details class="hint artmarks"><summary>Lists, tables, pictures in an exact spot…</summary><ul>
          <li><b>### Smaller heading</b> inside a section, <b>**bold**</b> and <b>*italic*</b></li>
          <li><b>- item</b> or <b>1. item</b> on lines of their own make a list, <b>&gt; words</b> makes a quote box</li>
          <li><b>[Picture 2]</b> on its own line puts your second picture right there</li>
          <li>A table is one line per row: <b>| Boat | Seen |</b>, then <b>| --- | --- |</b> under the headings, then the rows. Put <b>[Table: Its title]</b> above it, or <b>[Chart: bar: Its title]</b> (bar, line or pie) to draw the numbers as a chart.</li></ul></details>
        <div class="artclean"><button type="button" class="btn small" id="cleanBtn">🧹 Clean it up now</button><span class="hint" id="cleanMsg" role="status"></span></div>
        <details class="artchanges" id="cleanList" hidden></details>
        <p class="hint">📚 <b>Citations:</b> paste links where you use them, and/or end with a <b>Sources</b> (or <b>References</b>) list — one per line, like <b>[1] Statistics Canada, 2021 Census — https://…</b>. They’re numbered, each link is checked, and they appear as a Sources page at the end of your article. Sources you name in the text (“according to the CBC…”) are found too.</p>
      </section>
      <section class="card esec"><h2>Pictures <span class="sub" style="font-weight:400;font-size:15px">· up to 20, optional</span></h2>
        <p class="sub">The AI puts each one next to the part of your story it belongs with. Add a caption if you like, and tap ★ to choose the cover — or let the AI pick.</p>
        <div class="artpics" id="pics"></div>
        <div class="artdraw"><label class="btn small" id="addPic">＋ Add pictures<input type="file" accept="image/*" multiple hidden></label>
          <span class="sub">or</span><button type="button" class="btn small primary" id="drawAI">✨ Let AI draw the pictures</button>
          <select id="drawN" aria-label="How many pictures to draw"><option value="auto">as many as fit</option><option value="1">1 picture</option><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="6">6</option></select></div>
        <p class="hint">✨ Claude reads your article and draws matching illustrations in one style — a cover and one for each part. They’re labelled “AI illustration”. Keep the ones you like, redraw any with a note, or mix them with your own photos.</p>
        <div class="aiprog" id="drawProg" hidden><i></i></div>
        <p class="hint" id="picMsg"></p>
      </section>
      <section class="card esec">
        <label class="artai" style="margin-bottom:12px!important"><input type="checkbox" name="clean" checked> <span>🧹 <b>Clean it up first</b> <span class="sub" style="font-weight:400">— takes out repeated statements, web page and chatbot leftovers, stray marks and page numbers, and rebuilds tables and lists that were pasted as loose lines. It never adds or rewords anything, and you can always put your own version back.</span></span></label>
        <label class="artai"><input type="checkbox" name="ai" checked> <span>✨ <b>Let the AI lay it out</b> <span class="sub" style="font-weight:400">— sections, headings where you have none, picture placement and pull quotes. Untick for a plain automatic layout.</span></span></label>
      </section>
      <div class="aiprog" id="prog" hidden><i></i></div><p class="hint" id="step"></p>
      <p class="hint bad" id="err"></p>
      <div class="eacts"><button class="btn primary" id="go">${a ? 'Update article' : 'Publish article'}</button>${a ? `<a class="btn ghost" href="${esc(a.url)}">View article</a><button type="button" class="linkbtn danger" id="del">Delete article</button>` : ''}${a ? '' : `<span class="sub costline">${esc(cost || '')}${cost && cost !== 'Free for admins' ? ' · <a href="/plan" target="_blank">Your plan</a>' : ''}</span>`}</div>
      <p class="hint">Articles are public on our-stuff.ca.</p>
    </form>
  </main>`;
  const script = `
  const ART = ${json(a ? { id: a.id, url: a.url, cover: a.cover, images: a.images, filter: a.filter || null } : null)};
  const f = document.getElementById('af'), err = document.getElementById('err'), MAX = 20;
  let pics = ART ? ART.images.map(i => Object.assign({}, i)) : [], cover = ART ? ART.cover : '', uploading = 0;
  // address follows the title until they edit it themselves
  if (!ART) {
    let touched = false, t; const hint = document.getElementById('slugHint');
    const slugify = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
    f.title.addEventListener('input', () => { if (!touched) { f.slug.value = slugify(f.title.value); check(); } });
    f.slug.addEventListener('input', () => { touched = true; f.slug.value = f.slug.value.toLowerCase(); check(); });
    function check() { clearTimeout(t); t = setTimeout(async () => { const s = f.slug.value; if (!s) { hint.textContent = ''; return; }
      const j = await OS.api('GET', '/api/pages/check?kind=article&slug=' + encodeURIComponent(s)).catch(() => ({}));
      hint.textContent = j.ok ? '✓ our-stuff.ca/articles/' + s + ' is available' : (j.problem || ''); hint.className = 'hint ' + (j.ok ? 'good' : 'bad'); }, 300); }
  }
  // word count and reading time
  const wc = document.getElementById('wc'), WC0 = wc.innerHTML;
  function count() { const w = (f.text.value.match(/[\\p{L}\\p{N}’']+/gu) || []).length; wc.innerHTML = (w ? '<b>' + w.toLocaleString('en-CA') + ' words</b> · about ' + Math.max(1, Math.round(w / 220)) + ' min read · ' : '') + WC0; }
  f.text.addEventListener('input', count); count();
  // pictures: shrunk in the browser (max 1600px), saved to your media, then captioned / picked as cover here
  const box = document.getElementById('pics'), add = document.getElementById('addPic'), msg = document.getElementById('picMsg');
  function render() {
    box.innerHTML = pics.map((p, i) => '<div class="artpic' + (p.url === cover ? ' cover' : '') + (p.ai ? ' isai' : '') + '" data-i="' + i + '"><div class="artimg"><img src="' + OS.esc(p.url) + '" alt="">' +
      '<button type="button" class="artstar" data-star title="' + (p.url === cover ? 'The cover' : 'Make this the cover') + '">' + (p.url === cover ? '★' : '☆') + '</button><button type="button" class="airm" data-rm title="Remove">×</button>' +
      (p.ai ? '<span class="aibadge">✨ AI</span>' : '') + '<span class="artno">Picture ' + (i + 1) + '</span>' + (p.busy ? '<span class="artbusy"><i class="spin"></i>Redrawing…</span>' : '') + '</div>' +
      '<input class="artcap" maxlength="100" placeholder="Caption (optional)" value="' + OS.esc(p.caption || '') + '">' +
      (p.ai ? '<div class="artredo"><input class="artnote" maxlength="200" placeholder="Change it… (optional)"><button type="button" class="btn small" data-redo' + (p.busy ? ' disabled' : '') + '>↻ Redraw</button></div>' : '') + '</div>').join('');
    add.style.display = pics.length >= MAX ? 'none' : '';
  }
  box.addEventListener('click', e => {
    const card = e.target.closest('[data-i]'); if (!card) return; const i = +card.dataset.i;
    if (e.target.closest('[data-rm]')) { if (pics[i].url === cover) cover = ''; pics.splice(i, 1); unplace(i + 1); render(); }
    if (e.target.closest('[data-star]')) { cover = cover === pics[i].url ? '' : pics[i].url; render(); }
    if (e.target.closest('[data-redo]')) redraw(i, card.querySelector('.artnote').value.trim());
  });
  // a picture taken away: its [Picture 3] mark goes too, and the later ones move up
  function unplace(no) {
    f.text.value = f.text.value.replace(/^[ \\t]*\\[Picture (\\d+)\\][ \\t]*(?:\\n|$)/gim, (m, n) => +n === no ? '' : +n > no ? m.replace(/\\d+/, +n - 1) : m).replace(/\\n{3,}/g, '\\n\\n'); count();
  }
  // ── clean it up: repeats, leftovers, tables pasted as loose lines (lib/articleTidy.js) ──
  const cleanBtn = document.getElementById('cleanBtn'), cleanMsg = document.getElementById('cleanMsg'), cleanList = document.getElementById('cleanList');
  let cleanText = null; // what the filter last gave back: no need to do it twice
  function showChanges(before, changes, when) {
    cleanList.hidden = !changes.length; if (!changes.length) return;
    cleanList.innerHTML = '<summary>' + changes.length + ' thing' + (changes.length === 1 ? '' : 's') + ' cleaned up' + (when || '') + '</summary><ul>' + changes.map(c => '<li><b>' + OS.esc(c.what) + '</b>' + (c.text ? '<span>' + OS.esc(c.text) + '</span>' : '') + '</li>').join('') + '</ul><button type="button" class="btn small">↩ Put my version back</button>';
    cleanList.querySelector('button').onclick = () => { f.text.value = before; f.clean.checked = false; cleanText = null; cleanList.hidden = true; count(); cleanMsg.className = 'hint'; cleanMsg.textContent = 'Your own version is back, and “Clean it up first” is turned off.'; };
  }
  if (ART && ART.filter && ART.filter.changes) { showChanges(ART.filter.before, ART.filter.changes, ' when you last published'); cleanText = f.text.value; }
  async function cleanUp(onStep) {
    const before = f.text.value, j = await OS.api('POST', '/api/articles/clean', { title: f.title.value, text: before, id: ART ? ART.id : undefined }), r = await waitJob(j.job, onStep);
    f.text.value = r.text; cleanText = r.text; count(); if (r.changes.length) { showChanges(before, r.changes); cleanList.open = true; } return r;
  }
  cleanBtn.onclick = async () => {
    if (f.text.value.trim().length < 80) { cleanMsg.className = 'hint bad'; cleanMsg.textContent = 'Write a little more first — at least a paragraph.'; return; }
    cleanBtn.disabled = go.disabled = true; f.text.readOnly = true; cleanMsg.className = 'hint'; cleanMsg.innerHTML = '<i class="spin"></i> Reading it through…';
    try { const r = await cleanUp(); cleanMsg.className = 'hint good'; cleanMsg.textContent = (r.changes.length ? '✓ Done — check the list below.' : '✓ Nothing to clean up.') + (r.note ? ' ' + r.note : ''); }
    catch (x) { cleanMsg.className = 'hint bad'; cleanMsg.textContent = x.message; }
    cleanBtn.disabled = go.disabled = false; f.text.readOnly = false;
  };
  // ── a Word document: read on the server; its pictures are shrunk and cropped here, then saved like any other ──
  const wordBox = document.getElementById('wordBox'), wordIn = wordBox.querySelector('input'), wordMsg = document.getElementById('wordMsg'), wordProg = document.getElementById('wordProg');
  wordIn.addEventListener('change', () => { const x = wordIn.files[0]; wordIn.value = ''; if (x) readWord(x); });
  ['dragover', 'dragleave', 'drop'].forEach(t => wordBox.addEventListener(t, e => { e.preventDefault(); wordBox.classList.toggle('over', t === 'dragover'); if (t === 'drop' && e.dataTransfer.files[0]) readWord(e.dataTransfer.files[0]); }));
  async function readWord(file) {
    if (uploading) return;
    const say = (t, c) => { wordMsg.className = 'hint' + (c ? ' ' + c : ''); wordMsg.textContent = t; }, bar = n => { wordProg.hidden = false; wordProg.firstChild.style.width = n + '%'; };
    if (file.size > 25 * 1024 * 1024) { say('That document is too large (25 MB max).', 'bad'); return; }
    uploading++; go.disabled = true; wordBox.classList.add('busy'); say('Reading ' + file.name + '…'); bar(12);
    try {
      const r = await fetch('/api/articles/word?name=' + encodeURIComponent(file.name), { method: 'POST', credentials: 'same-origin', headers: { 'X-OurStuff': '1', 'Content-Type': 'application/octet-stream' }, body: file });
      const w = await r.json().catch(() => ({})); if (!r.ok) throw new Error(w.error || (r.status === 413 ? 'That document is too large to send.' : 'We couldn’t read that document.'));
      const was = { title: f.title.value, dek: f.dek.value, text: f.text.value, pics: pics.slice(), cover }, got = [], renum = {}, lost = []; let text = w.text;
      for (let i = 0; i < w.pictures.length; i++) {
        const p = w.pictures[i]; if (got.length >= MAX) { lost.push(i); continue; }
        say('Adding picture ' + (i + 1) + ' of ' + w.pictures.length + '…'); bar(20 + 75 * i / w.pictures.length);
        try {
          const blob = await shrink({ name: p.name, src: p.data }, 1600, p.crop);
          const u = await fetch('/api/pages/ai-file?kind=image&name=' + encodeURIComponent(p.name), { method: 'POST', credentials: 'same-origin', headers: { 'X-OurStuff': '1', 'Content-Type': 'image/jpeg' }, body: blob });
          const j = await u.json().catch(() => ({})); if (!u.ok) throw new Error(j.error);
          got.push({ url: j.url, name: p.caption || j.name, caption: p.caption }); renum[i + 1] = got.length;
        } catch (x) { lost.push(i); }
      }
      text = text.replace(/^\\[Picture (\\d+)\\]$/gm, (m, n) => renum[n] ? '[Picture ' + renum[n] + ']' : '').replace(/\\n{3,}/g, '\\n\\n').trim();
      f.title.value = w.title || f.title.value; f.dek.value = w.dek || ''; f.text.value = text; pics = got; cover = ''; f.clean.checked = true; cleanText = null; cleanList.hidden = true;
      if (f.slug) f.title.dispatchEvent(new Event('input')); count(); render(); bar(100);
      const c = w.found, n = (k, one, many) => c[k] ? c[k] + ' ' + (c[k] === 1 ? one : many) : '', parts = [n('headings', 'heading', 'headings'), n('tables', 'table', 'tables'), n('charts', 'chart', 'charts'), got.length ? got.length + ' picture' + (got.length === 1 ? '' : 's') : '', n('lists', 'list', 'lists'), n('notes', 'footnote', 'footnotes')].filter(Boolean);
      const warn = [w.tooLong ? 'It’s longer than an article can be (80,000 characters), so shorten it before publishing.' : '', lost.length + w.skippedPictures ? (lost.length + w.skippedPictures) + ' picture' + (lost.length + w.skippedPictures === 1 ? ' was' : 's were') + ' left out (too many, or a kind browsers can’t show).' : '', w.trackedChanges ? 'Tracked changes were taken as accepted.' : ''].filter(Boolean).join(' ');
      say('✓ ' + file.name + ' is in' + (parts.length ? ': ' + parts.join(', ') : '') + '. Look it over below, then publish. ' + warn, w.tooLong ? 'bad' : 'good');
      if (was.text.trim() || was.pics.length) { const b = document.createElement('button'); b.type = 'button'; b.className = 'linkbtn'; b.textContent = 'Undo'; b.onclick = () => { f.title.value = was.title; f.dek.value = was.dek; f.text.value = was.text; pics = was.pics; cover = was.cover; count(); render(); say('Back to what you had.'); }; wordMsg.append(' ', b); }
    } catch (x) { say(x.message, 'bad'); }
    uploading--; go.disabled = false; wordBox.classList.remove('busy'); setTimeout(() => { wordProg.hidden = true; }, 500);
  }
  // ── AI drawings (made in the background; we check in until they're done) ──
  let artStyle = '';
  const drawBtn = document.getElementById('drawAI'), drawProg = document.getElementById('drawProg');
  async function waitJob(job, onStep) {
    for (;;) { await new Promise(r => setTimeout(r, 2500)); const j = await OS.api('GET', '/api/articles/illustrate/' + job);
      if (j.step && onStep) onStep(j.step); if (j.status === 'done') return j.result; if (j.status === 'failed') throw new Error(j.error); }
  }
  drawBtn.onclick = async () => {
    if (f.text.value.trim().length < 200) { msg.className = 'hint bad'; msg.textContent = 'Write more of your article first — the AI draws from what it says.'; f.text.focus(); return; }
    if (pics.length >= MAX) { msg.className = 'hint bad'; msg.textContent = 'You already have ' + MAX + ' pictures — remove some to make room.'; return; }
    drawBtn.disabled = true; uploading++; drawProg.hidden = false; msg.className = 'hint'; msg.textContent = 'Reading your article…';
    const t0 = Date.now(), tick = setInterval(() => { drawProg.firstChild.style.width = Math.min(94, 4 + 90 * (1 - Math.exp(-(Date.now() - t0) / 40000))) + '%'; }, 400);
    try {
      const j = await OS.api('POST', '/api/articles/illustrate', { title: f.title.value, dek: f.dek.value, text: f.text.value, have: pics.length, count: document.getElementById('drawN').value });
      msg.textContent = 'Planning ' + j.count + ' picture' + (j.count === 1 ? '' : 's') + '…';
      const r = await waitJob(j.job, st => { msg.textContent = st; });
      artStyle = r.style; r.pictures.forEach(p => { if (pics.length < MAX) pics.push({ url: p.url, name: p.name, caption: p.caption, ai: true, brief: p.brief }); });
      if (!cover && r.pictures[0]) cover = r.pictures[0].url; // the first one was drawn as the cover
      render(); drawProg.firstChild.style.width = '100%';
      msg.textContent = '✓ ' + r.pictures.length + ' picture' + (r.pictures.length === 1 ? '' : 's') + ' drawn — keep the ones you like, or redraw any.';
    } catch (x) { msg.className = 'hint bad'; msg.textContent = x.message; }
    finally { clearInterval(tick); setTimeout(() => { drawProg.hidden = true; drawProg.firstChild.style.width = '0'; }, 600); drawBtn.disabled = false; uploading--; }
  };
  async function redraw(i, note) {
    const p = pics[i]; if (!p || p.busy) return;
    p.busy = true; uploading++; render();
    try {
      const j = await OS.api('POST', '/api/articles/redraw', { brief: p.brief || p.caption || p.name, note, caption: p.caption, style: artStyle });
      const r = await waitJob(j.job);
      const k = pics.indexOf(p); if (k >= 0) { if (cover === p.url) cover = r.url; pics[k] = { url: r.url, name: r.name, caption: p.caption, ai: true, brief: r.brief }; }
    } catch (x) { p.busy = false; msg.className = 'hint bad'; msg.textContent = x.message; }
    uploading--; render();
  }
  box.addEventListener('input', e => { const card = e.target.closest('[data-i]'); if (card && e.target.classList.contains('artcap')) pics[+card.dataset.i].caption = e.target.value; });
  function shrink(file, max, crop) { // file: a File, or { name, src } with the picture's data
    return new Promise((resolve, reject) => {
      const url = file.src || URL.createObjectURL(file), img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); const k = crop || { l: 0, t: 0, r: 0, b: 0 }, iw = img.naturalWidth || 1200, ih = img.naturalHeight || 800, sw = iw * (1 - k.l - k.r), sh = ih * (1 - k.t - k.b), s = Math.min(1, max / Math.max(sw, sh)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(sw * s)); c.height = Math.max(1, Math.round(sh * s));
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, iw * k.l, ih * k.t, sw, sh, 0, 0, c.width, c.height);
        c.toBlob(b => b ? resolve(b) : reject(new Error('Could not read that image')), 'image/jpeg', 0.88); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('“' + file.name + '” isn’t an image this browser can open')); };
      img.src = url;
    });
  }
  add.querySelector('input').addEventListener('change', async e => {
    const files = [...e.target.files].slice(0, MAX - pics.length); e.target.value = ''; if (!files.length) return;
    uploading++; const problems = [];
    for (const file of files) {
      msg.className = 'hint'; msg.textContent = 'Adding ' + file.name + '…';
      try { const body = await shrink(file, 1600);
        const r = await fetch('/api/pages/ai-file?kind=image&name=' + encodeURIComponent(file.name), { method: 'POST', credentials: 'same-origin', headers: { 'X-OurStuff': '1', 'Content-Type': 'image/jpeg' }, body });
        const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Upload failed');
        pics.push({ url: j.url, name: j.name, caption: '' }); render(); }
      catch (x) { problems.push(x.message); }
    }
    uploading--; msg.textContent = problems.join(' · '); msg.className = 'hint' + (problems.length ? ' bad' : '');
  });
  render();
  // publish
  const go = document.getElementById('go'), prog = document.getElementById('prog'), step = document.getElementById('step');
  f.addEventListener('submit', async e => {
    e.preventDefault(); err.textContent = '';
    if (uploading) { err.textContent = 'Just a moment — your pictures are still uploading.'; return; }
    if (f.title.value.trim().length < 3) { err.textContent = 'Give your article a title.'; f.title.focus(); return; }
    if (f.text.value.trim().length < 80) { err.textContent = 'Write a little more first — at least a paragraph.'; f.text.focus(); return; }
    go.disabled = true; prog.hidden = false; step.className = 'hint';
    const steps = f.ai.checked ? ['Reading your article…', pics.length ? 'Looking at your pictures…' : 'Finding the sections…', 'Choosing where everything goes…', 'Picking a few pull quotes…', 'Making the Flash2 pages…', 'Making a phone version…', 'Almost there…'] : ['Laying it out…', 'Making the Flash2 pages…'];
    if (f.clean.checked && f.text.value.trim() !== (cleanText || '').trim()) { // the format filter first (if it can't, the article still publishes)
      step.textContent = 'Cleaning it up — repeats, leftovers, broken tables…'; prog.firstChild.style.width = '8%'; f.text.readOnly = cleanBtn.disabled = true;
      try { await cleanUp(); } catch (x) {}
      f.text.readOnly = cleanBtn.disabled = false;
    }
    const t0 = Date.now(), timer = setInterval(() => { const s = (Date.now() - t0) / 1000; prog.firstChild.style.width = Math.min(92, 12 + s * 4) + '%'; step.textContent = steps[Math.min(steps.length - 1, Math.floor(s / 3.5))]; }, 300);
    try {
      const body = { title: f.title.value, dek: f.dek.value, text: f.text.value, images: pics.map(p => ({ url: p.url, name: p.name, caption: p.caption || '' })), cover, ai: f.ai.checked, clean: f.clean.checked };
      if (!ART) body.slug = f.slug.value;
      const j = await OS.api(ART ? 'PUT' : 'POST', ART ? '/api/articles/' + ART.id : '/api/articles', body);
      clearInterval(timer); prog.firstChild.style.width = '100%'; step.textContent = '✓ Done — opening your article…' + (j.note ? ' (' + j.note + ')' : '') + (j.cleaned ? ' (' + j.cleaned + ' thing' + (j.cleaned === 1 ? '' : 's') + ' cleaned up — choose Edit article to see what, or undo it)' : '');
      setTimeout(() => { location.href = j.url; }, j.note || j.cleaned ? 3000 : 400);
    } catch (x) { clearInterval(timer); prog.hidden = true; step.textContent = ''; err.textContent = x.message; go.disabled = false; }
  });
  const del = document.getElementById('del');
  if (del) del.onclick = async () => {
    if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Click again to delete for good'; setTimeout(() => { delete del.dataset.sure; del.textContent = 'Delete article'; }, 4000); return; }
    await OS.api('DELETE', '/api/pages/' + ART.id); location.href = '/articles';
  };`;
  return layout({ title: (a ? 'Edit “' + a.title + '”' : 'Write an article') + ' — our-stuff.ca', viewer, body, script });
}

function articleView({ viewer, mine, article, owner, src, phoneSrc, plain, sources }) {
  const a = article, fmt = n => Number(n || 0).toLocaleString('en-CA');
  const when = new Date(a.createdAt).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Halifax' });
  const frame = (s, cls) => `<iframe class="${cls}" src="${esc(s)}" title="${esc(a.title)} — interactive article" allow="autoplay; fullscreen"${phoneSrc ? ' loading="lazy"' : ''}></iframe>`;
  const full = (s, cls) => `<a class="${cls}" href="${esc(s)}" target="_blank" rel="noopener">Open full screen ↗</a>`;
  const body = `<main class="page pview artview">
    ${a.hidden ? `<div class="card hiddenbox"><b>This article was removed by our moderators</b> and only you can see it.${a.hiddenReason ? ' Reason: ' + esc(a.hiddenReason) : ''} If you think this is a mistake, <a href="/rules#appeals">see how appeals work</a>.</div>` : ''}
    <header class="card arthead">
      <div class="kindtag">Article · ${a.minutes} min read</div>
      <h1>${esc(a.title)}</h1>
      ${a.shownDek ? `<p class="artdek">${esc(a.shownDek)}</p>` : ''}
      <div class="artby"><a href="/${esc(owner.username)}">${avatarHTML(owner, 'sm')}</a><div><a class="pname" href="/${esc(owner.username)}">${esc(owner.name)}</a> <span class="puser">@${esc(owner.username)}</span>
        <div class="fwhen"><time datetime="${new Date(a.createdAt).toISOString()}">${esc(when)}</time> · ${fmt(a.views)} view${a.views === 1 ? '' : 's'}</div></div>
        <div class="artacts">${likeButton({ kind: 'page', id: a.id, likes: a.likes, liked: a.liked, own: mine, viewer, returnTo: a.url })}${mine ? `<a class="btn sm" href="${esc(a.url)}/edit">Edit article</a>` : ''}</div></div>
    </header>
    ${src ? `<div class="pframe isflash artframe"><div class="bar"><span>⚡ Interactive article · use Next, the arrow keys or swipe</span>${phoneSrc ? full(src, 'pf-wide') + full(phoneSrc, 'pf-phone') : full(src, '')}</div>
      ${phoneSrc ? frame(src, 'pf-wide') + frame(phoneSrc, 'pf-phone') : frame(src, '')}</div>` : ''}
    ${tagRow(a.tags)}
    ${sources ? `<section class="card artsources" id="sources"><h2>Sources <span class="sub">· ${a.citations.length}</span></h2>${sources}</section>` : ''}
    <details class="card arttext"><summary>📄 Read it as plain text</summary><article>${plain}</article></details>
    <p class="sub" style="margin-top:22px"><a href="/articles">More articles →</a>${viewer ? ' · <a href="/articles/new">Write your own</a>' : ''}</p>
    ${mine ? '' : `<div class="pflag" id="report"><span>See something here that breaks our <a href="/rules">rules</a>? Let our moderators know — reports are private.</span>
      ${viewer ? '<button class="flagbtn" id="flagbtn" type="button">⚑ Report this article</button>' : `<a class="flagbtn" href="/login?return=${encodeURIComponent(a.url + '#report')}">⚑ Sign in to report</a>`}</div>`}
  </main>`;
  const script = `
  const flag = document.getElementById('flagbtn');
  if (flag) flag.onclick = () => OS.report({ type: 'page', pageId: ${json(a.id)}, what: 'the article “' + ${json(a.title)} + '”' });`;
  return layout({ title: a.title + ' — our-stuff.ca', viewer, body, script });
}

// ── posts ──
// ── Flash2 apps: everyone's shared ones, the member's own (only they see that list), and making one from a prompt ──
const APP_IDEAS = ['A tip splitter for eating out: type the bill, pick a tip, and see what each person owes', 'A chore chart for my two kids with stars they earn and a weekly reset', 'A packing list for camping that I can tick off and add to',
  'A quiz about Canada with ten questions and a score at the end', 'A water tracker: tap a glass for each one I drink, with a goal for the day', 'A drawing pad with colours, brush sizes and a clear button'];
function appGallery({ viewer, items }) {
  const make = viewer ? '/apps/new' : '/login?return=%2Fapps%2Fnew';
  const body = `<main class="page">
    <div class="feedhead"><div><h1>Flash2 apps</h1><p class="sub">Little apps people made by describing them. Open one and use it: nothing to install, and what you enter stays on your device.</p></div>
      <div class="feedacts"><a class="btn primary" href="${make}">⚡ Make an app</a>${viewer ? '<a class="btn" href="/apps/mine">Your apps</a>' : ''}</div></div>
    ${items.length ? `<div class="grid agrid">${items.map(p => `<a class="card acard" href="${esc(p.url)}"><span class="shot"><span class="appshot ${p.app.shape}"><iframe src="${esc(p.app.still)}" loading="lazy" tabindex="-1" aria-hidden="true" scrolling="no"></iframe></span></span>
        <span class="ainfo"><b>${esc(p.app.name)}</b><span class="puser">by ${esc(p.owner.name)}</span>${p.description ? `<p>${esc(p.description.slice(0, 110))}${p.description.length > 110 ? '…' : ''}</p>` : ''}</span></a>`).join('')}</div>`
      : `<div class="card cta" style="margin-top:18px"><h2>No apps here yet</h2><p>Describe one, and it’s built for you in a few minutes. Put it in a post to share it here.</p><a class="btn primary" href="${make}">⚡ Make the first one</a></div>`}
  </main>`;
  return layout({ title: 'Flash2 apps — our-stuff.ca', viewer, body, script: '' });
}
function movieEditor({ viewer, mce, cost }) {
  const body = `<main class="page narrow peditor gameeditor">
    <p><a class="sub" href="/apps/mine">← Your apps</a></p>
    <h1>Make a Flash2 app</h1>
    <p class="sub">Describe what you need, and the AI builds a working app: buttons, text boxes, sums, lists, sounds. It’s tested, then goes into <b>your apps</b>, where only you can see it until you share it on our-stuff.ca.</p>
    <form id="mf" novalidate>
      <section class="card esec"><h2>Your app</h2>
        <label>What should it do?<textarea name="prompt" rows="6" maxlength="2000" required placeholder="A shopping list where I type an item, tap to tick it off, and it remembers everything next time…"></textarea></label>
        <div class="gideas"><span class="sub">Need an idea?</span>${APP_IDEAS.map(i => `<button type="button" class="chip" data-idea="${esc(i)}">${esc(i.split(' ').slice(0, 5).join(' '))}…</button>`).join('')}</div>
        <p class="hint">Say what people type or tap, what it works out or keeps, and any colours or wording you want. Each person’s entries are saved on their own device. Apps can’t go online, take payments or share entries between people.</p>
      </section>
      <section class="card esec"><h2>Details</h2>
        <fieldset class="mlen mshape"><legend>What shape?</legend>${[['tall', 'Phone shape', 'best for most apps'], ['wide', 'Wide', 'for big screens, boards and charts']].map(([v, l, d]) => `<label><input type="radio" name="shape" value="${v}"${v === 'tall' ? ' checked' : ''}><span><b>${l}</b>${d}</span></label>`).join('')}</fieldset>
        <label>Name <span style="color:var(--dim);font-weight:400">(optional — the AI can name it)</span><input name="name" maxlength="60" placeholder="Split It"></label>
      </section>
      <p class="hint bad" id="err" role="alert"></p>
      <div class="eacts"><button class="btn primary" id="go">⚡ Build my app</button><span class="sub costline">${esc(cost || '')}${cost && cost !== 'Free for admins' ? ' · <a href="/plan" target="_blank">Your plan</a>' : ''}</span></div>
      <p class="hint">It takes a few minutes, and up to 10 AI changes afterwards are included.</p>
    </form>
    <p class="sub" style="margin-top:26px">Like to build it yourself? <a href="${esc(mce)}/flash" data-studio target="_blank" rel="noopener">Build one by hand in Flash2 ↗</a> — it lands in your apps too.</p>
  </main>`;
  const script = `${STUDIO_JS}
  const f = document.getElementById('mf'), err = document.getElementById('err'), go = document.getElementById('go');
  document.querySelector('.gideas').addEventListener('click', e => { const b = e.target.closest('[data-idea]'); if (!b) return; f.prompt.value = b.dataset.idea + '.'; f.prompt.focus(); });
  f.addEventListener('submit', async e => {
    e.preventDefault(); err.textContent = '';
    if (f.prompt.value.trim().length < 15) { err.textContent = 'Describe your app a little more. What does it do, and what do people tap or type in?'; f.prompt.focus(); return; }
    go.disabled = true; go.textContent = 'Starting…';
    try { const j = await OS.api('POST', '/api/apps', { prompt: f.prompt.value, name: f.name.value, shape: f.querySelector("[name=shape]:checked").value }); location.href = j.url; }
    catch (x) { err.textContent = x.message; go.disabled = false; go.textContent = '⚡ Build my app'; }
  });`;
  return layout({ title: 'Make a Flash2 app — our-stuff.ca', viewer, body, script });
}
// links to the Flash2 studio sign the member in there as themselves (a one-time pass), so it's their account it saves to
const STUDIO_JS = `
  document.addEventListener('click', async e => { const a = e.target.closest('a[data-studio]'); if (!a) return; e.preventDefault();
    const w = window.open('', '_blank'), base = new URL(a.href); let to = a.href;
    try { to = base.origin + '/flash/start?' + (a.dataset.studio ? 'movie=' + a.dataset.studio + '&' : '') + 'as=' + encodeURIComponent((await OS.api('POST', '/api/ai-handoff')).token); } catch (x) {}
    if (w) { w.opener = null; w.location = to; } else location.href = to; });`;

function movieLibrary({ viewer, mce, movies }) {
  const body = `<main class="page">
    <div class="feedhead"><div><h1>Your apps</h1><p class="sub">Your Flash2 apps and animations. Only you see this list. Put one in a post to share it on our-stuff.ca.</p></div>
      <div class="feedacts"><a class="btn primary" href="/apps/new">⚡ Make an app</a><a class="btn" href="/apps">See everyone’s</a><a class="btn" href="${esc(mce)}/flash" data-studio target="_blank" rel="noopener">Build by hand ↗</a></div></div>
    ${movies.length ? `<div class="grid mgrid">${movies.map(m => `<article class="card mcard">
        <a class="mstill${m.app ? ' app' : ''}" href="/apps/${m.id}" aria-label="${esc(m.name)}">${m.ready ? `<iframe src="${esc(m.still)}" loading="lazy" tabindex="-1" aria-hidden="true" scrolling="no"></iframe>${m.app ? '' : '<i aria-hidden="true">▶</i>'}` : `<span>${m.status === 'failed' ? '⚠️ Couldn’t be made' : '<span class="spin" aria-hidden="true"></span> Being made…'}</span>`}</a>
        <a class="pname" href="/apps/${m.id}">${esc(m.name)}</a>
        <div class="puser">${m.ready ? (m.seconds ? m.seconds + ' sec · ' : '') + (m.published ? 'Shared' : 'Only you') : m.status === 'failed' ? 'Open it to try again' : 'A few minutes'}</div>
        ${m.ready ? `<a class="btn sm" href="/posts/new?movie=${m.id}">Share it</a>` : ''}</article>`).join('')}</div>`
      : `<div class="card cta"><h2>No apps yet</h2><p>Describe one and the AI builds it for you, or make your own in Flash2. They all end up here, ready to share.</p><a class="btn primary" href="/apps/new">⚡ Make your first app</a></div>`}
  </main>`;
  const waiting = movies.some(m => m.status === 'building');
  const script = `${STUDIO_JS}${waiting ? `\n  OS.on('movie', () => setTimeout(() => location.reload(), 900));` : ''}`;
  return layout({ title: 'Your apps — our-stuff.ca', viewer, active: 'movies', body, script });
}

function movieView({ viewer, mce, movie, used }) {
  const m = movie, building = m.status === 'building', failed = m.status === 'failed', it = m.app ? 'app' : 'movie'; // (movies: the animations people made here before apps)
  const body = `<main class="page pview gameview">
    <p><a class="sub" href="/apps/mine">← Your apps</a></p>
    <header class="mvhead"><h1 id="mname">${esc(m.name)}</h1><button type="button" class="linkbtn" id="rename">Rename</button></header>
    <p class="sub">${m.description ? esc(m.description) + ' ' : ''}${m.ready ? (m.published ? m.app ? 'Shared: anyone can use it.' : 'Shared: anyone with the link can watch it.' : 'Only you can see it.') : ''}</p>
    ${building ? `<section class="card gbuild"><div class="gspin" aria-hidden="true">⚡</div><div style="flex:1;min-width:0"><h2>${m.ready ? 'Making your change…' : 'Building your app…'}</h2>
      <p class="sub" id="gstep" aria-live="polite">${esc(m.step || 'Designing it…')}</p><div class="aiprog"><i id="gbar"></i></div>
      <p class="hint">This takes a few minutes. You can leave this page — we’ll let you know when it’s ready.</p></div></section>` : ''}
    ${failed ? `<section class="card gfail"><b>${m.ready ? 'That change didn’t work out' : `Your ${it} couldn’t be made`}</b><p>${esc(m.error)}</p>${m.ready ? '<p class="hint">It’s just as it was, and this change wasn’t counted.</p>' : '<button type="button" class="btn primary" id="retry">↻ Try again</button>'}</section>` : ''}
    ${m.ready ? `<div class="pframe isflash gframe${m.app ? ' app-' + m.app : m.tall ? ' tall' : ''}"><div class="bar"><span>${m.app ? '⚡ Try it: it’s a working app' : '🎬 Movie'}</span><span><button type="button" class="linkbtn" id="replay">↻ ${m.app ? 'Restart' : 'Replay'}</button> · <button type="button" class="linkbtn" id="fs">⛶ Full screen</button></span></div>
      <iframe id="gplay" src="${esc(m.src)}" title="${esc(m.name)}" allow="autoplay; fullscreen" allowfullscreen></iframe></div>${m.howTo ? `
    <p class="hint">${esc(m.howTo)}</p>` : ''}
    <div class="eacts mvacts"><a class="btn primary" href="/posts/new?movie=${m.id}">Share it on our-stuff.ca</a><a class="btn" href="${esc(mce)}/flash?movie=${m.id}" data-studio="${m.id}" target="_blank" rel="noopener">Edit in Flash2 ↗</a></div>` : ''}
    ${m.ready && m.canChange ? `<section class="card esec gtools"><h2>✨ Change it with AI</h2><p class="sub">Say what you’d like different — ${m.app ? '“add a dark colour scheme”, “let me add a note to each item”, “make the buttons bigger”' : '“make it night time”, “add a dog”, “end with the words Happy Birthday”'}. Each one comes with 10 AI changes.</p>
      <textarea id="chg" rows="3" maxlength="1500" aria-label="What to change" placeholder="${m.app ? 'Add a button that clears everything, and show the total at the top' : 'Make the boat bigger, and add seagulls at the end'}"></textarea>
      <div class="eacts"><button type="button" class="btn primary" id="chgGo"${building ? ' disabled' : ''}>Change it</button>${m.canUndo && !building ? '<button type="button" class="btn ghost" id="undo">↶ Undo the last change</button>' : ''}</div>
      ${m.changes.length ? `<p class="hint">Recent changes: ${m.changes.slice().reverse().map(c => '“' + esc(c.request.slice(0, 80)) + '”').join(' · ')}</p>` : ''}</section>`
      : m.edited ? `<p class="sub" style="margin-top:18px">You’ve edited this ${it} by hand in Flash2, so the AI leaves it alone now.</p>` : ''}
    ${used.length ? `<p class="sub" style="margin-top:18px">Showing in ${used.slice(0, 5).map(u => u.url ? `<a href="${esc(u.url)}">${esc(u.name)}</a>` : esc(u.name)).join(', ')}${used.length > 5 ? ' and more' : ''}. Changes you make here show there too.</p>` : ''}
    ${m.prompt ? `<p class="hint" style="margin-top:14px">Your idea: “${esc(m.prompt.slice(0, 400))}”</p>` : ''}
    ${building ? '' : '<p style="margin-top:18px"><button type="button" class="linkbtn danger" id="del">Delete</button></p>'}
  </main>`;
  const script = `${STUDIO_JS}
  const MV = ${json({ id: m.id, name: m.name, building })}, API = '/api/apps/' + MV.id, $ = id => document.getElementById(id), on = (id, fn) => { const b = $(id); if (b) b.onclick = () => fn(b); };
  if (MV.building) {
    const t0 = Date.now(); setInterval(() => { $('gbar').style.width = Math.min(94, 4 + 90 * (1 - Math.exp(-(Date.now() - t0) / 1000 / 90))) + '%'; }, 500);
    const poll = async () => { try { const j = await OS.api('GET', API + '/status'); if (j.step) $('gstep').textContent = j.step; if (j.status !== 'building') { $('gbar').style.width = '100%'; location.reload(); return; } } catch (x) {} setTimeout(poll, 3000); };
    setTimeout(poll, 2500);
  }
  const act = async (b, path, body) => { b.disabled = true; try { await OS.api('POST', API + path, body || {}); location.reload(); } catch (x) { OS.toast(x.message); b.disabled = false; } };
  on('fs', () => { const f = $('gplay'); (f.requestFullscreen || f.webkitRequestFullscreen || function () {}).call(f); });
  on('replay', () => { const f = $('gplay'); f.src = f.src; });
  on('retry', b => act(b, '/change'));
  on('undo', b => act(b, '/undo'));
  on('chgGo', b => { const v = $('chg').value.trim(); if (v.length < 5) { OS.toast('Say what you’d like to change.'); $('chg').focus(); return; } act(b, '/change', { request: v }); });
  on('rename', b => { const h = $('mname'), i = document.createElement('input'); i.value = MV.name; i.maxLength = 60; i.setAttribute('aria-label', 'Name'); i.className = 'mvname'; h.hidden = true; b.hidden = true; h.after(i); i.focus(); i.select(); let done = false;
    const end = async save => { if (done) return; done = true; const v = i.value.trim(); if (save && v && v !== MV.name) try { MV.name = (await OS.api('PUT', API, { name: v })).name; h.textContent = MV.name; } catch (x) { OS.toast(x.message); } i.remove(); h.hidden = false; b.hidden = false; };
    i.onblur = () => end(true); i.onkeydown = e => { if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); }; });
  on('del', async b => {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Click again to delete for good'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Delete'; }, 4000); return; }
    try { await OS.api('DELETE', API); location.href = '/apps/mine'; } catch (x) { OS.toast(x.message); }
  });`;
  return layout({ title: m.name + ' — your apps', viewer, active: 'movies', body, script });
}

// Write a post (or edit one) on a page of its own: the Create menu's Post
// Search and browse hashtags
function hashtags({ viewer, q }) {
  const body = `<main class="page feedpage"><h1>Hashtags</h1>
    <p class="sub">Add a # to a word in a post, an article or a description, like <b>#halifax</b>, and people can find it here.</p>
    <section class="card tagpanel" id="tagpanel" aria-label="Hashtags"></section></main>`;
  return layout({ title: 'Hashtags — our-stuff.ca', viewer, body, script: `MCPosts.tagPanel(document.getElementById('tagpanel'), { limit: 60, full: true, q: ${json(q || '')} });`, posts: true });
}
// hashtags under a page, business, article or game
const tagRow = tags => (tags && tags.length ? `<div class="tagrow">${tags.map(t => `<a class="htag" href="/hashtag/${encodeURIComponent(t)}">#${esc(t)}</a>`).join('')}</div>` : '');
function postEditor({ viewer, mce, post, tag, movie }) {
  const body = `<main class="page feedpage">
    <p><a class="sub" href="${post ? esc(post.url) : '/'}">← ${post ? 'Back to the post' : 'Front page'}</a></p>
    <h1>${post ? 'Edit your post' : 'Write a post'}</h1>
    <p class="sub">Up to 2,000 words, with photos, videos, MP3s and a Flash2 app if you like. Add #hashtags to help people find it. ${post ? '' : 'Free · posts are public on our-stuff.ca.'}</p>
    <div id="composer"></div>
  </main>`;
  const script = `MCPosts.composer(document.getElementById('composer'), { post: ${json(post)}, mce: ${json(mce)}, tag: ${json(tag || '')}, movie: ${json(movie || '')}, focus: true, onDone: j => { location.href = j.url; } });`;
  return layout({ title: (post ? 'Edit your post' : 'Write a post') + ' — our-stuff.ca', viewer, body, script, posts: true });
}

function postView({ viewer, mine, post }) {
  const body = `<main class="page feedpage">
    <p style="margin-bottom:12px"><a class="sub" href="/posts">← Posts</a></p>
    ${post.hidden ? `<div class="card hiddenbox"><b>This post was removed by our moderators</b> and only you can see it.${post.hiddenReason ? ' Reason: ' + esc(post.hiddenReason) : ''} If you think this is a mistake, <a href="/rules#appeals">see how appeals work</a>.</div>` : ''}
    <div id="post"></div>
    ${mine ? `<div class="poacts"><a class="btn sm" href="${esc(post.url)}/edit">Edit post</a><button type="button" class="linkbtn danger" id="del">Delete post</button></div>`
      : `<div class="pflag" id="report"><span>See something here that breaks our <a href="/rules">rules</a>? Let our moderators know — reports are private.</span>
      ${viewer ? '<button class="flagbtn" id="flagbtn" type="button">⚑ Report this post</button>' : `<a class="flagbtn" href="/login?return=${encodeURIComponent(post.url + '#report')}">⚑ Sign in to report</a>`}</div>`}
  </main>`;
  const script = `
  const POST = ${json(post)}, box = document.getElementById('post');
  box.innerHTML = MCPosts.card(POST, { full: true }); MCPosts.live(box); MCPosts.comments(box.firstElementChild);
  const flag = document.getElementById('flagbtn');
  if (flag) flag.onclick = () => OS.report({ type: 'page', pageId: POST.id, what: 'this post by @' + (POST.owner ? POST.owner.username : '') });
  const del = document.getElementById('del');
  if (del) del.onclick = async () => {
    if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Click again to delete for good'; setTimeout(() => { delete del.dataset.sure; del.textContent = 'Delete post'; }, 4000); return; }
    try { await OS.api('DELETE', '/api/pages/' + POST.id); location.href = '/'; } catch (x) { OS.toast(x.message); }
  };`;
  const who = post.owner ? post.owner.name : 'A member';
  return layout({ title: who + ': “' + post.name + '” — our-stuff.ca', viewer, body, script, posts: true });
}

function pageView({ viewer, mine, following, page, owner, src, phoneSrc, days }) {
  const biz = page.kind === 'business', K = KIND_TXT[page.kind], i = page.info;
  const fmt = n => Number(n || 0).toLocaleString('en-CA');
  const t12 = s => { if (!s) return ''; const [h, m] = s.split(':').map(Number); return ((h % 12) || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? ' am' : ' pm'); };
  const hours = (i.hours || []).slice().sort((a, b) => a.day - b.day).map(h => `<tr><th>${esc(days[h.day])}</th><td>${h.closed ? 'Closed' : esc(t12(h.open) + ' – ' + t12(h.close))}</td></tr>`).join('');
  const logo = i.logo ? `<img class="plogo xl" src="${esc(i.logo)}" alt="">` : `<span class="plogo xl">${esc((page.name.trim()[0] || '?').toUpperCase())}</span>`;
  const infoCard = biz ? `<section class="card bizinfo">
      ${i.description ? `<p class="bdesc">${esc(i.description)}</p>` : ''}
      <div class="bgrid">
        ${i.address ? `<div><b>Address</b><span>${esc(i.address)}<br><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(i.address)}" target="_blank" rel="noopener">Map ↗</a></span></div>` : ''}
        ${i.phone ? `<div><b>Phone</b><span><a href="tel:${esc(i.phone.replace(/[^\d+]/g, ''))}">${esc(i.phone)}</a></span></div>` : ''}
        ${i.website ? `<div><b>Website</b><span><a href="${esc(i.website)}" target="_blank" rel="noopener nofollow">${esc(i.website.replace(/^https?:\/\//, '').replace(/\/$/, ''))} ↗</a></span></div>` : ''}
        ${i.email ? `<div><b>Email</b><span>${esc(i.email)}</span></div>` : ''}
        ${hours ? `<div class="bhours"><b>Hours</b><table>${hours}</table></div>` : ''}
      </div></section>` : (i.description ? `<p class="sub pagedesc">${esc(i.description)}</p>` : '');
  // with a phone movie, wide screens get one frame and phones the other (only the shown one loads)
  const frame = (s, cls) => `<iframe class="${cls}" src="${esc(s)}" title="${esc(page.name)}" allow="autoplay; fullscreen"${phoneSrc ? ' loading="lazy"' : ''}></iframe>`;
  const full = (s, cls) => `<a class="${cls}" href="${esc(s)}" target="_blank" rel="noopener">Open full screen ↗</a>`;
  const content = src ? `<div class="pframe${page.content.source === 'flash' ? ' isflash' : ''}"><div class="bar"><span>${page.content.source === 'flash' ? (page.content.app ? '⚡ Flash2 app' : '⚡ Flash2') : 'Built with Magic Cat Engine'}</span>${phoneSrc ? full(src, 'pf-wide') + full(phoneSrc, 'pf-phone') : full(src, '')}</div>
      ${phoneSrc ? frame(src, 'pf-wide') + frame(phoneSrc, 'pf-phone') : frame(src, '')}</div>`
    : `<div class="card cta" style="margin-top:18px">${mine ? `<h2>Your ${K.one} is empty</h2><p>Choose a Flash2 app or a page you built in Magic Cat Engine to show here.</p><a class="btn primary" href="${esc(page.url)}/edit">Choose what it shows</a>` : `<h2>Coming soon</h2><p>${esc(page.name)} hasn’t added anything here yet.</p>`}</div>`;
  const contact = biz && !mine ? `<section class="card bizcontact" id="contact"><h2>Contact ${esc(page.name)}</h2><p class="sub">Your message goes straight to the business.</p>
      <form id="cf"><div class="two"><label>Your name<input name="name" maxlength="100" required value="${viewer ? esc(viewer.name) : ''}"></label><label>Your email<input name="email" type="email" maxlength="200" required></label></div>
      <label>Message<textarea name="message" rows="4" maxlength="4000" required></textarea></label><p class="hint" id="cferr"></p><button class="btn primary">Send message</button></form></section>` : '';
  const body = `<main class="page pview">
    ${page.hidden ? `<div class="card hiddenbox"><b>This ${K.one} was removed by our moderators</b> and only you can see it.${page.hiddenReason ? ' Reason: ' + esc(page.hiddenReason) : ''} If you think this is a mistake, <a href="/rules#appeals">see how appeals work</a>.</div>` : ''}
    <div class="card phead">
      ${logo}
      <div class="who"><div class="kindtag">${biz ? 'Business' + (i.category ? ' · ' + esc(i.category) : '') : 'Page'}</div><h1>${esc(page.name)}</h1>
        <div class="sub">by <a href="/${esc(owner.username)}">@${esc(owner.username)}</a></div>
        <div class="pviews"><span><b id="fcount">${fmt(page.followers)}</b> follower${page.followers === 1 ? '' : 's'}</span><span>·</span><span><b>${fmt(page.views)}</b> view${page.views === 1 ? '' : 's'}</span></div>
        <div class="likerow">${likeButton({ kind: 'page', id: page.id, likes: page.likes, liked: page.liked, own: mine, viewer, returnTo: page.url })}</div></div>
      <div class="pacts">${mine ? `<a class="btn primary" href="${esc(page.url)}/edit">Edit ${K.one}</a>`
        : viewer ? `<button class="btn ${following ? 'ghost' : 'primary'}" id="follow">${following ? 'Following ✓' : 'Follow'}</button>${biz ? '<a class="btn ghost" href="#contact">Contact</a>' : ''}`
        : `<a class="btn primary" href="/login?return=${encodeURIComponent(page.url)}">Sign in to follow</a>${biz ? '<a class="btn ghost" href="#contact">Contact</a>' : ''}`}</div>
    </div>
    ${infoCard}${tagRow(page.tags)}${content}${contact}
    ${mine ? '' : `<div class="pflag" id="report"><span>See something here that breaks our <a href="/rules">rules</a>? Let our moderators know — reports are private.</span>
      ${viewer ? '<button class="flagbtn" id="flagbtn" type="button">⚑ Report this ' + K.one + '</button>' : `<a class="flagbtn" href="/login?return=${encodeURIComponent(page.url + '#report')}">⚑ Sign in to report</a>`}</div>`}
  </main>`;
  const script = `
  const PG = ${json({ id: page.id, name: page.name, kind: page.kind })};
  let following = ${json(!!following)};
  const fb = document.getElementById('follow');
  if (fb) fb.onclick = async () => {
    fb.disabled = true;
    try { const j = await OS.api('POST', '/api/pages/' + PG.id + (following ? '/unfollow' : '/follow')); following = j.following;
      fb.textContent = following ? 'Following ✓' : 'Follow'; fb.className = 'btn ' + (following ? 'ghost' : 'primary'); document.getElementById('fcount').textContent = j.followers.toLocaleString('en-CA'); }
    catch (x) { OS.toast(x.message); } fb.disabled = false;
  };
  const flag = document.getElementById('flagbtn');
  if (flag) flag.onclick = () => OS.report({ type: 'page', pageId: PG.id, what: (PG.kind === 'business' ? 'the business ' : 'the page ') + '“' + PG.name + '”' });
  const cf = document.getElementById('cf');
  if (cf) cf.addEventListener('submit', async e => {
    e.preventDefault(); const er = document.getElementById('cferr'); er.textContent = ''; er.className = 'hint'; const b = cf.querySelector('button'); b.disabled = true;
    try { await OS.api('POST', '/api/pages/' + PG.id + '/contact', { name: cf.name.value, email: cf.email.value, message: cf.message.value });
      cf.innerHTML = '<p class="hint good" style="font-size:16px">✓ Message sent — ' + OS.esc(PG.name) + ' will reply to your email.</p>'; }
    catch (x) { er.textContent = x.message; er.className = 'hint bad'; b.disabled = false; }
  });`;
  return layout({ title: page.name + ' — our-stuff.ca', viewer, body, script });
}

module.exports = { ASSET_V, esc, json, layout, avatarHTML, ICON_SEARCH, appGallery, movieEditor, movieLibrary, movieView, hashtags, postEditor, postView, gameEditor, gameView, articleEditor, articleView, home, getStarted, following, analytics, story, search, welcome, friends, messages, profile, inbox, rules, appeal, pageDirectory, pageEditor, pageView, notFound };
