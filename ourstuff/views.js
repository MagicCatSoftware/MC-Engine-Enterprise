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
.chat{display:grid;grid-template-columns:330px minmax(0,1fr);height:calc(100vh - 78px)}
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
@media (max-width:1180px){nav.in .nl .lbl{display:none}nav.in .nl .mob{display:inline}}
@media (max-width:640px){.logo .tag{display:none}.logo .wm{font-size:25px}}
@media (max-width:820px){.hero h1{font-size:42px}h1{font-size:32px}}
@media (max-width:480px){nav.in .logo .word{display:none}.logo .mark{width:42px;height:42px;border-radius:13px}.logo .mark svg{width:27px;height:27px}.nav{height:66px}.chat{height:calc(100vh - 66px)}.nav{gap:8px;padding:0 12px}.nl{padding:8px 7px}}
@media (max-width:480px){.li{flex-wrap:wrap}.li .meta{flex:1 1 150px}.li .acts{margin-left:auto}}
@media (max-width:360px){.hero .btn{white-space:normal;height:auto;min-height:44px;padding:10px 18px;text-align:center}.nav{gap:4px;padding:0 8px}.nl{padding:8px 4px}nav.out .logo .wm{font-size:20px}nav.out .btn{padding:0 14px}.logo{gap:8px}}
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
.pflag{display:flex;align-items:center;justify-content:space-between;gap:12px 16px;flex-wrap:wrap;margin-top:18px;padding:14px 18px;border:1px dashed #d8d8d8;border-radius:var(--radius);color:var(--dim);font-size:14.5px}
.flagbtn{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 16px;border-radius:999px;border:1px solid #f1b9b3;background:#fff;color:var(--danger);font-weight:800;font-size:14px;cursor:pointer;text-decoration:none;white-space:nowrap;font-family:inherit}
.flagbtn:hover{background:#fdecea;border-color:var(--danger)}
/* pages & businesses */
.dirhead{display:flex;align-items:flex-end;justify-content:space-between;gap:14px;flex-wrap:wrap}
.chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:14px}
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
      throw new Error(j.error || 'Request failed');
    }
    return j;
  },
  av(u, cls) {
    const initial = OS.esc(((u.name || u.username || '?').trim()[0] || '?').toUpperCase());
    const img = u.picture ? '<img class="av ' + (cls || '') + '" src="' + OS.esc(u.picture) + '" alt="" referrerpolicy="no-referrer" onerror="this.outerHTML=\\'<span class=&quot;av ' + (cls || '') + '&quot;>' + initial + '</span>\\'">' : '<span class="av ' + (cls || '') + '">' + initial + '</span>';
    return '<span class="avwrap" data-presence="' + OS.esc(u.id) + '">' + img + '<span class="dot"' + (u.online ? '' : ' hidden') + '></span></span>';
  },
  toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 2600); },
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
document.querySelectorAll('[data-signout]').forEach(a => a.addEventListener('click', async e => { e.preventDefault(); await OS.api('POST', '/api/logout').catch(() => {}); location.href = '/'; }));
if (OS.me && OS.me.hasUsername && window.EventSource) {
  const es = new EventSource('/api/stream');
  ['message', 'friends', 'read', 'presence', 'contact'].forEach(t => es.addEventListener(t, e => OS.emit(t, JSON.parse(e.data))));
  OS.on('contact', c => { OS.badges(); OS.toast('New message from ' + c.name + ' via your profile'); });
  // (the chat dock, when present, shows new messages itself)
  OS.on('message', m => { if (m.to === OS.me.id && !location.pathname.startsWith('/messages/' + m.user.username)) { OS.badges(); if (!OS.chatDock) OS.toast('New message from @' + m.user.username); } });
  OS.on('friends', f => { OS.badges(); if (f.type === 'request') OS.toast('@' + f.user.username + ' sent you a friend request'); if (f.type === 'accepted') OS.toast('@' + f.user.username + ' accepted your friend request'); });
  OS.on('read', () => OS.badges());
  OS.on('presence', p => document.querySelectorAll('[data-presence="' + p.id + '"] .dot').forEach(d => d.hidden = !p.online));
}
OS.badges();

