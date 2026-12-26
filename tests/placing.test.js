import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { WEEK } from '../sim/clock.js';
import { foundAirline } from '../sim/airline.js';
import { leaseAircraft } from '../sim/fleet.js';
import { airportOf, routeId } from '../sim/demand.js';
import { marketOf, planFor } from '../sim/live.js';
import { tripAt } from '../sim/placing.js';
import { weekProblems, canReach } from '../sim/routes.js';
import { setDays, hoursByDay, newLeg } from '../sim/timetable.js';

const now = Date.UTC(2026, 11, 26, 3), at = (row, clock, lead) => { const [h, m] = clock.split(':').map(Number); return { row, minutes: h * 60 + m, lead }; };
function airline(ends, offer = 'a220-asp', home = 'MEL') {
  let save = foundAirline({ name: 'Test Air', iata: 'TT', icao: 'TTT', home, colour: '#07402f' }, now, { economy: world.economy, version: 1 });
  save = leaseAircraft(save, world.leases.offers.find((o) => o.id === offer), 'VH-TTA', now, world.leases);
  const id = routeId(...ends), fares = { [id]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), now)) } }, draft = { aircraft: save.fleet[0].id, legs: [], fares };
  return { save, draft, look: (legs, spot) => tripAt(world, save, { ...draft, legs }, ends, id, new Set(legs.map((x) => x.n)), spot, now) };
}

test('a trip goes where it was pointed at, both ways, on every day', () => {
  const { look } = airline(['MEL', 'HBA']), { trip } = look([], at(2, '09:00')), [out, back] = [trip.first, trip.second].map((n) => trip.legs.find((x) => x.n === n));
  assert.deepEqual([out.from, out.to, out.at, back.from, back.to, back.follows], ['MEL', 'HBA', 9 * 60, 'HBA', 'MEL', out.n]); assert.deepEqual(trip.days, WEEK);
});
test('the next trip joins the one before it, and nothing is offered over a flight or in a short gap', () => {
  const { look, save, draft } = airline(['MEL', 'HBA']), { legs } = look([], at(0, '08:00')).trip, next = look(legs, at(3, '12:10')).trip;
  assert.equal(next.legs.find((x) => x.n === next.first).follows, legs[1].n); assert.deepEqual(weekProblems(world, save, { ...draft, legs: next.legs }, now), []);
  assert.equal(look(legs, at(0, '08:30')), null);
  const apart = look(legs, at(0, '14:00')).trip.legs; assert.equal(look(apart, at(0, '12:30')).why, 'room');
});
test('what a trip adds includes the rent for the first one, so the second adds more', () => {
  const { look } = airline(['MEL', 'HBA']), one = look([], at(0, '08:00')).trip, two = look(one.legs, at(0, '15:00')).trip; assert.ok(two.adds > one.adds); assert.ok(look([], at(0, '03:00')).trip.adds < one.adds);
});
test('closed airports give the reason', () => { const { look } = airline(['SYD', 'MEL'], 'a220-asp', 'SYD'), found = look([], at(0, '02:00')); assert.equal(found.why, 'closed'); assert.equal(found.problem.where, 'SYD'); });
test('taking away a day takes away both ways, even when the way back is after midnight', () => {
  const legs = [newLeg(101, 'MEL', 'HBA', { at: 22 * 60 }), newLeg(102, 'HBA', 'MEL', { follows: 101, shift: 1 })], next = setDays(legs, legs[0], WEEK.filter((d) => d !== 'Wed'));
  assert.ok(!next[0].days.includes('Wed')); assert.ok(!next[1].days.includes('Thu')); assert.equal(next[1].days.length, WEEK.length - 1);
  const again = setDays(next, next[1], [...WEEK]); assert.deepEqual([again[0].days.length, again[1].days.length], [WEEK.length, WEEK.length]);
});
test('hours in the air and reaching a route', () => {
  const { save, look } = airline(['MEL', 'HBA']), plan = planFor(world, save.fleet[0]), hours = hoursByDay(plan, look([], at(0, '08:00')).trip.legs); assert.equal(hours.length, WEEK.length); assert.ok(hours.every((h) => h === hours[0] && h > 2));
  const atr = airline(['MEL', 'HBA'], 'atr72-chc').save.fleet[0]; assert.equal(canReach(world, planFor(world, atr).craft, atr.at, ['MEL', 'HBA']), false); assert.equal(canReach(world, plan.craft, save.fleet[0].at, ['MEL', 'HBA']), true);
});
