// Every deal in one place: offers to answer, deals running, proposals waiting and past deals, and the form for interline and codeshare. #partnerships/12 is one deal, where it is accepted, taken back or ended.
import { esc, icon, pill, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { dealParts, NAMES, WRONG } from '../deals.js';
import { showWish, styles as wishStyles, wishOf } from '../wish.js';
import { airlineOf } from '../../sim/airlines.js';
import { weekByRoute } from '../../sim/routes.js';
import { chanceOf, chanceWord, commissionFrom, commissionTo, flightPay, flightsAt, rateOf } from '../../sim/partnerships.js';
import { DAY } from '../../sim/clock.js';
import { craftOf } from '../../sim/fleet.js';
import { answerOffer, endEarly, incomeFor, signingFor, weeklyFor, withdraw } from '../../sim/systems/partnerships.js';

export const styles = ['partners.tokens', 'partners', ...wishStyles];
const WHY = { withdrawn: 'Taken Back', refused: 'They Said No', turnedDown: 'You Said No', lapsed: 'Not Answered', goodbye: 'They Took It Back', closed: 'Airline Closed', ended: 'Ended', finished: 'Finished', unpaid: 'Not Signed', gone: 'Not Started', done: 'Done' };
let kept = null;
// The message an offer came in, while the Inbox still has it.
const noteFor = (save, id) => save.notes?.find((x) => x.system === 'partnerships' && x.kind === 'wish' && x.offer === id);

export function show(root, ctx, id) { return id ? one(root, ctx, Number(id)) : all(root, ctx); }

function all(root, ctx) {
  const { world, fmt } = ctx, { partnerships: rules } = world, part = dealParts(root, ctx, draw), { city, row } = part, ends = () => [...new Set(ctx.save.routes.flatMap((r) => r.ends))];
  if (kept?.founded !== ctx.save.foundedAt) kept = { founded: ctx.save.foundedAt, kind: 'interline', airline: null, generous: false, find: '', commission: rules.commission.standard, nonstop: false, past: '', every: false };
  const ask = () => ({ kind: kept.kind, airline: kept.airline, ...(kept.kind === 'codeshare' && { commission: kept.commission, nonstop: kept.nonstop }), ...part.termDates(kept), ...(kept.generous && { generous: true }) });
  const profitWith = (deals) => weekByRoute(world, { ...ctx.save, partnerships: { ...ctx.save.partnerships, deals } }, ctx.now()).reduce((n, r) => n + r.week.profit, 0);
  // Airlines that fly from our airports, the busiest there first.
  const known = () => { const at = ends(), day = part.day(); return world.airlines.airlines.map((a) => { const places = at.map((iata) => ({ iata, n: flightsAt(world, ctx.save, a.id, iata, day) })).filter((x) => x.n).sort((x, y) => y.n - x.n); return { airline: a, places, flights: places.reduce((n, x) => n + x.n, 0) }; }).sort((x, y) => y.flights - x.flights); };
  const says = (v) => `${fmt.one(v)}%`;

  function choices() {
    const text = kept.find.trim().toLowerCase(), list = known().filter((x) => (text ? x.airline.name.toLowerCase().includes(text) || x.airline.iata.toLowerCase() === text : x.flights)), day = part.day();
    return list.length ? list.slice(0, rules.shown).map((x) => { const { percent } = chanceOf(world, ctx.save, { ...ask(), airline: x.airline.id, day }); return `<label class="pa-pick"><input type="radio" name="pa-airline" value="${x.airline.id}" ${kept.airline === x.airline.id ? 'checked' : ''}><span><b>${named(x.airline)}</b><small>${x.flights ? `${fmt.count(x.flights, 'flight', 'flights')} a week at ${x.places.slice(0, 2).map((p) => city(p.iata)).join(' and ')}` : 'Not at any of your airports'}</small></span><small>${chanceWord(world, percent)}</small></label>`; }).join('') : '<p class="empty">No airline matches.</p>';
  }
  function result() {
    const a = ask(), day = part.day(), now = part.mine().deals, others = now.filter((d) => !(d.airline === a.airline && rules.kinds[d.kind])), extra = Math.round(profitWith([...others, { ...a, id: 0, since: 0 }]) - profitWith(now)), code = a.kind === 'codeshare';
    return `${part.chance(a)}<dl>${row('Their Passengers', fmt.change(extra), 'more profit a week from your flights')}${code ? row('You Keep on Their Seats', fmt.change(commissionFrom(world, ctx.save, a.airline, day, a)), 'a week in commission') + row('They Keep on Yours', fmt.change(-commissionTo(world, ctx.save, a, day)), 'a week in commission') : ''}${row('Fee', fmt.money(rules.kinds[a.kind].weekly), 'a week')}${part.signing(a)}</dl>${part.send(a)}<p class="hint">Our estimate, for a normal week.</p>`;
  }
  function side() {
    if (!kept.airline) return '<p class="empty">Choose an airline to see what the deal would bring.</p>';
    return `<h2>${named(airlineOf(world, kept.airline))}</h2><div class="pa-terms">${kept.kind === 'codeshare' ? `${part.slide('commission', 'Commission', rules.commission, kept.commission, says)}<p class="hint">What the airline that sells a ticket keeps. It works both ways.</p><label class="tick"><input type="checkbox" data-nonstop ${kept.nonstop ? 'checked' : ''}><span>Let Them Sell Your Nonstop Flights<small>Otherwise only as part of a longer trip</small></span></label>` : ''}${part.dates(kept)}${part.more(kept)}</div><div class="pa-result" data-result aria-live="polite">${result()}</div>`;
  }
  const list = (title, note, rows) => (rows.length ? `<section class="card"><header class="card-head"><div><h2>${title}</h2>${note ? `<p>${note}</p>` : ''}</div></header><ul class="pa-list">${rows.join('')}</ul></section>` : '');
  const line = (d, money, note, tag) => `<li><span><b>${named(airlineOf(world, d.airline))}</b><small>${part.about(d)}</small></span><span class="pa-kind">${pill(NAMES[d.kind])}<small>${tag}</small></span><span class="pa-money"><b>${money}</b><small>${note}</small></span><span class="pa-end">${d.because && noteFor(ctx.save, d.id) ? `<a class="button" href="#inbox/${noteFor(ctx.save, d.id).id}">Read Message${icon('chevron-right')}</a>` : part.see(d)}</span></li>`;
  function draw() {
    const { deals, asks, offers, signed, past } = part.mine(), day = part.day(), money = (d) => incomeFor(world, ctx.save, d, day) - weeklyFor(world, ctx.save, d, day), fees = deals.reduce((n, d) => n + weeklyFor(world, ctx.save, d, day), 0), income = deals.reduce((n, d) => n + incomeFor(world, ctx.save, d, day), 0), kinds = [...new Set(past.map((d) => NAMES[d.kind]))], old = past.filter((d) => !kept.past || NAMES[d.kind] === kept.past), n = (x) => fmt.count(Math.max(1, x), 'day', 'days');
    const net = (d) => (['flying', 'lounge'].includes(d.kind) ? line(d, d.kind === 'flying' ? 'Each Flight' : 'Each Guest', 'paid as they go', part.when(d)) : line(d, fmt.change(Math.round(money(d))), 'a week in fees', part.when(d)));
    root.innerHTML = `<div class="page pa-page">${pageHead('Partnerships Overview', 'Deals that bring other airlines\' passengers to your flights.')}
      ${deals.length || asks.length || offers.length ? part.strip([['Deals', fmt.whole(deals.length), 'Running Now'], ['Waiting', fmt.whole(asks.length), 'For Their Answer'], ['Paid by Partners', fmt.money(Math.round(income)), 'A Week'], ['Paid to Partners', fmt.money(Math.round(fees)), 'A Week']]) : ''}
      ${list('Offers for You', '', offers.map((d) => line(d, fmt.change(Math.round(money(d))), 'a week in fees', `Answer within ${n(d.until - part.today())}`)))}
      ${list('Your Deals', '', [...deals, ...signed].map(net))}
      ${list('Waiting for an Answer', '', asks.map((d) => line(d, fmt.money(signingFor(world, d)), 'to sign', `Within ${n(rules.answerDays[1])}`)))}
      ${ctx.save.routes.length ? `<div class="pa-build"><section class="card"><header class="card-head"><div><h2>Propose a Deal</h2><p>${rules.kinds[kept.kind].line}.</p></div></header><div class="pa-form"><div class="segment" role="group" aria-label="Kind of deal">${Object.entries(rules.kinds).map(([key, k]) => `<button type="button" data-kind="${key}" aria-pressed="${key === kept.kind}">${k.name}</button>`).join('')}</div><div class="field"><div class="picker search">${icon('search')}<input id="pa-find" type="search" value="${esc(kept.find)}" placeholder="Airline Name or Code" aria-label="Find an airline" autocomplete="off" spellcheck="false"></div></div></div><div class="pa-picks" data-picks>${choices()}</div></section><section class="card pa-side" data-side>${side()}</section></div>` : '<section class="card"><header class="card-head"><h2>No Routes Yet</h2></header><p class="empty">Partners bring passengers to airports you both fly from. Plan your first route in the menu under Network.</p></section>'}
      ${past.length ? `<section class="card"><header class="card-head pa-head"><h2>Past Deals</h2>${kinds.length > 1 ? `<select data-past aria-label="Kind of past deal"><option value="">All Kinds</option>${kinds.map((k) => `<option ${k === kept.past ? 'selected' : ''}>${k}</option>`).join('')}</select>` : ''}</header><ul class="pa-list">${(kept.every ? old : old.slice(0, rules.shown)).map((d) => line(d, WHY[d.why], part.dateOf(d.closed), d.theirs ? 'Their Offer' : 'Your Proposal')).join('')}</ul>${old.length > rules.shown && !kept.every ? `<p class="list-more"><button type="button" class="button" data-every>Show More</button><span class="dim">${fmt.whole(rules.shown)} of ${fmt.whole(old.length)}</span></p>` : ''}</section>` : ''}</div>`;
  }
  const $ = (s) => root.querySelector(s), again = () => { $('[data-picks]').innerHTML = choices(); if ($('[data-result]')) $('[data-result]').innerHTML = result(); };
  function onClick(e) { const kind = e.target.closest('[data-kind]')?.dataset.kind; if (kind) { kept.kind = kind; draw(); $(`[data-kind="${kind}"]`).focus(); } if (e.target.closest('[data-every]')) { kept.every = true; draw(); } if (e.target.closest('[data-send]')) part.ask(ask()); }
  function onInput(e) {
    const { target: t } = e; if (t.id === 'pa-find') { kept.find = t.value; $('[data-picks]').innerHTML = choices(); } if (t.name === 'pa-airline') { kept.airline = t.value; $('[data-side]').innerHTML = side(); }
    if (t.matches('[data-past]')) { kept.past = t.value; draw(); $('[data-past]').focus(); } if (t.matches('[data-term]')) kept.commission = part.slid(t, says); else if (t.matches('[data-nonstop]')) kept.nonstop = t.checked; else if (t.matches('[data-more]')) kept.generous = t.checked; else if (t.matches('[data-date]')) part.dated(t, kept); else return; again();
  }
  root.addEventListener('click', onClick); root.addEventListener('input', onInput); ctx.relayout = draw; draw();
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); };
}

