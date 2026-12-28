// Closing a route: what stops, who is looked after, what is kept, and opening it again.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world } from './load.js'; import { airline, week, start, faresFor } from './made-up.js';
import { DAY, HOUR } from '../sim/clock.js'; import { isUsableSave } from '../sim/airline.js'; import { closeRoute } from '../sim/close-route.js'; import { advance, planFor, startWeek } from '../sim/live.js';
import { isClosed, openRoutes } from '../sim/open-routes.js'; import { isOpen, openRoute, openingFee } from '../sim/new-flight.js'; import { check, newLeg, refMonday, settle } from '../sim/timetable.js'; import { routeId } from '../sim/demand.js';
const now = Date.UTC(2026, 11, 26, 3), id = routeId('MEL', 'HBA'), on = (t, r) => t.legs.some((x) => routeId(x.from, x.to) === r), sent = (s) => JSON.parse(JSON.stringify(s)), good = (s) => assert.ok(isUsableSave(sent(s), 1, world), 'opens again');
const flying = () => { let s = airline('MEL', ['a220-asp', 'a220-asp'], now); const [a, b] = s.fleet.map((x) => x.id); s = start(s, week(s, a, 'MEL', 'HBA', now, { trips: 2 }), now); return advance(start(s, week(s, b, 'MEL', 'SYD', now, { trips: 2 }), now), now + 3 * DAY, world); };

test('closing a route stops its flights after today, looks after who had booked, and leaves the others alone', () => {
  const s = flying(), at = s.advancedTo, { save, dropped, others, problem } = closeRoute(s, id, at, world); assert.equal(problem, undefined); assert.deepEqual(others, []); good(save);
  assert.ok(!save.timetables.some((t) => on(t, id))); assert.deepEqual(save.timetables, s.timetables.filter((t) => !on(t, id))); assert.ok(isClosed(save, id)); assert.equal(isOpen(save, id), false); assert.deepEqual(openRoutes(save).map((r) => r.id), [routeId('MEL', 'SYD')]);
  assert.ok(dropped.lost > 0 && dropped.lost === dropped.moved + dropped.left); assert.equal(dropped.cost, dropped.left * world.flying.droppedByChange.perPassenger); assert.equal(Math.round(s.cash - save.cash), dropped.cost);
  const still = save.flights.filter((f) => f.route === id && !f.landed); assert.ok(still.every((f) => f.plannedLeavesAt < at + DAY)); assert.ok(save.cancelled.length >= s.cancelled.length);
  const later = advance(save, at + 9 * DAY, world); good(later); assert.ok(!later.flights.some((f) => f.route === id && f.plannedLeavesAt > at + DAY)); assert.ok(later.flights.some((f) => f.route === routeId('MEL', 'SYD') && f.landed));
  assert.deepEqual(sent(later.books), sent(advance(advance(save, at + 4 * DAY, world), at + 9 * DAY, world).books), 'the same live or caught up');
});
test('the airline it is asked about is not changed', () => { const s = flying(), was = JSON.stringify(s); closeRoute(s, id, s.advancedTo, world); assert.equal(JSON.stringify(s), was); });
test('a trip through three cities goes whole, and says which other flights went', () => {
  let s = airline('MEL', ['a220-asp'], now); const plane = s.fleet[0], plan = planFor(world, plane, s), legs = settle(plan, [newLeg(101, 'MEL', 'HBA', { at: 420 }), newLeg(102, 'HBA', 'SYD', { follows: 101 }), newLeg(103, 'SYD', 'MEL', { follows: 102 }), newLeg(104, 'MEL', 'BNE', { follows: 103 }), newLeg(105, 'BNE', 'MEL', { follows: 104 })], refMonday(now)); assert.deepEqual(check(plan, legs, now), []);
  s = start(s, { aircraft: plane.id, legs, fares: faresFor(s, legs, 1, now) }, now); const { save, others, problem } = closeRoute(s, id, now + HOUR, world); assert.equal(problem, undefined); good(save);
  assert.deepEqual(others.map((x) => x.n).sort(), [102, 103]); assert.deepEqual(save.timetables[0].legs.map((x) => x.n), [104, 105]); assert.deepEqual(check(planFor(world, plane, save), save.timetables[0].legs, now), []); assert.ok(isOpen(save, routeId('HBA', 'SYD')), 'only the one is closed');
});
test('a week that waits for its date loses the route as well', () => {
  let s = flying(); const at = s.advancedTo, two = s.fleet[1].id, next = week(s, two, 'MEL', 'HBA', at, { trips: 1 }), day = 7 * DAY + Math.floor(at / DAY) * DAY; const done = startWeek(s, { ...next, from: day }, at, world); assert.equal(done.problem, undefined); s = done.save; assert.equal(s.queued.length, 1);
  const { save, problem } = closeRoute(s, id, at, world); assert.equal(problem, undefined); good(save); assert.ok(![...save.timetables, ...save.queued].some((t) => on(t, id))); const later = advance(save, at + 12 * DAY, world); good(later); assert.ok(!later.timetables.some((t) => on(t, id)));
});
test('opening it again costs the fee and brings back its fares, and flying it from Schedules opens it too', () => {
  const s = flying(), { save } = closeRoute(s, id, s.advancedTo, world), fee = openingFee(world, save, id); assert.equal(fee, world.flying.routeFee); const back = openRoute(world, save, 'MEL', 'HBA', save.advancedTo).save;
  assert.equal(back.cash, save.cash - fee); assert.ok(isOpen(back, id) && !isClosed(back, id)); assert.deepEqual(back.routes.find((r) => r.id === id), s.routes.find((r) => r.id === id)); good(back); assert.equal(back.routes.length, s.routes.length);
  const flown = start(save, week(save, save.fleet[0].id, 'MEL', 'HBA', save.advancedTo, { trips: 1 }), save.advancedTo); assert.ok(isOpen(flown, id)); good(flown);
});
test('a route that was opened and never flown can be closed', () => { const s = openRoute(world, airline('MEL', ['a220-asp'], now), 'MEL', 'HBA', now).save, { save, dropped } = closeRoute(s, id, now, world); assert.equal(isOpen(save, id), false); assert.equal(dropped.cost, 0); good(save); });