// ── Reporting (flags go to admin.our-stuff.ca) ──
OS.REASONS = [['spam', 'Spam or scam'], ['harassment', 'Harassment or bullying'], ['hate', 'Hate speech or symbols'], ['sexual', 'Nudity or sexual content'], ['violence', 'Violence or threats'], ['impersonation', 'Pretending to be someone else'], ['other', 'Something else']];
OS.modal = function (html) {
  const m = document.createElement('div'); m.className = 'osmodal'; m.innerHTML = '<div class="osbox" role="dialog" aria-modal="true">' + html + '</div>';
  document.body.appendChild(m);
  const close = () => m.remove();
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
  return { el: m, close };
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
    try { await OS.api('POST', '/api/reports', { type: opts.type, username: opts.username, messageId: opts.messageId, reason, note: f.note.value }); d.close(); OS.toast('Thanks — your report was sent to our team.'); }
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

const FOOTER = `<footer class="foot"><b>ourstuff<span>.ca</span></b><span><svg class="leaf" viewBox="-2015 -2000 4030 4030" aria-hidden="true"><path d="m-90 2030 45-863a95 95 0 0 0-111-98l-859 151 116-320a65 65 0 0 0-20-73l-941-762 212-99a65 65 0 0 0 34-79l-186-572 542 115a65 65 0 0 0 73-38l105-247 423 454a65 65 0 0 0 111-57l-204-1052 327 189a65 65 0 0 0 91-27l332-652 332 652a65 65 0 0 0 91 27l327-189-204 1052a65 65 0 0 0 111 57l423-454 105 247a65 65 0 0 0 73 38l542-115-186 572a65 65 0 0 0 34 79l212 99-941 762a65 65 0 0 0-20 73l116 320-859-151a95 95 0 0 0-111 98l45 863z"/></svg> A Canadian Social Media Experience</span><span>Profiles built with <a href="https://magiccatengine.com" target="_blank" rel="noopener">Magic Cat Engine</a></span><a href="/pages">Pages</a><a href="/business">Businesses</a><a href="/rules">Rules</a></footer>`;

function avatarHTML(u, cls) {
  const initial = esc(((u.name || u.username || '?').trim()[0] || '?').toUpperCase());
  return u.picture ? `<img class="av ${cls || ''}" src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer">` : `<span class="av ${cls || ''}">${initial}</span>`;
}

function layout({ title, viewer, active, body, script, bodyClass, noFooter }) {
  const nav = `<nav class="${viewer && viewer.hasUsername ? 'in' : 'out'}"><div class="nav">
    <a class="logo" href="/" aria-label="our-stuff.ca — A Canadian Social Media Experience"><span class="mark"><svg viewBox="-2015 -2000 4030 4030" aria-hidden="true"><path d="m-90 2030 45-863a95 95 0 0 0-111-98l-859 151 116-320a65 65 0 0 0-20-73l-941-762 212-99a65 65 0 0 0 34-79l-186-572 542 115a65 65 0 0 0 73-38l105-247 423 454a65 65 0 0 0 111-57l-204-1052 327 189a65 65 0 0 0 91-27l332-652 332 652a65 65 0 0 0 91 27l327-189-204 1052a65 65 0 0 0 111 57l423-454 105 247a65 65 0 0 0 73 38l542-115-186 572a65 65 0 0 0 34 79l212 99-941 762a65 65 0 0 0-20 73l116 320-859-151a95 95 0 0 0-111 98l45 863z"/></svg></span><span class="word"><span class="wm">our-stuff<span class="ca">.ca</span></span><span class="tag">A Canadian Social Media Experience</span></span></a>
    <form class="nsearch" action="/search" role="search">${ICON_SEARCH}<input name="q" type="search" placeholder="Search people" aria-label="Search people" autocomplete="off"></form>
    <div class="nlinks">${viewer && viewer.hasUsername ? `
      <a class="nl${active === 'friends' ? ' on' : ''}" href="/friends" title="Friends"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 14.6c2.6.2 4.3 1.9 5 4.9"/></svg><span class="lbl">Friends</span><span class="badge" id="b-fr" hidden></span></a>
      <a class="nl${active === 'messages' ? ' on' : ''}" href="/messages" title="Messages"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/></svg><span class="lbl">Messages</span><span class="badge" id="b-msg" hidden></span></a>
      <a class="nl${active === 'inbox' ? ' on' : ''}" href="/inbox" title="Inbox — messages from your profile's contact form"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 6h18v12H3z"/><path d="M3 7l9 6 9-6"/></svg><span class="lbl">Inbox</span><span class="badge" id="b-in" hidden></span></a>
      <a class="nl" href="/${esc(viewer.username)}" title="Your profile">${avatarHTML(viewer, 'sm')}</a>
      <a class="nl" href="#" data-signout title="Sign out" aria-label="Sign out" style="color:var(--dim);font-weight:500"><svg class="mob" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 4h4v16h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h10"/></svg><span class="lbl">Sign out</span></a>`
      : viewer ? `<a class="nl" href="#" data-signout>Sign out</a>` : googleButton('/login', 'Sign in')}
    </div></div></nav>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="ourstuff.ca — A Canadian Social Media Experience. Find people, add friends and chat — profiles built with Magic Cat Engine.">
<link rel="icon" href="/logo.svg" type="image/svg+xml"><link rel="alternate icon" href="/logo-96.png"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito:wght@400;600;700;800&family=Roboto:wght@500&display=swap"><style>${CSS}</style>${viewer && viewer.hasUsername ? `<link rel="stylesheet" href="/chatdock.css?v=${ASSET_V}">` : ''}</head>
<body${bodyClass ? ` class="${bodyClass}"` : ''}>${nav}${body}${noFooter ? '' : FOOTER}<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script>window.VIEWER = ${json(viewer)};${CLIENT}</script>${script ? `<script>${script}</script>` : ''}${viewer && viewer.hasUsername ? `<script src="/chatdock.js?v=${ASSET_V}"></script>` : ''}</body></html>`;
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
      <p class="sub aisub">Fill in the <b>[brackets]</b> and Magic Cat Engine's AI builds your profile as an animated <b>Flash2 movie</b> — an intro, your about, your stuff, a mini-game and a contact form, with a phone version too. Next you can add <b>your photos</b>, <b>music</b>, and a <b>picture whose style you love</b> — like a phone photo of a painting — and the AI designs your page around it.</p>
      <label for="ai-prompt" class="sr">Describe your profile</label>
      <textarea id="ai-prompt" rows="8" maxlength="1500" spellcheck="true">${esc(AI_PROMPT)}</textarea>
      <div class="aiacts"><button class="btn primary" id="ai-go">✨ Build my profile with AI</button>
        <span class="hint" id="ai-hint">Free · 5 AI designs a day${signedIn ? '' : ' · you’ll sign in with Google first'} · add photos, music and a style picture next</span></div>
    </section>`;
}
function aiBuildScript(mce) {
  return `
  (function () {
    const ta = document.getElementById('ai-prompt'), go = document.getElementById('ai-go'), hint = document.getElementById('ai-hint'), START = ta.value;
    // click a [placeholder] to select it, ready to type over
    ta.addEventListener('click', () => {
      const v = ta.value, p = ta.selectionStart, a = v.lastIndexOf('[', p), b = v.indexOf(']', a);
      if (a !== -1 && b !== -1 && a < p && p <= b + 1 && v.lastIndexOf(']', p - 1) < a) ta.setSelectionRange(a, b + 1);
    });
    go.addEventListener('click', () => {
      const v = ta.value.trim();
      if (v === START.trim() || /\\[your name\\]/.test(v)) {
        hint.textContent = 'Fill in at least your name and a little about you first.'; hint.className = 'hint bad';
        const a = v.indexOf('['); ta.focus(); if (a !== -1) ta.setSelectionRange(a, v.indexOf(']', a) + 1);
        return;
      }
      go.disabled = true; go.textContent = 'Opening Magic Cat Engine…';
      location.href = ${json(mce)} + '/ai-profile?prompt=' + encodeURIComponent(v);
    });
  })();`;
}

