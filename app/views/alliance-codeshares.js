// Codeshares with other members: offers to answer, the ones that run and what they bring, and offering a new one.
import { esc, pill, placeName } from '../dom.js';
import { named } from '../tail.js';
import { allyParts } from '../ally.js';
import { dealParts } from '../deals.js';
import { airlineOf } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { DAY } from '../../sim/clock.js';
import { asIfShared, isBound, isLive, partnerIn, partnersAt, shareSpan, shareStanding, termsFor, withoutShare } from '../../sim/codeshares.js';
import { shareWeek, weekByRoute } from '../../sim/routes.js';

export const styles = ['partners.tokens', 'partners', 'ally'];
let kept = null;

export function show(root, ctx) {
  const { world, fmt } = ctx, { partnerships: { commission: rules }, codeshares: { noticeDays, citiesShown, tripsShown }, agreements: { zone } } = world, part = allyParts(ctx), { slide, slid } = dealParts(root, ctx), { me } = part, city = (iata) => esc(placeName(airportOf(world, iata))), date = (ms) => fmt.date(ms, zone), percent = (n) => `${Number.isInteger(n) ? fmt.whole(n) : fmt.one(n)}%`; let sure = null;
  const nameOf = (id) => airlineOf(world, id)?.name ?? 'Another Airline', link = (id) => { const x = airlineOf(world, id); return x ? `<a href="#airlines/${esc(id)}">${named(x)}</a>` : 'Another Airline'; }, few = (n) => (n > 0 && Math.round(n) === 0 ? 'Under 1' : fmt.whole(Math.round(n)));
  if (kept?.me !== me) kept = { me, to: null, commission: rules.standard };
  // What one brings in a normal week. It is worked out once for each partner: only the commission changes with the percent, and by as much.
  let known = new Map(); const profit = (save) => weekByRoute(world, save, ctx.now()).reduce((n, r) => n + r.week.profit, 0);
  function worth(id, commission) {
    if (!known.has(id)) { const base = shareWeek(world, asIfShared(ctx.save, id, rules.standard), id, ctx.now()); known.set(id, { base, gain: profit(asIfShared(ctx.save, id, rules.standard)) - profit(withoutShare(ctx.save, id)) }); }
    const { base, gain } = known.get(id), times = commission / rules.standard, earned = base.earned * times, paid = base.paid * times; return { ...base, earned, paid, gain: gain + earned - paid - (base.earned - base.paid) };
  }
  const row = (name, value, note = '') => `<div><dt>${name}</dt><dd>${value}${note ? `<small>${note}</small>` : ''}</dd></div>`, money = (n) => fmt.money(Math.round(n));
  const sums = (w, look = '') => `<dl class="${look}">${row('Passengers', few(w.people), 'a week on trips together')}${row('Your Fares', money(w.ours), 'a week for your flights')}${row('Commission Earned', money(w.earned), 'a week on trips you sell')}${row('Commission Paid', money(w.paid), 'a week on trips they sell')}${row('Change in Profit', fmt.change(Math.round(w.gain)), 'a week, without their alliance passengers')}</dl>`;
  const trips = (w, most) => (w.trips.length ? `<ul class="pa-list ally-routes">${w.trips.slice(0, most).map((t) => `<li><span><b>${city(t.from)} to ${city(t.to)}</b><small>Through ${t.via.map(city).join(' and ')}. ${t.sold ? 'You sell it.' : 'They sell it.'}</small></span><span class="pa-money"><b>${few(t.people)}</b><small>People a Week</small></span></li>`).join('')}</ul>${w.trips.length > most ? `<p class="hint">And ${fmt.count(w.trips.length - most, 'more trip', 'more trips')}.</p>` : ''}` : '<p class="empty">No flights of yours and theirs meet yet. Have yours leave soon after theirs land at the same airport, or land soon before theirs leave.</p>');
  function side() {
    if (!kept.to) return '<p class="empty">Choose a member.</p>'; const w = worth(kept.to, kept.commission);
    return `<h2>${esc(nameOf(kept.to))}</h2>${sums(w)}${w.gain < 0 && w.people > 0 ? '<p class="hint">You would earn less than now. The alliance brings you more passengers from them than these trips would.</p>' : ''}${w.people > 0 ? '' : '<p class="hint">Your flights and theirs don’t meet at any airport in time to change.</p>'}<button type="button" class="button is-main" data-offer>Send Offer</button><p class="hint">The figures are our estimate, for a normal week.</p>`;
  }
  function one(c) {
    const id = partnerIn(c, me), now = ctx.now(), standing = shareStanding(world, c, now), bound = isBound(ctx.save, c), { begins, ends } = shareSpan(world, c), on = partnersAt(world, ctx.save, now).some((p) => p.ref === c.ref), w = on ? worth(id, c.terms.commission) : null;
    const when = !bound ? 'It stopped, because you are no longer in one alliance.' : standing === 'signed' ? `It starts on ${date(begins)}.` : c.notice === undefined ? `Since ${date(begins)}.` : `${c.by === me ? 'You' : 'They'} ended it. The last day is ${date(ends - DAY / 2)}.`;
    return `<section class="card"><header class="card-head"><div><h2>${link(id)}</h2><p>${percent(c.terms.commission)} commission. ${when}</p></div>${pill(on ? 'Running' : bound ? 'Not Running' : 'Stopped', on ? 'is-good' : '')}</header>${w ? `${sums(w, 'pa-facts')}${trips(w, tripsShown)}<p class="hint">Our estimate, for a normal week. The commission is part of your ticket sales.</p>` : ''}
      ${c.notice === undefined ? `<div class="ally-actions"><button type="button" class="button ${sure === c.ref ? 'is-bad' : ''}" data-end="${esc(c.ref)}">${sure === c.ref ? 'Yes, End Codeshare' : 'End Codeshare'}</button><span class="hint">${bound ? `It goes on for ${fmt.count(noticeDays, 'day', 'days')} after that.` : 'This takes it off your list.'}</span></div>` : ''}</section>`;
  }
  function draw() {
    const a = part.mine(), now = ctx.now(), all = ctx.save.codeshares.list.filter((c) => isLive(world, c, now)), signed = all.filter((c) => c.state === 'signed' && (isBound(ctx.save, c) || c.notice === undefined)), offers = all.filter((c) => c.state === 'offered' && a?.members.includes(partnerIn(c, me))), asking = offers.filter((c) => c.to === me), sent = offers.filter((c) => c.from === me);
    known = new Map(); if (!a) { root.innerHTML = part.none('Alliance Codeshares'); return; }
    const busy = new Set([...offers, ...signed.filter((c) => isBound(ctx.save, c))].map((c) => partnerIn(c, me))), free = a.members.filter((id) => !busy.has(id)); if (!free.includes(kept.to)) kept.to = free[0] ?? null;
    root.innerHTML = `<div class="page pa-page">${part.banner(a, 'Alliance Codeshares')}
      ${asking.length ? `<section class="card"><header class="card-head"><div><h2>Offers to Answer</h2><p>Whoever flies the first part sells the ticket, and keeps the commission on the other’s part.</p></div></header><ul class="pa-list ally-asking">${asking.map((c) => { const w = worth(c.from, c.terms.commission); return `<li><span><b>${link(c.from)}</b><small>${percent(c.terms.commission)} commission, ${part.left(c.until)} left to answer</small></span><span><b>${fmt.change(Math.round(w.gain))}</b><small>Profit a Week, Estimate</small></span><span class="pa-end"><button type="button" class="button is-main" data-take="${esc(c.ref)}">Accept</button><button type="button" class="button" data-decline="${esc(c.ref)}">Say No</button></span></li>`; }).join('')}</ul></section>` : ''}
      ${signed.map(one).join('')}
      ${sent.length ? `<section class="card"><header class="card-head"><h2>Waiting for an Answer</h2></header><ul class="pa-list ally-invite">${sent.map((c) => `<li><span><b>${link(c.to)}</b><small>${percent(c.terms.commission)} commission</small></span><span><b>${part.left(c.until)}</b><small>Left to Answer</small></span><span class="pa-end"><button type="button" class="button" data-back="${esc(c.ref)}">Take Back</button></span></li>`).join('')}</ul></section>` : ''}
      ${free.length ? `<div class="pa-build"><section class="card"><header class="card-head"><div><h2>Offer a Codeshare</h2><p>People buy one ticket for a trip on your flights and theirs. Each of you keeps the fare for your own flights.</p></div></header><div class="pa-picks">${free.map((id) => `<label class="pa-pick"><input type="radio" name="share-to" value="${esc(id)}" ${id === kept.to ? 'checked' : ''}><span><b>${named(airlineOf(world, id))}</b><small>From ${city(airlineOf(world, id).home)}</small></span></label>`).join('')}</div><div class="ally-share">${slide('commission', 'Commission', rules, kept.commission, percent)}</div><div data-trips></div></section><section class="card pa-side" data-side aria-live="polite"></section></div>` : a.members.length ? '' : '<section class="card"><header class="card-head"><h2>No Members to Share With</h2></header><p class="empty">When another airline joins your alliance, you can offer it a codeshare here.</p></section>'}</div>`;
    sides();
  }
  function sides(all = true) { const box = root.querySelector('[data-side]'); if (!box) return; box.innerHTML = side(); if (all) root.querySelector('[data-trips]').innerHTML = `<h3 class="ally-gains">Trips You Would Sell Together</h3>${trips(worth(kept.to, kept.commission), citiesShown)}`; }
  async function onClick(e) {
    const d = e.target.closest('button')?.dataset ?? {}, was = sure; sure = null; if (d.end && was !== d.end) { sure = d.end; draw(); root.querySelector(`[data-end="${CSS.escape(d.end)}"]`)?.focus(); return; }
    if (d.offer !== undefined) await part.send(root, `${nameOf(kept.to)} has your offer. The Inbox will tell you what they say.`, 'offerShare', kept.to, termsFor(kept.commission)); else if (d.take) await part.send(root, 'You have a codeshare. It starts at midnight.', 'takeShare', d.take); else if (d.decline) await part.send(root, 'You said no.', 'declineShare', d.decline); else if (d.back) await part.send(root, 'You took the offer back.', 'takeBackShare', d.back); else if (d.end) await part.send(root, 'You ended the codeshare.', 'endShare', d.end); else if (!was) return;
    draw();
  }
  function onInput(e) { if (e.target.name === 'share-to') { kept.to = e.target.value; sides(); } else if (e.target.dataset.term === 'commission') { kept.commission = slid(e.target, percent); sides(false); } }
  root.addEventListener('click', onClick); root.addEventListener('input', onInput); ctx.relayout = draw; draw(); part.hear(root, draw);
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); };
}
