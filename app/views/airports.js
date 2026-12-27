// Every airport in the game, and a page for each: who flies there, the live board, the week's timetable and what it costs. #airports/SYD/arrivals opens one view of one airport.
import { esc, icon, pill, placeName, pageHead } from '../dom.js';
import { named, tail } from '../tail.js';
import { ALSO, airlinesOf, withOthers } from '../sister-note.js';
import { buildingsPart, costsPart, placesPart } from './airport-parts.js';
import { askStation, gatesPart, openHere } from './airport-gates.js';
import { createLiveMap } from '../livemap.js';
import { airportOf, airportPeople, isAbroad } from '../../sim/demand.js';
import { airlineOf, typeOf } from '../../sim/airlines.js';
import { boardAt, busyness, timetableAt } from '../../sim/boards.js';
import { boardGates } from '../../sim/gates.js';
import { distanceKm } from '../../sim/geo.js';
import { WEEK, localAt } from '../../sim/clock.js';

export const styles = ['airports.tokens', 'airports', 'gates.tokens', 'gates'];
export const needs = ['airport-pages'];

const views = [['departures', 'Departures'], ['arrivals', 'Arrivals'], ['timetable', 'Timetable'], ['gates', 'Gates'], ['places', 'Places'], ['airlines', 'Airlines'], ['costs', 'Costs'], ['buildings', 'Lounges & Hangars'], ['about', 'About']];
const longest = (a) => a.runways.reduce((most, r) => (r.lengthM > (most ?? 0) ? r.lengthM : most), null);
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const add = (list, value) => list.reduce((n, x) => n + value(x), 0);
// What the player last typed and chose in the list, kept while they look at an airport and come back.
let typed = '', country = '', sort = { by: 'flights', down: true };

export function show(root, ctx, id, view = views[0][0], gate) {
  const airport = id && ctx.world.airports.find((a) => a.iata === id);
  if (!airport) return showAll(root, ctx);
  // The player's other airlines that fly here join in as soon as they have been flown up to now.
  const at = views.some(([x]) => x === view) ? view : views[0][0]; let stop = showOne(root, ctx, airport, at, [], gate);
  const leave = withOthers(ctx, (all) => { const here = all.filter((s) => s.timetables.some((t) => t.legs.some((x) => x.from === id || x.to === id)) || s.flights.some((f) => f.from === id || f.to === id)); if (here.length) { stop(); stop = showOne(root, ctx, airport, at, here, gate); } });
  return () => { leave(); stop(); };
}

