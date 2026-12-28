// Every country and territory in the game, and a page for each: its people, its airports, the airlines based there and where they fly. #countries/FJ opens one, and its states and cities have pages of their own.
import { backTo, esc, icon, pill, placeName, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { createLiveMap } from '../livemap.js';
import { airportOf } from '../../sim/demand.js';
import { airlinesIn, fleetOf, networkOf } from '../../sim/airlines.js';
import { busyness } from '../../sim/boards.js';
import { showCities, showCity, showRegion, showRegions } from './country-places.js';
import { cityOf, regionsIn } from '../../sim/places.js';
import { openRoutes } from '../../sim/open-routes.js';
import { localAt } from '../../sim/clock.js';

export const styles = ['airports.tokens', 'airports', 'countries'];
export const needs = ['airport-pages', 'countries', 'cities', 'country-pages'];

const add = (list, value) => list.reduce((n, x) => n + value(x), 0), plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
let sort = { by: 'flights', down: true };

export function show(root, ctx, code, part, id) {
  const { world, save, fmt, home } = ctx, today = localAt(ctx.now(), home.zone).day, busy = busyness(world, save, today);
  const lands = world.countries.countries.map((c) => {
    const airports = world.airports.filter((a) => a.country === c.code), there = airports.map((a) => busy.get(a.iata)).filter(Boolean);
    return { ...c, name: world.region.countries[c.code], airports, flown: there.length, flights: add(there, (x) => x.flights), based: airlinesIn(world).filter((x) => airportOf(world, x.home).country === c.code) };
  });
  const land = lands.find((c) => c.code === code), none = '<span class="dim">-</span>', income = (c) => (c.incomeUsd ? `US$${fmt.whole(c.incomeUsd)}` : none);
  if (land && part === 'city' && cityOf(world, id)?.country === land.code) return showCity(root, ctx, land, cityOf(world, id), busy);
  const region = part === 'region' ? regionsIn(world, land?.code).find((r) => r.code === id) : null; if (land && region) return showRegion(root, ctx, land, region, busy);
  if (land && part === 'cities') return showCities(root, ctx, land, landTop(ctx, land, { busy, income }, 'cities')); if (land && part === 'regions') return showRegions(root, ctx, land, busy, landTop(ctx, land, { busy, income }, 'regions'));
  return land ? showOne(root, ctx, land, { busy, today, lands, none, income }) : showAll(root, ctx, lands, none, income);
}

function showAll(root, { fmt, home, isPhone, ...ctx }, lands, none, income) {
  const columns = [['name', 'Country'], ['capital', 'Capital'], ['people', 'People', true], ['incomeUsd', 'Income a Person', true], ['flown', 'Airports in Use', true], ['flights', 'Flights a Week', true]], words = ['name', 'capital']; let find = '';
  root.innerHTML = `<div class="page">${pageHead('Countries', `${fmt.whole(lands.length)} countries and territories. Income is what the country earns in a year, shared between everyone who lives there.`)}
    <section class="card"><header class="card-head port-tools"><div class="picker search">${icon('search')}<input type="search" id="land-find" autocomplete="off" spellcheck="false" placeholder="Country or Capital" aria-label="Find a country"></div>
      <span class="choose port-sort"><select id="land-sort" aria-label="Order">${columns.map(([key, name]) => `<option value="${key}" ${key === sort.by ? 'selected' : ''}>${name}</option>`).join('')}</select>${icon('chevron-right')}</span></header><div data-list></div></section></div>`;
  const $ = (s) => root.querySelector(s);
  function draw() {
    const way = sort.down ? -1 : 1, list = lands.filter((c) => plain(`${c.name} ${c.capital} ${c.code}`).includes(plain(find.trim()))).sort((p, q) => (words.includes(sort.by) ? p[sort.by].localeCompare(q[sort.by]) : (p[sort.by] ?? -1) - (q[sort.by] ?? -1)) * way || p.name.localeCompare(q.name));
    const link = (c) => `<a class="row-button" href="#countries/${c.code}">${esc(c.name)}</a>`, whole = (n) => (n ? fmt.whole(n) : none);
    $('[data-list]').innerHTML = !list.length ? '<p class="empty"><b>No Country Found</b>Try a country or its capital.</p>' : isPhone()
      ? `<ul class="near-phone">${list.map((c) => `<li><span class="chip">${c.code}</span><div>${link(c)}<small>${esc(c.capital)}</small></div><div><b>${whole(c.flights)}</b><small>${c.flights ? 'Flights a Week' : 'No Flights'}</small></div></li>`).join('')}</ul>`
      : `<table class="ports"><thead><tr>${columns.map(([key, name, num]) => `<th scope="col" class="${num ? 'num' : ''}" aria-sort="${key === sort.by ? (sort.down ? 'descending' : 'ascending') : 'none'}"><button type="button" data-sort="${key}">${name}${icon('chevron-right')}</button></th>`).join('')}</tr></thead><tbody>${list.map((c) => `<tr><td><span class="chip">${c.code}</span>${link(c)}${c.code === home.country ? pill('Home') : ''}</td><td>${esc(c.capital)}</td><td class="num">${fmt.whole(c.people)}</td><td class="num">${income(c)}</td><td class="num">${whole(c.flown)}</td><td class="num">${whole(c.flights)}</td></tr>`).join('')}</tbody></table>`;
  }
  const pick = (by) => { sort = { by, down: sort.by === by ? !sort.down : !words.includes(by) }; draw(); };
  $('#land-find').addEventListener('input', (e) => { find = e.target.value; draw(); });
  $('#land-sort').onchange = (e) => { sort = { by: null }; pick(e.target.value); };
  $('[data-list]').addEventListener('click', (e) => { const by = e.target.closest('[data-sort]')?.dataset.sort; if (by) { pick(by); $(`[data-sort="${by}"]`).focus(); } });
  ctx.relayout = draw; draw();
}

// The top of a country's page, the same on each of its three parts.
function landTop({ world, fmt, fig, home }, land, { busy, income }, open) {
  const overseas = add(land.airports, (a) => add([...busy.get(a.iata)?.places ?? []], ([to, n]) => (airportOf(world, to).country === land.code ? 0 : n))), fact = (name, value, note = '') => `<div><dt>${name}</dt><dd>${value}</dd>${note ? `<p>${note}</p>` : ''}</div>`;
  return `<section class="card port-top"><header>${backTo('#countries', 'Countries')}<div><p class="port-code">${fig(land.code)}</p><div><h1>${esc(land.name)}</h1><p>Capital: ${esc(land.capital)}</p></div></div>${home.country === land.code ? `<div class="port-now">${pill('Home')}</div>` : ''}</header>
      <dl class="port-facts">${fact('People', fmt.whole(land.people), `In ${land.peopleYear}`)}${fact('Income a Person', income(land), land.incomeUsd ? `In ${land.incomeYear}` : 'Not Published')}${fact('Airports in Use', fmt.whole(land.flown), land.flown < land.airports.length ? `${fmt.whole(land.airports.length)} in All` : '')}${fact('Flights a Week', land.flights ? fmt.whole(land.flights) : 'None', !land.flights ? '' : overseas ? `Leaving, ${fmt.whole(overseas)} to Other Countries` : 'Leaving, None to Other Countries')}</dl>
    <nav class="port-tabs" aria-label="${esc(land.name)}">${[['', 'Overview'], ['regions', 'States &amp; Regions'], ['cities', 'Cities']].map(([key, name]) => `<a href="#countries/${land.code}${key && `/${key}`}" ${key === open ? 'aria-current="page"' : ''}>${name}</a>`).join('')}</nav></section>`;
}

function showOne(root, ctx, land, { busy, today, lands, none, income }) {
  const { world, save, fmt, fig, home } = ctx, page = world.airportPages, own = home.country === land.code; let most = page.placesShown;
  const airports = land.airports.map((a) => ({ a, b: busy.get(a.iata) })).sort((p, q) => (q.b?.flights ?? 0) - (p.b?.flights ?? 0) || placeName(p.a).localeCompare(placeName(q.a)));
  const abroad = new Map(); for (const { b } of airports) for (const [to, n] of b?.places ?? []) { const c = airportOf(world, to).country; abroad.set(c, (abroad.get(c) ?? 0) + n); }
  const partners = [...abroad].filter(([c]) => c !== land.code).sort((p, q) => q[1] - p[1]), top = partners[0]?.[1];
  const airlines = land.based.map((x) => { const net = networkOf(world, save, x.id, today); return { x, routes: net.length, flights: 2 * add(net, (r) => r.flights), craft: add(fleetOf(world, save, x.id, today), (f) => f.aircraft) }; }).sort((p, q) => q.flights - p.flights);
  if (own) airlines.unshift({ x: save.airline, own, routes: openRoutes(save).length, flights: add(save.timetables, (t) => add(t.legs, (l) => l.days.length)), craft: save.fleet.length });
  root.innerHTML = `<div class="page">${landTop(ctx, land, { busy, income }, '')}
    <div class="pair"><section class="card"><header class="card-head"><h2>Airports</h2></header><div data-airports></div></section><section class="card port-map"><header class="card-head"><h2>Map</h2></header><div class="live-map"></div></section></div>
    <div class="pair"><section class="card"><header class="card-head"><h2>Airlines Based Here</h2></header>${airlines.length ? `<ul class="near-phone port-based">${airlines.map(({ x, routes, flights, craft, own: mine }) => `<li class="${mine ? 'is-own' : ''}"><div><b>${named(x)}</b><small>${fmt.count(craft, 'Aircraft', 'Aircraft')}, ${fmt.count(routes, 'Route', 'Routes')}</small></div><div><b>${fmt.whole(flights)}</b><small>Flights a Week, Both Ways</small></div></li>`).join('')}</ul>` : '<p class="empty"><b>No Airline Is Based Here</b>The ones that fly here come from other countries.</p>'}</section>
    <section class="card"><header class="card-head"><h2>Flights to Other Countries</h2></header>${partners.length ? `<ul class="port-partners">${partners.slice(0, page.placesShown).map(([c, n]) => `<li><a href="#countries/${c}">${esc(lands.find((l) => l.code === c).name)}</a><span class="port-share"><i style="--v:${n / top}"></i></span><b>${fmt.whole(n)}</b></li>`).join('')}</ul>` : '<p class="empty"><b>No Flights to Other Countries</b>Every flight here stays in the country.</p>'}</section></div></div>`;
  const $ = (s) => root.querySelector(s), map = createLiveMap($('.live-map'), { ...world, settings: { ...world.settings, liveMap: { ...world.settings.liveMap, ...page.map } } });
  function draw() {
    $('[data-airports]').innerHTML = `<ul class="near-phone">${airports.slice(0, most).map(({ a, b }) => `<li><span class="chip">${a.iata}</span><div><a class="row-button" href="#airports/${a.iata}">${esc(placeName(a))}</a><small>${b ? `${fmt.count(b.places.size, 'Place', 'Places')}, ${fmt.count(b.airlines.size, 'Airline', 'Airlines')}` : 'No Flights'}</small></div><div><b>${b ? fmt.whole(b.flights) : none}</b><small>${b ? 'Flights a Week' : ''}</small></div></li>`).join('')}</ul>${airports.length > most ? `<p class="list-more"><button type="button" class="button" data-more>Show More</button><span class="dim">${fmt.whole(most)} of ${fmt.whole(airports.length)}</span></p>` : ''}`;
  }
  $('[data-airports]').addEventListener('click', (e) => { if (e.target.closest('[data-more]')) { most += page.rows; draw(); } });
  draw(); map.draw({ places: airports.slice(0, page.mapPlaces).map(({ a }) => a), routes: [], flying: [], label: `Map of the busiest airports in ${land.name}` });
  return () => map.destroy();
}
