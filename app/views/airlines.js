// Every airline in the region, and a page for each: where it flies, with what, and how it compares. #airlines/<id> opens one.
import { esc, icon, pill, placeName, pageHead } from '../dom.js';
import { named, tail } from '../tail.js';
import { createLiveMap } from '../livemap.js';
import { airlineOf, airlinesIn, fleetOf, networkOf, saleOf, typeOf, weekNumber } from '../../sim/airlines.js';
import { airportOf, isAbroad } from '../../sim/demand.js';
import { localAt } from '../../sim/clock.js';
import { airlineWeek, everyAirline } from '../../sim/world.js';

export const styles = ['airports.tokens', 'airports', 'airlines.tokens', 'airlines'];
export const needs = ['airport-pages', 'airline-pages'];
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), none = '<span class="dim">-</span>';
let sort = { by: 'passengers', down: true }, land = '', find = '';

export function show(root, ctx, id) { return id && airlineOf(ctx.world, id) ? showOne(root, ctx, airlineOf(ctx.world, id)) : showAll(root, ctx); }

function showAll(root, ctx) {
  const { world, save, fmt, isPhone } = ctx, all = everyAirline(world, save, ctx.now()), kinds = world.airlines.kinds, base = (x) => airportOf(world, x.airline.home), whole = (n) => (n === null ? none : fmt.whole(n)), share = (n) => (n === null ? none : fmt.percent(n));
  const columns = [['name', 'Airline'], ['home', 'Home'], ['aircraft', 'Aircraft', whole], ['routes', 'Routes', whole], ['flights', 'Flights a Week', whole], ['passengers', 'Passengers a Week', whole], ['filled', 'Seats Filled', share]], words = { name: (x) => x.airline.name, home: (x) => placeName(base(x)) };
  const lands = [...new Set(airlinesIn(world).map((x) => airportOf(world, x.home).country))].sort((a, b) => world.region.countries[a].localeCompare(world.region.countries[b]));
  root.innerHTML = `<div class="page">${pageHead('Airlines', `${fmt.whole(all.length)} airlines fly in the region, yours included.`)}
    <section class="card"><header class="card-head port-tools"><div class="picker search">${icon('search')}<input type="search" id="line-find" autocomplete="off" spellcheck="false" placeholder="Name, Code or Home" aria-label="Find an airline" value="${esc(find)}"></div>
      <span class="choose"><select id="line-land" aria-label="Country"><option value="">Every Country</option>${lands.map((c) => `<option value="${c}" ${c === land ? 'selected' : ''}>${esc(world.region.countries[c])}</option>`).join('')}</select>${icon('chevron-right')}</span>
      <span class="choose port-sort"><select id="line-sort" aria-label="Order">${columns.map(([key, name]) => `<option value="${key}" ${key === sort.by ? 'selected' : ''}>${name}</option>`).join('')}</select>${icon('chevron-right')}</span></header><div data-list></div></section></div>`;
  const $ = (s) => root.querySelector(s);
  function draw() {
    const way = sort.down ? -1 : 1, list = all.filter((x) => (!land || base(x).country === land) && plain(`${x.airline.name} ${x.airline.iata} ${x.airline.icao} ${placeName(base(x))} ${base(x).iata}`).includes(plain(find.trim()))).sort((a, b) => (words[sort.by] ? words[sort.by](a).localeCompare(words[sort.by](b)) : (a[sort.by] ?? -1) - (b[sort.by] ?? -1)) * way || a.airline.name.localeCompare(b.airline.name));
    const link = (x) => (x.own ? `<b>${esc(x.airline.name)}</b>` : `<a class="row-button" href="#airlines/${x.airline.id}">${esc(x.airline.name)}</a>`), name = (x) => `<span class="airline-name">${tail(x.airline)}<span>${link(x)} <span class="dim">${esc(x.airline.iata)}</span></span></span>`, [, label, show] = columns.find(([key]) => key === (words[sort.by] ? 'passengers' : sort.by));
    $('[data-list]').innerHTML = !list.length ? '<p class="empty"><b>No Airline Found</b>Try a name, a code or a city.</p>' : isPhone()
      ? `<ul class="near-phone port-based">${list.map((x) => { const key = words[sort.by] ? 'passengers' : sort.by; return `<li class="${x.own ? 'is-own' : ''}"><div>${name(x)}<small>${x.own ? 'You' : kinds[x.airline.kind].name}, ${esc(placeName(base(x)))}</small></div><div><b>${show(x[key])}</b><small>${label}</small></div></li>`; }).join('')}</ul>`
      : `<table class="ports lines"><thead><tr>${columns.map(([key, title, num]) => `<th scope="col" class="${num ? 'num' : ''}" aria-sort="${key === sort.by ? (sort.down ? 'descending' : 'ascending') : 'none'}"><button type="button" data-sort="${key}">${title}${icon('chevron-right')}</button></th>`).join('')}</tr></thead><tbody>${list.map((x) => `<tr class="${x.own ? 'is-own' : ''}"><td>${name(x)}</td><td>${esc(placeName(base(x)))} <small>${esc(world.region.countries[base(x).country])}</small></td>${columns.filter(([, , f]) => f).map(([key, , f]) => `<td class="num">${f(x[key])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  const pick = (by) => { sort = { by, down: sort.by === by ? !sort.down : !words[by] }; draw(); };
  $('#line-find').addEventListener('input', (e) => { find = e.target.value; draw(); });
  $('#line-land').onchange = (e) => { land = e.target.value; draw(); };
  $('#line-sort').onchange = (e) => { sort = { by: null }; pick(e.target.value); };
  $('[data-list]').addEventListener('click', (e) => { const by = e.target.closest('[data-sort]')?.dataset.sort; if (by) { pick(by); $(`[data-sort="${by}"]`).focus(); } });
  ctx.relayout = draw; draw();
}

function showOne(root, ctx, x) {
  const { world, save, fmt, home } = ctx, rules = world.airlinePages, day = localAt(ctx.now(), home.zone).day, base = airportOf(world, x.home), week = airlineWeek(world, save, x.id, day), fleet = fleetOf(world, save, x.id, day), sale = saleOf(world, save, x.id, weekNumber(day)), city = (c) => esc(placeName(airportOf(world, c)));
  const mine = new Set(save.routes.map((r) => r.id)), net = [...networkOf(world, save, x.id, day)].sort((a, b) => mine.has(b.route) - mine.has(a.route) || b.flights - a.flights), shared = net.filter((r) => mine.has(r.route)).length, bases = new Map();
  for (const r of net) for (const c of r.route.split('-')) bases.set(c, (bases.get(c) ?? 0) + r.flights);
  const busy = [...bases].sort((a, b) => b[1] - a[1]), usual = Math.round(x.farePercent - 100), abroad = net.filter((r) => isAbroad(world, ...r.route.split('-').map((c) => airportOf(world, c)))).length; let most = rules.rows;
  const fact = (name, value, note = '') => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`, bar = (v) => `<span class="port-share"><i style="--v:${v}"></i></span>`, ordered = (r) => { const [a, b] = r.route.split('-'); return (bases.get(b) > bases.get(a) ? [b, a] : [a, b]); };
  root.innerHTML = `<div class="page"><section class="card port-top"><header><div><span class="line-tail">${tail(x)}</span><div><p class="crumb"><a href="#airlines">${icon('arrow-left')}All Airlines</a></p><h1>${esc(x.name)}</h1><p>${esc(x.iata)}, ${esc(x.icao)}. ${world.airlines.kinds[x.kind].name}, from <a href="#airports/${base.iata}">${esc(placeName(base))}</a>, ${esc(world.region.countries[base.country])}</p></div></div>${sale ? `<div class="port-now">${pill(`Sale, ${fmt.percent(sale / 100)} Off`, 'is-warn')}</div>` : ''}</header>
      <dl class="port-facts">${fact('Aircraft', fmt.whole(week.aircraft), fmt.count(fleet.length, 'type', 'types'))}${fact('Routes', fmt.whole(week.routes), abroad ? `${fmt.whole(abroad)} between countries` : 'All in one country')}${fact('Flights a Week', fmt.whole(week.flights), 'Both ways')}${fact('Passengers a Week', fmt.whole(week.passengers), 'Both ways')}</dl></section>
    <div class="pair"><section class="card port-map"><header class="card-head"><h2>Where It Flies</h2></header><div class="live-map"></div></section>
      <section class="card"><header class="card-head"><h2>How It Compares</h2></header><ul class="port-partners">${[['Liked by Passengers', x.quality / 100, `${fmt.whole(x.quality)} of 100`], ['On Time', x.onTimePercent / 100, fmt.percent(x.onTimePercent / 100)], ['Seats Filled', week.filled ?? 0, fmt.percent(week.filled ?? 0)]].map(([name, v, text]) => `<li><span>${name}</span>${bar(v)}<b>${text}</b></li>`).join('')}<li class="line-fare"><span>Fares</span><b>${usual ? `${fmt.percent(Math.abs(usual) / 100)} ${usual > 0 ? 'Above' : 'Below'} Usual` : 'The Usual Fare'}</b></li></ul>
      <header class="card-head"><h2>Busiest Airports</h2></header><ul class="port-partners">${busy.slice(0, rules.ranked / 2).map(([c, n]) => `<li><a href="#airports/${c}">${city(c)}</a>${bar(n / busy[0][1])}<b>${fmt.whole(n)}</b></li>`).join('')}</ul></section></div>
    <div class="pair"><section class="card"><header class="card-head"><div><h2>Routes</h2><p>${shared ? `You both fly ${fmt.count(shared, 'route', 'routes')}, shown first.` : 'You share no routes with it.'}</p></div></header><div data-routes></div></section>
      <section class="card"><header class="card-head"><h2>Fleet</h2></header><ul class="near-phone port-based">${fleet.map((f) => `<li><div><a class="row-button" href="#manufacturers/${f.type}">${esc(typeOf(world, f.type).name)}</a><small>${fmt.whole(net.find((r) => r.type === f.type).seats)} Seats</small></div><div><b>${fmt.whole(f.aircraft)}</b></div></li>`).join('')}</ul></section></div></div>`;
  const $ = (s) => root.querySelector(s), map = createLiveMap($('.live-map'), { ...world, settings: { ...world.settings, liveMap: { ...world.settings.liveMap, ...rules.map } } });
  function draw() {
    $('[data-routes]').innerHTML = `<ul class="near-phone port-based">${net.slice(0, most).map((r) => { const [a, b] = ordered(r); return `<li class="${mine.has(r.route) ? 'is-own' : ''}"><div><a class="row-button" href="#market-overview/${a}-${b}">${city(a)} to ${city(b)}</a><small>${esc(typeOf(world, r.type).name)}</small></div><div><b>${fmt.whole(2 * r.flights)}</b><small>Flights a Week</small></div></li>`; }).join('')}</ul>${net.length > most ? `<p class="port-more"><button type="button" class="button" data-more>Show More</button><span class="dim">${fmt.whole(most)} of ${fmt.whole(net.length)}</span></p>` : ''}`;
  }
  $('[data-routes]').addEventListener('click', (e) => { if (e.target.closest('[data-more]')) { most += rules.rows; draw(); } });
  const drawn = [...net].sort((a, b) => b.flights - a.flights).slice(0, rules.mapRoutes).map((r) => r.route.split('-').map((c) => airportOf(world, c))), places = [...new Set([base, ...drawn.flat()])];
  draw(); map.draw({ places, routes: drawn, flying: [], label: `Map of where ${x.name} flies` });
  return () => map.destroy();
}
