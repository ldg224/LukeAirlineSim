// Changes to a whole week: nothing may be lost on the way, and every new week has to be one the aircraft can fly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward } from '../sim/airline.js';
import { leaseAircraft } from '../sim/fleet.js';
import { fillWeek, check } from '../sim/timetable.js';
import { advance, startWeek, planFor, marketOf, bookedBy } from '../sim/live.js';
import { weekProblems } from '../sim/routes.js';
import { airportOf, routeId } from '../sim/demand.js';
import { DAY, WEEK } from '../sim/clock.js';
import { weekFacts, tripLegs, timeFor, withTrip, faresFor, shiftWeek, copyDay, weekResult, swapWeeks } from '../sim/schedule.js';

const start = Date.parse('2026-12-07T00:00:00Z'), now = start + 6 * DAY, add = (list, of) => list.reduce((sum, x) => sum + of(x), 0);
const base = () => { let s = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, start, { economy: { ...world.economy, startingCash: 1e8 }, version: 1 }), world); world.leases.offers.slice(0, 2).forEach((o, i) => { s = leaseAircraft(s, o, `VH-TS${'AB'[i]}`, start, world.leases); }); return s; };
function fly(save, aircraft, to, trips) {
  const plan = planFor(world, save.fleet.find((a) => a.id === aircraft), save), used = new Set(save.timetables.flatMap((t) => t.legs.map((x) => x.n))), legs = fillWeek(plan, 'MEL', to, used, start).slice(0, trips), id = routeId('MEL', to), market = marketOf(world, 'MEL', to);
  return startWeek(save, { aircraft, legs, fares: { [id]: { ends: ['MEL', to], fares: ['MEL', to].map((c) => Math.round(market.fare(airportOf(world, c), start))) } } }, start, world).save;
}
const save = advance(fly(fly(base(), 1, 'HBA', 4), 2, 'SYD', 6), now, world), planeOne = save.fleet[0], plan = planFor(world, planeOne, save), draft = { aircraft: 1, legs: save.timetables[0].legs, fares: {} }, used = save.timetables.flatMap((t) => t.legs.map((x) => x.n));

test('the facts of a week add up', () => {
  const facts = weekFacts(plan, draft.legs, now); assert.equal(facts.flights, add(draft.legs, (x) => x.days.length)); assert.equal(add(facts.byDay, (n) => n), facts.flights); assert.equal(facts.restsAt, 'MEL'); assert.ok(facts.share > 0 && facts.share < 1);
});
test('a trip with several stops finds a time, flies in order and earns money on routes that were not open', () => {
  const stops = ['MEL', 'SYD', 'HBA', 'MEL'], at = timeFor(world, save, draft, stops, used, [...WEEK], now); assert.notEqual(at, null);
  const next = withTrip(world, plan, draft, tripLegs(world, stops, used, at, [...WEEK]), now); assert.deepEqual(weekProblems(world, save, next, now), []); assert.equal(new Set(next.legs.map((x) => x.n)).size, next.legs.length); assert.ok(!next.legs.slice(draft.legs.length).some((x) => used.includes(x.n)));
  const fares = faresFor(world, save, next, now), result = weekResult(world, save, { ...next, fares }, now); assert.deepEqual(Object.keys(fares).sort(), ['HBA-MEL', 'HBA-SYD', 'MEL-SYD']); assert.ok(result.is !== result.was);
  const done = startWeek(save, { ...next, fares }, now, world); assert.equal(done.problem, undefined); const later = advance(done.save, now + 6 * DAY, world), flown = later.flights.filter((f) => f.route === 'HBA-SYD' && f.landed); assert.ok(flown.length >= 4); assert.ok(flown.every((f) => f.sold > 0)); assert.equal(later.cancelled.length, 0);
});
test('moving a week keeps every flight, and moving it back gives the same week', () => {
  for (const by of [-420, -15, 45, 600]) { const moved = shiftWeek(plan, draft.legs, by, now); assert.equal(add(moved, (x) => x.days.length), add(draft.legs, (x) => x.days.length)); assert.deepEqual(shiftWeek(plan, moved, -by, now), draft.legs); }
  assert.deepEqual(check(plan, shiftWeek(plan, draft.legs, 15, now), now), []);
});
test('a copied day has the same flights, and the other days are left alone', () => {
  const some = draft.legs.map((x, i) => (i < 2 ? x : { ...x, days: ['Mon'] })), next = copyDay(some, 'Mon', ['Tue', 'Sat']), on = (legs, d) => legs.filter((x) => x.days.includes(d)).map((x) => x.n);
  assert.deepEqual(on(next, 'Tue'), on(some, 'Mon')); assert.deepEqual(on(next, 'Sat'), on(some, 'Mon')); assert.deepEqual(on(next, 'Wed'), on(some, 'Wed')); assert.deepEqual(copyDay(some.slice(0, 2).map((x) => ({ ...x, days: ['Tue'] })), 'Mon', ['Tue']), []);
});
test('swapped weeks keep every booking that fits, and both aircraft carry on without a flight lost', () => {
  const was = JSON.stringify(save), { save: next, lost, problem } = swapWeeks(save, 1, 2, now, world); assert.equal(problem, undefined); assert.equal(JSON.stringify(save), was);
  assert.deepEqual(next.timetables.map((t) => t.legs.map((x) => x.n)), [save.timetables[1].legs, save.timetables[0].legs].map((legs) => legs.map((x) => x.n))); assert.equal(new Set(next.flights.map((f) => f.id)).size, next.flights.length);
  let gone = 0; for (const f of save.flights.filter((x) => !x.left && x.seats)) { const g = next.flights.find((x) => x.id === f.id), had = bookedBy(world, f, now).sold; assert.ok(g, f.id); const has = bookedBy(world, g, now).sold; assert.ok(has <= had); gone += had - has; if (g.seats >= had) assert.equal(has, had); } assert.equal(lost, gone);
  const later = advance(next, now + 10 * DAY, world); assert.equal(later.cancelled.length, 0); for (const id of [1, 2]) { const list = later.flights.filter((f) => f.aircraft === id && f.landed); list.forEach((f, i) => assert.ok(!i || list[i - 1].to === f.from, f.id)); }
  assert.deepEqual(advance(advance(next, now + 3 * DAY, world), now + 10 * DAY, world), later);
});
test('a swap that an aircraft is too far away for says where it is and where it had to be', () => {
  const away = world.airports.map((a) => a.iata).filter(Boolean).find((iata) => plan.trip(iata, 'MEL').km > plan.craft.rangeKm), far = { ...save, fleet: [...save.fleet, { ...planeOne, id: 9, registration: 'VH-TSZ', at: away }] };
  const { save: same, problem } = swapWeeks(far, 1, 9, now, world), [first] = problem.problems; assert.equal(same, far); assert.deepEqual([problem.aircraft, first.kind, first.problem, first.place], [9, 'start', 'range', away]); assert.ok(airportOf(world, first.to));
});
