import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { WEEK } from '../sim/clock.js';
import { foundAirline, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { airportOf, routeId } from '../sim/demand.js';
import { marketOf, planFor, startWeek, setRouteFares } from '../sim/live.js';
import { flightsBetween, refMonday, settle } from '../sim/timetable.js';
import { isOpen, openRoute, planesFor, flightsOnRoute, faresFor } from '../sim/new-flight.js';
import { tripAt } from '../sim/placing.js';
import { weekProblems } from '../sim/routes.js';

const now = Date.UTC(2026, 11, 26, 3), ends = ['MEL', 'HBA'], id = routeId(...ends), DAY = 86400000;
function airline() {
  let save = foundAirline({ name: 'Test Air', iata: 'TT', icao: 'TTT', home: 'MEL', colour: '#07402f' }, now, { economy: world.economy, version: 1 });
  return leaseAircraft(save, world.leases.offers.find((o) => o.id === 'a220-asp'), 'VH-TTA', now, world.leases);
}
const usual = { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), now)) };
// The week with a flight there and back added where the player points, and the fares it starts with.
const added = (save, legs = [], minutes = 9 * 60, from = [101, 102]) => { const draft = { aircraft: save.fleet[0].id, legs, fares: { [id]: faresFor(save, id, usual) } }; return { ...draft, ...tripAt(world, save, draft, ends, id, new Set(legs.map((x) => x.n)), { row: 0, minutes }, now, from) }; };
const started = (save) => { const { aircraft, fares, trip } = added(save); return startWeek(save, { aircraft, legs: trip.legs, fares }, now, world); };

test('opening a route costs the fee once, and a route already flown is free', () => {
  const save = airline(), opened = openRoute(world, save, 'MEL', 'HBA', now).save;
  assert.equal(isOpen(save, id), false); assert.equal(isOpen(opened, id), true); assert.equal(opened.cash, save.cash - world.flying.routeFee);
  assert.equal(openRoute(world, opened, 'HBA', 'MEL', now).save, opened); assert.equal(openRoute(world, { ...save, cash: 0 }, 'MEL', 'HBA', now).problem, 'money');
  assert.equal(openRoute(world, { ...save, routes: [{ id }] }, 'MEL', 'HBA', now).save.cash, save.cash);
});
test('a flight added on the week goes both ways, earns something and starts like any week', () => {
  const save = openRoute(world, airline(), ...ends, now).save, { aircraft, trip } = added(save);
  assert.equal(trip.legs.length, 2); assert.notEqual(trip.adds, 0); assert.deepEqual(trip.days, WEEK); assert.deepEqual(weekProblems(world, save, { aircraft, legs: trip.legs }, now), []);
  assert.equal(planesFor(world, save, ...ends).length, 1);
  const done = started(save);
  assert.equal(done.problem, undefined); assert.equal(flightsOnRoute(done.save, id).length, 1); assert.equal(flightsOnRoute(done.save, id)[0].back.n, 102);
  assert.ok(isUsableSave(done.save, 1, world));
});
test('extra time on a flight moves the landing and the flight back', () => {
  const save = airline(), plan = planFor(world, save.fleet[0], save), monday = refMonday(now), { legs } = added(save).trip;
  const times = (pad) => { const list = flightsBetween(plan, settle(plan, legs.map((x) => (x.n === 101 && pad ? { ...x, pad } : x)), monday), monday * DAY, (monday + 3) * DAY); return [101, 102].map((n) => list.find((f) => f.n === n && f.day === monday + 1)); };
  const [a, b] = times(0), [c, d] = times(15);
  assert.equal(c.landsAt - a.landsAt, 15 * 60000); assert.equal(d.leavesAt - b.leavesAt, 15 * 60000);
});
test('a second flight there and back keeps the first, and nothing goes on top of a flight', () => {
  const save = airline(), { legs } = added(save).trip, next = added(save, legs, 15 * 60, [103, 104]).trip;
  assert.deepEqual(next.legs.map((x) => x.n), [101, 102, 103, 104]); assert.equal(added(save, legs, 9 * 60 + 10, [103, 104]).trip, undefined);
});
test('fares on a route can be changed without touching the week', () => {
  const { save } = started(airline());
  const fares = usual.fares.map((v) => Math.round(v * 1.2)), next = setRouteFares(save, id, { ends, fares }, now, world).save;
  assert.deepEqual(next.routes.find((r) => r.id === id).fares, fares); assert.deepEqual(next.timetables, save.timetables);
  assert.ok(next.flights.filter((f) => !f.left && f.seats).some((f) => f.fare > usual.fares[0]) || next.flights.every((f) => !f.fare)); assert.ok(isUsableSave(next, 1, world));
});
