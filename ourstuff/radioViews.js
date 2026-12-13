// Page templates for our-stuff.ca/radio. Scripts and styles: public/radio.js, radio.css, and radio-player.js (on every page).
const { esc, json, layout, avatarHTML, ICON_SEARCH, ASSET_V } = require('./views');
const { MAX_NAME, MAX_ABOUT } = require('../lib/radio');

const LIVE = '<span class="rdlivetag">LIVE</span>';
const page = o => layout({ active: 'radio', asset: 'radio', ...o });
const art = (s, cls) => (s.logo ? `<img class="rdart ${cls || ''}" src="${esc(s.logo)}" alt="">` : `<span class="rdart ${cls || ''}" aria-hidden="true">${esc((s.name.trim()[0] || '?').toUpperCase())}</span>`);
const fields = (genres, s) => `
      <label>Station name<input name="name" required minlength="2" maxlength="${MAX_NAME}" autocomplete="off" placeholder="e.g. Harbour FM" value="${esc(s ? s.name : '')}"></label>
      ${s ? '' : `<label>Address<div class="slugrow"><span>our-stuff.ca/radio/</span><input name="slug" maxlength="40" required autocapitalize="none" spellcheck="false" autocomplete="off"></div></label><p class="hint" id="slugHint" role="status"></p>`}
      <label>Kind of station<select name="genre" required><option value="">Pick one…</option>${genres.map(g => `<option${s && s.genre === g ? ' selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
      <label>About <span class="sub">(optional)</span><textarea name="about" rows="3" maxlength="${MAX_ABOUT}" placeholder="What you play, and who it’s for">${esc(s ? s.about : '')}</textarea></label>`;

function dial({ viewer, genres }) {
  const body = `<main class="page">
    <div class="dirhead"><div><h1>Radio</h1><p class="sub">Stations made by members, on the air day and night. Press play, then keep browsing.</p></div>
      <a class="btn primary" href="${viewer ? '/radio/new' : '/login?return=%2Fradio%2Fnew'}">+ Start a station</a></div>
    <form class="bigsearch" id="rs" role="search" style="margin-top:18px">${ICON_SEARCH}<input name="q" type="search" placeholder="Search stations" aria-label="Search stations" autocomplete="off" maxlength="60"></form>
    <div class="chips" id="genres"><button class="chip on" data-genre="" aria-pressed="true">All</button>${viewer ? '<button class="chip" data-mine="1" aria-pressed="false">Your stations</button>' : ''}${genres.map(g => `<button class="chip" data-genre="${esc(g)}" aria-pressed="false">${esc(g)}</button>`).join('')}</div>
    <section class="section"><div class="grid rdgrid" id="stations"><div class="card empty" style="grid-column:1/-1">Loading…</div></div>
      <div class="feedmore"><button class="btn" id="rmore" hidden>Show more</button></div></section>
  </main>`;
  return page({ title: 'Radio — our-stuff.ca', viewer, body, script: 'OSRadioPages.dial();' });
}

function editor({ viewer, genres }) {
  const body = `<main class="page narrow peditor">
    <h1>Start a radio station</h1><p class="sub">Give it a name, then add tracks or go live from your microphone. Tracks play one after another, round the clock, and everyone hears the same thing at the same moment.</p>
    <form class="card esec" id="rf">${fields(genres)}
      <p class="hint bad" id="rerr" role="alert"></p>
      <div class="eacts"><button class="btn primary" id="rgo">Create station</button><a class="btn" href="/radio">Cancel</a></div></form>
  </main>`;
  return page({ title: 'Start a radio station — our-stuff.ca', viewer, body, script: 'OSRadioPages.editor();' });
}

function station({ viewer, owner, subscribed, mine, staff, station: s, on }) {
  const sub = mine ? `<a class="btn" href="${esc(s.url)}/studio">Open your studio</a>`
    : viewer ? `<button class="btn${subscribed ? ' on' : ''}" type="button" id="sub" aria-pressed="${subscribed}">${subscribed ? 'Subscribed ✓' : '+ Subscribe'}</button>`
    : `<a class="btn" href="/login?return=${encodeURIComponent(s.url)}">+ Subscribe</a>`;
  const body = `<main class="page narrow rdpage">
    ${s.hidden ? '<div class="card rdnote">This station is hidden. Only staff can see it.</div>' : ''}
    <section class="card rdhero">${art(s, 'big')}
      <div class="rdinfo"><div class="kindtag">Radio · ${esc(s.genre)}</div><h1>${esc(s.name)}</h1>
        <p class="rdcount"><span id="ears"></span><span id="subs"></span></p></div>
      <div class="rdon"><button type="button" class="rdplay" id="play" aria-label="Listen to ${esc(s.name)}"${on.track ? '' : ' disabled'}></button>
        <div class="rdtitle" aria-live="polite"><div class="rdlabel" id="state">${on.live ? LIVE + ' On now' : on.track ? 'On the air now' : 'Nothing playing yet'}</div><b id="title"></b><span id="artist"></span><div class="rdbar" id="bar" hidden><i></i></div></div></div>
      <label class="rdvol" id="volbox" hidden>Volume<input type="range" id="vol" min="0" max="100"></label>
      <div class="rdacts">${sub}<button class="btn" type="button" id="share">Share</button></div>
    </section>
    <section class="card esec" id="nextbox" hidden><h2>Coming up</h2><ol class="rdnext" id="next"></ol></section>
    <section class="card esec"><h2>About</h2><p class="rdabout">${esc(s.about || 'No description yet.')}</p>
      ${owner ? `<a class="rdowner" href="/${esc(owner.username)}">${avatarHTML(owner, 'sm')}<span>Run by <b>${esc(owner.name)}</b> <span class="puser">@${esc(owner.username)}</span></span></a>` : ''}
      <details class="rdmore"><summary>Listen in another app</summary><p>Car radios, VLC and most radio apps can play this address:</p><div class="rdlink"><input id="link" readonly aria-label="Stream address"><button class="btn sm" type="button" id="copy">Copy</button></div></details>
      <p class="rdfoot">${mine ? '' : `<button type="button" class="linkbtn" id="report">Report this station</button>`}${staff ? `<button type="button" class="linkbtn" id="hide">${s.hidden ? 'Bring back (staff)' : 'Hide (staff)'}</button>` : ''}</p></section>
  </main>`;
  return page({ title: s.name + ' — radio — our-stuff.ca', viewer, body, script: `OSRadioPages.station(${json({ ...s, subscribed, mine, on })});` });
}

function studio({ viewer, station: s, genres }) {
  const body = `<main class="page narrow peditor rdstudio">
    <div class="dirhead"><div class="rdhd">${art(s)}<div><div class="kindtag">Your studio</div><h1 id="sname">${esc(s.name)}</h1></div></div><a class="btn" href="${esc(s.url)}">View station</a></div>
    <p class="sub" id="status" role="status"></p>
    <section class="card esec" id="live"><div class="rdplhd"><h2>Go live</h2><span id="lvon" hidden>${LIVE} <time id="lvtime"></time></span></div>
      <div id="lvintro"><p class="sub">Broadcast from your microphone. Your show goes out instead of the playlist, which comes back on when you finish.</p>
        <p style="margin-top:12px"><button type="button" class="btn primary" id="lvset">Set up my microphone</button></p></div>
      <div id="lvbox" class="peditor" hidden>
        <div class="lvrow"><label>Microphone<select id="lvmic"></select></label><label>Best for<select id="lvkind"><option value="talk">Talking (cuts background noise)</option><option value="music">Singing and instruments</option></select></label></div>
        <div class="lvmeter" aria-hidden="true"><i id="lvbar"></i></div><p class="hint" id="lvhint" role="status"></p>
        <label id="lvname">Name of the show <span class="sub">(optional)</span><input id="lvtitle" maxlength="80" autocomplete="off" placeholder="e.g. Saturday kitchen party"></label>
        <label id="lvvol" hidden>Music volume <span class="sub">(press play on a track below to use it in your show)</span><input type="range" id="lvmusic" min="0" max="100" value="70"></label>
        <p class="sub" id="lvtips">Wear headphones if you can, and keep this page open with the screen on. Only broadcast music you made or have permission to use.</p>
        <div class="eacts"><button type="button" class="btn primary" id="lvgo">Go live</button><button type="button" class="btn" id="lvmute" aria-pressed="false" hidden>Mute</button><button type="button" class="btn" id="lvoff">Cancel</button></div></div>
      <p class="hint" id="lvsay" role="status"></p></section>
    <section class="card esec" id="drop"><h2>Add tracks</h2>
      <p class="sub">MP3, M4A, WAV, OGG or FLAC, up to 150 MB each. If a file doesn’t match your station, your device converts it first. New tracks join the end of your playlist.</p>
      <label class="rdrights"><input type="checkbox" id="rights"> <span>I made this music, or I have permission to broadcast it. Buying a song or album doesn’t include that.</span></label>
      <p style="margin-top:12px"><button type="button" class="btn primary" id="pick">Choose files</button><input type="file" id="files" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac,.aif,.aiff" multiple hidden></p>
      <div id="ups" aria-live="polite"></div></section>
    <section class="card esec"><div class="rdplhd"><h2>Playlist</h2><button type="button" class="btn sm" id="shuffle" hidden>Shuffle</button></div>
      <p class="sub" id="plinfo"></p><ol class="rdlist" id="list"></ol></section>
    <section class="card esec"><h2>Station details</h2>
      <div class="logorow"><span id="logobox">${art(s)}</span><button type="button" class="btn sm" id="logo">Change picture</button><input type="file" id="logofile" accept="image/*" hidden></div>
      <form id="sf">${fields(genres, s)}<p class="hint" id="serr" role="status"></p><div class="eacts"><button class="btn primary">Save</button><button type="button" class="linkbtn danger" id="del">Delete this station…</button></div></form></section>
    <p class="sub lvcredit">Converting and live sound use the <a href="https://lame.sourceforge.net" target="_blank" rel="noopener">LAME</a> MP3 encoder (<a href="/lame.LICENSE.txt" target="_blank">licence</a>).</p>
  </main>`;
  return page({ title: 'Studio: ' + s.name + ' — our-stuff.ca', viewer, body, script: `OSRadioPages.studio(${json({ ...s, worker: '/radio-encode.js?v=' + ASSET_V })});` });
}

module.exports = { dial, editor, station, studio };
