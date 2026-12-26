// Every alliance in the region, and a page for each: who is in it and where they fly between them. #alliances/<id> opens one.
import { esc, icon, placeName, pageHead } from '../dom.js';
import { named, tail } from '../tail.js';
import { createLiveMap } from '../livemap.js';
import { airlineOf } from '../../sim/airlines.js';
import { allianceWeek } from '../../sim/alliances.js';
import { airportOf } from '../../sim/demand.js';
import { localAt } from '../../sim/clock.js';

export const styles = ['airports.tokens', 'airports', 'airlines.tokens', 'airlines'];
export const needs = ['airport-pages', 'airline-pages', 'alliances'];

export function show(root, ctx, id) {
  const { world, save, fmt, home } = ctx, day = localAt(ctx.now(), home.zone).day, one = world.alliances.alliances.find((x) => x.id === id), facts = (list) => `<dl class="port-facts">${list.map(([name, value, note]) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`).join('')}</dl>`;
  const sums = (x) => [['Members', fmt.whole(x.members.length), `${fmt.whole(x.aircraft)} aircraft`], ['Routes', fmt.whole(x.routes.size), 'Between them'], ['Airports', fmt.whole(x.airports.length), `In ${fmt.count(x.lands, 'country', 'countries')}`], ['Passengers a Week', fmt.whole(x.passengers), `${fmt.whole(x.flights)} flights`]];
  if (!one) {
    const all = world.alliances.alliances.map((x) => allianceWeek(world, save, x, day)).sort((a, b) => b.passengers - a.passengers), alone = world.airlines.airlines.filter((x) => !world.alliances.alliances.some((a) => a.members.includes(x.id)));
    root.innerHTML = `<div class="page">${pageHead('Alliances', 'Airlines that sell each other\'s flights and look after each other\'s passengers.')}
      ${all.map((x) => `<section class="card port-top ally" style="--c:${esc(x.alliance.colour)}"><header><div><div><h2><a href="#alliances/${x.alliance.id}">${esc(x.alliance.name)}</a></h2><p>${esc(x.alliance.motto)}</p></div></div><div class="ally-tails">${x.members.map((m) => tail(m.airline)).join('')}</div></header>${facts(sums(x))}</section>`).join('')}
      <section class="card"><header class="card-head"><div><h2>In No Alliance</h2><p>${fmt.count(alone.length, 'airline flies', 'airlines fly')} on their own.</p></div></header><ul class="ally-alone">${alone.map((x) => `<li><a href="#airlines/${x.id}">${named(x)}</a></li>`).join('')}</ul></section></div>`;
    return undefined;
  }
  const x = allianceWeek(world, save, one, day), rules = world.airlinePages, mine = save.routes.filter((r) => x.routes.has(r.id)), busy = [...x.routes].sort((a, b) => b[1] - a[1]), city = (c) => esc(placeName(airportOf(world, c)));
  root.innerHTML = `<div class="page"><section class="card port-top ally" style="--c:${esc(one.colour)}"><header><div><div><p class="crumb"><a href="#alliances">${icon('arrow-left')}All Alliances</a></p><h1>${esc(one.name)}</h1><p>${esc(one.motto)}</p></div></div></header>${facts(sums(x))}</section>
    <div class="pair"><section class="card port-map"><header class="card-head"><h2>Where They Fly</h2></header><div class="live-map"></div></section>
      <section class="card"><header class="card-head"><h2>Members</h2></header><ul class="near-phone port-based">${x.members.map((m) => `<li><div><a class="row-button" href="#airlines/${m.airline.id}">${named(m.airline)}</a><small>From ${city(m.airline.home)}</small></div><div><b>${fmt.whole(m.passengers)}</b><small>Passengers a Week</small></div></li>`).join('')}</ul></section></div>
    <section class="card"><header class="card-head"><div><h2>Busiest Routes</h2><p>${mine.length ? `They fly ${fmt.count(mine.length, 'route', 'routes')} of yours.` : 'They fly none of your routes.'}</p></div></header><ul class="near-phone port-based">${busy.slice(0, rules.ranked).map(([route, n]) => { const [a, b] = route.split('-'); return `<li class="${mine.some((r) => r.id === route) ? 'is-own' : ''}"><div><a class="row-button" href="#market-overview/${a}-${b}">${city(a)} to ${city(b)}</a></div><div><b>${fmt.whole(n)}</b><small>Flights a Week</small></div></li>`; }).join('')}</ul></section></div>`;
  const map = createLiveMap(root.querySelector('.live-map'), { ...world, settings: { ...world.settings, liveMap: { ...world.settings.liveMap, ...rules.map } } }), homes = one.members.map((m) => airportOf(world, airlineOf(world, m).home)), drawn = busy.slice(0, rules.mapRoutes).map(([r]) => r.split('-').map((c) => airportOf(world, c)));
  map.draw({ places: [...new Set([...homes, ...drawn.flat()])], routes: drawn, flying: [], label: `Map of where ${one.name} flies` });
  return () => map.destroy();
}
