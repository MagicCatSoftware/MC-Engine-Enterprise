// our-stuff.ca/plan — the monthly plan, single extras and where the member stands (lib/plans.js). Mounted by
// server.js before the /:username catch-all. Paying and cancelling happen on Stripe's own pages.
const Plans = require('../lib/plans');
const { esc, layout } = require('./views');

const day = d => new Date(d).toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Halifax' });
const PRICE = Plans.money(Plans.PLAN_CENTS);
const ICON = { build: '✨', page: '📄', article: '📰', game: '🎮', app: '⚡' };
const MAKE = { build: '/get-started#ai-build', page: '/pages/new', article: '/articles/new', game: '/games/new', app: '/apps/new' };
const cap = s => s[0].toUpperCase() + s.slice(1);

function planPage({ viewer, st, say }) {
  const I = Plans.ITEMS, on = st && st.active && !st.free, late = st && !st.free && ['past_due', 'unpaid'].includes(st.status);
  const includes = `<ul class="planlist">${Object.values(I).map(i => `<li>${i.month} ${i.month > 1 ? i.many : i.one} a month${i === I.build ? ', for your profile or pages' : ''}</li>`).join('')}<li>${Plans.INSIDE.artset.month} sets of AI pictures for articles</li><li>${Plans.AI_CHANGES} AI changes for each game and app</li><li>Unlimited posts</li></ul>`;
  const top = st && st.free ? `<section class="card plancard"><h2>You’re an admin</h2><p class="sub">Everything is free for you, with no limits. Members see the plan and prices below.</p></section>`
    : on ? `<section class="card plancard"><h2>You’re on the plan</h2><p class="sub">${PRICE} CAD a month. ${st.ending ? `It’s cancelled and runs until <b>${day(st.until)}</b>.` : `It renews on <b>${day(st.until)}</b>, and everything below starts fresh then.`}</p>
        <div class="eacts"><a class="btn" href="/plan/manage">${st.ending ? 'Keep my plan, or see receipts' : 'Change card, see receipts or cancel'}</a></div></section>`
    : late ? `<section class="card feebox due"><b>Your last payment didn’t go through</b><span>The plan is paused until it does. Everything you’ve made is still up.</span><div class="eacts" style="margin-top:8px"><a class="btn primary" href="/plan/manage">Update my card</a></div></section>` : '';
  const offer = on || late ? '' : `<section class="card plancard"><h2>The our-stuff.ca plan</h2><div class="planprice">${PRICE} <small>CAD a month</small></div>${includes}
      ${st && st.free ? '' : '<div class="eacts"><a class="btn primary" href="/plan/pay/plan">Get the plan</a></div>'}
      <p class="hint">It renews every month until you cancel, which you can do here any time. You keep it until the end of the month you’ve paid for, and what you’ve made stays up. Unused amounts don’t carry over.</p></section>`;
  const rows = Object.entries(I).map(([k, i]) => { const s = st && !st.free ? st.items[k] : null, bits = [];
    if (s && on) bits.push(`${Math.max(0, i.month - s.used)} of ${i.month} left this month`);
    if (s && s.taste) bits.push(on ? 'plus your free one' : 'your first one is free'); if (!s && i.free) bits.push('your first one is free');
    if (s && s.extra) bits.push(`${s.extra} bought and ready to use`);
    return `<div class="planrow"><div><b>${ICON[k]} ${esc(cap(i.one))}</b><p class="sub">${esc(i.about)}${bits.length ? ` · <b style="display:inline">${esc(bits.join(' · '))}</b>` : ''}</p>${s && on ? `<div class="planbar" aria-hidden="true"><i style="width:${Math.max(0, 100 - s.used / i.month * 100)}%"></i></div>` : ''}</div>
      <div class="eacts" style="margin:0">${s && s.left ? `<a class="btn primary sm" href="${MAKE[k]}">Make one</a>` : ''}${st && st.free ? `<span>${Plans.money(i.cents)}</span>` : `<a class="btn sm${s && s.left ? ' ghost' : ''}" href="/plan/pay/${k}">Buy one · ${Plans.money(i.cents)}</a>`}</div></div>`; }).join('');
  const body = `<main class="page narrow"><h1>${viewer && st && !st.free ? 'Your plan' : 'Plan and prices'}</h1>
    <p class="sub">Posting, chatting, chatrooms, radio, streams and following people are free.</p>
    ${say ? `<div class="card feebox ${say.bad ? 'due' : 'good'}" role="status"><b>${esc(say.title)}</b><span>${esc(say.text)}</span></div>` : ''}
    ${top}${offer}
    <section class="card plancard"><h2>${on ? 'This month' : 'One at a time'}</h2><p class="sub">${on ? 'Used up this month’s? Buy just what you need.' : 'No plan needed.'} What you buy is kept until you use it. Prices are in Canadian dollars, paid once.</p>${rows}</section>
    <p class="hint">Payments are handled by Stripe: we never see your card number.${st && st.customer ? ' <a href="/plan/manage">See your receipts</a>.' : ' It emails you a receipt.'}</p></main>`;
  return layout({ title: 'Plan and prices — our-stuff.ca', viewer, active: 'plan', body, script: '' });
}