function showAll(root, ctx) {
  const { world, save, fmt, home, isPhone } = ctx, { region, airportPages: page } = world; let most = page.rows;
  const count = (others) => { const busy = busyness(world, save, localAt(ctx.now(), home.zone).day, others); return world.airports.map((a) => { const b = busy.get(a.iata); return { a, name: placeName(a), land: region.countries[a.country], people: airportPeople(world, a), airlines: b?.airlines.size ?? 0, flights: b?.flights ?? 0, runway: longest(a), words: plain(`${a.iata} ${a.icao ?? ''} ${a.city} ${a.name} ${region.countries[a.country]}`) }; }); }; let rows = count([]);
  const columns = [['name', 'Airport'], ['land', 'Country'], ['people', 'Passengers a Year', true], ['airlines', 'Airlines', true], ['flights', 'Flights a Week', true], ['runway', 'Longest Runway', true]];
  const lands = [...new Set(world.airports.map((a) => a.country))].sort((a, b) => region.countries[a].localeCompare(region.countries[b]));
  root.innerHTML = `<div class="page">${pageHead('Airports', `${fmt.whole(rows.length)} airports in ${fmt.whole(lands.length)} countries and territories.`, '<a class="button" href="#map">Map View</a>')}
    <section class="card"><header class="card-head port-tools"><div class="picker search">${icon('search')}<input type="search" id="port-find" autocomplete="off" spellcheck="false" placeholder="City, Name or Code" aria-label="Find an airport" value="${esc(typed)}"></div>
      <span class="choose"><select id="port-country" aria-label="Country"><option value="">Every Country</option>${lands.map((c) => `<option value="${esc(c)}" ${c === country ? 'selected' : ''}>${esc(region.countries[c])}</option>`).join('')}</select>${icon('chevron-right')}</span>
      <span class="choose port-sort"><select id="port-sort" aria-label="Order">${columns.map(([key, name]) => `<option value="${key}" ${key === sort.by ? 'selected' : ''}>${name}</option>`).join('')}</select>${icon('chevron-right')}</span></header>
      <div data-list></div></section></div>`;
  const $ = (s) => root.querySelector(s), none = '<span class="dim">-</span>', whole = (n) => (n ? fmt.whole(n) : none);
  function draw() {
    const words = plain(typed).split(/\s+/).filter(Boolean), found = rows.filter((r) => (!country || r.a.country === country) && words.every((w) => r.words.includes(w)));
    const value = (r) => (sort.by === 'people' ? r.people.people : r[sort.by]), text = ['name', 'land'].includes(sort.by), way = sort.down ? -1 : 1; found.sort((p, q) => (text ? value(p).localeCompare(value(q)) * way : (value(p) === null) - (value(q) === null) || (value(p) - value(q)) * way) || p.name.localeCompare(q.name));
    const shown = found.slice(0, most), link = (r) => `<a class="row-button" href="#airports/${r.a.iata}">${esc(r.name)}</a>`;
    $('[data-list]').innerHTML = !found.length ? '<p class="empty"><b>No Airport Found</b>Try a city, part of a name or an airport code.</p>' : `${isPhone()
      ? `<ul class="near-phone">${shown.map((r) => `<li><span class="chip">${r.a.iata}</span><div>${link(r)}<small>${esc(r.land)}</small></div><div><b>${whole(r.flights)}</b><small>${r.flights ? 'Flights a Week' : 'No Flights'}</small></div></li>`).join('')}</ul>`
      : `<table class="ports"><thead><tr>${columns.map(([key, name, num]) => `<th scope="col" class="${num ? 'num' : ''}" aria-sort="${key === sort.by ? (sort.down ? 'descending' : 'ascending') : 'none'}"><button type="button" data-sort="${key}">${name}${icon('chevron-right')}</button></th>`).join('')}</tr></thead><tbody>${shown.map((r) => `<tr><td><span class="chip">${r.a.iata}</span>${link(r)}<span class="dim port-name">${esc(r.a.name)}</span>${r.a === home ? pill('Home') : ''}</td><td>${esc(r.land)}</td><td class="num">${fmt.whole(r.people.people)}${r.people.known ? '' : ' <abbr title="Our estimate: nobody has published it">est.</abbr>'}</td><td class="num">${whole(r.airlines)}</td><td class="num">${whole(r.flights)}</td><td class="num">${r.runway ? fmt.m(r.runway) : none}</td></tr>`).join('')}</tbody></table>`}
      ${found.length > most ? `<p class="list-more"><button type="button" class="button" data-more>Show More</button><span class="dim">${fmt.whole(shown.length)} of ${fmt.whole(found.length)}</span></p>` : ''}`;
  }
  const from = (change) => { change(); most = page.rows; draw(); };
  $('#port-find').addEventListener('input', (e) => from(() => { typed = e.target.value; }));
  $('#port-country').onchange = (e) => from(() => { country = e.target.value; });
  $('#port-sort').onchange = (e) => from(() => { sort = { by: e.target.value, down: !['name', 'land'].includes(e.target.value) }; });
  $('[data-list]').addEventListener('click', (e) => {
    const by = e.target.closest('[data-sort]')?.dataset.sort;
    if (by) { from(() => { sort = { by, down: sort.by === by ? !sort.down : !['name', 'land'].includes(by) }; }); $(`[data-sort="${by}"]`).focus(); }
    if (e.target.closest('[data-more]')) { most += page.rows; draw(); }
  });
  ctx.relayout = draw; draw(); return withOthers(ctx, (others) => { rows = count(others); draw(); });
}

