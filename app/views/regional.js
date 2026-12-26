// Routes small airlines fly for us. We choose the route and how often, sell every seat and pay the operator for each flight.
import { esc, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { dealParts } from '../deals.js';
import { airlineOf, typeOf } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { chanceOf, dealsOf, operatorsFor, regionalWeek } from '../../sim/partnerships.js';
import { signingFor } from '../../sim/systems/partnerships.js';

export const styles = ['partners.tokens', 'partners'];
let kept = null;

export function show(root, ctx) {
  const { world, fmt } = ctx, { regional: rules } = world.partnerships, part = dealParts(root, ctx, draw), { city, row } = part;
  const labelOf = (iata) => { const a = airportOf(world, iata); return `${a.city || a.name} (${iata})`; }, small = new Set(world.airlines.airlines.filter((a) => a.kind === 'regional').flatMap((a) => a.nations)), places = world.airports.filter((a) => small.has(a.country)).map((a) => a.iata).sort((a, b) => labelOf(a).localeCompare(labelOf(b)));
  if (kept?.founded !== ctx.save.foundedAt) kept = { founded: ctx.save.foundedAt, from: ctx.save.airline.home, to: '', airline: null, flights: rules.flights[rules.startFlights], generous: false };
  const operators = () => (kept.from && kept.to && kept.from !== kept.to ? operatorsFor(world, kept.from, kept.to) : []), chosen = () => operators().find((x) => x.airline === kept.airline), ask = () => { const { airline, type } = chosen(), { from, to, flights, generous } = kept; return { kind: 'regional', airline, type, from, to, flights, ...(generous && { generous: true }) }; }, full = (w) => fmt.percent(w.load);
  function picks() {
    if (!kept.to || kept.from === kept.to) return '<p class="empty">Choose two different airports in one country.</p>'; const list = operators(); if (!list.length) return '<p class="empty">No small airline can fly this. It may be too far, too close, or need a longer runway.</p>'; if (!chosen()) kept.airline = list[0].airline;
    return list.map((x) => `<label class="pa-pick"><input type="radio" name="pa-airline" value="${x.airline}" ${x.airline === kept.airline ? 'checked' : ''}><span><b>${named(airlineOf(world, x.airline))}</b><small>${esc(typeOf(world, x.type).name)}</small></span><small>${fmt.whole(x.seats)} Seats</small></label>`).join('');
  }
  function side() {
    if (!chosen()) return '<p class="empty">Choose a route to see what it would earn.</p>'; const a = ask(), w = regionalWeek(world, ctx.save, a, part.day());
    return `<h2>${city(a.from)} to ${city(a.to)}</h2>${part.chance(chanceOf(world, ctx.save, { ...a, day: part.day() }))}<dl>${row('Ticket Sales', fmt.money(w.sales), `a week, with flights ${full(w)} full`)}${row('Paid to the Operator', fmt.money(w.pays), 'a week, full or empty')}${row('Left for You', fmt.change(w.profit), 'a week')}${row('Signing', fmt.money(signingFor(world, a)), 'once, when they agree')}</dl>${part.more(kept)}${part.send(a)}<p class="hint">Our estimate, for a normal week at the usual fare.</p>`;
  }
  const field = (key, label) => `<div class="field"><label for="pa-${key}">${label}</label><input id="pa-${key}" list="pa-places" data-end-of="${key}" value="${kept[key] ? esc(labelOf(kept[key])) : ''}" autocomplete="off"></div>`;
  function draw() {
    const list = dealsOf(ctx.save, 'regional'), day = part.day(), weeks = list.map((d) => ({ d, w: regionalWeek(world, ctx.save, d, day) }));
    // The picks choose an operator when none is chosen yet, so they come before the side.
    const chooser = picks(), result = side();
    root.innerHTML = `<div class="page pa-page">${pageHead('Regional Partnerships', 'A small airline flies the route with its own aircraft and crew. You sell the seats.')}
      ${list.length ? `<section class="card"><header class="card-head"><h2>Flown for You</h2></header><ul class="pa-list is-regional">${weeks.map(({ d, w }) => `<li><span><b>${city(d.from)} to ${city(d.to)}</b><small>${named(airlineOf(world, d.airline))}</small></span><span><b>${fmt.whole(2 * d.flights)}</b><small>Flights a Week</small></span><span class="pa-fill"><b>${full(w)}</b><span class="meter"><i style="--v:${w.load}"></i></span><small>Seats Filled</small></span><span class="pa-money"><b>${fmt.change(w.profit)}</b><small>a week</small></span><span class="pa-end">${part.end(d.id)}</span></li>`).join('')}</ul></section>` : ''}
      ${part.waiting(['regional'], (a) => `${city(a.from)} to ${city(a.to)}, ${fmt.whole(2 * a.flights)} flights a week`)}
      <div class="pa-build"><section class="card"><header class="card-head"><div><h2>Start a Regional Route</h2><p>Paid for each flight, hour and seat, so too many flights lose money. You can have ${fmt.whole(rules.most)}.</p></div></header><div class="pa-form is-two">${field('from', 'From')}${field('to', 'To')}<datalist id="pa-places">${places.map((x) => `<option value="${esc(labelOf(x))}"></option>`).join('')}</datalist></div><div class="pa-form"><div class="segment" role="group" aria-label="Return trips a week">${rules.flights.map((n) => `<button type="button" data-flights="${n}" aria-pressed="${n === kept.flights}">${fmt.whole(n)}</button>`).join('')}</div><small>Return Trips a Week</small></div><div class="pa-picks" data-picks>${chooser}</div></section><section class="card pa-side" data-side aria-live="polite">${result}</section></div></div>`;
  }
  const $ = (s) => root.querySelector(s), again = () => { $('[data-picks]').innerHTML = picks(); $('[data-side]').innerHTML = side(); };
  function onClick(e) { if (part.onEnd(e.target)) return; const n = Number(e.target.closest('[data-flights]')?.dataset.flights); if (n) { kept.flights = n; for (const b of root.querySelectorAll('[data-flights]')) b.setAttribute('aria-pressed', Number(b.dataset.flights) === n); $('[data-side]').innerHTML = side(); } if (e.target.closest('[data-send]')) part.ask(ask()); }
  function onChange(e) {
    const { endOf } = e.target.dataset; if (e.target.name === 'pa-airline') { kept.airline = e.target.value; $('[data-side]').innerHTML = side(); } if (e.target.matches('[data-more]')) { kept.generous = e.target.checked; $('[data-side]').innerHTML = side(); $('[data-more]').focus(); }
    if (endOf) { const text = e.target.value.trim().toLowerCase(), found = places.find((x) => x.toLowerCase() === text || labelOf(x).toLowerCase() === text) ?? places.find((x) => text && labelOf(x).toLowerCase().startsWith(text)); if (found) { kept[endOf] = found; e.target.value = labelOf(found); again(); } else ctx.notice('No airport with small airlines has that name.'); }
  }
  root.addEventListener('click', onClick); root.addEventListener('change', onChange); ctx.relayout = draw; draw();
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('change', onChange); };
}
