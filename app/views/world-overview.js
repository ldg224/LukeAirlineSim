// The whole region this week, in figures: how much is flying, where, with what, and whose passengers are happiest.
import { withOthers } from '../sister-note.js';
import { esc, icon, placeName, pageHead } from '../dom.js';
import { named } from '../tail.js';
import { fleetOf, networkOf, typeOf } from '../../sim/airlines.js';
import { busyness } from '../../sim/boards.js';
import { airportOf } from '../../sim/demand.js';
import { localAt } from '../../sim/clock.js';
import { MEASURES, everyAirline, freightWanted, newRoutes, rankingOf } from '../../sim/world.js';

export const styles = ['airports.tokens', 'airports', 'airlines.tokens', 'airlines', 'world-overview.tokens', 'world-overview'];
export const needs = ['airport-pages', 'airline-pages', 'cargo'];

const measures = { liked: ['Best Liked', 'Marks from passengers, out of 100.'], aircraft: ['Aircraft', 'How many aircraft each airline flies.'], passengers: ['Passengers', 'People carried in a week.'], flights: ['Flights', 'Flights in a week, both ways.'], filled: ['Seats Filled', 'The share of seats with somebody in them.'], onTime: ['On Time', 'Flights that landed on time.'] };
let by = MEASURES[0].id;

