// Page templates for our-stuff.ca/chatrooms. The scripts and styles are public/rooms.js and rooms.css.
const { esc, json, layout, avatarHTML, ICON_SEARCH } = require('./views');
const { MAX_NAME, MAX_ABOUT, MAX_BODY } = require('../lib/rooms');

const page = o => layout({ active: 'rooms', asset: 'rooms', ...o });
const fields = (topics, r) => `
      <label>Name<input name="name" required minlength="3" maxlength="${MAX_NAME}" autocomplete="off" placeholder="e.g. Halifax music lovers" value="${esc(r ? r.name : '')}"></label>
      <label>What it’s about <span class="sub">(optional)</span><textarea name="about" rows="3" maxlength="${MAX_ABOUT}" placeholder="Who it’s for, and what people talk about">${esc(r ? r.about : '')}</textarea></label>
      <label>Topic<select name="topic" required><option value="">Pick one…</option>${topics.map(t => `<option${r && r.topic === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;

// The library of rooms
function library({ viewer, topics }) {
  const body = `<main class="page">
    <div class="dirhead"><div><h1>Chatrooms</h1><p class="sub">Live rooms run by members. Find one that interests you and join in, or start your own.</p></div>
      <a class="btn primary" href="${viewer ? '/chatrooms/new' : '/login?return=%2Fchatrooms%2Fnew'}">+ Create a chatroom</a></div>
    <form class="bigsearch" id="rs" role="search" style="margin-top:18px">${ICON_SEARCH}<input name="q" type="search" placeholder="Search chatrooms" aria-label="Search chatrooms" autocomplete="off" maxlength="60"></form>
    <div class="chips" id="topics"><button class="chip on" data-topic="" aria-pressed="true">All</button>${viewer ? '<button class="chip" data-mine="1" aria-pressed="false">Your rooms</button>' : ''}${topics.map(t => `<button class="chip" data-topic="${esc(t)}" aria-pressed="false">${esc(t)}</button>`).join('')}</div>
    <section class="section"><div class="grid rmgrid" id="rooms"><div class="card empty" style="grid-column:1/-1">Loading…</div></div>
      <div class="feedmore"><button class="btn" id="rmore" hidden>Show more</button></div></section>
  </main>`;
  return page({ title: 'Chatrooms — our-stuff.ca', viewer, body, script: 'OSRooms.library();' });
}

function editor({ viewer, topics }) {
  const body = `<main class="page narrow peditor">
    <h1>Create a chatroom</h1><p class="sub">It opens straight away and shows in the library for everyone. You run it: you can delete messages and remove people. Our <a href="/rules" target="_blank">rules</a> apply in every room.</p>
    <form class="card esec" id="rf">${fields(topics)}
      <p class="hint bad" id="rerr" role="alert"></p>
      <div class="eacts"><button class="btn primary" id="rgo">Create chatroom</button><a class="btn" href="/chatrooms">Cancel</a></div></form>
  </main>`;
  return page({ title: 'Create a chatroom — our-stuff.ca', viewer, body, script: 'OSRooms.editor();' });
}

// For someone signed out: what the room is, and how to get in
function door({ viewer, room, here }) {
  const body = `<main class="page narrow"><div class="card cta" style="margin-top:40px">
    <div class="kindtag">Chatroom · ${esc(room.topic)}</div><h1>${esc(room.name)}</h1>${room.about ? `<p>${esc(room.about)}</p>` : ''}
    <p>${here ? `<b>${here} ${here === 1 ? 'person' : 'people'} here now.</b> ` : ''}Sign in to read along and join in.</p>
    <a class="btn primary" href="/login?return=${encodeURIComponent(room.url)}">Sign in to join</a> <a class="btn" href="/chatrooms">All chatrooms</a></div></main>`;
  return page({ title: room.name + ' — chatroom — our-stuff.ca', viewer, body });
}

function room({ viewer, room, topics }) {
  const body = `<div class="room" id="room">
    <section class="thread">
      <div class="thead"><a class="btn sm ghost rmback" href="/chatrooms" aria-label="All chatrooms">←</a>
        <div class="rmtitle"><h1 id="rname">${esc(room.name)}</h1><div class="puser" id="rabout">${esc(room.about || room.topic)}</div></div>
        <button class="btn sm" id="whobtn" type="button" aria-expanded="false" aria-controls="who"><span class="rmdot"></span><span id="heren">0</span><span class="rmword">&nbsp;here</span></button></div>
      <div class="rmnote" id="rnote" role="status" hidden></div>
      <div class="msgs rmsgs" id="msgs" role="log" aria-label="Messages" tabindex="0"><div class="blank">Loading…</div></div>
      <button class="btn sm rmnew" id="rnew" type="button" hidden>New messages ↓</button>
      <form class="compose" id="cf"><textarea id="tx" rows="1" maxlength="${MAX_BODY}" placeholder="Message everyone here" aria-label="Message"></textarea><button class="btn primary" id="sendb">Send</button></form>
    </section>
    <aside class="rmwho" id="who" aria-label="About this chatroom">
      <button class="rmx" id="whox" type="button" aria-label="Close">×</button>
      <h2>Here now</h2><div id="people"></div>
      <h2>About</h2><p class="rmabout" id="rabout2">${esc(room.about || 'No description yet.')}</p>
      <p class="rmmeta"><span class="pill" id="rtopic">${esc(room.topic)}</span></p>
      ${room.owner ? `<p class="rmmeta">Run by <a href="/${esc(room.owner.username)}"><b>@${esc(room.owner.username)}</b></a></p>` : ''}
      <div class="rmtools">
        <button class="btn sm" type="button" data-room="share">Copy link</button>
        ${room.mine ? '<button class="btn sm" type="button" data-room="manage">Manage room</button>' : '<button class="btn sm" type="button" data-room="report">Report room</button>'}
        ${room.staff ? `<button class="btn sm" type="button" data-room="hide">${room.hidden ? 'Bring back (staff)' : 'Hide (staff)'}</button>` : ''}
      </div>
      <p class="rmmeta"><a href="/rules" target="_blank">Our rules</a> apply here.</p>
    </aside>
    ${room.mine ? `<template id="mform"><h2>Manage room</h2><form class="peditor" id="mf">${fields(topics)}<p class="hint bad" id="merr" role="alert"></p>
      <div class="rpacts"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>
      <h3 class="rmh3">People you removed</h3><div id="mblocked" class="sub">Loading…</div>
      <div class="rmdel"><button type="button" class="linkbtn danger" id="mdel">Delete this chatroom…</button></div></template>` : ''}
  </div>`;
  return page({ title: room.name + ' — chatroom — our-stuff.ca', viewer, body, noFooter: true, posts: true, room: room.id, script: `OSRooms.room(${json(room)});` });
}

module.exports = { library, editor, door, room };