function home({ viewer, mce, signinFailed }) {
  const signedIn = viewer && viewer.hasUsername;
  const body = `<main class="page">
    ${signedIn ? `<h1>Hi, ${esc(viewer.name.split(' ')[0])}</h1><p class="sub" style="margin-top:6px">Find people, chat with friends, and see what they've built.</p>
      <form class="bigsearch" action="/search" style="margin-top:20px">${ICON_SEARCH}<input name="q" type="search" placeholder="Search people by name or username" aria-label="Search people" autocomplete="off"></form>
      <section class="section" id="req-sec" hidden><div class="secthead"><h2>Friend requests</h2></div><div class="card list" id="requests"></div></section>
      <section class="section"><div class="secthead"><h2>Friends</h2><a class="sub" href="/friends">Manage</a></div><div class="grid" id="friends"></div></section>`
    : `<section class="hero"><div>
        <div class="eyebrow"><svg viewBox="-2015 -2000 4030 4030" aria-hidden="true"><path d="m-90 2030 45-863a95 95 0 0 0-111-98l-859 151 116-320a65 65 0 0 0-20-73l-941-762 212-99a65 65 0 0 0 34-79l-186-572 542 115a65 65 0 0 0 73-38l105-247 423 454a65 65 0 0 0 111-57l-204-1052 327 189a65 65 0 0 0 91-27l332-652 332 652a65 65 0 0 0 91 27l327-189-204 1052a65 65 0 0 0 111 57l423-454 105 247a65 65 0 0 0 73 38l542-115-186 572a65 65 0 0 0 34 79l212 99-941 762a65 65 0 0 0-20 73l116 320-859-151a95 95 0 0 0-111 98l45 863z"/></svg> A Canadian Social Media Experience</div>
        <h1>Your corner of the internet, built by you.</h1>
        <p>Make your profile with Magic Cat Engine, then find friends, add them and chat — all on our-stuff.ca.</p>
        <form class="bigsearch" action="/search">${ICON_SEARCH}<input name="q" type="search" placeholder="Search people by name or username" aria-label="Search people" autocomplete="off"></form>
        <div style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap;align-items:center">${googleButton('/login', 'Sign in with Google')}<a class="btn" href="${esc(mce)}" target="_blank" rel="noopener">Build a profile on Magic Cat Engine ↗</a></div>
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
  return layout({ title: 'ourstuff.ca — A Canadian Social Media Experience', viewer, active: 'home', body, script });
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
  return layout({ title: q ? `“${q}” — ourstuff.ca search` : 'Search — ourstuff.ca', viewer, active: 'search', body, script });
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
    try { await OS.api('POST', '/api/username', { username: un.value.trim().toLowerCase() }); location.href = '/'; }
    catch (err) { hint.className = 'hint bad'; hint.textContent = err.message; go.disabled = false; }
  });`;
  return layout({ title: 'Pick your username — ourstuff.ca', viewer, body, script });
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
  return layout({ title: 'Friends — ourstuff.ca', viewer, active: 'friends', body, script });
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
  return layout({ title: 'Messages — ourstuff.ca', viewer, active: 'messages', body, script, noFooter: true });
}

function profile({ viewer, user, mce }) {
  const self = user.relation === 'self';
  const body = `<main class="page">
    <div class="card phead">
      <span class="avwrap" data-presence="${esc(user.id)}">${avatarHTML(user, 'xl')}<span class="dot"${user.online ? '' : ' hidden'}></span></span>
      <div class="who"><h1>${esc(user.name)}</h1><div class="sub">@${esc(user.username)}${user.relation === 'friends' ? ' · <span style="color:var(--ok);font-weight:600">Friends</span>' : ''}</div>
        <div class="pviews" title="People who visited this profile (each person counts once a day)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5C6.5 5 2.7 9.4 1.5 12c1.2 2.6 5 7 10.5 7s9.3-4.4 10.5-7C21.3 9.4 17.5 5 12 5zm0 11.5A4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 0 1 0 9zm0-7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/></svg><b>${Number(user.views || 0).toLocaleString('en-CA')}</b> profile ${user.views === 1 ? 'view' : 'views'}</div></div>
      <div class="pacts" id="pacts"></div>
    </div>
    ${user.hasProfile
      ? `<div class="pframe"><div class="bar"><span>Built with Magic Cat Engine</span><a href="${esc(mce)}/${esc(user.username)}" target="_blank" rel="noopener">Open full page ↗</a></div>
         <iframe src="${esc(mce)}/${esc(user.username)}" title="${esc(user.name)}'s profile" allow="autoplay; fullscreen"></iframe></div>`
      : `<div class="card cta" style="margin-top:18px">${self
        ? `<h2>Your profile page is empty</h2><p>Build it with Magic Cat Engine — drag-and-drop pages, apps and Flash2 movies. It shows up here for everyone who visits our-stuff.ca/${esc(user.username)}.</p><a class="btn primary" href="${esc(mce)}/develop/${esc(user.username)}" target="_blank" rel="noopener">Build my profile ↗</a>`
        : `<h2>${esc(user.name.split(' ')[0])} hasn't built a profile yet</h2><p>You can still add them as a friend and chat.</p>`}</div>`}
    <section class="section" id="ppages" hidden><div class="secthead"><h2>${self ? 'Your pages & businesses' : 'Pages & businesses'}</h2>${self ? '<span class="row" style="display:flex;gap:8px"><a class="btn sm" href="/pages/new">+ Page</a><a class="btn sm" href="/business/new">+ Business</a></span>' : ''}</div><div class="grid" id="ppgrid"></div></section>
    ${self ? '' : `<div class="pflag" id="report">
      <span>See something on this profile that breaks our <a href="/rules">rules</a>? Let our moderators know — reports are private.</span>
      ${viewer ? '<button class="flagbtn" id="flagbtn" type="button">⚑ Report this profile</button>' : `<a class="flagbtn" href="/login?return=${encodeURIComponent('/' + user.username + '#report')}">⚑ Sign in to report</a>`}
    </div>`}
  </main>`;
  const script = `
  let rel = ${json(user.relation)}; const U = ${json({ username: user.username, customPicture: !!user.customPicture })}, MCE = ${json(mce)};
  const box = document.getElementById('pacts');
  function render() {
    const u = OS.esc(U.username);
    box.innerHTML = rel === 'self' ? '<a class="btn primary" href="' + OS.esc(MCE) + '/develop/' + u + '" target="_blank" rel="noopener">Edit in Magic Cat Engine ↗</a>' +
        '<label class="btn" title="Upload a new profile picture — it shows on ourstuff.ca and magiccatengine.com">Change photo<input type="file" accept="image/*" hidden data-photo></label>' +
        (U.customPicture ? '<button class="btn" data-photo-reset title="Switch back to your Google photo">Use my Google photo</button>' : '')
      : !OS.me ? '<a class="btn primary" href="/login?return=/' + u + '">Sign in to add friend</a>'
      : rel === 'friends' ? '<a class="btn primary" href="/messages/' + u + '">Message</a><button class="btn ghost danger" data-act="remove" data-u="' + u + '">Unfriend</button>'
      : rel === 'requested' ? '<button class="btn" data-act="remove" data-u="' + u + '">Cancel request</button>'
      : rel === 'incoming' ? '<button class="btn primary" data-act="accept" data-u="' + u + '">Accept friend request</button><button class="btn" data-act="remove" data-u="' + u + '">Decline</button>'
      : '<button class="btn primary" data-act="request" data-u="' + u + '">Add friend</button>';
  }
  render();
  // their pages and businesses
  Promise.all(['page', 'business'].map(k => OS.api('GET', '/api/pages?kind=' + k + '&owner=' + encodeURIComponent(U.username)))).then(([pg, bz]) => {
    const all = bz.concat(pg), sec = document.getElementById('ppages');
    if (!all.length && rel !== 'self') return;
    sec.hidden = false;
    document.getElementById('ppgrid').innerHTML = all.length ? all.map(p => '<a class="card pcard" href="' + OS.esc(p.url) + '"><div class="prow">' +
      (p.logo ? '<img class="plogo" src="' + OS.esc(p.logo) + '" alt="">' : '<span class="plogo">' + OS.esc((p.name.trim()[0] || '?').toUpperCase()) + '</span>') +
      '<div style="min-width:0"><div class="pname">' + OS.esc(p.name) + '</div><div class="puser">' + (p.kind === 'business' ? 'Business' + (p.category ? ' · ' + OS.esc(p.category) : '') : 'Page') + '</div></div></div>' +
      '<div class="pmeta"><span>' + p.followers + ' follower' + (p.followers === 1 ? '' : 's') + '</span></div></a>').join('')
      : '<div class="card empty" style="grid-column:1/-1">Make a page for a project, club or Flash2 movie — or a page for your business.</div>';
  }).catch(() => {});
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
  return layout({ title: `${user.name} (@${user.username}) — ourstuff.ca`, viewer, body, script });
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
  return layout({ title: 'Inbox — ourstuff.ca', viewer, active: 'inbox', body, script });
}

