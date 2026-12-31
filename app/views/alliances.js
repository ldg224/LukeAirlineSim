// Every alliance in the world, and a page for each: who is in it and where they fly between them. #alliances/<id> opens one.
import { backTo, esc, nothingYet, placeName, pageHead } from '../dom.js';
import { named, tail } from '../tail.js';
import { allyLooks } from '../ally.js';
import { createLiveMap } from '../livemap.js';
import { allianceWeek, groupCalled, groupOf } from '../../sim/alliances.js';
import { airportOf } from '../../sim/demand.js';

export const styles = ['airports.tokens', 'airports', 'airlines.tokens', 'airlines', 'partners.tokens', 'ally'];
export const needs = ['airport-pages', 'airline-pages'];

export function show(root, ctx, id) {
  // Drawn again when something is heard from the other players.
  let leave = draw(root, ctx, id); ctx.heard = () => { leave?.(); leave = draw(root, ctx, id); }; ctx.alliances?.look().catch((error) => ctx.notice(error.message));
  return () => leave?.();
}
function draw(root, ctx, id) {
  const { world, save, fmt } = ctx, { cover, needWords } = allyLooks(ctx), book = save.alliance, one = id && groupCalled(book, id), pageOf = (x, text) => (x.id ? `<a ${text ? 'class="row-button" ' : ''}href="#airlines/${esc(x.id)}">${named(x)}</a>` : named(x)), facts = (list) => `<dl class="port-facts">${list.map(([name, value, note]) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`).join('')}</dl>`;
  const sums = (x) => [['Members', fmt.whole(x.members.length), `${fmt.whole(x.aircraft)} Aircraft`], ['Routes', fmt.whole(x.routes.size), 'Between Them'], ['Airports', fmt.whole(x.airports.length), `In ${fmt.count(x.lands, 'Country', 'Countries')}`], ['Passengers a Week', fmt.whole(x.passengers), `${fmt.whole(x.flights)} Flights`]];
  if (!one) {
    const all = book.groups.filter((g) => g.state === 'open').map((g) => allianceWeek(world, save, g, ctx.now())).filter((x) => x.members.length).sort((a, b) => b.passengers - a.passengers), alone = [...(groupOf(world, book, book.me) ? [] : [save.airline]), ...world.airlines.airlines.filter((x) => !groupOf(world, book, x.id))];
    root.innerHTML = `<div class="page">${pageHead('Alliances', 'Airlines that sell each other’s flights and share lounges.')}
      ${all.length ? '' : nothingYet('No Alliances Yet', 'Nobody has started one. You can be the first, in Alliance Overview.')}
      ${all.map((x) => cover(x.group, { text: esc(x.group.motto), name: `<a href="#alliances/${x.group.id}">${esc(x.group.name)}</a>`, tag: 'h2', side: `<div class="ally-tails">${x.members.map((m) => tail(m.airline)).join('')}</div>`, after: facts(sums(x)) })).join('')}
      ${alone.length ? `<section class="card"><header class="card-head"><div><h2>In No Alliance</h2><p>${fmt.count(alone.length, 'airline is', 'airlines are')} on ${alone.length === 1 ? 'its' : 'their'} own.</p></div></header><ul class="ally-alone">${alone.map((x) => `<li>${pageOf(x)}</li>`).join('')}</ul></section>` : ''}</div>`;
    return undefined;
  }
  const x = allianceWeek(world, save, one, ctx.now()), rules = world.airlinePages, mine = save.routes.filter((r) => x.routes.has(r.id)), busy = [...x.routes].sort((a, b) => b[1] - a[1]), city = (c) => esc(placeName(airportOf(world, c)));
  root.innerHTML = `<div class="page">${cover(one, { text: esc(one.motto), back: backTo('#alliances', 'Alliances'), after: facts(sums(x)) })}
    <div class="pair"><section class="card port-map"><header class="card-head"><h2>Where They Fly</h2></header><div class="live-map"></div></section>
      <section class="card"><header class="card-head"><h2>Members</h2></header><ul class="near-phone port-based">${x.members.map((m) => `<li><div>${pageOf(m.airline, true)}<small>From ${city(m.airline.home)}</small></div><div><b>${fmt.whole(m.passengers ?? 0)}</b><small>Passengers a Week</small></div></li>`).join('')}</ul></section></div>
    ${one.needs?.length ? `<section class="card"><header class="card-head"><div><h2>Requirements</h2><p>What its leader asks of members.</p></div></header><ul class="ally-asks is-card">${one.needs.map((x) => `<li><span>${needWords(x)}</span></li>`).join('')}</ul></section>` : ''}
    <section class="card"><header class="card-head"><div><h2>Busiest Routes</h2><p>${groupOf(world, book, book.me)?.id === one.id ? 'Routes you fly are marked.' : mine.length ? `They fly ${fmt.count(mine.length, 'route', 'routes')} of yours.` : 'They fly none of your routes.'}</p></div></header><ul class="near-phone port-based">${busy.slice(0, rules.ranked).map(([route, n]) => { const [a, b] = route.split('-'); return `<li class="${mine.some((r) => r.id === route) ? 'is-own' : ''}"><div><a class="row-button" href="#market-overview/${a}-${b}">${city(a)} to ${city(b)}</a></div><div><b>${fmt.whole(n)}</b><small>Flights a Week</small></div></li>`; }).join('')}</ul></section></div>`;
  const map = createLiveMap(root.querySelector('.live-map'), { ...world, settings: { ...world.settings, liveMap: { ...world.settings.liveMap, ...rules.map } } }), homes = x.members.map((m) => airportOf(world, m.airline.home)), drawn = busy.slice(0, rules.mapRoutes).map(([r]) => r.split('-').map((c) => airportOf(world, c)));
  map.draw({ places: [...new Set([...homes, ...drawn.flat()])], routes: drawn, flying: [], label: `Map of where ${one.name} flies` });
  return () => map.destroy();
}
