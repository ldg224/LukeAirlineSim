// The player's own trips with changes in Flight Search are the ones the game sells, at the price it sells them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { fillWeek } from '../sim/timetable.js';
import { advance, bookedBy, marketOf, planFor, startWeek, tripsWith } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { DAY, localAt } from '../sim/clock.js';
import { fareInTrip } from '../sim/connections.js';
import { tripsFor } from '../sim/trips.js';

const start = Date.parse('2026-12-07T00:00:00Z'), now = start + 20 * DAY, routes = [['MEL', 'HBA'], ['MEL', 'ADL'], ['ADL', 'PER']];
let save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, start, { economy: { ...world.economy, startingCash: 1e9 }, version: 1 }), world);
save = leaseAircraft(save, world.leases.offers.find((o) => o.id === 'a220-asp'), 'VH-TSA', start, world.leases); save.fleet = routes.map(([from], i) => ({ ...structuredClone(save.fleet[0]), id: i + 1, registration: `VH-TS${'ABC'[i]}`, at: from })); save.nextAircraftId = routes.length + 1;
routes.forEach(([from, to], i) => {
  const used = new Set(save.timetables.flatMap((t) => t.legs.map((x) => x.n))), legs = fillWeek(planFor(world, save.fleet[i], save), from, to, used, start), id = routeId(from, to), market = marketOf(world, from, to);
  const next = startWeek(save, { aircraft: i + 1, legs, fares: { [id]: { ends: [from, to], fares: [from, to].map((c) => Math.round(market.fare(airportOf(world, c), start))) } } }, start, world); assert.equal(next.problem, undefined); save = next.save;
});
save = advance(save, now, world);
const dayIn = (iata, more) => localAt(now, airportOf(world, iata).zone).day + more, find = (from, to, more) => tripsFor(world, save, { from, to, day: dayIn(from, more), cabin: 'any', people: 1, sort: 'best', full: true }, now).list.filter((x) => !x.airline && x.legs.length > 1);

test('the player’s trips are the ones people really take, with the same flights and more than one change', () => {
  const seen = new Set(), sold = new Set(); let two = 0;
  for (const [from, to] of [['HBA', 'ADL'], ['HBA', 'PER'], ['MEL', 'PER']]) for (let d = 1; d < 5; d++) {
    for (const x of find(from, to, d)) { seen.add(x.legs.map((l) => l.id).join()); if (x.legs.length > 2) two++; assert.equal(x.waits.length, x.legs.length - 1); assert.ok(x.waits.every((w) => w >= world.connections.leastMinutes.inside * 60 * 1000)); }
    for (const f of save.flights.filter((y) => y.from === from && y.seats && !y.left && localAt(y.plannedLeavesAt, airportOf(world, from).zone).day === dayIn(from, d))) for (const { way } of tripsWith(world, save, f)) if (way[0].id === f.id && way.at(-1).to === to) sold.add(way.map((y) => y.id).join());
  }
  assert.ok(sold.size && two); for (const x of sold) assert.ok(seen.has(x), x);
});
test('a trip costs what the game is paid for it, and has the seats of its fullest flight', () => {
  const [x] = find('HBA', 'ADL', 2), flights = x.legs.map((l) => save.flights.find((f) => f.id === l.id)), last = (f) => f.cabins?.at(-1) ?? { fare: f.each, seats: f.seats };
  assert.equal(x.fare, Math.round(flights.reduce((n, f) => n + fareInTrip(world, { ...f, leavesAt: f.plannedLeavesAt }, last(f).fare), 0))); assert.ok(x.fare < flights.reduce((n, f) => n + last(f).fare, 0));
  assert.equal(x.left, Math.min(...flights.map((f) => { const b = bookedBy(world, f, now); return last(f).seats - (f.cabins ? b.by[last(f).id] : b.sold); }))); assert.equal(Object.keys(x.fares).length, 1);
});