function notFound({ viewer, message }) {
  return layout({ title: 'Not found — ourstuff.ca', viewer, body: `<main class="page narrow"><div class="card cta" style="margin-top:40px"><h1>${esc(message ? 'Oops' : 'Nobody here')}</h1><p>${esc(message || "That page or username doesn't exist. Maybe search for them?")}</p><a class="btn primary" href="/search">Search people</a></div></main>` });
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
  page: { one: 'page', many: 'pages', Title: 'Pages', path: '/pages', blurb: 'Pages people made for their projects, clubs, art and Flash2 movies.' },
  business: { one: 'business', many: 'businesses', Title: 'Businesses', path: '/business', blurb: 'Local shops, makers and services — find them, follow them and get in touch.' },
};
function pageDirectory({ viewer, kind, categories, category }) {
  const K = KIND_TXT[kind], other = kind === 'page' ? 'business' : 'page';
  const body = `<main class="page">
    <div class="dirhead"><div><h1>${K.Title}</h1><p class="sub">${esc(K.blurb)}</p></div>
      <a class="btn primary" href="${viewer ? K.path + '/new' : '/login?return=' + encodeURIComponent(K.path + '/new')}">+ Create a ${K.one}</a></div>
    <form class="bigsearch" id="ds" style="margin-top:18px">${ICON_SEARCH}<input name="q" type="search" placeholder="Search ${K.many}" aria-label="Search ${K.many}" autocomplete="off"></form>
    ${kind === 'business' ? `<div class="chips" id="cats"><button class="chip${category ? '' : ' on'}" data-cat="">All</button>${categories.map(c => `<button class="chip${c === category ? ' on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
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
      '<div class="pmeta"><span>' + p.followers + ' follower' + (p.followers === 1 ? '' : 's') + '</span><span>' + p.views + ' view' + (p.views === 1 ? '' : 's') + '</span>' + (p.ready ? '' : '<span>coming soon</span>') + '</div></a>';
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

function pageEditor({ viewer, kind, page, categories, days, mce, limit, fee }) {
  fee = fee || { text: '$5 CAD', free: false, days: 2 };
  const KT = KIND_TXT[kind];
  // the publishing fee: where an unpaid page stands (see lib/pageFees.js)
  const ps = page && page.payState;
  const payCard = !ps ? '' : ps === 'paid'
    ? `<div class="card feebox good" id="payCard"><b>🎉 Payment received — your ${KT.one} is live!</b><span>${page.aiPending ? 'Building it with AI now — this takes about half a minute…' : 'Thanks! A receipt is on its way to your email.'}</span></div>`
    : `<div class="card feebox due" id="payCard"><b>${ps === 'cancelled' ? 'Payment cancelled — nothing was charged.' : ps === 'pending' ? 'Waiting for Stripe to confirm your payment…' : '💳 Not published yet — only you can see it.'}</b>
        <span>${ps === 'pending' ? 'This usually takes a few seconds.' : `Pay ${esc(fee.text)} once to publish it.`} Unpaid ${KT.many} are removed after ${fee.days} days.</span>
        <div class="eacts" style="margin-top:6px">${ps === 'pending' ? '<button type="button" class="btn primary" onclick="location.href=location.pathname">Check again</button>' : `<button type="button" class="btn primary" id="payBtn">Pay ${esc(fee.text)} with Stripe</button>`}<span class="hint" id="payErr"></span></div></div>`;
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
      <section class="card esec"><h2>What your ${K.one} shows</h2><p class="sub">Pick one of your Flash2 movies or a page you built in Magic Cat Engine — you can switch any time.</p>
        <div class="srcopts">
          <label class="srcopt"><input type="radio" name="source" value="flash"${page.content.source === 'flash' ? ' checked' : ''}><b>⚡ A Flash2 movie</b><span>Plays full-width on your ${K.one}.</span></label>
          <label class="srcopt"><input type="radio" name="source" value="project"${page.content.source === 'project' ? ' checked' : ''}><b>🐈 A Magic Cat Engine page</b><span>Any page you built or made with AI in the editor.</span></label>
          <label class="srcopt"><input type="radio" name="source" value="none"${page.content.source === 'none' ? ' checked' : ''}><b>Nothing yet</b><span>${biz ? 'Just the info card for now.' : 'Shows “coming soon”.'}</span></label>
        </div>
        <div id="pickFlash" class="picker" hidden><label>Movie<select name="movieId"></select></label>
          <label>On phones <span style="color:var(--dim);font-weight:400">(optional — a portrait movie, e.g. 400×720)</span><select name="phoneMovieId"></select></label><a href="${esc(mce)}/flash" target="_blank" rel="noopener">Make a new Flash2 movie ↗</a></div>
        <div id="pickProject" class="picker" hidden><label>Magic Cat Engine page<select name="projectId"></select></label><a href="${esc(mce)}/develop/${esc(viewer.username)}" target="_blank" rel="noopener">Build one in Magic Cat Engine ↗</a></div>
        <button type="button" class="linkbtn" id="refresh">↻ Refresh my movies and pages</button>
      </section>` : '';
  const aiTpl = biz
    ? 'What we do: [e.g. family bakery — sourdough, pastries and custom cakes]\nOur story: [a few sentences in your own words]\nShow off: [your menu, services, products or specials]\nLinks: [Instagram, Facebook…]\nStyle: [e.g. warm and rustic · bold and modern · bright and playful]'
    : 'What it’s about: [e.g. a Saturday hiking club in Cape Breton]\nThe story: [a few sentences in your own words]\nShow off: [events, projects, highlights, how to join]\nLinks: [Instagram, website…]\nStyle: [e.g. outdoorsy and earthy · neon and bold · soft pastels]';
  const aiSec = `
      <section class="card esec aibuild" id="aisec"><div class="aihead"><span class="aispark" aria-hidden="true">✨</span><h2>${page && page.content.source !== 'none' ? 'Rebuild it with AI' : 'Build it with AI'} <span class="muted" style="font-weight:400;font-size:15px">· optional</span></h2></div>
        <p class="sub">Describe your ${K.one} and the AI turns it into an animated <b>Flash2 movie</b> — an intro, your story, your ${biz ? 'menu or services' : 'highlights'}, a mini-game and a contact form, with a phone version too.${biz ? ' Your address, phone and hours from below are added automatically.' : ''}${page && page.content.source !== 'none' ? ' It replaces what your ' + K.one + ' shows now (your old movies stay in Flash2).' : ''}</p>
        <label for="aiPrompt" class="sr">Describe your ${K.one}</label>
        <textarea id="aiPrompt" rows="6" maxlength="2000" spellcheck="true" data-tpl="${esc(aiTpl)}">${esc((page && page.aiPrompt) || aiTpl)}</textarea>
        <div class="aiatt" id="aiAtt">
          <div class="aislot" data-k="style"><b>🎨 Style picture</b><span>A photo of a painting, a poster${biz ? ', your shop sign' : ''}… the AI takes its colours and mood.</span><div class="aiitems"></div>
            <label class="btn small">Add a picture<input type="file" accept="image/*" hidden></label></div>
          <div class="aislot" data-k="images"><b>🖼 Photos</b><span>Up to 8 — shown in a gallery, with captions.</span><div class="aiitems"></div>
            <label class="btn small">Add photos<input type="file" accept="image/*" multiple hidden></label></div>
          <div class="aislot" data-k="audio"><b>🎵 Music</b><span>Up to 3 tracks (MP3, M4A, WAV, OGG), with play buttons.</span><div class="aiitems"></div>
            <label class="btn small">Add music<input type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg" multiple hidden></label></div>
        </div>
        <p class="hint" id="aiUp"></p>
        <div class="aiprog" id="aiProg" hidden><i></i></div><p class="hint" id="aiStep"></p>
        <div class="aiacts">${page ? `<button type="button" class="btn primary" id="aiGo"${page.unpaid ? ' disabled' : ''}>✨ Build with AI</button>` : ''}<span class="hint" id="aiHint">${page && page.unpaid ? 'Available once it’s published' : 'Free · shares your 5 AI designs a day' + (page ? '' : fee.free ? ' · leave it as is to skip' : ' · it’s built right after you pay · leave it as is to skip')}</span></div>
      </section>`;
  const body = `<main class="page narrow peditor">
    <p><a class="sub" href="${page ? esc(page.url) : K.path}">← ${page ? 'Back to ' + esc(page.name) : K.Title}</a></p>
    <h1>${page ? 'Edit ' + esc(page.name) : 'Create a ' + K.one}</h1>
    ${page ? '' : `<p class="sub">${biz ? 'Give your business its own page on our-stuff.ca, with an info card, a contact form, followers and a spot in the business directory.' : 'Make a page for a project, a club, your art or a Flash2 movie.'} ${fee.free ? 'As an admin you can create as many as you like, free.' : `You can have up to ${limit} ${K.many}.`}</p>
    ${fee.free ? '' : `<div class="card feebox"><b>💳 ${esc(fee.text)} to publish, one time</b><span>After you press Create you’ll pay securely with Stripe, and your ${K.one} goes live as soon as the payment goes through.</span></div>`}`}
    ${payCard}
    <form id="pf" novalidate>
      <section class="card esec"><h2>Basics</h2>
        <label>Name<input name="name" maxlength="80" required value="${page ? esc(page.name) : ''}" placeholder="${biz ? 'Maple Street Bakery' : 'Harbour Paintings'}"></label>
        ${page ? `<p class="sub addr">Address: <a href="${esc(page.url)}">our-stuff.ca${esc(page.url)}</a></p>`
          : `<label>Address<div class="slugrow"><span>our-stuff.ca${K.path}/</span><input name="slug" maxlength="40" required autocapitalize="none" spellcheck="false"></div></label><p class="hint" id="slugHint"></p>`}
        <label>${biz ? 'About the business' : 'Short description'}<textarea name="description" rows="3" maxlength="600" placeholder="${biz ? 'Fresh sourdough and pastries every morning since 2015.' : 'What is this page about?'}">${esc(info.description || '')}</textarea></label>
      </section>
      ${page ? aiSec + contentSec + bizFields : bizFields + aiSec}
      <p class="hint bad" id="err"></p>
      <div class="eacts"><button class="btn primary" id="save">${page ? 'Save' : fee.free ? 'Create ' + K.one : 'Create & pay ' + esc(fee.text)}</button>${page ? `<a class="btn ghost" href="${esc(page.url)}">View ${K.one}</a><button type="button" class="linkbtn danger" id="del">Delete ${K.one}</button>` : ''}</div>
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
      f.movieId.innerHTML = j.movies.length ? j.movies.map(m => '<option value="' + m.id + '"' + (m.id === PAGE.content.movieId ? ' selected' : '') + '>' + OS.esc(m.name) + (m.published ? '' : ' (will be published)') + '</option>').join('') : '<option value="">You have no Flash2 movies yet</option>';
      f.phoneMovieId.innerHTML = '<option value="">Same movie as above</option>' + j.movies.map(m => '<option value="' + m.id + '"' + (m.id === PAGE.content.phoneMovieId ? ' selected' : '') + '>' + OS.esc(m.name) + (m.published ? '' : ' (will be published)') + '</option>').join('');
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
  aiTa.addEventListener('click', () => { // click a [placeholder] to select it, ready to type over
    const v = aiTa.value, p = aiTa.selectionStart, a = v.lastIndexOf('[', p), b = v.indexOf(']', a);
    if (a !== -1 && b !== -1 && a < p && p <= b + 1 && v.lastIndexOf(']', p - 1) < a) aiTa.setSelectionRange(a, b + 1);
  });
  // ── attachments: a style picture, photos and music (kept with the page, so a rebuild keeps them) ──
  const ATT_MAX = { style: 1, images: 8, audio: 3 }, upMsg = document.getElementById('aiUp');
  const saved = PAGE && PAGE.aiMedia;
  const att = { style: saved && saved.style || null, images: (saved && saved.images || []).map(i => ({ url: i.url, name: i.name })), audio: (saved && saved.audio || []).map(a => ({ url: a.url, name: a.name })) };
  let uploading = 0;
  const hasAtt = () => !!(att.style || att.images.length || att.audio.length);
  function renderAtt() {
    document.querySelectorAll('.aislot').forEach(s => {
      const k = s.dataset.k, list = k === 'style' ? (att.style ? [att.style] : []) : att[k];
      const rm = i => '<button type="button" class="airm" data-rm="' + k + ':' + i + '" title="Remove">×</button>';
      s.querySelector('.aiitems').innerHTML = list.map((a, i) => k === 'audio'
        ? '<div class="aitrack">🎵 ' + OS.esc(a.name) + rm(i) + '</div>'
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
  async function sendFile(k, file) {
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
      try { const j = await sendFile(k, f); if (k === 'style') att.style = j; else att[k].push(j); renderAtt(); }
      catch (x) { problems.push(x.message); }
    }
    uploading--; upMsg.textContent = problems.join(' · '); upMsg.className = 'hint' + (problems.length ? ' bad' : '');
  }));
  renderAtt();
  // only the lines they actually filled in count (or attachments on their own)
  const aiWanted = () => hasAtt() || (aiTa.value.trim() !== AI_START.trim() && aiTa.value.split('\\n').some(l => l.indexOf('[') === -1 && l.split(':').slice(1).join(':').trim().length > 2));
  OS.api('GET', '/api/pages/ai-quota').then(q => {
    if (q.unlimited || (PAGE && PAGE.unpaid)) return;
    aiHint.textContent = q.remaining ? 'Free · ' + q.remaining + ' of ' + q.limit + ' AI designs left today' + (PAGE ? '' : ' · leave it as is to skip') : (q.blocked ? q.notice : 'Daily AI limit reached — next design in ' + q.nextIn);
    if (!q.remaining) { aiTa.dataset.out = '1'; const g = document.getElementById('aiGo'); if (g) g.disabled = true; }
  }, () => {});
  async function runAI(id) {
    const prog = document.getElementById('aiProg'), bar = prog.firstElementChild, step = document.getElementById('aiStep');
    const steps = ['Reading your description…', 'Choosing colours and fonts…', 'Writing your story…', 'Animating your Flash2 intro…', 'Designing your mini-game…', 'Making a phone version…', 'Almost there…'];
    if (att.style) steps.unshift('Studying your style picture…');
    if (att.images.length) steps.splice(3, 0, 'Placing your photos…');
    if (att.audio.length) steps.splice(steps.length - 1, 0, 'Adding your music…');
    prog.hidden = false; aiTa.disabled = true; const t0 = Date.now();
    const timer = setInterval(() => { const s = (Date.now() - t0) / 1000; bar.style.width = Math.min(92, 4 + s * 3) + '%'; step.textContent = steps[Math.min(steps.length - 1, Math.floor(s / 4))]; }, 400);
    try { const j = await OS.api('POST', '/api/pages/' + id + '/ai', { prompt: aiTa.value, media: att }); bar.style.width = '100%'; step.textContent = '✓ Done — opening your ' + (BIZ ? 'business' : 'page') + '…'; return j; }
    finally { clearInterval(timer); }
  }
  function aiFailed(x) { document.getElementById('aiProg').hidden = true; aiTa.disabled = false; const s = document.getElementById('aiStep'); s.textContent = x.message; s.className = 'hint bad'; }
  const aiGo = document.getElementById('aiGo');
  if (aiGo) aiGo.onclick = async () => {
    if (uploading) { aiFailed(new Error('Just a moment — your files are still uploading.')); return; }
    if (!aiWanted()) { aiFailed(new Error('Fill in a few of the [brackets] first.')); return; }
    aiGo.disabled = true; document.getElementById('save').disabled = true; document.getElementById('aiStep').className = 'hint';
    try {
      await OS.api('PUT', '/api/pages/' + PAGE.id, { name: f.name.value, info: infoFromForm() }); // the AI uses their latest details
      const j = await runAI(PAGE.id); location.href = j.url;
    } catch (x) { aiFailed(x); aiGo.disabled = false; document.getElementById('save').disabled = false; }
  };
  // ── the publishing fee ──
  const payBtn = document.getElementById('payBtn');
  if (payBtn) payBtn.onclick = async () => {
    payBtn.disabled = true; payBtn.textContent = 'Taking you to payment…';
    try { const j = await OS.api('POST', '/api/pages/' + PAGE.id + '/checkout'); location.href = j.paid ? location.pathname : j.url; }
    catch (x) { document.getElementById('payErr').textContent = x.message; document.getElementById('payErr').className = 'hint bad'; payBtn.disabled = false; payBtn.textContent = 'Try again'; }
  };
  if (PAGE && PAGE.payState) history.replaceState(null, '', location.pathname); // drop ?paid= / ?pay= from the address
  // just paid, and they asked for an AI build when creating it: build it now
  if (PAGE && PAGE.payState === 'paid' && PAGE.aiPending && PAGE.aiPrompt) {
    document.getElementById('aisec').scrollIntoView({ block: 'center' });
    if (aiGo) aiGo.disabled = true;
    runAI(PAGE.id).then(j => { location.href = j.url; }, x => { aiFailed(x); if (aiGo) aiGo.disabled = false; });
  }
  f.addEventListener('submit', async e => {
    e.preventDefault(); err.textContent = '';
    if (uploading) { err.textContent = 'Just a moment — your files are still uploading.'; return; }
    const b = document.getElementById('save'); b.disabled = true;
    try {
      if (!PAGE) {
        const wantAI = aiWanted() && !aiTa.dataset.out;
        const j = await OS.api('POST', '/api/pages', { kind: KIND, name: f.name.value, slug: f.slug.value, info: infoFromForm(), ai: wantAI ? { prompt: aiTa.value, media: att } : null });
        if (j.pay) { b.textContent = 'Taking you to payment…'; location.href = j.pay; return; } // the AI build (if any) runs once it's paid for
        if (wantAI) {
          b.textContent = 'Building with AI…';
          try { const a = await runAI(j.page.id); location.href = a.url; }
          catch (x) { aiFailed(x); setTimeout(() => { location.href = j.edit; }, 3500); } // it's created — retry from its settings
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

function pageView({ viewer, mine, following, page, owner, src, phoneSrc, days, fee }) {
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
  const content = src ? `<div class="pframe${page.content.source === 'flash' ? ' isflash' : ''}"><div class="bar"><span>${page.content.source === 'flash' ? '⚡ Flash2 movie' : 'Built with Magic Cat Engine'}</span>${phoneSrc ? full(src, 'pf-wide') + full(phoneSrc, 'pf-phone') : full(src, '')}</div>
      ${phoneSrc ? frame(src, 'pf-wide') + frame(phoneSrc, 'pf-phone') : frame(src, '')}</div>`
    : `<div class="card cta" style="margin-top:18px">${mine ? `<h2>Your ${K.one} is empty</h2><p>Choose a Flash2 movie or a page you built in Magic Cat Engine to show here.</p><a class="btn primary" href="${esc(page.url)}/edit">Choose what it shows</a>` : `<h2>Coming soon</h2><p>${esc(page.name)} hasn’t added anything here yet.</p>`}</div>`;
  const contact = biz && !mine ? `<section class="card bizcontact" id="contact"><h2>Contact ${esc(page.name)}</h2><p class="sub">Your message goes straight to the business.</p>
      <form id="cf"><div class="two"><label>Your name<input name="name" maxlength="100" required value="${viewer ? esc(viewer.name) : ''}"></label><label>Your email<input name="email" type="email" maxlength="200" required></label></div>
      <label>Message<textarea name="message" rows="4" maxlength="4000" required></textarea></label><p class="hint" id="cferr"></p><button class="btn primary">Send message</button></form></section>` : '';
  const body = `<main class="page pview">
    ${page.unpaid ? `<div class="card feebox due"><b>💳 Not published yet — only you can see this ${K.one}.</b><span>Pay ${esc((fee && fee.text) || '$5 CAD')} once to publish it. Unpaid ${K.many} are removed after ${(fee && fee.days) || 2} days.</span>
      ${mine ? `<div class="eacts" style="margin-top:6px"><a class="btn primary" href="${esc(page.url)}/edit">Pay &amp; publish</a></div>` : ''}</div>` : ''}
    ${page.hidden ? `<div class="card hiddenbox"><b>This ${K.one} was removed by our moderators</b> and only you can see it.${page.hiddenReason ? ' Reason: ' + esc(page.hiddenReason) : ''} If you think this is a mistake, <a href="/rules#appeals">see how appeals work</a>.</div>` : ''}
    <div class="card phead">
      ${logo}
      <div class="who"><div class="kindtag">${biz ? 'Business' + (i.category ? ' · ' + esc(i.category) : '') : 'Page'}</div><h1>${esc(page.name)}</h1>
        <div class="sub">by <a href="/${esc(owner.username)}">@${esc(owner.username)}</a></div>
        <div class="pviews"><span><b id="fcount">${fmt(page.followers)}</b> follower${page.followers === 1 ? '' : 's'}</span><span>·</span><span><b>${fmt(page.views)}</b> view${page.views === 1 ? '' : 's'}</span></div></div>
      <div class="pacts">${mine ? `<a class="btn primary" href="${esc(page.url)}/edit">Edit ${K.one}</a>`
        : viewer ? `<button class="btn ${following ? 'ghost' : 'primary'}" id="follow">${following ? 'Following ✓' : 'Follow'}</button>${biz ? '<a class="btn ghost" href="#contact">Contact</a>' : ''}`
        : `<a class="btn primary" href="/login?return=${encodeURIComponent(page.url)}">Sign in to follow</a>${biz ? '<a class="btn ghost" href="#contact">Contact</a>' : ''}`}</div>
    </div>
    ${infoCard}${content}${contact}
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

module.exports = { home, search, welcome, friends, messages, profile, inbox, rules, appeal, pageDirectory, pageEditor, pageView, notFound };
