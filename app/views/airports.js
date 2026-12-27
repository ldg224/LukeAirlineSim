// Every airport in the game, and a page for each: an overview, the live board, the week's timetable, its gates and what it costs. #airports/SYD/arrivals opens one part of one airport.
import { esc, icon, pill, placeName, pageHead } from '../dom.js';
import { named, tail } from '../tail.js';
import { ALSO, airlinesOf, withOthers } from '../sister-note.js';
import { buildingsPart, costsPart, placesPart } from './airport-parts.js';
import { askStation, gatesPart, openHere } from './airport-gates.js';
import { overviewPart } from './airport-overview.js';
import { timetablePart } from './airport-timetable.js';
import { crumbs } from './country-places.js';
import { segment } from '../money.js';
import { airportOf, airportPeople, isAbroad } from '../../sim/demand.js';
import { airlineOf, typeOf } from '../../sim/airlines.js';
import { boardAt, busyness } from '../../sim/boards.js';
import { boardGates } from '../../sim/gates.js';
import { HOUR, localAt, offsetAt } from '../../sim/clock.js';
import { regionName, regionOfAirport } from '../../sim/places.js';

export const styles = ['airports.tokens', 'airports', 'gates.tokens', 'gates'];
export const needs = ['airport-pages', 'cities', 'country-pages'];

// Departures and arrivals are the two sides of Flights. About is what the Overview used to be called.
const WAYS = { departures: 'Departures', arrivals: 'Arrivals' }, OLD = { about: 'overview' };
const views = [['overview', 'Overview'], ['departures', 'Flights'], ['timetable', 'Timetable'], ['gates', 'Gates'], ['places', 'Places'], ['airlines', 'Airlines'], ['costs', 'Costs'], ['buildings', 'Lounges & Hangars']];
const longest = (a) => a.runways.reduce((most, r) => (r.lengthM > (most ?? 0) ? r.lengthM : most), null);
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const add = (list, value) => list.reduce((n, x) => n + value(x), 0);
// What the player last typed and chose in the list, kept while they look at an airport and come back.
let typed = '', country = '', sort = { by: 'flights', down: true };