function showOne(root, ctx, a, view, others, gate) {
  const { world, save, fmt, fig, home, isPhone } = ctx, { region, airportPages: page, curfews } = world, today = localAt(ctx.now(), a.zone).day, yours = airlinesOf(others), here = busyness(world, save, today, others).get(a.iata), people = airportPeople(world, a), ends = world.airportTrafficWorld.airports.find((x) => x.iata === a.iata)?.yearEnds, ban = curfews.curfews.find((c) => c.iata === a.iata);
  const overseas = abroadFrom();
  function abroadFrom() { const lands = new Set(); let flights = 0; for (const [to, n] of here?.places ?? []) { const b = airportOf(world, to); if (isAbroad(world, a, b)) { lands.add(b.country); flights += n; } } return { flights, lands: lands.size }; }
  const city = (iata) => placeName(airportOf(world, iata)), flown = (f) => yours.get(f.airline) ?? (f.airline ? airlineOf(world, f.airline) : save.airline), also = (f) => (yours.has(f.airline) ? `, ${ALSO}` : ''), who = (f) => flown(f).name, craft = (f) => (f.type ? typeOf(world, f.type).name : f.name ?? ''), own = (f) => (f.airline && !also(f) ? '' : 'is-own');
  const clock = (minutes) => { const m = ((minutes % (24 * 60)) + 24 * 60) % (24 * 60), later = Math.floor(minutes / (24 * 60)); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}${later ? `<sup title="${later > 0 ? 'The next day' : 'The day before'}">${later > 0 ? '+' : '-'}${Math.abs(later)}</sup>` : ''}`; };
  const fact = (name, value, note = '') => `<div><dt>${name}</dt><dd>${value}</dd>${note ? `<p>${note}</p>` : ''}</div>`;
  root.innerHTML = `<div class="page"><section class="card port-top"><header><div><p class="port-code">${fig(a.iata)}</p><div><h1>${esc(placeName(a))}</h1><p>${esc(a.name)}, ${esc(region.countries[a.country])}</p></div></div>
      <div class="port-now"><b data-time></b><span data-day></span>${a === home ? pill('Home') : ''}${ban ? pill('Night Ban', 'is-warn', 'moon') : ''}<span class="port-station" data-station></span></div></header>
    <dl class="port-facts">${fact('Flights a Week', here ? fmt.whole(here.flights) : 'None', here ? 'Each way' : 'No airline flies here')}${fact('Flies To', here ? fmt.count(here.places.size, 'Place', 'Places') : 'Nowhere Yet', here ? `With ${fmt.count(here.airlines.size, 'airline', 'airlines')}` : '')}${fact('Passengers a Year', fmt.whole(people.people), !people.known ? 'Our estimate' : people.domestic ? 'Not counting overseas flights' : ends ? `Year to ${fmt.date(Date.parse(ends), 'UTC')}` : '')}${fact('Overseas Flights', overseas.flights ? fmt.whole(overseas.flights) : 'None', overseas.flights ? `A week, to ${fmt.count(overseas.lands, 'country', 'countries')}` : '')}</dl>
    <nav class="port-tabs" aria-label="About this airport">${views.map(([key, name]) => `<a href="#airports/${a.iata}/${key}" ${key === view ? 'aria-current="page"' : ''}>${name}</a>`).join('')}</nav></section>
    <section class="card" data-view></section><dialog class="gates-box" aria-labelledby="station-title" data-station-box></dialog></div>`;
  const $ = (s) => root.querySelector(s), box = $('[data-view]'), nothing = '<p class="empty"><b>No Flights Here Yet</b>No airline flies here today. You could be the first.</p>'; let find = '', most = page.boardRows, places = page.placesShown, carrier = '', order = 'name';

  // Your station here, or a button that opens one once you have seen what it costs.
  const station = () => { $('[data-station]').innerHTML = ctx.save.stations.some((x) => x.iata === a.iata) ? `<a class="button" href="#stations/${a.iata}">Your Station</a>` : '<button type="button" class="button" data-ask-station>Open Station</button>'; }, asked = $('[data-station-box]');
  $('[data-station]').addEventListener('click', (e) => { if (!e.target.closest('[data-ask-station]')) return; asked.innerHTML = `<header><h2 id="station-title">Open a Station Here?</h2><button type="button" data-keep aria-label="Close">${icon('x')}</button></header><p>With a station you can rent a gate or build a hangar before your first flight.</p>${askStation(ctx, a)}`; asked.showModal(); });
  asked.addEventListener('click', (e) => { const open = e.target.closest('[data-open]'); if (!open && e.target !== asked && !e.target.closest('[data-keep]')) return; asked.close(); if (open) { const problem = openHere(ctx, a); station(); ctx.notice(problem ? 'That could not be done.' : 'The station is open.'); } $('[data-station] .button').focus({ preventScroll: true }); }); station();

  const looks = { onTime: ['On Time', 'is-good'], boarding: ['Boarding', 'is-warn'], departed: ['Departed', ''], landed: ['Landed', ''], cancelled: ['Cancelled', 'is-bad'] };
  const state = (f) => (f.state === 'late' ? pill(`Now ${fmt.time(f.really, a.zone)}`, 'is-bad') : pill(...looks[f.state]));
  const fits = (f, ...more) => { const words = plain(find).split(/\s+/).filter(Boolean), text = plain([f.number, who(f), craft(f), ...more].join(' ')); return words.every((w) => text.includes(w)); };
  // Where a flight parks. An airport nobody has mapped gets a number we worked out, and says so.
  let gateFor = null;
  function gateCell(f, arriving) {
    const g = f.state === 'cancelled' ? null : (gateFor ??= boardGates(world, save, a.iata, ctx.now(), others))(f, arriving); if (!g) return `<td class="port-gate dim">${f.state === 'cancelled' || !f.airline ? '-' : '<small>None Free</small>'}</td>`;
    const name = `<b><span class="port-gate-word">Gate </span>${esc(g.name)}</b>`; return `<td class="port-gate"><a href="#airports/${a.iata}/gates/${encodeURIComponent(g.id)}" aria-label="See Gate ${esc(g.name)}">${name}</a> <small>${g.guessed ? 'Estimate' : g.terminal === world.gates.guess.terminal ? '' : esc(g.terminal)}</small></td>`;
  }
  function board() {
    const arriving = view === 'arrivals', other = (f) => (arriving ? f.from : f.to), all = boardAt(world, save, a.iata, ctx.now(), arriving, page.board, others), list = all.filter((f) => fits(f, city(other(f)), other(f))), shown = list.slice(0, most); let day = null;
    const rows = shown.map((f) => {
      const date = fmt.day(f.at, a.zone), fresh = day !== null && date !== day; day = date;
      return `${fresh ? `<tr class="port-day"><th colspan="7" scope="rowgroup">${date}</th></tr>` : ''}<tr class="${own(f)} ${['departed', 'landed', 'cancelled'].includes(f.state) ? 'is-over' : ''}"><td class="port-time">${fmt.time(f.at, a.zone)}</td><td class="port-to"><b><a href="#airports/${other(f)}/${view}">${esc(city(other(f)))}</a></b> <span class="dim">${other(f)}</span></td><td class="port-number">${esc(f.number)}</td><td class="port-who">${named(flown(f))}${also(f) ? ` <small>${ALSO}</small>` : ''}</td><td class="port-craft">${f.type ? `<a href="#manufacturers/${f.type}">${esc(craft(f))}</a>` : esc(craft(f))}</td>${gateCell(f, arriving)}<td>${state(f)}</td></tr>`;
    });
    return !all.length ? nothing : !list.length ? '<p class="empty"><b>No Flight Found</b>Try a city, an airline or a flight number.</p>'
      : `<table class="port-board"><thead><tr><th scope="col">Time</th><th scope="col">${arriving ? 'From' : 'To'}</th><th scope="col">Flight</th><th scope="col">Airline</th><th scope="col">Aircraft</th><th scope="col">Gate</th><th scope="col">Status</th></tr></thead><tbody>${rows.join('')}</tbody></table>${more(shown.length, list.length, 'Flights')}`;
  }
  const more = (n, all, what) => (all > n ? `<p class="list-more"><button type="button" class="button" data-more>Show More</button><span class="dim">${fmt.whole(n)} of ${fmt.whole(all)} ${what}</span></p>` : '');
  let week = null;
  function timetable() {
    week ??= timetableAt(world, save, a.iata, today, others); if (!week.length) return nothing;
    const groups = new Map(); for (const f of week) { const to = f.from === a.iata ? f.to : f.from; if (fits(f, city(to), to, region.countries[airportOf(world, to).country])) if (!carrier || (f.airline ?? 'own') === carrier) groups.set(to, [...(groups.get(to) ?? []), f]); }
    const list = [...groups].sort(([p, x], [q, y]) => (order === 'flights' ? add(y, (f) => f.days.length) - add(x, (f) => f.days.length) : 0) || city(p).localeCompare(city(q))), shown = list.slice(0, places), days = (f) => `<span class="port-days" role="img" aria-label="${f.days.length === WEEK.length ? 'Every Day' : f.days.join(', ')}">${WEEK.map((d) => `<i class="${f.days.includes(d) ? 'is-on' : ''}">${d[0]}</i>`).join('')}</span>`;
    const half = (flights, name) => `<div><h3>${name}</h3><ul>${flights.map((f) => `<li class="${own(f)}"><b>${clock(f.leaves)}</b><span>${clock(f.lands)}</span><span>${esc(f.number)}<small>${esc(who(f))}${also(f)}, ${esc(craft(f))}</small></span>${days(f)}</li>`).join('') || '<li class="dim">None</li>'}</ul></div>`;
    return list.length ? shown.map(([to, flights]) => `<details class="port-place" ${list.length === 1 || find ? 'open' : ''}><summary><span class="chip">${to}</span><b>${esc(city(to))}</b><span class="dim">${esc(region.countries[airportOf(world, to).country])}</span><span class="port-sum">${fmt.count(add(flights, (f) => (f.from === a.iata ? f.days.length : 0)), 'Flight', 'Flights')} a Week</span>${icon('chevron-right')}</summary><p class="port-hop"><a href="#airports/${to}/timetable">See Every Flight at ${esc(city(to))}</a></p><div class="port-both">${half(flights.filter((f) => f.from === a.iata), `${esc(placeName(a))} to ${esc(city(to))}`)}${half(flights.filter((f) => f.to === a.iata), `${esc(city(to))} to ${esc(placeName(a))}`)}</div></details>`).join('') + more(shown.length, list.length, 'Places')
      : '<p class="empty"><b>No Flight Found</b>Try a city, a country, an airline or a flight number.</p>';
  }
  function airlines() {
    if (!here) return nothing; const list = [...here.airlines.values()].sort((p, q) => q.seats - p.seats), top = list[0].seats / here.seats;
    const share = (x) => x.seats / here.seats;
    return isPhone() ? `<ul class="near-phone port-shares">${list.map((x) => `<li class="${own(x)}">${tail(flown(x))}<div><b>${x.airline && !also(x) ? `<a href="#airlines/${x.airline}">${esc(who(x))}</a>` : esc(who(x))}</b><small>${also(x) ? `${ALSO}, ` : ''}${fmt.whole(x.flights)} Flights, ${fmt.count(x.places.size, 'Place', 'Places')}</small></div><div><b>${fmt.percent(share(x))}</b><small>Of Seats</small></div></li>`).join('')}</ul>`
      : `<table class="port-shares"><thead><tr><th scope="col">Airline</th><th scope="col" class="num">Places</th><th scope="col" class="num">Flights a Week</th><th scope="col" class="num">Seats a Week</th><th scope="col">Share of Seats Leaving</th></tr></thead><tbody>${list.map((x) => `<tr class="${own(x)}"><td><b>${x.airline && !also(x) ? `<a href="#airlines/${x.airline}">${named(flown(x))}</a>` : named(flown(x))}</b> <span class="dim">${esc(flown(x).iata)}${also(x)}</span></td><td class="num">${fmt.whole(x.places.size)}</td><td class="num">${fmt.whole(x.flights)}</td><td class="num">${fmt.whole(x.seats)}</td><td><span class="port-share"><i style="--v:${share(x) / top}"></i><b>${share(x) * 100 < 1 ? 'Under 1%' : fmt.percent(share(x))}</b></span></td></tr>`).join('')}</tbody></table>`;
  }
  let close = null, map = null;
  function about() {
    const c = world.charges, landing = c.airports.find((x) => x.iata === a.iata)?.landingPerTonne, abroad = world.internationalAirports.airports.find((x) => x.iata === a.iata), { nearbyKm, nearbyShown, surfaces } = page, isHome = a.country === world.airportTraffic.country;
    const near = world.airports.filter((x) => x !== a).map((x) => ({ x, km: distanceKm(a, x, world.astronomy) })).filter(({ km }) => km <= nearbyKm).sort((p, q) => p.km - q.km).slice(0, nearbyShown), row = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
    close = [a, ...near.map(({ x }) => x)];
    return `<div class="port-about"><div class="live-map"></div><div><h2>Runways</h2>${a.runways.length ? `<dl>${a.runways.map((r) => row(esc(r.name ?? 'Runway'), `${r.lengthM ? fmt.m(r.lengthM) : 'Length Not Recorded'}<small>${esc(surfaces[plain(r.surface)] ?? 'Surface Not Recorded')}</small>`)).join('')}</dl>` : '<p class="dim">Nobody has recorded a runway here.</p>'}</div>
      <div><h2>Rules</h2><dl>${row('Night Ban', ban ? `${ban.from} to ${ban.until}<small>No take-off or landing${ban.internationalArrivalsFrom ? `. Flights from overseas may land from ${ban.internationalArrivalsFrom}` : ''}${ban.confirmed ? '' : '. Not confirmed'}</small>` : 'None Known')}${row('Overseas Flights', abroad ? (abroad.overseasFlightsNow ? 'Yes' : 'Allowed, but None Now') : 'No')}${a.icao ? row('Four-Letter Code', esc(a.icao)) : ''}${row('Height Above Sea', a.elevationM === null || a.elevationM === undefined ? 'Not Recorded' : fmt.m(a.elevationM))}</dl></div>
      <div><h2>What It Costs</h2><dl>${row('Landing', `${fmt.cents(landing ?? c.airTrafficControl.otherAirportsLandingPerTonne)}<small>For each tonne the aircraft weighs${landing ? '' : ', estimate'}</small>`)}${row('Each Passenger', `${fmt.cents(c.passengers.domesticEachEnd)}<small>Inside the country, estimate</small>`)}${abroad ? row('Each Passenger Overseas', `${fmt.cents(c.passengers.internationalEachEnd)}<small>Before government charges${isHome ? '' : ', estimate'}</small>`) : ''}</dl></div>
      <div><h2>Airports Close By</h2>${near.length ? `<ul>${near.map(({ x, km }) => `<li><span class="chip">${x.iata}</span><a href="#airports/${x.iata}">${esc(placeName(x))}</a><span>${fmt.km(km)}</span></li>`).join('')}</ul>` : `<p class="dim">None within ${fmt.km(nearbyKm)}.</p>`}</div></div>`;
  }
  const draws = { departures: board, arrivals: board, timetable, airlines, about }, heads = { departures: ['Departures', `What just left, and the next ${page.board.after} hours, in local time.`], arrivals: ['Arrivals', `What just landed, and the next ${page.board.after} hours, in local time.`], timetable: ['This Week\'s Timetable', 'Every time is local to its own airport.'], airlines: ['Airlines', 'Most seats leaving first.'] };
  function pickers() { const list = [...here.airlines.values()].map((x) => [x.airline ?? 'own', who(x)]).sort((p, q) => p[1].localeCompare(q[1])), pick = (id, label, options) => `<span class="choose"><select id="${id}" aria-label="${label}">${options.map(([key, name]) => `<option value="${esc(key)}">${esc(name)}</option>`).join('')}</select>${icon('chevron-right')}</span>`; return pick('flight-airline', 'Airline', [['', 'Every Airline'], ...list]) + pick('flight-order', 'Order', [['name', 'A to Z'], ['flights', 'Most Flights']]); }
  const parts = { gates: () => gatesPart(box, ctx, a, gate, station), places: () => placesPart(box, ctx, a, here), costs: () => costsPart(box, ctx, a), buildings: () => buildingsPart(box, ctx, a) };
  const searchable = view in heads && view !== 'airlines' && here;
  box.innerHTML = `${view in heads ? `<header class="card-head port-tools"><div><h2>${heads[view][0]}</h2><p>${heads[view][1]}</p></div>${searchable ? `<div class="picker search">${icon('search')}<input type="search" id="flight-find" autocomplete="off" spellcheck="false" placeholder="${isPhone() ? 'Find a Flight' : 'City, Airline or Flight Number'}" aria-label="Find a flight"></div>${view === 'timetable' ? pickers() : ''}` : ''}</header>` : ''}<div data-body></div>`;
  const draw = () => { $('[data-body]').innerHTML = draws[view](); map?.destroy(); map = null; if (close) { map = createLiveMap($('.live-map'), { ...world, settings: { ...world.settings, liveMap: { ...world.settings.liveMap, ...page.map } } }); map.draw({ places: close, routes: [], flying: [], label: `Map of ${placeName(a)} and the airports close by` }); } }, tick = () => { $('[data-time]').textContent = fmt.time(ctx.now(), a.zone); $('[data-day]').textContent = fmt.day(ctx.now(), a.zone); }, tabs = $('.port-tabs'), now = tabs.querySelector('[aria-current]'); tabs.scrollLeft = now.offsetLeft - (tabs.clientWidth - now.offsetWidth) / 2;
  $('#flight-find')?.addEventListener('input', (e) => { find = e.target.value; most = page.boardRows; places = page.placesShown; draw(); });
  box.addEventListener('click', (e) => { if (e.target.closest('[data-more]')) { if (view === 'timetable') places += page.placesShown; else most += page.boardRows; draw(); } });
  for (const [id, set] of [['flight-airline', (v) => { carrier = v; }], ['flight-order', (v) => { order = v; }]]) $(`#${id}`)?.addEventListener('change', (e) => { set(e.target.value); places = page.placesShown; draw(); });
  if (parts[view]) parts[view](); else { ctx.relayout = draw; draw(); } tick();
  const timers = [setInterval(tick, world.settings.ui.clockRefreshMs), ...(draws[view] === board ? [setInterval(draw, page.refreshMs)] : [])]; return () => { timers.forEach(clearInterval); map?.destroy(); };
}
