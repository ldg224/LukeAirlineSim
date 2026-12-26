// The whole region this week, in figures: how much is flying, where, with what, and whose passengers are happiest.
import { esc, placeName, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { fleetOf, networkOf, typeOf } from '../../sim/airlines.js';
import { busyness } from '../../sim/boards.js';
import { airportOf } from '../../sim/demand.js';
import { localAt } from '../../sim/clock.js';
import { everyAirline } from '../../sim/world.js';

export const styles = ['airports.tokens', 'airports', 'airlines.tokens', 'airlines'];
export const needs = ['airport-pages', 'airline-pages'];

export function show(root, ctx) {
  const { world, save, fmt, home } = ctx, { ranked } = world.airlinePages, day = localAt(ctx.now(), home.zone).day, all = everyAirline(world, save, ctx.now()), add = (list, value) => list.reduce((n, x) => n + value(x), 0), city = (c) => esc(placeName(airportOf(world, c)));
  const others = all.filter((x) => !x.own), seats = add(others, (x) => x.seats), people = add(others, (x) => x.passengers), ports = [...busyness(world, save, day)].filter(([, x]) => x.flights).sort((a, b) => b[1].flights - a[1].flights), routes = new Map(), types = new Map(), more = (map, key, n) => map.set(key, (map.get(key) ?? 0) + n);
  for (const { airline } of others) { for (const r of networkOf(world, save, airline.id, day)) more(routes, r.route, 2 * r.passengers); for (const f of fleetOf(world, save, airline.id, day)) more(types, f.type, f.aircraft); }
  for (const a of save.fleet) more(types, a.type, 1);
  const top = (map) => [...map].sort((a, b) => b[1] - a[1]).slice(0, ranked), card = (title, note, rows) => `<section class="card"><header class="card-head"><div><h2>${title}</h2><p>${note}</p></div></header><ol class="world-top">${rows.join('')}</ol></section>`, row = (place, name, value, own = false) => `<li class="${own ? 'is-own' : ''}"><span>${fmt.whole(place)}</span><div>${name}</div><b>${value}</b></li>`;
  // The best few, and the player's place under them when it is further down.
  const best = (key, show) => { const list = all.filter((x) => x[key] !== null).sort((a, b) => b[key] - a[key]), me = list.findIndex((x) => x.own), line = (x, i) => row(i + 1, x.own ? named(x.airline) : `<a href="#airlines/${x.airline.id}">${named(x.airline)}</a>`, show(x[key]), x.own); return [...list.slice(0, ranked).map(line), ...(me >= ranked ? [line(list[me], me)] : [])]; };
  const waiting = all[0].liked === null ? ' You join once your first passengers have flown.' : '';
  root.innerHTML = `<div class="page">${pageHead('World Overview', 'Everything flying in the region this week.')}
    <section class="card port-top"><dl class="port-facts world-facts">${[['Aircraft', fmt.whole(add(all, (x) => x.aircraft)), `With ${fmt.whole(all.length)} airlines`], ['Flights a Week', fmt.whole(add(all, (x) => x.flights)), `From ${fmt.whole(ports.length)} airports`], ['Passengers a Week', fmt.whole(people + (all[0].passengers ?? 0)), `On ${fmt.whole(new Set([...routes.keys(), ...save.routes.map((r) => r.id)]).size)} routes`], ['Seats Filled', fmt.percent(seats ? people / seats : 0), 'Across the other airlines']].map(([name, value, note]) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`).join('')}</dl></section>
    <div class="pair">${card('Best Liked', `Marks from passengers, out of 100.${waiting}`, best('liked', (v) => fmt.whole(v)))}${card('Most On Time', `Flights that landed on time.${all[0].onTime === null ? ' You join once your first flight has landed.' : ''}`, best('onTime', (v) => fmt.percent(v)))}</div>
    <div class="pair">${card('Busiest Airports', 'Flights leaving in a week.', ports.slice(0, ranked).map(([c, x], i) => row(i + 1, `<a href="#airports/${c}">${city(c)}</a>`, fmt.whole(x.flights), c === home.iata)))}${card('Busiest Routes', 'Passengers a week, both ways, on the other airlines.', top(routes).map(([r, n], i) => { const [a, b] = r.split('-'); return row(i + 1, `<a href="#market-overview/${r}">${city(a)} to ${city(b)}</a>`, fmt.whole(n), save.routes.some((x) => x.id === r)); }))}</div>
    ${card('Most Flown Aircraft', 'How many of each type fly here.', top(types).map(([t, n], i) => row(i + 1, `<a href="#manufacturers/${t}">${esc(typeOf(world, t)?.name ?? t)}</a>`, fmt.whole(n), save.fleet.some((a) => a.type === t))))}</div>`;
}
