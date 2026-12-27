import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { WEEK } from '../sim/clock.js';
import { foundAirline, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { airportOf, routeId } from '../sim/demand.js';
import { marketOf, planFor, startWeek, setRouteFares } from '../sim/live.js';
import { flightsBetween, refMonday } from '../sim/timetable.js';
import { isOpen, openRoute, planesFor, flightsOnRoute, planTrip, blockedDays, legsWith } from '../sim/new-flight.js';

const now = Date.UTC(2026, 11, 26, 3), ends = ['MEL', 'HBA'], id = routeId(...ends), DAY = 86400000;
function airline() {
  let save = foundAirline({ name: 'Test Air', iata: 'TT', icao: 'TTT', home: 'MEL', colour: '#07402f' }, now, { economy: world.economy, version: 1 });
  return leaseAircraft(save, world.leases.offers.find((o) => o.id === 'a220-asp'), 'VH-TTA', now, world.leases);
}
const usual = { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), now)) };
const trip = (save, more = {}) => ({ ends, aircraft: save.fleet[0].id, out: 101, back: 102, at: 9 * 60, days: [...WEEK], turn: 20, padOut: 0, padBack: 0, ...more });

test('opening a route costs the fee once, and a route already flown is free', () => {
  const save = airline(), opened = openRoute(world, save, 'MEL', 'HBA', now).save;
  assert.equal(isOpen(save, id), false); assert.equal(isOpen(opened, id), true); assert.equal(opened.cash, save.cash - world.flying.routeFee);
  assert.equal(openRoute(world, opened, 'HBA', 'MEL', now).save, opened); assert.equal(openRoute(world, { ...save, cash: 0 }, 'MEL', 'HBA', now).problem, 'money');
  assert.equal(openRoute(world, { ...save, routes: [{ id }] }, 'MEL', 'HBA', now).save.cash, save.cash);
});
test('a trip adds both flights, earns something and starts like any week', () => {
  const save = openRoute(world, airline(), ...ends, now).save, plan = planTrip(world, save, trip(save), usual, now);
  assert.deepEqual(plan.problems, []); assert.equal(plan.legs.length, 2); assert.notEqual(plan.week, plan.before); assert.equal(plan.route.flightsBy[101].flights, 7);
  assert.equal(planesFor(world, save, ...ends).length, 1);
  const done = startWeek(save, { aircraft: save.fleet[0].id, legs: plan.legs, fares: plan.fares }, now, world);
  assert.equal(done.problem, undefined); assert.equal(flightsOnRoute(done.save, id).length, 1); assert.equal(flightsOnRoute(done.save, id)[0].back.n, 102);
  assert.ok(isUsableSave(done.save, 1, world));
});
test('extra time on a flight moves the landing and the flight back, and is kept on sale', () => {
  const save = airline(), times = (padOut) => { const legs = legsWith(world, save, trip(save, { padOut }), now), monday = refMonday(now); const list = flightsBetween(planFor(world, save.fleet[0], save), legs, monday * DAY, (monday + 3) * DAY); return [101, 102].map((n) => list.find((f) => f.n === n && f.day === monday + 1)); };
  const [a, b] = times(0), [c, d] = times(15);
  assert.equal(c.landsAt - a.landsAt, 15 * 60000); assert.equal(d.leavesAt - b.leavesAt, 15 * 60000);
});
test('a day the aircraft is already flying is shown as taken', () => {
  let save = airline(); const first = planTrip(world, save, trip(save, { days: ['Tue'] }), usual, now);
  save = startWeek(save, { aircraft: save.fleet[0].id, legs: first.legs, fares: first.fares }, now, world).save;
  assert.deepEqual(Object.keys(blockedDays(world, save, trip(save, { out: 103, back: 104 }), now)), ['Tue']);
  const moved = planTrip(world, save, trip(save, { at: 15 * 60, replaces: { out: 101, back: 102 } }), usual, now);
  assert.equal(moved.legs.length, 2); assert.deepEqual(moved.problems, []);
});
test('fares on a route can be changed without touching the week', () => {
  let save = airline(); const plan = planTrip(world, save, trip(save), usual, now);
  save = startWeek(save, { aircraft: save.fleet[0].id, legs: plan.legs, fares: plan.fares }, now, world).save;
  const fares = usual.fares.map((v) => Math.round(v * 1.2)), next = setRouteFares(save, id, { ends, fares }, now, world).save;
  assert.deepEqual(next.routes.find((r) => r.id === id).fares, fares); assert.deepEqual(next.timetables, save.timetables);
  assert.ok(next.flights.filter((f) => !f.left && f.seats).some((f) => f.fare > usual.fares[0]) || next.flights.every((f) => !f.fare)); assert.ok(isUsableSave(next, 1, world));
});
