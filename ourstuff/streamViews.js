// Page templates for our-stuff.ca/streams. Scripts and styles: public/streams.js, streams.css, and stream-encode.js (the studio).
const { esc, json, layout, avatarHTML, ICON_SEARCH, ASSET_V } = require('./views');
const { CATEGORIES, MAX_TITLE, MAX_ABOUT, MAX_CHAT, MAX_COMMENT } = require('../lib/streams');

const page = o => layout({ active: 'streams', asset: 'streams', posts: true, ...o });
const fields = () => `
      <label>Title<input name="title" required minlength="2" maxlength="${MAX_TITLE}" autocomplete="off" placeholder="e.g. Sunday kitchen jam"></label>
      <label>What it’s about<select name="category" required><option value="">Pick one…</option>${CATEGORIES.map(c => `<option>${esc(c)}</option>`).join('')}</select></label>
      <label>Description <span class="sub">(optional)</span><textarea name="about" rows="3" maxlength="${MAX_ABOUT}" placeholder="What people will see"></textarea></label>
      <label class="stcheck"><input type="checkbox" name="chatOn" checked> <span>Live chat beside the video</span></label>
      <label class="stcheck"><input type="checkbox" name="commentsOn" checked> <span>Comments under the video</span></label>`;

function library({ viewer, categories }) {
  const body = `<main class="page">
    <div class="dirhead"><div><h1>Streams</h1><p class="sub">Live video from members. Watch, chat along, and leave a comment.</p></div>
      <a class="btn primary" href="${viewer ? '/streams/new' : '/login?return=%2Fstreams%2Fnew'}">Go live</a></div>
    <form class="bigsearch" id="rs" role="search" style="margin-top:18px">${ICON_SEARCH}<input name="q" type="search" placeholder="Search streams and people" aria-label="Search streams and people" autocomplete="off" maxlength="60"></form>
    <div class="chips" id="cats"><button class="chip on" data-cat="" aria-pressed="true">All</button>${viewer ? '<button class="chip" data-mine="1" aria-pressed="false">Your streams</button>' : ''}${categories.map(c => `<button class="chip" data-cat="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join('')}</div>
    <section class="section" id="nowbox" hidden><h2>Live now</h2><div class="grid stgrid" id="now"></div></section>
    <section class="section"><h2 id="pasth">Watch again</h2><div class="grid stgrid" id="past"><div class="card empty" style="grid-column:1/-1">Loading…</div></div>
      <div class="feedmore"><button class="btn" id="rmore" hidden>Show more</button></div></section>
  </main>`;
  return page({ title: 'Streams — our-stuff.ca', viewer, body, script: 'OSStreams.library();' });
}

function editor({ viewer, used, max }) {
  const left = Math.max(0, (max - used) / 1073741824);
  const body = `<main class="page narrow peditor">
    <h1>Set up a stream</h1><p class="sub">Nothing goes live yet. Next you’ll check your camera and sound, and you can send people the link first.</p>
    <form class="card esec" id="sf">${fields()}
      <label class="stcheck"><input type="checkbox" name="keep" checked> <span>Save a recording, so people can watch later <span class="sub">(you have ${left.toFixed(1)} GB left, about ${left * 1.6 < 1 ? Math.round(left * 96) + ' minutes' : Math.round(left * 1.6) + (Math.round(left * 1.6) === 1 ? ' hour' : ' hours')})</span></span></label>
      <p class="sub" style="margin-top:14px">Streams are public. Our <a href="/rules" target="_blank">rules</a> apply to the video and everything said about it. Only show music, games and videos you have permission to broadcast.</p>
      <p class="hint bad" id="serr" role="alert"></p>
      <div class="eacts"><button class="btn primary" id="sgo">Next: camera and sound</button><a class="btn" href="/streams">Cancel</a></div></form>
  </main>`;
  return page({ title: 'Set up a stream — our-stuff.ca', viewer, body, script: 'OSStreams.editor();' });
}

const chatBox = (viewer, s) => `<aside class="card stchat" aria-label="Chat"><h2 id="chatt">Live chat</h2>
      <div class="stmsgs" id="chat" tabindex="0" role="log" aria-label="Chat messages"><p class="stempty">Loading…</p></div><button type="button" class="btn sm" id="chatnew" hidden></button>
      ${!viewer ? `<p class="stin"><a class="btn primary sm" href="/login?return=${encodeURIComponent(s.url)}">Sign in to chat</a></p>` : s.blocked ? '<p class="stin sub">The host turned off chat and comments for you.</p>' : `<form id="chatf" class="stsend"><input maxlength="${MAX_CHAT}" placeholder="Say something" aria-label="Chat message" autocomplete="off" enterkeyhint="send"><button class="btn primary">Send</button></form>`}</aside>`;
const commentBox = (viewer, s) => `<section class="card esec stcom"><h2>Comments <span id="comn"></span></h2>
      ${!viewer ? `<p style="margin-top:10px"><a class="btn sm" href="/login?return=${encodeURIComponent(s.url)}">Sign in to comment</a></p>` : s.blocked ? '' : `<form id="comf"><textarea rows="2" maxlength="${MAX_COMMENT}" placeholder="Leave a comment" aria-label="Leave a comment"></textarea><button class="btn primary">Comment</button></form>`}
      <div id="comments"><p class="stempty">Loading…</p></div></section>`;
const detailsForm = `<template id="dform"><h2>Stream details</h2><form class="peditor">${fields()}<h3 style="margin-top:18px">People you silenced</h3><div id="blocked" class="sub">…</div><p class="hint bad" id="derr"></p><div class="rpacts"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form></template>`;

function watch({ viewer, owner, following, stream: s }) {
  const follow = !owner || s.mine ? '' : viewer ? `<button type="button" class="btn sm" id="follow" aria-pressed="${following}">${following ? 'Following ✓' : '+ Follow'}</button>` : `<a class="btn sm" href="/login?return=${encodeURIComponent(s.url)}">+ Follow</a>`;
  const body = `<main class="page stwatch" data-status="${esc(s.status)}">
    ${s.hidden ? '<div class="card stnote">This stream is hidden. Only staff can see it.</div>' : ''}
    <div class="stcols"><div class="stscreen"><video id="video" controls playsinline hidden></video><div class="stmsg" id="stmsg" aria-live="polite" hidden></div><button type="button" class="btn primary" id="unmute" hidden>🔊 Tap for sound</button></div>
      ${chatBox(viewer, s)}
      <div class="stunder"><section class="card esec"><div class="kindtag">${esc(s.category)}</div><h1 id="sttitle">${esc(s.title)}</h1><p class="stcount" id="stcount"></p>
        <div class="stby">${owner ? `<a class="stowner" href="/${esc(owner.username)}">${avatarHTML(owner, 'sm')}<span><b>${esc(owner.name)}</b> <span class="puser">@${esc(owner.username)}</span></span></a>` : ''}<div class="stbtns">${follow}<button type="button" class="btn sm" id="share">Share</button>${s.mine ? '<button type="button" class="btn sm" id="edit">Edit</button>' : ''}</div></div>
        <p class="stabout" id="stabout">${esc(s.about)}</p>
        <p class="stfoot">${s.mine ? '<button type="button" class="linkbtn danger" id="del">Delete this stream…</button>' : '<button type="button" class="linkbtn" id="report">Report this stream</button>'}${s.staff && !s.mine ? `<button type="button" class="linkbtn" id="hide">${s.hidden ? 'Bring back (staff)' : 'Hide (staff)'}</button>` : ''}</p></section>
      ${commentBox(viewer, s)}</div></div>${s.mine ? detailsForm : ''}
  </main>`;
  return page({ title: s.title + ' — our-stuff.ca', viewer, body, room: viewer ? s.id : null, script: `OSStreams.watch(${json({ ...s, owner })});` });
}

function studio({ viewer, owner, stream: s }) {
  const body = `<main class="page stwatch ststudio" data-status="live">
    <div class="dirhead"><div><div class="kindtag">Your studio</div><h1 id="sttitle">${esc(s.title)}</h1></div><div class="stbtns"><button type="button" class="btn sm" id="share">Share link</button><button type="button" class="btn sm" id="edit">Edit</button><a class="btn sm" href="${esc(s.url)}" target="_blank" rel="noopener">Viewers’ page</a></div></div>
    <div class="stcols"><div><div class="stscreen"><canvas id="preview"></canvas><div class="stmsg" id="stsetup"><p><b>Nobody can see you yet</b></p><p>Set up your camera and microphone, then go live when you’re ready.</p><button type="button" class="btn primary" id="stset">Set up my camera</button><button type="button" class="btn" id="stendnow" hidden>End the stream</button></div></div>
        <div id="stlivebar" hidden><span class="stlive">LIVE</span> <time id="sttime"></time> <span id="stwatching"></span></div>
        <p class="hint" id="stsay" role="status"></p>
        <section class="card esec peditor" id="stbox" hidden>
          <div class="chips" role="group" aria-label="What viewers see"><button type="button" class="chip" data-mode="camera">Camera</button><button type="button" class="chip" data-mode="screen">Screen</button><button type="button" class="chip" data-mode="both">Screen and camera</button><button type="button" class="chip" data-mode="off">Camera off</button></div>
          <div class="strow"><label id="stcamw">Camera<select id="stcam"></select></label><label>Microphone<select id="stmic"></select></label><label>Sound is mostly<select id="stkind"><option value="talk">Talking (cuts background noise)</option><option value="music">Singing and instruments</option></select></label><label>Picture<select id="stbig"><option value="1">Sharp (720p)</option><option value="0">Smaller, for slow internet (480p)</option></select></label></div>
          <div class="stmeter" aria-hidden="true"><i id="stbar"></i></div><p class="hint" id="sthear" role="status"></p>
          <div class="eacts"><button type="button" class="btn primary" id="stgo">Go live</button><button type="button" class="btn" id="stmute" aria-pressed="false">Mute</button><button type="button" class="btn" id="stcorner" hidden>Move camera corner</button><button type="button" class="btn" id="stend" hidden>End stream</button></div></section>
        <p class="sub sttips">Keep this page open while you’re live. On a phone, keep the screen on too. ${s.keep ? 'This stream is being recorded.' : 'This stream won’t be recorded.'}</p></div>
      ${chatBox(viewer, s)}
      <div class="stunder">${commentBox(viewer, s)}<p class="stfoot"><button type="button" class="linkbtn danger" id="del">Delete this stream…</button></p></div></div>${detailsForm}
  </main>`;
  return page({ title: 'Studio: ' + s.title + ' — our-stuff.ca', viewer, body, room: s.id, script: `OSStreams.studio(${json({ ...s, owner, worker: '/stream-encode.js?v=' + ASSET_V })});` });
}

module.exports = { library, editor, watch, studio };