export function show(root, ctx, id, view = views[0][0], gate) {
  const airport = id && ctx.world.airports.find((a) => a.iata === id);
  if (!airport) return showAll(root, ctx);
  // The player's other airlines that fly here join in as soon as they have been flown up to now.
  const asked = OLD[view] ?? view, at = asked in WAYS || views.some(([x]) => x === asked) ? asked : views[0][0]; let stop = showOne(root, ctx, airport, at, [], gate);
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
  const { world, save, fmt, fig, home, isPhone } = ctx, { region, airportPages: page, curfews } = world, today = localAt(ctx.now(), a.zone).day, yours = airlinesOf(others), here = busyness(world, save, today, others).get(a.iata), people = airportPeople(world, a), ends = world.airportTrafficWorld.airports.find((x) => x.iata === a.iata)?.yearEnds, ban = curfews.curfews.find((c) => c.iata === a.iata), area = regionOfAirport(world, a.iata), east = offsetAt(ctx.now(), a.zone) / HOUR, utc = `UTC${east < 0 ? '-' : '+'}${Math.floor(Math.abs(east))}${east % 1 ? `:${String(Math.round((Math.abs(east) % 1) * 60)).padStart(2, '0')}` : ''}`, tab = view in WAYS ? 'departures' : view;
  const overseas = abroadFrom();
  function abroadFrom() { const lands = new Set(); let flights = 0; for (const [to, n] of here?.places ?? []) { const b = airportOf(world, to); if (isAbroad(world, a, b)) { lands.add(b.country); flights += n; } } return { flights, lands: lands.size }; }
  const city = (iata) => placeName(airportOf(world, iata)), flown = (f) => yours.get(f.airline) ?? (f.airline ? airlineOf(world, f.airline) : save.airline), also = (f) => (yours.has(f.airline) ? `, ${ALSO}` : ''), who = (f) => flown(f).name, craft = (f) => (f.type ? typeOf(world, f.type).name : f.name ?? ''), own = (f) => (f.airline && !also(f) ? '' : 'is-own');
  const clock = (minutes) => { const m = ((minutes % (24 * 60)) + 24 * 60) % (24 * 60), later = Math.floor(minutes / (24 * 60)); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}${later ? `<sup title="${later > 0 ? 'The next day' : 'The day before'}">${later > 0 ? '+' : '-'}${Math.abs(later)}</sup>` : ''}`; };
  const fact = (name, value, note = '') => `<div><dt>${name}</dt><dd>${value}</dd>${note ? `<p>${note}</p>` : ''}</div>`;
  root.innerHTML = `<div class="page">${crumbs([[`#countries/${a.country}`, region.countries[a.country]], ...(regionName(world, area) ? [[`#countries/${a.country}/region/${area.split('.')[1]}`, regionName(world, area)]] : [])])}<section class="card port-top"><header><div><p class="port-code">${fig(a.iata)}</p><div><h1>${esc(placeName(a))}</h1><p>${esc(a.name)}${a.icao ? `, ${esc(a.icao)}` : ''}</p></div></div>
      <div class="port-now"><b data-time></b><span data-day></span>${a === home ? pill('Home') : ''}${ban ? pill('Night Ban', 'is-warn', 'moon') : ''}<span class="port-station" data-station></span></div></header>
    <dl class="port-facts">${fact('Flights a Week', here ? fmt.whole(here.flights) : 'None', here ? 'Each way' : 'No airline flies here')}${fact('Flies To', here ? fmt.count(here.places.size, 'Place', 'Places') : 'Nowhere Yet', here ? `With ${fmt.count(here.airlines.size, 'airline', 'airlines')}` : '')}${fact('Passengers a Year', fmt.whole(people.people), !people.known ? 'Our estimate' : people.domestic ? 'Not counting overseas flights' : ends ? `Year to ${fmt.date(Date.parse(ends), 'UTC')}` : '')}${fact('Overseas Flights', overseas.flights ? fmt.whole(overseas.flights) : 'None', overseas.flights ? `A week, to ${fmt.count(overseas.lands, 'country', 'countries')}` : '')}</dl>
    <nav class="port-tabs" aria-label="About this airport">${views.map(([key, name]) => `<a href="#airports/${a.iata}/${key}" ${key === tab ? 'aria-current="page"' : ''}>${name}</a>`).join('')}</nav></section>
    <section class="card" data-view></section><dialog class="gates-box" aria-labelledby="station-title" data-station-box></dialog></div>`;
  const $ = (s) => root.querySelector(s), box = $('[data-view]'), nothing = '<p class="empty"><b>No Flights Here Yet</b>No airline flies here today. You could be the first.</p>'; let find = '', most = page.boardRows, order = { by: 'time', down: false };

  // Your station here, or a button that opens one once you have seen what it costs.
  const station = () => { $('[data-station]').innerHTML = ctx.save.stations.some((x) => x.iata === a.iata) ? `<a class="button" href="#stations/${a.iata}">Your Station</a>` : '<button type="button" class="button" data-ask-station>Open Station</button>'; }, asked = $('[data-station-box]');
  $('[data-station]').addEventListener('click', (e) => { if (!e.target.closest('[data-ask-station]')) return; asked.innerHTML = `<header><h2 id="station-title">Open a Station Here?</h2><button type="button" data-keep aria-label="Close">${icon('x')}</button></header><p>With a station you can rent a gate or build a hangar before your first flight.</p>${askStation(ctx, a)}`; asked.showModal(); });
  asked.addEventListener('click', (e) => { const open = e.target.closest('[data-open]'); if (!open && e.target !== asked && !e.target.closest('[data-keep]')) return; asked.close(); if (open) { const problem = openHere(ctx, a); station(); ctx.notice(problem ? 'That could not be done.' : 'The station is open.'); } $('[data-station] .button').focus({ preventScroll: true }); }); station();

  const looks = { onTime: ['On Time', 'is-good'], boarding: ['Boarding', 'is-warn'], late: ['Late', 'is-bad'], cancelled: ['Cancelled', 'is-bad'], departed: ['Departed', ''], landed: ['Landed', ''] };
  const state = (f) => (f.state === 'late' ? pill(`Now ${fmt.time(f.really, a.zone)}`, 'is-bad') : pill(...looks[f.state]));
  const fits = (find, f, ...more) => { const words = plain(find).split(/\s+/).filter(Boolean), text = plain([f.number, who(f), craft(f), ...more].join(' ')); return words.every((w) => text.includes(w)); };
  // Where a flight parks. An airport nobody has mapped gets a number we worked out, and says so.
  let gateFor = null; const gateOf = (f, arriving) => (f.state === 'cancelled' ? null : (gateFor ??= boardGates(world, save, a.iata, ctx.now(), others))(f, arriving)), sizes = new Intl.Collator('en', { numeric: true });
  function gateCell(f, arriving) {
    const g = gateOf(f, arriving); if (!g) return `<td class="port-gate dim">${f.state === 'cancelled' || !f.airline ? '-' : '<small>None Free</small>'}</td>`;
    const name = `<b><span class="port-gate-word">Gate </span>${esc(g.name)}</b>`; return `<td class="port-gate"><a href="#airports/${a.iata}/gates/${encodeURIComponent(g.id)}" aria-label="See Gate ${esc(g.name)}">${name}</a> <small>${g.guessed ? 'Estimate' : g.terminal === world.gates.guess.terminal ? '' : esc(g.terminal)}</small></td>`;
  }
  // "gate 8" finds the flights at Gate 8 itself, never Gate 18 or a flight number with an 8 in it.
  function board() {
    const arriving = view === 'arrivals', other = (f) => (arriving ? f.from : f.to), all = boardAt(world, save, a.iata, ctx.now(), arriving, page.board, others), [said, at] = plain(find).match(/\bgate\s+(\S+)/) ?? [''], rest = plain(find).replace(said, '');
    const list = all.filter((f) => fits(rest, f, city(other(f)), other(f)) && (!at || plain(gateOf(f, arriving)?.name) === at)), date = (f) => fmt.day(f.at, a.zone), first = date({ at: ctx.now() }), status = Object.keys(looks);
    const columns = { time: ['Time'], city: [arriving ? 'From' : 'To', (f) => city(other(f))], number: ['Flight', (f) => f.number], airline: ['Airline', who], aircraft: ['Aircraft', craft], gate: ['Gate', (f) => gateOf(f, arriving)?.name ?? '~'], status: ['Status', (f) => String(status.indexOf(f.state))] }, value = columns[order.by][1];
    if (value) { const known = new Map(list.map((f) => [f, value(f)])); list.sort((p, q) => sizes.compare(known.get(p), known.get(q)) || p.at - q.at); } if (order.down) list.reverse();
    const shown = list.slice(0, most); let day = null;
    const rows = shown.map((f) => {
      const now = date(f), fresh = !value && day !== null && now !== day; day = now;
      return `${fresh ? `<tr class="port-day"><th colspan="7" scope="rowgroup">${now}</th></tr>` : ''}<tr class="${own(f)} ${['departed', 'landed', 'cancelled'].includes(f.state) ? 'is-over' : ''}"><td class="port-time">${fmt.time(f.at, a.zone)}${value && now !== first ? `<small>${fmt.dayName(f.at, a.zone)}</small>` : ''}</td><td class="port-to"><b><a href="#airports/${other(f)}/${view}">${esc(city(other(f)))}</a></b> <span class="dim">${other(f)}</span></td><td class="port-number">${f.id && !f.airline ? `<a href="#operating-flights/${encodeURIComponent(f.id)}">${esc(f.number)}</a>` : esc(f.number)}</td><td class="port-who">${named(flown(f))}${also(f) ? ` <small>${ALSO}</small>` : ''}</td><td class="port-craft">${f.type ? `<a href="#manufacturers/${f.type}">${esc(craft(f))}</a>` : esc(craft(f))}</td>${gateCell(f, arriving)}<td>${state(f)}</td></tr>`;
    });
    return !all.length ? nothing : !list.length ? `<p class="empty"><b>No Flight Found</b>${at ? `Nothing uses Gate ${esc(at.toUpperCase())} in this time.` : 'Try a city, an airline, a flight number or a gate.'}</p>`
      : `<table class="port-board"><thead><tr>${Object.entries(columns).map(([key, [name]]) => `<th scope="col" aria-sort="${key === order.by ? (order.down ? 'descending' : 'ascending') : 'none'}"><button type="button" data-sort="${key}">${name}${icon('chevron-right')}</button></th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>${more(shown.length, list.length, 'Flights')}`;
  }
  const more = (n, all, what) => (all > n ? `<p class="list-more"><button type="button" class="button" data-more>Show More</button><span class="dim">${fmt.whole(n)} of ${fmt.whole(all)} ${what}</span></p>` : '');
  function airlines() {
    if (!here) return nothing; const list = [...here.airlines.values()].sort((p, q) => q.seats - p.seats), top = list[0].seats / here.seats;
    const share = (x) => x.seats / here.seats;
    return isPhone() ? `<ul class="near-phone port-shares">${list.map((x) => `<li class="${own(x)}">${tail(flown(x))}<div><b>${x.airline && !also(x) ? `<a href="#airlines/${x.airline}">${esc(who(x))}</a>` : esc(who(x))}</b><small>${also(x) ? `${ALSO}, ` : ''}${fmt.whole(x.flights)} Flights, ${fmt.count(x.places.size, 'Place', 'Places')}</small></div><div><b>${fmt.percent(share(x))}</b><small>Of Seats</small></div></li>`).join('')}</ul>`
      : `<table class="port-shares"><thead><tr><th scope="col">Airline</th><th scope="col" class="num">Places</th><th scope="col" class="num">Flights a Week</th><th scope="col" class="num">Seats a Week</th><th scope="col">Share of Seats Leaving</th></tr></thead><tbody>${list.map((x) => `<tr class="${own(x)}"><td><b>${x.airline && !also(x) ? `<a href="#airlines/${x.airline}">${named(flown(x))}</a>` : named(flown(x))}</b> <span class="dim">${esc(flown(x).iata)}${also(x)}</span></td><td class="num">${fmt.whole(x.places.size)}</td><td class="num">${fmt.whole(x.flights)}</td><td class="num">${fmt.whole(x.seats)}</td><td><span class="port-share"><i style="--v:${share(x) / top}"></i><b>${share(x) * 100 < 1 ? 'Under 1%' : fmt.percent(share(x))}</b></span></td></tr>`).join('')}</tbody></table>`;
  }
  const draws = { departures: board, arrivals: board, airlines }, heads = { departures: ['Flights', `What just left, and the next ${page.board.after} hours, in local time.`], arrivals: ['Flights', `What just landed, and the next ${page.board.after} hours, in local time.`], airlines: ['Airlines', 'Most seats leaving first.'] };
  let done = () => {}; const parts = { overview: () => { done = overviewPart(box, ctx, a, here, yours); }, gates: () => gatesPart(box, ctx, a, gate, station), timetable: () => timetablePart(box, ctx, a, { here, others, today, say: { city, who, flown, craft, own, also, clock, fits, nothing } }), places: () => placesPart(box, ctx, a, here), costs: () => costsPart(box, ctx, a), buildings: () => buildingsPart(box, ctx, a) };
    box.innerHTML = `${view in heads ? `<header class="card-head port-tools"><div><h2>${heads[view][0]}</h2><p>${heads[view][1]}</p></div>${view in WAYS && here ? `${segment('way', WAYS, view, 'Which flights')}<div class="picker search">${icon('search')}<input type="search" id="flight-find" autocomplete="off" spellcheck="false" placeholder="${isPhone() ? 'Find a Flight or Gate' : 'City, Airline, Flight or Gate 8'}" aria-label="Find a flight by its city, airline, number or gate"></div>` : ''}</header>` : ''}<div data-body></div>`;
  const draw = () => { $('[data-body]').innerHTML = draws[view](); }, tick = () => { $('[data-time]').textContent = fmt.time(ctx.now(), a.zone); $('[data-day]').textContent = `${fmt.day(ctx.now(), a.zone)}, ${utc}`; }, tabs = $('.port-tabs'), now = tabs.querySelector('[aria-current]'); tabs.scrollLeft = now.offsetLeft - (tabs.clientWidth - now.offsetWidth) / 2;
  $('#flight-find')?.addEventListener('input', (e) => { find = e.target.value; most = page.boardRows; draw(); });
  box.addEventListener('click', (e) => { const way = e.target.closest('[data-way]')?.dataset.way; if (way && way !== view) location.hash = `#airports/${a.iata}/${way}`; const by = e.target.closest('[data-sort]')?.dataset.sort; if (by) { order = { by, down: order.by === by && !order.down }; most = page.boardRows; draw(); $(`[data-sort="${by}"]`).focus(); } if (e.target.closest('[data-more]')) { most += page.boardRows; draw(); } });
  if (parts[view]) parts[view](); else { ctx.relayout = draw; draw(); } tick();
  const timers = [setInterval(tick, world.settings.ui.clockRefreshMs), ...(draws[view] === board ? [setInterval(draw, page.refreshMs)] : [])]; return () => { timers.forEach(clearInterval); done(); };
}
