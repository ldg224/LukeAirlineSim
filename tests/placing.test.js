import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { WEEK } from '../sim/clock.js';
import { foundAirline } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { airportOf, routeId } from '../sim/demand.js';
import { marketOf, planFor } from '../sim/live.js';
import { tripAt, roomFor, fillAround } from '../sim/placing.js';
import { numbersFor, newNumberProblem } from '../sim/network.js';
import { copyWeek } from '../sim/schedule.js';
import { weekProblems, canReach } from '../sim/routes.js';
import { setDays, hoursByDay, newLeg, numbered, partnerOf, fillWeek, settle, refMonday } from '../sim/timetable.js';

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
  const { look } = airline(['MEL', 'HBA']), one = look([], at(0, '08:00')).trip, two = look(one.legs, at(0, '15:00')).trip; assert.ok(two.adds > one.adds); assert.deepEqual([one.was, Math.round(two.was)], [0, Math.round(one.adds)]); assert.ok(look([], at(0, '03:00')).trip.adds < one.adds);
});
test('closed airports give the reason', () => { const { look } = airline(['SYD', 'MEL'], 'a220-asp', 'SYD'), found = look([], at(0, '02:00')); assert.equal(found.why, 'closed'); assert.equal(found.problem.where, 'SYD'); });
test('taking away a day takes away both ways, even when the way back is after midnight', () => {
  const legs = [newLeg(101, 'MEL', 'HBA', { at: 22 * 60 }), newLeg(102, 'HBA', 'MEL', { follows: 101, shift: 1 })], next = setDays(legs, legs[0], WEEK.filter((d) => d !== 'Wed'));
  assert.ok(!next[0].days.includes('Wed')); assert.ok(!next[1].days.includes('Thu')); assert.equal(next[1].days.length, WEEK.length - 1);
  const again = setDays(next, next[1], [...WEEK]); assert.deepEqual([again[0].days.length, again[1].days.length], [WEEK.length, WEEK.length]);
});
test('hours in the air and reaching a route', () => {
  const { save, look } = airline(['MEL', 'HBA']), plan = planFor(world, save.fleet[0]), hours = hoursByDay(plan, look([], at(0, '08:00')).trip.legs); assert.equal(hours.length, WEEK.length); assert.ok(hours.every((h) => h === hours[0] && h > 2));
  const { save: far } = airline(['MEL', 'HBA'], 'atr72-chc'), [atr] = far.fleet, cut = { ...world, airports: world.airports.filter((x) => [atr.at, 'PER', 'DRW'].includes(x.iata)) }; assert.equal(canReach(world, far, atr, ['MEL', 'HBA']), true);
  // Further than even an empty aircraft goes in one hop, so without anywhere to land for fuel there is no way.
  assert.equal(canReach(world, far, atr, ['PER', 'DRW']), true); assert.equal(canReach(cut, far, atr, ['PER', 'DRW']), false); assert.equal(canReach(world, save, save.fleet[0], ['MEL', 'HBA']), true);
});
test('room left on an aircraft that already has flights', () => {
  const { save, draft, look } = airline(['MEL', 'HBA']), plan = planFor(world, save.fleet[0]), room = (legs, ends = ['MEL', 'HBA']) => roomFor(world, save, { ...draft, legs }, ends, new Set(legs.map((x) => x.n)), now);
  const morning = look([], at(0, '06:30')).trip.legs, after = room(morning); assert.equal(after.by, 'day'); assert.deepEqual(after.days, WEEK); assert.ok(after.minutes > 9 * 60);
  const full = fillWeek(plan, 'MEL', 'HBA', new Set(), now), left = room(full); assert.ok(!left || left.by === 'night');
  const some = full.map((x) => ({ ...x, days: x.days.filter((d) => d !== 'Sat') })); assert.deepEqual(room(settle(plan, some, refMonday(now))).days, ['Sat']);
});
test('a week too full to catch up after a delay keeps the most days that work, with the one pointed at, and says what would help', () => {
  const ends = ['PER', 'SYD'], { save, draft, look } = airline(ends, 'a220-asp', 'PER'), plan = planFor(world, save.fleet[0]), works = (legs) => !weekProblems(world, save, { ...draft, legs }, now).length;
  const first = (extra) => settle(plan, [newLeg(901, ...ends, { at: 0, extra, with: 902 }), newLeg(902, 'SYD', 'PER', { follows: 901, extra, with: 901 })], refMonday(now)), one = (extra, clock, row = 0) => look(first(extra), at(row, clock)).trip;
  for (const [row, day] of WEEK.entries()) {
    const trip = one(20, '12:00', row), out = trip.legs.find((x) => x.n === trip.first), also = (d) => setDays(trip.legs, out, WEEK.filter((x) => x === d || trip.days.includes(x)));
    assert.ok(trip.tight && works(trip.legs) && trip.days.includes(day)); assert.equal(trip.days.length, 4); for (const d of WEEK.filter((x) => !trip.days.includes(x))) assert.ok(!works(also(d)), d);
  }
  assert.equal(one(20, '12:00').helps, 'sooner'); assert.equal(one(40, '11:30').helps, 'less'); const all = one(20, '11:30'); assert.deepEqual(all.days, WEEK); assert.equal(all.tight, false); assert.equal(all.helps, null);
});
test('trips take the next free numbers, start from the end the aircraft is at, and know which flight is the way back', () => {
  const { save, draft, look } = airline(['MEL', 'HBA']), one = look([], at(0, '06:30')).trip.legs, two = look(one, at(0, '10:20')).trip.legs, name = (x) => [x.n, x.from, x.to];
  assert.deepEqual(one.map(name), [[101, 'MEL', 'HBA'], [102, 'HBA', 'MEL']]); assert.deepEqual(two.map((x) => x.n), [101, 102, 103, 104]); assert.equal(two[2].follows, 102);
  const ends = ['SYD', 'MEL'], id = routeId(...ends), fares = { ...draft.fares, [id]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), now)) } }, other = tripAt(world, save, { ...draft, legs: one, fares }, ends, id, new Set([101, 102]), at(0, '12:00'), now).trip.legs;
  assert.deepEqual(other.slice(2).map(name), [[104, 'MEL', 'SYD'], [103, 'SYD', 'MEL']]); assert.deepEqual(weekProblems(world, save, { ...draft, legs: other }, now), []);
  assert.equal(partnerOf(two, two[0]), two[1]); assert.equal(partnerOf(two, two[3]), two[2]); assert.equal(partnerOf([two[0]], two[0]), null);
});
test('flight numbers are chosen before the time, each way on its own: a taken one says who has it, and one the plan dropped can be had again', () => {
  const ends = ['MEL', 'HBA'], route = routeId(...ends), { save, draft } = airline(ends), numbers = (s, d) => numbersFor(world, s, d, route), problem = (s, d, n) => newNumberProblem(world, s, d, numbers(s, d), n), add = (d, spot, from) => tripAt(world, save, d, ends, route, numbers(save, d).taken, spot, now, from).trip.legs;
  const one = add(draft, at(0, '06:30'), [742, 35]), mine = { ...draft, legs: one }, two = add(mine, at(0, '10:20')); assert.deepEqual(one.map((x) => x.n), [742, 35]); assert.equal(partnerOf(one, one[0]), one[1]); assert.deepEqual(two.slice(2).map((x) => x.n), [101, 102]); assert.equal(partnerOf(two, two[1]), two[0]);
  assert.equal(problem(save, draft, 742), null); assert.equal(problem(save, mine, 741), null, 'the one beside it is free'); const taken = problem(save, mine, 742); assert.deepEqual([taken.why, taken.n, taken.leg.to], ['used', 742, 'HBA']); assert.equal(problem(save, draft, world.flying.emptyNumber).why, 'empty'); for (const n of [0, 10000, NaN]) assert.equal(problem(save, draft, n).why, 'range');
  const flying = { ...save, timetables: [{ aircraft: draft.aircraft, legs: one, since: now }] }; assert.deepEqual(numbers(flying, draft).again.map((x) => x.n), [742, 35]); assert.equal(problem(flying, draft, 742), null); assert.deepEqual(numbers(flying, mine).again, []); assert.equal(problem(flying, { ...draft, aircraft: 99 }, 742).why, 'used');
  assert.deepEqual(numbersFor(world, flying, draft, routeId('MEL', 'SYD')).again, []); assert.deepEqual(fillAround(world, save, draft.aircraft, ends, numbers(save, draft).taken, now, [742, 35]).legs.slice(0, 4).map((x) => x.n), [742, 35, 743, 36]);
});
test('weeks from before flights kept their way back still find it, and keep it when a number changes or the week is copied', () => {
  const { look, save, draft } = airline(['MEL', 'HBA']), old = look([], at(0, '06:30')).trip.legs.map(({ with: _, ...x }) => x); assert.equal(partnerOf(old, old[0]), old[1]);
  const next = numbered(old, (n) => (n === 101 ? 640 : n)); assert.deepEqual(next.map((x) => [x.n, x.with, x.follows]), [[640, 102, null], [102, 640, 640]]); const copied = copyWeek(world, { ...save, timetables: [{ aircraft: 99, legs: next }] }, next, draft.aircraft, now); assert.deepEqual(copied.map((x) => x.n), [101, 103]); assert.equal(partnerOf(copied, copied[0]), copied[1]);
});
test('spare minutes are chosen before adding, and left out where a trip only fits without them', () => {
  const ends = ['PER', 'KCH'], { save, draft, look } = airline(ends, 'a220-asp', 'PER'), id = routeId(...ends), plan = planFor(world, save.fleet[0]), usual = world.flying.fill.extraMinutes, day = 24 * 60;
  const place = (legs, spot, extra) => tripAt(world, save, { ...draft, legs }, ends, id, new Set(legs.map((x) => x.n)), spot, now, undefined, extra), extras = (trip) => trip.legs.map((x) => x.extra);
  assert.deepEqual(extras(look([], at(0, '08:00')).trip), [usual, usual]); assert.deepEqual(extras(place([], at(0, '08:00'), 45).trip), [45, 45]);
  const week = (last) => settle(plan, [newLeg(901, ...ends, { at: 0, extra: 0, with: 902 }), newLeg(902, 'KCH', 'PER', { follows: 901, extra: last, with: 901 })], refMonday(now));
  const once = 2 * plan.trip(...ends).minutes + plan.ground({ from: 'PER', to: 'KCH' }, { from: 'KCH', to: 'PER' }).minutes + plan.ground({ from: 'KCH', to: 'PER' }, { from: 'PER', to: 'KCH' }).minutes; assert.ok(2 * once <= day && 2 * once + 2 * usual > day);
  const { trip } = place(week(usual), { row: 0, minutes: once }); assert.deepEqual(extras(trip), [0, 0, 0, 0]); assert.ok(trip.days.includes('Mon')); assert.deepEqual(weekProblems(world, save, { ...draft, legs: trip.legs }, now), []);
  // More than usual was the player's own choice, so it stays.
  assert.equal(place(week(usual + 40), { row: 0, minutes: once }).why, 'room');
});