// The player's other airlines are counted as soon as they have been flown up to now.
export function show(root, ctx) { page(root, ctx, []); return withOthers(ctx, (mine) => page(root, ctx, mine)); }
function page(root, ctx, sisters) {
  const { world, save, fmt, home } = ctx, { ranked } = world.airlinePages, day = localAt(ctx.now(), home.zone).day, all = everyAirline(world, save, ctx.now(), sisters), add = (list, value) => list.reduce((n, x) => n + value(x), 0), city = (c) => esc(placeName(airportOf(world, c)));
  const others = all.filter((x) => !x.yours), seats = add(others, (x) => x.seats), people = add(others, (x) => x.passengers), ports = [...busyness(world, save, day)].filter(([, x]) => x.flights).sort((a, b) => b[1].flights - a[1].flights), routes = new Map(), types = new Map(), more = (map, key, n) => map.set(key, (map.get(key) ?? 0) + n);
  for (const { airline } of others) { for (const r of networkOf(world, save, airline.id, day)) more(routes, r.route, 2 * r.passengers); for (const f of fleetOf(world, save, airline.id, day)) more(types, f.type, f.aircraft); }
  for (const a of [save, ...sisters].flatMap((x) => x.fleet)) more(types, a.type, 1);
  const top = (map) => [...map].sort((a, b) => b[1] - a[1]).slice(0, ranked), card = (title, note, rows) => `<section class="card"><header class="card-head"><div><h2>${title}</h2><p>${note}</p></div></header><ol class="world-top">${rows.join('')}</ol></section>`, row = (place, name, value, own = false) => `<li class="${own ? 'is-own' : ''}"><span>${fmt.whole(place)}</span><div>${name}</div><b>${value}</b></li>`;
  const waiting = { liked: 'You join once your first passengers have flown.', passengers: 'You join once your first flight has landed.', filled: 'You join once your first flight has landed.', onTime: 'You join once your first flight has landed.' };
  const flown = new Set([...routes.keys(), ...[save, ...sisters].flatMap((x) => x.routes).map((r) => r.id)]), fresh = newRoutes(world, save, ctx.now()); let most = world.airlinePages.rows;
  root.innerHTML = `<div class="page">${pageHead('World Overview', 'Everything flying in the region this week.')}
    <section class="card port-top"><dl class="port-facts world-facts wo-facts">${[['Airlines', fmt.whole(all.length), 'Yours included'], ['Aircraft', fmt.whole(add(all, (x) => x.aircraft)), `About ${fmt.whole(add(all, (x) => x.aircraft) / all.length)} for each airline`], ['Flights a Week', fmt.whole(add(all, (x) => x.flights)), `From ${fmt.whole(ports.length)} airports`], ['Passengers a Week', fmt.whole(people + add(all.filter((x) => x.yours), (x) => x.passengers ?? 0)), `On ${fmt.whole(flown.size)} routes${fresh ? `, ${fmt.whole(fresh)} new this week` : ''}`], ['Seats Filled', fmt.percent(seats ? people / seats : 0), 'Across the other airlines'], ['Freight to Carry', `${fmt.whole(freightWanted(world, flown) / 1000)} t`, 'Wanted each week on those routes, an estimate']].map(([name, value, note]) => `<div><dt>${name}</dt><dd>${value}</dd><p>${note}</p></div>`).join('')}</dl></section>
    <section class="card" data-ranking></section>
    <div class="pair">${card('Busiest Airports', 'Flights leaving in a week.', ports.slice(0, ranked).map(([c, x], i) => row(i + 1, `<a href="#airports/${c}">${city(c)}</a>`, fmt.whole(x.flights), c === home.iata)))}${card('Busiest Routes', 'Passengers a week, both ways, on the other airlines.', top(routes).map(([r, n], i) => { const [a, b] = r.split('-'); return row(i + 1, `<a href="#market-overview/${r}">${city(a)} to ${city(b)}</a>`, fmt.whole(n), save.routes.some((x) => x.id === r)); }))}</div>
    ${card('Most Flown Aircraft', 'How many of each type fly here.', top(types).map(([t, n], i) => row(i + 1, `<a href="#manufacturers/${t}">${esc(typeOf(world, t)?.name ?? t)}</a>`, fmt.whole(n), save.fleet.some((a) => a.type === t))))}</div>`;

  // One ranking, by whichever measure is chosen. The player's own line stays in sight when it is further down.
  const share = (v) => fmt.percent(v), shown = { filled: share, onTime: share }, moves = (m) => (m === null ? '' : m === 'new' ? 'New' : m ? `${icon('chevron-right')}${m > 0 ? 'Up' : 'Down'} ${fmt.whole(Math.abs(m))}` : 'Same');
  const box = root.querySelector('[data-ranking]');
  function draw() {
    const list = rankingOf(world, save, ctx.now(), by, sisters), me = list.find((x) => x.own), top = list[0]?.value || 1, value = shown[by] ?? ((v) => fmt.whole(v)), part = list.slice(0, most), [, note] = measures[by];
    const line = (x) => `<li class="${x.yours ? 'is-own' : ''}"><span class="wo-place">${fmt.whole(x.place)}</span><span class="wo-moved" data-way="${x.moved > 0 ? 'up' : x.moved < 0 ? 'down' : ''}">${moves(x.moved)}</span><div>${x.yours ? named(x.airline) : `<a class="row-button" href="#airlines/${x.airline.id}">${named(x.airline)}</a>`}</div><span class="port-share"><i style="--v:${x.value / top}"></i></span><b>${value(x.value)}</b></li>`;
    box.innerHTML = `<header class="card-head"><div><h2>Airline Rankings</h2><p>${note} Places moved are since last week.${me ? '' : ` ${waiting[by] ?? ''}`}</p></div></header><div class="segment wo-by" role="group" aria-label="Rank by">${MEASURES.map(({ id }) => `<button type="button" data-by="${id}" aria-pressed="${id === by}">${measures[id][0]}</button>`).join('')}</div>
      <ol class="wo-list">${part.map(line).join('')}${list.filter((x) => x.yours && x.place > most).map(line).join('')}</ol>${list.length > most ? `<p class="port-more"><button type="button" class="button" data-more>Show More</button><span class="dim">${fmt.whole(most)} of ${fmt.whole(list.length)}</span></p>` : ''}`;
  }
  box.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.by) by = b.dataset.by; else most += world.airlinePages.rows; draw(); (box.querySelector(b.dataset.by ? `[data-by="${by}"]` : '[data-more]') ?? box.querySelector('[aria-pressed="true"]')).focus({ preventScroll: true }); });
  draw();
}