function one(root, ctx, id) {
  const wish = wishOf(ctx.save, id); if (wish) { root.innerHTML = `<div class="page">${pageHead('An Offer for You', '', '', ['#partnerships', 'Partnerships Overview'])}<div data-wish></div></div>`; showWish(root.querySelector('[data-wish]'), ctx, id, noteFor(ctx.save, id)); return; }
  const { world, fmt } = ctx, { partnerships: rules } = world, part = dealParts(root, ctx, draw), { row } = part, BACK = '<a class="button" href="#partnerships">All Deals</a>'; let sure = false;
  function find() { const m = part.mine(); for (const [state, list] of Object.entries({ running: m.deals, signed: m.signed, waiting: m.asks, offer: m.offers, past: m.past })) { const d = list.find((x) => x.id === id); if (d) return { d, state }; } return {}; }
  // The terms both sides agreed to, for any kind of deal.
  function terms(d, day) {
    const list = [['Kind', NAMES[d.kind]], ['About', part.about(d)]], money = (n) => fmt.money(Math.round(n)), past = d.why;
    if (d.kind === 'codeshare') list.push(['Commission', `${fmt.one(rateOf(world, d))}%`, 'kept by the airline that sells the ticket'], ['Nonstop Flights', d.nonstop ? 'They Can Sell Yours' : 'Only in Longer Trips']);
    if (rules.kinds[d.kind] && !past) { const all = part.mine().deals.filter((x) => x.id !== d.id && !(x.airline === d.airline && rules.kinds[x.kind])), profit = (deals) => weekByRoute(world, { ...ctx.save, partnerships: { ...ctx.save.partnerships, deals } }, ctx.now()).reduce((n, r) => n + r.week.profit, 0); list.push(['Their Passengers', fmt.change(Math.round(profit([...all, { ...d, since: 0 }]) - profit(all))), 'more profit a week from your flights, our estimate']); }
    if (rules.kinds[d.kind]) list.push(['Fee', money(rules.kinds[d.kind].weekly), 'a week']);
    if (['regional', 'flying'].includes(d.kind)) list.push(['Flights', fmt.whole(2 * d.flights), 'a week, both ways'], ['Price', `${fmt.whole(d.pay ?? rules.pay.standard)}%`, 'of the usual price for regional flying']);
    if (d.kind === 'flying') { const t = ctx.save.timetables.find((x) => x.legs.some((l) => [l.from, l.to].every((p) => [d.from, d.to].includes(p)))), plane = ctx.save.fleet.find((a) => a.id === (t?.aircraft ?? d.aircraft)) ?? ctx.save.fleet[0]; if (plane) list.push(['They Pay You', money(flightPay(world, ctx.save, d, craftOf(world, plane))), `a flight with ${esc(plane.registration)}`]); }
    if (d.kind === 'lounge') list.push(['For', d.cabins.map((c) => esc(world.cabin.classes.find((x) => x.id === c).name)).join(', ')]);
    if (d.kind === 'host') list.push(['Their Price', fmt.money(d.fee ?? rules.lounges.hostPays), 'for each guest'], ['Guests', fmt.whole(d.guests ?? 0), d.limit ? `a week, ${fmt.whole(d.limit)} at most` : 'a week']);
    if (d.kind === 'gate') list.push(['Hours', part.hours(d)], [d.lent ? 'They Pay You' : 'You Pay Them', money(d.weekly), 'a week']);
    if (d.kind === 'swap') list.push([d.money < 0 ? 'They Pay You' : 'You Pay Them', money(Math.abs(d.money ?? 0)), 'once']);
    if (d.begins !== undefined) list.push(['First Day', part.dateOf(d.begins)]); else if (d.since !== undefined) list.push(['Started', part.dateOf(d.since)]);
    list.push(['Last Day', past ? part.dateOf(d.closed) : d.ends ? part.dateOf(d.ends) : 'None']); if (!past && d.since === undefined && signingFor(world, d)) list.push(['Signing', money(signingFor(world, d)), 'once, when they agree']);
    return `<dl class="pa-termlist">${list.map((x) => row(...x)).join('')}</dl>`;
  }
  function draw() {
    const { d, state } = find(); if (!d) { root.innerHTML = `<div class="page pa-page">${pageHead('No Such Deal', 'It may have been cleared from Past Deals.', BACK)}</div>`; return; }
    const day = part.day(), STATE = { running: part.when(d), signed: part.when(d), waiting: 'Waiting for Their Answer', offer: 'Waiting for Your Answer', past: WHY[d.why] }, press = (act, words, sureWords, bad) => `<button type="button" class="button ${sure === act && bad ? 'is-bad' : ''}" data-do="${act}">${sure === act ? sureWords : words}</button>`;
    const act = { running: press('end', 'End Deal', 'Yes, End It', true), signed: press('end', 'End Deal', 'Yes, End It', true), waiting: press('withdraw', 'Take It Back', 'Yes, Take It Back', true), offer: `<button type="button" class="button is-main" data-do="accept">Accept</button>${press('decline', 'Turn Down', 'Yes, Turn It Down', true)}`, past: '' }[state], weeks = d.weeks ?? [], net = Math.round(incomeFor(world, ctx.save, d, day) - weeklyFor(world, ctx.save, d, day));
    root.innerHTML = `<div class="page pa-page">${pageHead(named(airlineOf(world, d.airline)), STATE[state], BACK + act)}<div class="pa-two is-page"><section class="card"><header class="card-head"><h2>Terms</h2></header>${terms(d, day)}</section>
      <section class="card"><header class="card-head"><h2>Money by Week</h2></header>${weeks.length ? `<table class="pa-weeks"><thead><tr><th>Week To</th><th>Paid to You</th><th>Paid to Them</th><th>Left</th></tr></thead><tbody>${weeks.map((w) => `<tr><td>${fmt.shortDay((day + w.day - part.today()) * DAY, 'UTC')}</td><td>${fmt.money(w.in)}</td><td>${fmt.money(w.out)}</td><td><b>${fmt.change(w.in - w.out)}</b></td></tr>`).join('')}</tbody></table>` : `<p class="empty">${state === 'past' ? 'No full week was paid.' : ['flying', 'lounge'].includes(d.kind) ? 'This deal is paid flight by flight, so its money is on each flight.' : state === 'offer' || state === 'waiting' ? `About ${fmt.change(net)} a week in fees, if it starts.` : `The first week is still running. It should come to about ${fmt.change(net)} in fees.`}</p>`}${rules.kinds[d.kind] && state !== 'past' ? '<p class="hint">Fees and commission only. The passengers they bring are in your ticket sales.</p>' : ''}</section></div></div>`;
  }
  function onClick(e) {
    const what = e.target.closest('[data-do]')?.dataset.do; if (!what) { if (sure) { sure = false; draw(); } return; } if (what !== 'accept' && sure !== what) { sure = what; draw(); root.querySelector(`[data-do="${what}"]`).focus(); return; } sure = false;
    const { problem } = ctx.act('partnerships', (mine, save, out) => (what === 'end' ? endEarly(world, save, mine, out, id) ?? {} : what === 'withdraw' ? withdraw(world, mine, out, id) : answerOffer(world, save, mine, out, id, what === 'accept'))) ?? {};
    ctx.notice(problem ? WRONG[problem.kind] ?? "That didn't work." : { end: 'Deal ended.', withdraw: 'Proposal taken back.', accept: 'Deal signed. It starts today.', decline: 'Offer turned down.' }[what]); draw();
  }
  root.addEventListener('click', onClick); ctx.relayout = draw; draw(); return () => root.removeEventListener('click', onClick);
}
