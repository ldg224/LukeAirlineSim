// Regional flying both ways. A small airline flies a route for us: we sell every seat and pay for each flight. Or our aircraft fly a bigger airline's route: it sells the seats and pays us.
import { esc, icon, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { dealParts } from '../deals.js';
import { airlineOf, typeOf } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { isLiving } from '../../sim/living.js';
import { flyingPrice, operatorsFor, regionalWeek, routesToFly } from '../../sim/partnerships.js';
import { craftOf } from '../../sim/fleet.js';
import { flightCosts, total } from '../../sim/costs.js';
import { flightHours } from '../../sim/geo.js';
import { marketOf } from '../../sim/live.js';

export const styles = ['partners.tokens', 'partners'];
let kept = null;

export function show(root, ctx) {
  const { world, fmt } = ctx, { regional: rules, pay: prices, shown } = world.partnerships, part = dealParts(root, ctx, draw), { city, row } = part;
  const labelOf = (iata) => { const a = airportOf(world, iata); return `${a.city || a.name} (${iata})`; }, small = new Set(world.airlines.airlines.filter((a) => a.kind === 'regional').flatMap((a) => a.nations)), places = world.airports.filter((a) => small.has(a.country)).map((a) => a.iata).sort((a, b) => labelOf(a).localeCompare(labelOf(b)));
  if (kept?.founded !== ctx.save.foundedAt) kept = { founded: ctx.save.foundedAt, from: ctx.save.airline.home, to: '', airline: null, flights: rules.flights[rules.startFlights], generous: false, pay: prices.standard, ours: false, aircraft: null, route: null, find: '' };
  const operators = () => (kept.from && kept.to && kept.from !== kept.to ? operatorsFor(world, kept.from, kept.to, ctx.save, part.day()) : []), chosen = () => operators().find((x) => x.airline === kept.airline), ask = () => { const { airline, type, registration } = chosen(), { from, to, flights, generous } = kept; return { kind: 'regional', airline, type, ...(registration && { registration }), from, to, flights, pay: kept.pay, ...part.termDates(kept), ...(generous && { generous: true }) }; }, full = (w) => fmt.percent(w.load), says = (v) => `${fmt.whole(v)}% <small>of Usual</small>`;
  // Flying for a bigger airline: one of our aircraft, and the routes they could give it.
  const plane = () => ctx.save.fleet.find((a) => a.id === kept.aircraft) ?? ctx.save.fleet[0], theirs = () => { const p = plane(); if (!p) return []; const craft = craftOf(world, p), text = kept.find.trim().toLowerCase(), day = part.day(); return world.airlines.airlines.flatMap((a) => routesToFly(world, ctx.save, a.id, craft, day).map((r) => ({ ...r, airline: a }))).filter((r) => !text || r.airline.name.toLowerCase().includes(text) || r.route.split('-').some((x) => labelOf(x).toLowerCase().includes(text))).sort((x, y) => y.flights - x.flights); }, keyOf = (r) => `${r.airline.id} ${r.route}`;
  const flyAsk = () => { const [airline, route] = kept.route.split(' '), [from, to] = route.split('-'); return { kind: 'flying', airline, aircraft: plane().id, from, to, flights: kept.flights, pay: kept.pay, ...part.termDates(kept) }; }, now = () => (kept.ours ? kept.route && plane() && flyAsk() : chosen() && ask());
  function picks() {
    if (!kept.to || kept.from === kept.to) return '<p class="empty">Choose two different airports in one country.</p>'; const list = operators(); if (!list.length) return `<p class="empty">${isLiving(ctx.save) ? 'No other airline has a small aircraft standing still that can fly this. Look again in a few days.' : 'No small airline can fly this. It may be too far, too close, or need a longer runway.'}</p>`; if (!chosen()) kept.airline = list[0].airline;
    return list.map((x) => `<label class="pa-pick"><input type="radio" name="pa-airline" value="${x.airline}" ${x.airline === kept.airline ? 'checked' : ''}><span><b>${named(airlineOf(world, x.airline))}</b><small>${esc(typeOf(world, x.type).name)}</small></span><small>${fmt.whole(x.seats)} Seats</small></label>`).join('');
  }
  function flyPicks() {
    if (!plane()) return '<p class="empty">You need an aircraft first. Lease one in the menu under Fleet.</p>'; const list = theirs(); if (!list.length) return `<p class="empty">${kept.find ? 'Nothing matches.' : `No airline needs ${esc(plane().registration)}. It may be too big: they want ${fmt.whole(rules.oursMostSeats)} seats at most.`}</p>`;
    return list.slice(0, shown).map((r) => `<label class="pa-pick"><input type="radio" name="pa-route" value="${keyOf(r)}" ${keyOf(r) === kept.route ? 'checked' : ''}><span><b>${r.route.split('-').map(city).join(' to ')}</b><small>${named(r.airline)}</small></span><small>${fmt.whole(2 * r.flights)} of Their Flights a Week</small></label>`).join('');
  }
  function flyResult(a) {
    const craft = craftOf(world, plane()), { km } = marketOf(world, a.from, a.to), hours = flightHours(km, craft, world.flying), week = flyingPrice(world, { seats: craft.seats, hours, flights: a.flights, pay: a.pay, ours: true }), [from, to] = [a.from, a.to].map((x) => airportOf(world, x)), cost = a.flights * [[from, to], [to, from]].reduce((n, [x, y]) => n + total(flightCosts(world, craft, { from: x, to: y, km, abroad: false, hours, leavesAt: ctx.now() }, 0)), 0);
    return `${part.chance(a)}<dl>${row('They Pay You', fmt.money(Math.round(week)), `a week, or ${fmt.money(Math.round(week / (2 * a.flights)))} a flight`)}${row('Fuel, Crew and Airports', fmt.money(Math.round(cost)), 'a week, paid by you')}${row('Left for You', fmt.change(Math.round(week - cost)), 'a week, before rent')}</dl>${part.send(a)}<p class="hint">Our estimate. They sell the seats, so empty ones cost you nothing. Once they agree, plan the route yourself in Schedules.</p>`;
  }
  const side = () => { const a = now(); return a ? `<h2>${city(a.from)} to ${city(a.to)}</h2><div class="pa-terms">${part.slide('pay', 'Price', prices, kept.pay, says)}${part.dates(kept)}${kept.ours ? '' : part.more(kept)}</div><div class="pa-result" data-result aria-live="polite">${result()}</div>` : '<p class="empty">Choose a route to see what it would earn.</p>'; };
  function result() {
    const a = now(); if (kept.ours) return flyResult(a); const w = regionalWeek(world, ctx.save, a, part.day());
    return `${part.chance(a)}<dl>${row('Ticket Sales', fmt.money(w.sales), `a week, with flights ${full(w)} full`)}${row('Paid to the Operator', fmt.money(w.pays), 'a week, full or empty')}${row('Left for You', fmt.change(w.profit), 'a week')}${part.signing(a)}</dl>${part.send(a)}<p class="hint">Our estimate, for a normal week at the usual fare.</p>`;
  }
  const field = (key, label) => `<div class="field"><label for="pa-${key}">${label}</label><div class="picker search">${icon('search')}<input id="pa-${key}" list="pa-places" data-end-of="${key}" value="${kept[key] ? esc(labelOf(kept[key])) : ''}" placeholder="City or Airport Code" autocomplete="off" spellcheck="false"></div></div>`;
  function draw() {
    const day = part.day(), money = (d) => { if (d.kind === 'flying') return `<b>${fmt.whole(2 * d.flights)} Flights</b><small>a week, for them</small>`; const w = regionalWeek(world, ctx.save, d, day); return `<b>${fmt.change(w.profit)}</b><small>a week, ${full(w)} full</small>`; };
    // The picks choose an operator when none is chosen yet, so they come before the side.
    const chooser = kept.ours ? flyPicks() : picks(), beside = side(), trips = `<div class="pa-form"><div class="segment" role="group" aria-label="Return trips a week">${rules.flights.map((n) => `<button type="button" data-flights="${n}" aria-pressed="${n === kept.flights}">${fmt.whole(n)}</button>`).join('')}</div><small>Return Trips a Week</small></div>`;
    root.innerHTML = `<div class="page pa-page">${pageHead('Regional Partnerships', 'Small airlines fly routes for you, or your aircraft fly for a bigger airline.')}
      ${part.running('Your Regional Deals', ['regional', 'flying'], money)}
      <div class="pa-build"><section class="card"><header class="card-head"><div><h2>${kept.ours ? 'Fly for Another Airline' : 'Start a Regional Route'}</h2><p>${kept.ours ? 'They sell the seats and pay you for each flight, full or empty.' : `Paid for each flight, hour and seat, so too many flights lose money. You can have ${fmt.whole(rules.most)}.`}</p></div></header><div class="pa-form"><div class="segment" role="group" aria-label="Who flies"><button type="button" data-ours="" aria-pressed="${!kept.ours}">They Fly for You</button><button type="button" data-ours="yes" aria-pressed="${kept.ours}">You Fly for Them</button></div></div>${kept.ours ? `<div class="pa-form is-two"><div class="field"><label for="pa-aircraft">Aircraft</label><select id="pa-aircraft">${ctx.save.fleet.map((a) => `<option value="${a.id}" ${a.id === plane()?.id ? 'selected' : ''}>${esc(a.registration)}, ${esc(craftOf(world, a).name ?? '')}, ${fmt.whole(craftOf(world, a).seats)} Seats</option>`).join('')}</select></div><div class="field"><label for="pa-find">Route</label><div class="picker search">${icon('search')}<input id="pa-find" type="search" value="${esc(kept.find)}" placeholder="City or Airline Name" autocomplete="off" spellcheck="false"></div></div></div>` : `<div class="pa-form is-two">${field('from', 'From')}${field('to', 'To')}<datalist id="pa-places">${places.map((x) => `<option value="${esc(labelOf(x))}"></option>`).join('')}</datalist></div>`}${trips}<div class="pa-picks" data-picks>${chooser}</div></section><section class="card pa-side" data-side>${beside}</section></div></div>`;
  }
  const $ = (s) => root.querySelector(s), aside = () => { $('[data-side]').innerHTML = side(); }, again = () => { $('[data-picks]').innerHTML = kept.ours ? flyPicks() : picks(); aside(); }, resultOnly = () => { if ($('[data-result]')) $('[data-result]').innerHTML = result(); };
  function onClick(e) { const who = e.target.closest('[data-ours]'); if (who) { kept.ours = Boolean(who.dataset.ours); kept.pay = prices.standard; draw(); $(`[data-ours="${who.dataset.ours}"]`).focus(); } const n = Number(e.target.closest('[data-flights]')?.dataset.flights); if (n) { kept.flights = n; for (const b of root.querySelectorAll('[data-flights]')) b.setAttribute('aria-pressed', Number(b.dataset.flights) === n); resultOnly(); } if (e.target.closest('[data-send]')) part.ask(now()); }
  function onInput(e) { const { target: t } = e; if (t.id === 'pa-find') { kept.find = t.value; $('[data-picks]').innerHTML = flyPicks(); } else if (t.matches('[data-term]')) { kept.pay = part.slid(t, says); resultOnly(); } else if (t.matches('[data-date]')) { part.dated(t, kept); resultOnly(); } }
  function onChange(e) {
    const { target: t } = e, { endOf } = t.dataset; if (t.name === 'pa-airline') { kept.airline = t.value; aside(); } if (t.name === 'pa-route') { kept.route = t.value; aside(); } if (t.id === 'pa-aircraft') { kept.aircraft = Number(t.value); kept.route = null; again(); } if (t.matches('[data-more]')) { kept.generous = t.checked; resultOnly(); }
    if (endOf) { const text = t.value.trim().toLowerCase(), found = places.find((x) => x.toLowerCase() === text || labelOf(x).toLowerCase() === text) ?? places.find((x) => text && labelOf(x).toLowerCase().startsWith(text)); if (found) { kept[endOf] = found; t.value = labelOf(found); again(); } else ctx.notice('No airport with small airlines has that name.'); }
  }
  root.addEventListener('click', onClick); root.addEventListener('input', onInput); root.addEventListener('change', onChange); ctx.relayout = draw; draw();
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); root.removeEventListener('change', onChange); };
}
