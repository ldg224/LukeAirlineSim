// What a passenger finds between two airports: every flight that day, with one change if need be, what each costs and how many people take it. #flight-search/SYD-MEL
import { esc, flightNumber, icon, pill, placeName, pageHead } from '../dom.js';
import { bindPicker, searchAirports } from '../picker.js';
import { named } from '../tail.js';
import { shownAs } from '../contract.js';
import { alsoText, codesOn, operatedBy } from '../codes.js';
import { ALSO, airlinesOf, withOthers } from '../sister-note.js';
import { airlineOf, typeOf } from '../../sim/airlines.js';
import { airportOf } from '../../sim/demand.js';
import { DAY, localAt } from '../../sim/clock.js';
import { ANY, lastDay, tripsFor } from '../../sim/trips.js';

export const styles = ['flight-search.tokens', 'flight-search'];
export const needs = ['flight-search'];
const ORDER = [['best', 'Best'], ['cheapest', 'Cheapest'], ['fastest', 'Fastest'], ['earliest', 'Earliest'], ['fewest', 'Fewest Changes']];
// What was asked for last. It lasts while the game is open.
let view = null;

export function show(root, ctx, id = '') {
  const { world, save, fmt, home } = ctx, rules = world.flightSearch, classes = world.cabin.classes, asked = id.split('-').filter((c) => airportOf(world, c)), at = (iata) => airportOf(world, iata), city = (iata) => esc(placeName(at(iata)));
  if (view?.home !== home.iata) view = { home: home.iata, from: home.iata, to: save.routes[0]?.ends.find((c) => c !== home.iata) ?? null, day: 0, picked: false, cabin: classes.at(-1).id, people: 1, sort: ORDER[0][0], straight: false, full: false };
  if (asked.length === 2 && asked[0] !== asked[1]) Object.assign(view, { from: asked[0], to: asked[1] });
  let most = rules.rows, others = [], yours = new Map(); const opened = new Set(), keyOf = (x) => x.legs.map((l) => `${l.number} ${l.leavesAt}`).join(', ');
  const option = (value, name, on) => `<option value="${value}" ${on ? 'selected' : ''}>${name}</option>`;
  const place = (key, name) => `<div class="field find-place"><label for="find-${key}">${name}</label><div class="picker search">${icon('search')}<input id="find-${key}" type="search" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="find-${key}-list" placeholder="City or Code"><ul id="find-${key}-list" role="listbox" aria-label="Airports" hidden></ul></div></div>`;
  const choice = (key, name, options) => `<div class="field find-${key}"><label for="find-${key}">${name}</label><span class="choose"><select id="find-${key}">${options}</select>${icon('chevron-right')}</span></div>`;
  root.innerHTML = `<div class="page">${pageHead('Flight Search', 'What a passenger sees when they look for a flight.')}
    <section class="card"><div class="find-form">${place('from', 'From')}<button type="button" class="button find-swap" data-swap aria-label="Swap the two airports">Swap</button>${place('to', 'To')}${choice('day', 'Day', '')}${choice('people', 'Passengers', Array.from({ length: rules.mostPeople }, (_, i) => option(i + 1, i + 1, i + 1 === view.people)).join(''))}${choice('cabin', 'Cabin', option(ANY, 'Any Cabin', view.cabin === ANY) + classes.map((c) => option(c.id, esc(c.name), c.id === view.cabin)).join(''))}</div></section>
    <section class="card"><div class="find-tools"><span class="segment" role="group" aria-label="Order">${ORDER.map(([key, name]) => `<button type="button" data-sort="${key}">${name}</button>`).join('')}</span><label class="tick"><input type="checkbox" data-straight ${view.straight ? 'checked' : ''}><span>Nonstop Only</span></label><label class="tick"><input type="checkbox" data-full ${view.full ? 'checked' : ''}><span>Show Sold Out</span></label><p data-count></p></div><div data-list aria-live="polite"></div></section></div>`;
  const $ = (s) => root.querySelector(s);

  // The days with tickets on sale, on the clock where the trip starts.
  function days() {
    const { zone } = at(view.from), now = ctx.now(), first = localAt(now, zone).day, last = lastDay(world, now, zone); view.day = Math.min(last, Math.max(first, view.day));
    $('#find-day').innerHTML = Array.from({ length: last - first + 1 }, (_, i) => first + i).map((d) => option(d, d === first ? 'Today' : fmt.day(d * DAY, 'UTC'), d === view.day)).join('');
  }
  // A trip on flights of one regional brand has its name. One that changes between them has the airline's.
  const lineOf = (id) => yours.get(id) ?? (id ? airlineOf(world, id) : save.airline), leg = (l) => shownAs(world, save, { ...l, airline: l.flier === undefined ? l.airline : l.flier }, lineOf(l.flier === undefined ? l.airline : l.flier)), nameOf = (x) => (new Set(x.legs.map((l) => leg(l).airline.name)).size === 1 ? leg(x.legs[0]).airline : lineOf(x.airline)), numberOf = (l) => flightNumber(leg(l).number);
  // On a trip sold together, a flight the other airline flies goes by the seller's number, when it has given it one. Every other number a flight is sold under is said after its own.
  const codesFor = (l) => (l.flier === undefined && l.n !== undefined ? codesOn(ctx, l, l.leavesAt) : []), soldAs = (x, l) => (x.joint && l.airline !== x.airline ? codesFor(l).find((c) => c.airline === x.airline) : undefined), numberIn = (x, l) => { const own = soldAs(x, l); return own ? flightNumber(own.number) : numberOf(l); }, notesOn = (x, l) => { const own = soldAs(x, l); return own ? operatedBy(ctx, l.airline, l.number) : alsoText(ctx, codesFor(l)); };
  function trip(x) {
    const also = yours.get(x.airline), flown = nameOf(x), beside = x.joint ? x.legs.map((l) => lineOf(l.airline)).find((a) => a.name !== flown.name) : null, [first, last] = [x.legs[0], x.legs.at(-1)], from = at(x.from), to = at(x.to), later = localAt(x.landsAt, to.zone).day - localAt(x.leavesAt, from.zone).day, few = x.left !== undefined && x.left <= rules.fewSeats, key = keyOf(x), open = opened.has(key);
    return `<li class="${x.airline && !also && !x.joint ? '' : 'is-own'} ${x.full ? 'is-full' : ''}"><div class="find-who"><b>${named(flown)}</b>${beside && !x.legs.some((l) => soldAs(x, l)) ? `<small>With ${esc(beside.name)}</small>` : ''}<small>${also ? `${ALSO}, ` : ''}${x.legs.map((l) => numberIn(x, l)).join(', ')}, ${[...new Set(x.legs.map((l) => typeOf(world, l.type)?.name))].filter(Boolean).map(esc).join(' and ')}</small>${x.legs.filter((l) => x.legs.length === 1 || soldAs(x, l)).map((l) => notesOn(x, l)).filter(Boolean).map((text) => `<small>${text}</small>`).join('')}</div>
      <div class="find-times"><b>${fmt.time(x.leavesAt, from.zone)}</b><span aria-hidden="true"></span><b>${fmt.time(x.landsAt, to.zone)}${later ? `<sup>${later > 0 ? '+' : ''}${later}</sup>` : ''}</b><small>${first.from}</small><small>${fmt.lasts(x.landsAt - x.leavesAt)}</small><small>${last.to}</small></div>
      <div class="find-stop"><b>${x.legs.length > 1 ? fmt.count(x.legs.length - 1, 'Change', 'Changes') : 'Nonstop'}</b><small>${x.legs.length > 1 ? x.legs.length > 2 ? x.legs.slice(1).map((l) => city(l.from)).join(', ') : `${city(first.to)}, ${fmt.lasts(x.waits[0])}` : `${x.share && Math.round(x.share * 100) < 1 ? 'Under 1%' : fmt.percent(x.share)} choose it`}</small></div>
      <div class="find-price">${x.full ? pill('Sold Out', 'is-bad') : `<b>${fmt.money(x.fare * view.people)}</b>`}<small>${x.full ? '' : few ? `${fmt.count(x.left, 'Seat', 'Seats')} Left` : view.people > 1 ? `${fmt.money(x.fare)} each` : view.cabin === ANY ? esc(classes.find((c) => c.id === x.kind).name) : 'One Way'}</small></div><button type="button" class="button find-open" data-open="${esc(key)}" aria-expanded="${open}"><span class="only-read">Flights and cabins on ${x.legs.map((l) => numberIn(x, l)).join(' and ')}</span><span class="find-word" aria-hidden="true">Flights &amp; Cabins</span>${icon('chevron-right')}</button>${open ? inside(x) : ''}</li>`;
  }
  // An opened trip: each flight on its own, then every cabin with its fare and seats.
  function inside(x) {
    const link = (iata) => `<a href="#airports/${iata}">${city(iata)}</a>`, seats = (n) => (n ? fmt.whole(n) : 'Sold Out');
    return `<div class="find-inside"><ol>${x.legs.map((l, i) => `<li>${i ? `<p class="find-wait">${fmt.lasts(x.waits[i - 1])} in ${city(l.from)}</p>` : ''}<b>${fmt.time(l.leavesAt, at(l.from).zone)} ${link(l.from)} to ${fmt.time(l.landsAt, at(l.to).zone)} ${link(l.to)}</b><small>${x.joint && !soldAs(x, l) ? `${esc(leg(l).airline.name)}, ` : ''}${numberIn(x, l)}, ${leg(l).by ? `${leg(l).by}, ` : ''}${l.type ? `<a href="#manufacturers/${l.type}">${esc(typeOf(world, l.type)?.name ?? '')}</a>, ` : ''}${fmt.lasts(l.landsAt - l.leavesAt)}</small>${notesOn(x, l) ? `<small>${notesOn(x, l)}</small>` : ''}</li>`).join('')}</ol>
      <table><thead><tr><th scope="col">Cabin</th><th scope="col" class="num">Fare Each</th><th scope="col" class="num">Seats Left</th></tr></thead><tbody>${classes.filter((c) => x.fares[c.id]).map((c) => `<tr><td>${esc(c.name)}</td><td class="num">${fmt.money(x.fares[c.id])}</td><td class="num">${seats(x.leftIn[c.id])}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function draw() {
    for (const key of ['from', 'to']) $(`#find-${key}`).value = view[key] ? placeName(at(view[key])) : '';
    for (const b of root.querySelectorAll('[data-sort]')) b.setAttribute('aria-pressed', b.dataset.sort === view.sort);
    days(); const box = $('[data-list]'), count = $('[data-count]'); count.textContent = '';
    if (!view.to || view.to === view.from) { box.innerHTML = '<p class="empty"><b>Where To?</b>Choose two different airports to see every flight between them.</p>'; return; }
    // Until a day is picked, it starts on the first one with something left to fly on.
    const look = () => tripsFor(world, save, view, ctx.now(), others); let found = look();
    if (!view.picked) { const first = view.day, last = lastDay(world, ctx.now(), at(view.from).zone); while (!found.list.length && !found.soldOut && view.day < last) { view.day += 1; found = look(); } if (!found.list.length && !found.soldOut) { view.day = first; found = look(); } $('#find-day').value = view.day; }
    const { list, soldOut } = found, own = list.filter((x) => !x.airline && !x.joint), share = own.reduce((n, x) => n + x.share, 0), cabin = classes.find((c) => c.id === view.cabin)?.name;
    count.textContent = list.length ? `${fmt.count(list.length, 'trip', 'trips')}${own.length ? `. ${fmt.percent(share)} of nonstop passengers choose you` : ''}` : '';
    box.innerHTML = !list.length ? `<p class="empty"><b>${soldOut ? 'Everything Is Sold Out' : 'No Flights to Show'}</b>${soldOut ? 'Turn on Show Sold Out to see them, or try another day.' : `No ${cabin ? `${esc(cabin)} ` : ''}trip from ${city(view.from)} to ${city(view.to)} is left that day${view.straight ? ' without a change' : ', even with changes'}. Try another day${cabin ? ' or cabin' : ''}.`}</p>`
      : `<ul class="find-list">${list.slice(0, most).map(trip).join('')}</ul>${list.length > most ? `<p class="list-more"><button type="button" class="button" data-more>Show More</button><span>${fmt.whole(most)} of ${fmt.whole(list.length)}</span></p>` : ''}`;
  }
  const change = (next) => { Object.assign(view, next); if (!view.picked) view.day = 0; most = rules.rows; draw(); };
  for (const key of ['from', 'to']) {
    const box = $(`#find-${key}`); bindPicker(box, $(`#find-${key}-list`), { find: (text) => searchAirports(world, text), nothing: 'No airport found. Try a city or an airport code.', onPick: (x) => { change({ [key]: x.value.iata }); box.blur(); } });
    box.addEventListener('focus', () => box.select()); box.addEventListener('blur', () => { box.value = view[key] ? placeName(at(view[key])) : ''; });
  }
  $('#find-day').onchange = (e) => change({ day: Number(e.target.value), picked: true }); $('#find-people').onchange = (e) => change({ people: Number(e.target.value) }); $('#find-cabin').onchange = (e) => change({ cabin: e.target.value });
  $('[data-straight]').onchange = (e) => change({ straight: e.target.checked }); $('[data-full]').onchange = (e) => change({ full: e.target.checked });
  root.onclick = (e) => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if (d.open) { if (!opened.delete(d.open)) opened.add(d.open); draw(); root.querySelector(`[data-open="${CSS.escape(d.open)}"]`)?.focus({ preventScroll: true }); } else if (d.sort) change({ sort: d.sort }); else if (d.more !== undefined) { most += rules.rows; draw(); } else if (d.swap !== undefined && view.to) change({ from: view.to, to: view.from });
  };
  draw(); const leave = withOthers(ctx, (all) => { others = all; yours = airlinesOf(all); draw(); }); return () => { leave(); root.onclick = null; };
}
