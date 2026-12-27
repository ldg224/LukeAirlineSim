// The airlines that run themselves after The Great Reset. A small Used Market stands in for the real one (living-market.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { openShop } from './living-market.js';
openShop();
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { airlinesAt, airlinesIn, airlinesOn, fleetOf, flightsOn, networkOf, weekOf } from '../sim/airlines.js';
import { DAY, WEEK } from '../sim/clock.js';
import { airportOf, routeId } from '../sim/demand.js';
import { advance, marketAt } from '../sim/live.js';
import { airlinesNow, isLiving, planesOf } from '../sim/living.js';
import { kindOf, reaches, routeCalled } from '../sim/living-costs.js';
import { aboutAirline, mayFly, routeOfTrip, tripHours } from '../sim/living-skies.js';
import { movesOn, planesAt, tableOf, timesAt } from '../sim/living-views.js';
import { pack, unpack } from '../app/pack.js';

const START = Date.UTC(2027, 0, 4), after = { ...world, living: { ...world.living, on: true } }, sent = (x) => JSON.parse(JSON.stringify(x));
const begin = (w) => bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, START, w), w), on = (weeks) => START + weeks * WEEK.length * DAY;
// Nine weeks of the new world, with the player only watching. Every test looks at the same ones.
const first = begin(after), later = advance(first, on(9), after), ids = airlinesNow(after, later), { living } = later;

test('one setting decides the world a new airline starts in, and an airline stays in the world it started in', () => {
  const now = begin(world); assert.ok(!isLiving(now)); assert.ok(isLiving(first)); assert.ok(isUsableSave(first, first.version, world)); assert.ok(isUsableSave(sent(later), later.version, world));
  assert.ok(!isLiving(bringForward(now, after))); assert.ok(isLiving(bringForward(first, world)));
});
test('before the reset every airline is flying, and on its first day only those near the player are there, with money and nothing else', () => {
  assert.deepEqual(airlinesNow(world, begin(world)), airlinesIn(world).map((x) => x.id)); const there = Object.values(first.living.airlines), near = airlinesIn(world).filter((x) => !world.demand.overseas.asia.includes(x.nations[0]));
  assert.deepEqual(airlinesNow(after, first), near.map((x) => x.id)); assert.ok(there.every((x) => x.cash === world.economy.startingCash && !x.planes.length && !Object.keys(x.routes).length));
});
test('the world is the same whether the game was open or closed, and saved and opened again on the way', () => {
  let open = sent(first); for (let day = 1; day <= 3 * WEEK.length; day += 1) { const before = sent(open.living), next = advance(open, START + day * DAY + 1000, after); assert.deepEqual(sent(open.living), before, 'what was there before is never changed'); open = day % 4 ? next : bringForward(unpack(pack(next, 1)), after); }
  assert.deepEqual(sent(open.living), sent(advance(first, START + 3 * WEEK.length * DAY + 1000, after).living));
});
test('another airline has another world', () => { const other = bringForward({ ...foundAirline({ name: 'Other Air', iata: 'O7', icao: 'OTH', home: 'MEL', colour: '#07402f' }, START, after) }, after); assert.notDeepEqual(sent(advance(other, on(2), after).living.airlines), sent(advance(first, on(2), after).living.airlines)); });

test('every airline flies only what the player could: in reach, where it may, and no longer than a day', () => {
  let flying = 0;
  for (const id of ids) for (const plane of planesOf(after, later, id)) {
    const kind = kindOf(world, plane), me = aboutAirline(world, id), trips = plane.trips.map((t) => ({ ...t, r: routeOfTrip(world, plane, t) })), hours = trips.reduce((sum, t) => sum + t.perDay * tripHours(world, kind, t.r), 0); if (!trips.length) continue; flying += 1;
    for (const { r } of trips) { assert.ok(reaches(world, kind, r), `${plane.type} reaches ${r.id}`); assert.ok(mayFly(world, me, r), `${id} may fly ${r.id}`); }
    assert.ok(hours <= world.living.day.hours[kind.body] || (trips.length === 1 && trips[0].perDay === 1 && hours <= world.living.day.longestHours), `${plane.registration} is busy for ${hours} hours`);
  }
  assert.ok(flying > 100);
});
test('what a route says, what an airline says and what its aircraft do all agree', () => {
  const day = living.day, week = weekOf(after, later, day); let flights = 0;
  for (const [id, list] of week.routes) {
    assert.deepEqual(airlinesOn(after, later, id, day), list); const all = flightsOn(after, later, id, day), numbers = all.map((f) => f.number); assert.equal(new Set(numbers).size, numbers.length, id);
    for (const x of list) { assert.equal(all.filter((f) => f.airline === x.airline).length * WEEK.length, 2 * x.flights, `${x.airline} on ${id}`); assert.ok(x.passengers <= x.flights * x.seats); assert.ok(networkOf(after, later, x.airline, day).includes(x)); flights += x.flights; }
  }
  for (const id of ids) { assert.equal(fleetOf(after, later, id, day).reduce((sum, x) => sum + x.aircraft, 0), planesOf(after, later, id).length); assert.deepEqual(Object.keys(living.airlines[id].routes).sort(), networkOf(after, later, id, day).map((x) => x.route).sort()); }
  assert.ok(flights > 1000); assert.ok(airlinesAt(after, later, 'SYD', day).length > 3);
});
test('no aircraft is in two places at once, and every turn at an airport is one landing and one leaving', () => {
  const day = living.day; for (const { arrives, leaves } of timesAt(after, later, 'SYD', day)) { assert.ok(arrives || leaves); if (arrives && leaves) assert.ok(leaves.at > arrives.at); }
  for (const id of ids) for (const x of planesAt(after, later, id, later.advancedTo)) { if (x.flight) assert.ok(x.flight.leavesAt <= later.advancedTo && x.flight.landsAt > later.advancedTo); if (x.next && x.flight) assert.equal(x.next.from, x.flight.to); }
});
test('the player finds the others there as they are, and only the people who are back', () => {
  const id = [...weekOf(after, later, living.day).routes].sort((a, b) => b[1].length - a[1].length)[0][0], [from, to] = id.split('-'), then = marketAt(world, begin(world), from, to, later.advancedTo, living.day), now = marketAt(after, later, from, to, later.advancedTo, living.day), r = routeCalled(world, id);
  assert.ok(now.peopleAWeek < then.peopleAWeek); assert.ok(now.peopleAWeek > 0); assert.ok(now.rivalFlightsAWeek > 0); assert.equal(now.fare(airportOf(world, from), START), then.fare(airportOf(world, from), START)); assert.equal(routeId(from, to), r.id);
});
test('Monday brings a table of everyone, and every move has its reason', () => {
  const table = tableOf(after, later); assert.equal(table.length, ids.length + 1); assert.deepEqual(table.map((x) => x.place), table.map((_, i) => i + 1)); assert.ok(table.some((x) => x.airline === 'you')); assert.ok(table.some((x) => x.was && x.was !== x.place));
  for (const m of living.moves) if (!['aircraft', 'started'].includes(m.kind)) assert.ok(m.because.id && m.route, m.kind); assert.deepEqual(movesOn(after, later), []);
});
test('the airlines are saved in far fewer letters, and come back the same', () => { assert.deepEqual(unpack(pack(later, 1)).living, sent(living)); assert.ok(pack({ living }, 1).length < JSON.stringify({ living }).length * 0.6); });