module.exports = function mountPlans(app, d) {
  const { views, pageLogin, requireUser, asyncH, send, viewerOf, rateLimit } = d;
  const sorry = (req, res, e) => { console.error('[plan]', e.message); send(res, views.notFound({ viewer: viewerOf(req), message: e.status ? e.message : 'We couldn’t reach Stripe just now. Nothing was charged. Please try again in a minute.' }), e.status || 502); };
  app.get('/plan', asyncH(async (req, res) => {
    const st = req.user ? await Plans.standing(req.user, { check: !!(req.query.back || req.query.cancelled) }) : null;
    send(res, planPage({ viewer: viewerOf(req), st, say: req.query.cancelled ? { bad: true, title: 'Nothing was charged', text: 'You left before paying. Everything is as it was.' } : null }));
  }));
  // back from Stripe. ?cs= is only looked up among this member's own checkouts
  app.get('/plan/done', pageLogin, asyncH(async (req, res) => {
    const id = String(req.query.cs || '').slice(0, 200), mine = id && await Plans.bought(req.user, id), st = await Plans.standing(req.user, { check: true });
    const say = id && !mine ? { bad: true, title: 'Waiting for Stripe to confirm it', text: 'This usually takes a few seconds. Refresh this page to check again.' }
      : mine && mine.kind !== 'plan' ? { title: 'Paid. Thank you!', text: `You have ${Plans.ITEMS[mine.kind].one === 'article' || mine.kind === 'build' ? 'an' : 'a'} ${Plans.ITEMS[mine.kind].one} ready to make. If you were in the middle of something, go back to that tab and press the button again.` }
      : { title: 'Welcome to the plan. Thank you!', text: 'If you were in the middle of something, go back to that tab and press the button again.' };
    send(res, planPage({ viewer: viewerOf(req), st, say }));
  }));
  // These only open a page at Stripe: nothing is charged until the member pays there
  const payLimit = rateLimit({ windowMs: 60 * 60_000, max: 30, keyFn: req => 'plan:' + req.user._id, message: 'Please try again later.' });
  app.get('/plan/pay/:kind', pageLogin, payLimit, async (req, res) => {
    try {
      if (Plans.isFree(req.user)) return res.redirect('/plan');
      if (req.params.kind === 'plan') { const u = await Plans.refresh(req.user, true); if (Plans.active(u) || ['past_due', 'unpaid'].includes(u.subscriptionStatus)) return res.redirect('/plan'); } // (never two at once)
      res.redirect(303, await Plans.checkout(req.user, req.params.kind));
    } catch (e) { sorry(req, res, e); }
  });
  app.get('/plan/manage', pageLogin, payLimit, async (req, res) => { try { res.redirect(303, await Plans.portal(req.user)); } catch (e) { e.status === 400 ? res.redirect('/plan') : sorry(req, res, e); } });
  const askLimit = rateLimit({ windowMs: 60_000, max: 40, keyFn: req => 'planq:' + req.user._id, message: 'Please slow down.' });
  app.get('/api/plan', requireUser, askLimit, asyncH(async (req, res) => { const s = await Plans.standing(req.user, { check: !!req.query.check }); res.json({ free: s.free, active: s.active, items: s.items }); }));
};
