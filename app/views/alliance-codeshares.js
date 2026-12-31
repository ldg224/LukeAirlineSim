// Codeshares with other members, one route at a time: offers to answer, the ones that run with what they bring and our numbers on the partner's flights, and offering a new one.
import { esc, flightNumber, pill, placeName } from '../dom.js';
import { named } from '../tail.js';
import { allyParts } from '../ally.js';
import { dealParts } from '../deals.js';
import { airlineOf } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { asIfShared, AS_IF, isBound, isLive, partnerIn, partnersAt, shareProblem, shareSpan, shareStanding, termsFor, theyFly, withoutShare } from '../../sim/codeshares.js';
import { codeProblem, freeNumber, numberFor, setCode } from '../../sim/codeshare-numbers.js';
import { NONE, routesToShare, sharedFlights, shareWeek, shareWeeks, weekByRoute } from '../../sim/routes.js';
import { renumberWrong } from '../numbers.js';
import { DAY, MINUTE, WEEK } from '../../sim/clock.js';

export const styles = ['partners.tokens', 'partners', 'network.tokens', 'network', 'ally'];
let kept = null;

export function show(root, ctx) {
  const { world, fmt } = ctx, { partnerships: { commission: rules }, codeshares: { noticeDays, citiesShown, routesShown, tripsShown }, agreements: { zone } } = world, part = allyParts(ctx), { slide, slid } = dealParts(root, ctx), { me } = part, city = (iata) => esc(placeName(airportOf(world, iata))), date = (ms) => fmt.date(ms, zone), percent = (n) => `${Number.isInteger(n) ? fmt.whole(n) : fmt.one(n)}%`; let sure = null;
  const nameOf = (id) => airlineOf(world, id)?.name ?? 'Another Airline', link = (id) => { const x = airlineOf(world, id); return x ? `<a href="#airlines/${esc(id)}">${named(x)}</a>` : 'Another Airline'; }, few = (n) => (n > 0 && Math.round(n) === 0 ? 'Under 1' : fmt.whole(Math.round(n)));
  if (kept?.me !== me) kept = { me, to: null, route: null, all: false, commission: rules.standard, naming: null };
  const keyOf = (x) => (x ? `${x.route} ${x.theirs}` : null), swap = (id, route) => { const [a, b] = route.split('-'); return airlineOf(world, id)?.home === b || (id === me && ctx.save.airline.home === b) ? [b, a] : [a, b]; };
  // The route of one, starting from the home of the airline that flies it.
  const routeName = (route, flier) => (route ? swap(flier, route).map(city).join(' to ') : 'Every Route'), flierOf = (c) => (!c.terms.route ? null : theyFly(c, me) ? partnerIn(c, me) : me);
  const roles = (id, route, theirs) => (!route ? `You and ${esc(nameOf(id))} both sell all of each other’s flights.` : theirs ? `${esc(nameOf(id))} flies it, and you sell it with your flights.` : `You fly it, and ${esc(nameOf(id))} sells it with its flights.`);
  // What one brings in a normal week. It is worked out once: only the commission changes with the percent, and by as much.
  let known = new Map(); const profit = (save) => weekByRoute(world, save, ctx.now()).reduce((n, r) => n + r.week.profit, 0), once = (key, make) => { if (!known.has(key)) known.set(key, make()); return known.get(key); };
  function worth(from, to, terms) {
    const { route, flier } = terms, { base, gain } = once(`${from} ${to} ${route} ${flier}`, () => { const as = asIfShared(ctx.save, from, to, { ...terms, commission: rules.standard }), base = shareWeek(world, as, AS_IF, ctx.now()); return { base, gain: profit(as) - profit(withoutShare(as, AS_IF)) }; }), times = terms.commission / rules.standard, earned = base.earned * times, paid = base.paid * times;
    return { ...base, earned, paid, gain: gain + earned - paid - (base.earned - base.paid) };
  }
  // One that runs is already in the airline's own week, so only the week without it has to be worked out.
  const running = (c) => once(`runs ${c.ref}`, () => ({ ...(once('weeks', () => shareWeeks(world, ctx.save, ctx.now())).get(c.ref) ?? NONE), gain: once('profit', () => profit(ctx.save)) - profit(withoutShare(ctx.save, c.ref)) }));
  const offerFor = (x, commission) => termsFor(commission, x.route, x.theirs ? 'to' : 'from'), listed = (id) => once(`routes ${id}`, () => routesToShare(world, ctx.save, id, ctx.now())), problemOf = (id, x) => shareProblem(world, ctx.save.codeshares.list, me, id, offerFor(x, rules.standard), ctx.now(), (c) => isBound(ctx.save, c)), choices = (id) => listed(id).filter((x) => !problemOf(id, x));
  const row = (name, value, note = '') => `<div><dt>${name}</dt><dd>${value}${note ? `<small>${note}</small>` : ''}</dd></div>`, money = (n) => fmt.money(Math.round(n));
  // Fewer people get a seat than want one, as far as the page shows.
  const short = (x) => Math.round(x.people) < Math.round(x.wanted);
  const sums = (w, look = '') => `<dl class="${look}">${row('Passengers', few(w.people), short(w) ? `a week get a seat, of ${few(w.wanted)} who want one` : 'a week on trips together')}${row('Your Fares', money(w.ours), 'a week for your flights')}${row('Commission Earned', money(w.earned), 'a week on trips you sell')}${row('Commission Paid', money(w.paid), 'a week on trips they sell')}${row('Change in Profit', fmt.change(Math.round(w.gain)), 'a week, less the alliance passengers it replaces')}</dl>`;
  const trips = (w, most) => (w.trips.length ? `${w.full ? `<p class="hint">Most people who want these trips can’t get a seat, because ${w.full === 'ours' ? 'your' : 'your partner’s'} flights are nearly full. People changing planes only take seats nobody else wants.</p>` : ''}<ul class="pa-list ally-routes">${w.trips.slice(0, most).map((t) => `<li><span><b>${city(t.from)} to ${city(t.to)}</b><small>Through ${t.via.map(city).join(' and ')}. ${t.sold ? 'You sell it.' : 'They sell it.'}</small></span><span class="pa-money">${short(t) ? `<b>${few(t.people)} Get a Seat</b><small>${few(t.wanted)} a Week Want One</small>` : `<b>${few(t.people)}</b><small>People a Week</small>`}</span></li>`).join('')}</ul>${w.trips.length > most ? `<p class="hint">And ${fmt.count(w.trips.length - most, 'more trip', 'more trips')}.</p>` : ''}` : '<p class="empty">No flights of yours and theirs meet yet. Have yours leave soon after theirs land at the same airport, or land soon before theirs leave.</p>');
  function side() {
    const x = kept.route; if (!x) return '<p class="empty">Choose a route.</p>'; const w = worth(me, kept.to, offerFor(x, kept.commission));
    return `<h2>${routeName(x.route, x.theirs ? kept.to : me)}</h2><p class="hint">${roles(kept.to, x.route, x.theirs)} Both ways, and every flight on it.</p>${sums(w)}${w.gain < 0 ? '<p class="hint">You would earn less than now. The alliance already brings you more passengers on this route than these trips would.</p>' : ''}<button type="button" class="button is-main" data-offer>Send Offer</button><p class="hint">The figures are our estimate, for a normal week.</p>`;
  }
  // The routes to choose from with the member chosen, best first.
  function routes() {
    const list = choices(kept.to), some = kept.all ? list : list.slice(0, routesShown); if (!list.length) return `<p class="empty">${listed(kept.to).length ? 'You share every route that connects.' : 'None of your flights and theirs meet yet. Have yours leave soon after theirs land at the same airport, or land soon before theirs leave.'}</p>`;
    return `<div class="pa-picks">${some.map((x) => `<label class="pa-pick"><input type="radio" name="share-route" value="${keyOf(x)}" ${keyOf(x) === keyOf(kept.route) ? 'checked' : ''}><span><b>${routeName(x.route, x.theirs ? kept.to : me)}</b><small>${x.theirs ? `Flown by ${esc(nameOf(kept.to))}` : 'Flown by You'}</small></span></label>`).join('')}</div>${list.length > some.length ? `<p class="list-more"><button type="button" class="button" data-all>Show All ${fmt.whole(list.length)}</button></p>` : ''}`;
  }
  // The partner's flights in one that runs, each with our own number or a way to give it one.
  const says = (kind, wanted) => (kind === 'shared' ? `${ctx.save.airline.iata} ${wanted} is already on another flight you share.` : renumberWrong(ctx, kind, wanted));
  const wanted = () => (/^\d+$/.test(kept.naming.text.trim()) ? Number(kept.naming.text) : NaN), badName = () => { const kind = codeProblem(world, ctx.save, kept.naming.ref, kept.naming.n, wanted()); return kind ? esc(says(kind, wanted())) : ''; };
  function numbers(c, id) {
    const face = airlineOf(world, id), code = esc(ctx.save.airline.iata), list = once(`flights ${c.ref}`, () => sharedFlights(world, ctx.save, c, ctx.now())).map((f) => ({ ...f, own: numberFor(ctx.save, c.ref, f.n) })).filter((f) => f.meets || f.own !== null), theirs = theyFly(c, me) ? [] : (ctx.save.living.airlines[id]?.codes ?? []).filter((x) => x.ref === c.ref); let out = '';
    const clock = (minutes) => fmt.time(minutes * MINUTE, 'UTC');
    if (list.length) out += `<h3 class="ally-gains">Your Numbers on Their Flights</h3><ul class="pa-list ally-codes">${list.map((f) => { const n = kept.naming?.ref === c.ref && kept.naming.n === f.n, key = `data-ref="${esc(c.ref)}" data-n="${f.n}"`; return `<li><span><b>${flightNumber(`${face.iata}${f.n}`)}</b><small>${city(f.from)} to ${city(f.to)}, ${clock(f.leaves)}, ${f.days.length === WEEK.length ? 'Every Day' : fmt.count(f.days.length, 'Day', 'Days')}${f.meets ? '' : '. No flight of yours meets it now'}</small></span>${n ? `<form class="net-edit" data-code-form><label for="code-number">${code}<span class="only-read"> number for ${face.iata} ${f.n}</span></label><input id="code-number" inputmode="numeric" enterkeyhint="done" autocomplete="off" maxlength="${String(world.flying.numbers.highest).length}" value="${esc(kept.naming.text)}" aria-describedby="code-says"><button type="submit" class="button">Save</button><button type="button" class="button" data-stop>Cancel</button><small id="code-says" role="status">${badName()}</small></form>`
      : `<span class="ally-code">${f.own === null ? '' : `<b>${code} ${f.own}</b>`}<button type="button" class="button" data-name ${key} aria-label="${f.own === null ? 'Add your number to' : 'Change your number on'} ${face.iata} ${f.n}">${f.own === null ? 'Add Your Number' : 'Change'}</button>${f.own === null ? '' : `<button type="button" class="button is-bad" data-drop ${key} aria-label="Remove your number from ${face.iata} ${f.n}">Remove</button>`}</span>`}</li>`; }).join('')}</ul>`;
    if (theirs.length) out += `<h3 class="ally-gains">Their Numbers on Your Flights</h3><ul class="pa-list ally-codes">${theirs.sort((a, b) => a.n - b.n).map((x) => `<li><span><b>${code} ${x.n}</b></span><span>Also sold as ${flightNumber(`${face.iata}${x.code}`)}</span></li>`).join('')}</ul>`;
    return out;
  }
  function one(c) {
    const id = partnerIn(c, me), now = ctx.now(), standing = shareStanding(world, c, now), bound = isBound(ctx.save, c), { begins, ends } = shareSpan(world, c), on = partnersAt(world, ctx.save, now).some((p) => p.shares.some((x) => x.ref === c.ref)), w = on ? running(c) : null;
    const when = !bound ? 'It stopped, because you are no longer in one alliance.' : standing === 'signed' ? `It starts on ${date(begins)}.` : c.notice === undefined ? `Since ${date(begins)}.` : `${c.by === me ? 'You' : 'They'} ended it. The last day is ${date(ends - DAY / 2)}.`;
    return `<section class="card"><header class="card-head"><div><h2>${routeName(c.terms.route, flierOf(c))}</h2><p>With ${link(id)}. ${percent(c.terms.commission)} commission. ${when}</p></div>${pill(on ? 'Running' : bound ? 'Not Running' : 'Stopped', on ? 'is-good' : '')}</header><p class="ally-words">${roles(id, c.terms.route, theyFly(c, me))}${c.terms.route ? '' : ' New codeshares are for one route at a time. End this one to agree on single routes.'}</p>${w ? `${sums(w, 'pa-facts')}${trips(w, tripsShown)}<p class="hint">Our estimate, for a normal week. The commission is part of your ticket sales.</p>${numbers(c, id)}` : ''}
      ${c.notice === undefined ? `<div class="ally-actions"><button type="button" class="button ${sure === c.ref ? 'is-bad' : ''}" data-end="${esc(c.ref)}">${sure === c.ref ? 'Yes, End Codeshare' : 'End Codeshare'}</button><span class="hint">${bound ? `It goes on for ${fmt.count(noticeDays, 'day', 'days')} after that.` : 'This takes it off your list.'}</span></div>` : ''}</section>`;
  }
  // same keeps the sums, for a change that has nothing to do with money.
  function draw(same = false) {
    const a = part.mine(), now = ctx.now(), all = ctx.save.codeshares.list.filter((c) => isLive(world, c, now)), signed = all.filter((c) => c.state === 'signed' && (isBound(ctx.save, c) || c.notice === undefined)), offers = all.filter((c) => c.state === 'offered' && a?.members.includes(partnerIn(c, me))), asking = offers.filter((c) => c.to === me), sent = offers.filter((c) => c.from === me);
    if (same !== true) known = new Map(); if (!a) { root.innerHTML = part.none('Alliance Codeshares'); return; }
    const free = a.members.filter((id) => !signed.some((c) => !c.terms.route && c.notice === undefined && isBound(ctx.save, c) && partnerIn(c, me) === id)); if (!free.includes(kept.to)) { kept.to = free[0] ?? null; kept.all = false; } pickRoute();
    root.innerHTML = `<div class="page pa-page">${part.banner(a, 'Alliance Codeshares')}
      ${asking.length ? `<section class="card"><header class="card-head"><div><h2>Offers to Answer</h2><p>Whoever flies the first part sells the ticket, and keeps the commission on the other’s part.</p></div></header><ul class="pa-list ally-asking">${asking.map((c) => { const w = c.terms.route ? worth(c.from, c.to, c.terms) : null; return `<li><span><b>${routeName(c.terms.route, flierOf(c))}</b><small>From ${link(c.from)}. ${percent(c.terms.commission)} commission, ${part.left(c.until)} left to answer</small><small>${w ? roles(c.from, c.terms.route, theyFly(c, me)) : 'This offer covers both whole airlines, which can’t be agreed any more. Say no, and ask for one route.'}</small></span><span>${w ? `<b>${fmt.change(Math.round(w.gain))}</b><small>Profit a Week, Estimate</small>` : ''}</span><span class="pa-end">${w ? `<button type="button" class="button is-main" data-take="${esc(c.ref)}">Accept</button>` : ''}<button type="button" class="button" data-decline="${esc(c.ref)}">Say No</button></span></li>`; }).join('')}</ul></section>` : ''}
      ${signed.map(one).join('')}
      ${sent.length ? `<section class="card"><header class="card-head"><h2>Waiting for an Answer</h2></header><ul class="pa-list ally-invite">${sent.map((c) => `<li><span><b>${routeName(c.terms.route, flierOf(c))}</b><small>To ${link(c.to)}. ${percent(c.terms.commission)} commission</small></span><span><b>${part.left(c.until)}</b><small>Left to Answer</small></span><span class="pa-end"><button type="button" class="button" data-back="${esc(c.ref)}">Take Back</button></span></li>`).join('')}</ul></section>` : ''}
      ${free.length ? `<div class="pa-build"><section class="card"><header class="card-head"><div><h2>Offer a Codeshare</h2><p>Choose one route that one of you flies. The other sells it together with its own flights, on one ticket. Each of you keeps the fare for your own flights.</p></div></header><div class="pa-picks">${free.map((id) => `<label class="pa-pick"><input type="radio" name="share-to" value="${esc(id)}" ${id === kept.to ? 'checked' : ''}><span><b>${named(airlineOf(world, id))}</b><small>From ${city(airlineOf(world, id).home)}</small></span></label>`).join('')}</div><h3 class="ally-gains">Route, Best First</h3><div data-routes></div><div class="ally-share">${slide('commission', 'Commission', rules, kept.commission, percent)}</div><div data-trips></div></section><section class="card pa-side" data-side aria-live="polite"></section></div>` : a.members.length ? '' : '<section class="card"><header class="card-head"><h2>No Members to Share With</h2></header><p class="empty">When another airline joins your alliance, you can offer it a codeshare here.</p></section>'}</div>`;
    picks();
  }
  const pickRoute = () => { const list = kept.to ? choices(kept.to) : []; if (!list.some((x) => keyOf(x) === keyOf(kept.route))) kept.route = list[0] ?? null; };
  function sides(all = true) { const box = root.querySelector('[data-side]'); if (!box) return; box.innerHTML = side(); if (all) root.querySelector('[data-trips]').innerHTML = kept.route ? `<h3 class="ally-gains">Trips You Would Sell Together</h3>${trips(worth(me, kept.to, offerFor(kept.route, kept.commission)), citiesShown)}` : ''; }
  function picks() { const box = root.querySelector('[data-routes]'); if (box) box.innerHTML = routes(); sides(); }
  const flightOf = (ref, n) => sharedFlights(world, ctx.save, ctx.save.codeshares.list.find((c) => c.ref === ref), ctx.now()).find((f) => f.n === n);
  function setNumber(ref, n, code) { const f = flightOf(ref, n); if (!f) return false; const done = ctx.act('codeshares', (mine, save) => setCode(world, save, mine, ref, f, code)); if (done?.problem) { ctx.notice(says(done.problem.kind, code)); return false; } ctx.notice(code === null ? 'Your number is off that flight, and free to use again.' : `${ctx.save.airline.iata} ${code} is on that flight now.`); return true; }
  async function onClick(e) {
    const d = e.target.closest('button')?.dataset ?? {}, was = sure; sure = null; if (d.end && was !== d.end) { sure = d.end; draw(true); root.querySelector(`[data-end="${CSS.escape(d.end)}"]`)?.focus(); return; }
    if ('name' in d) { const n = Number(d.n); kept.naming = { ref: d.ref, n, text: String(numberFor(ctx.save, d.ref, n) ?? freeNumber(world, ctx.save)) }; draw(true); root.querySelector('#code-number').select(); return; }
    if ('stop' in d) { kept.naming = null; draw(true); return; } if ('drop' in d) { setNumber(d.ref, Number(d.n), null); draw(true); return; } if ('all' in d) { kept.all = true; picks(); return; }
    if (d.offer !== undefined) await part.send(root, `${nameOf(kept.to)} has your offer. The Inbox will tell you what they say.`, 'offerShare', kept.to, offerFor(kept.route, kept.commission)); else if (d.take) await part.send(root, 'You have a codeshare. It starts at midnight.', 'takeShare', d.take); else if (d.decline) await part.send(root, 'You said no.', 'declineShare', d.decline); else if (d.back) await part.send(root, 'You took the offer back.', 'takeBackShare', d.back); else if (d.end) await part.send(root, 'You ended the codeshare.', 'endShare', d.end); else if (!was) return;
    draw();
  }
  function onInput(e) {
    if (e.target.name === 'share-to') { Object.assign(kept, { to: e.target.value, route: null, all: false }); pickRoute(); picks(); } else if (e.target.name === 'share-route') { kept.route = choices(kept.to).find((x) => keyOf(x) === e.target.value); sides(); } else if (e.target.dataset.term === 'commission') { kept.commission = slid(e.target, percent); sides(false); }
    else if (e.target.id === 'code-number') { kept.naming.text = e.target.value; const bad = badName(); e.target.setAttribute('aria-invalid', String(Boolean(bad))); root.querySelector('#code-says').innerHTML = bad; }
  }
  function onSubmit(e) { if (!e.target.matches('[data-code-form]')) return; e.preventDefault(); if (badName()) return; const { ref, n } = kept.naming; if (setNumber(ref, n, wanted())) kept.naming = null; draw(true); }
  const events = { click: onClick, input: onInput, submit: onSubmit }; for (const [name, run] of Object.entries(events)) root.addEventListener(name, run);
  // News from the others doesn't take away a number that is being typed.
  ctx.relayout = () => draw(); kept.naming = null; draw(); part.hear(root, () => { if (!kept.naming) draw(); });
  return () => { for (const [name, run] of Object.entries(events)) root.removeEventListener(name, run); };
}
