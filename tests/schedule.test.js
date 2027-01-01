// Changes to a whole week: nothing may be lost on the way, and every new week has to be one the aircraft can fly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { fillWeek, check, flightsOn, refMonday, setTimeOn, timeOn } from '../sim/timetable.js';
import { act, advance, startWeek, planFor, marketOf, bookedBy, cancelQueued, nextMidnight, startDates, upsetBy } from '../sim/live.js';
import { weekProblems } from '../sim/routes.js';
import { airportOf, routeId } from '../sim/demand.js';
import { DAY, WEEK, localAt, weekday } from '../sim/clock.js';
import { copyWeek, exchangeFlights, fixesFor, ideasFor, tripsIn, weekFacts, tripLegs, timeFor, withTrip, faresFor, shiftWeek, copyDay, weekResult } from '../sim/schedule.js';
import { emptyKm } from '../sim/range.js';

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
  const chosen = tripLegs(world, stops, used, at, [...WEEK], [901, null, 900]).map((x) => x.n); assert.equal(chosen[0], 901); assert.equal(chosen[2], 900); assert.ok(![900, 901, ...used].includes(chosen[1]), 'the one left gets the next free');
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
  const was = JSON.stringify(save), { save: next, dropped, problem } = exchangeFlights(save, { kind: 'swap', one: 1, other: 2 }, now, world); assert.equal(problem, undefined); assert.equal(JSON.stringify(save), was);
  assert.deepEqual(next.timetables.map((t) => t.legs.map((x) => x.n)), [save.timetables[1].legs, save.timetables[0].legs].map((legs) => legs.map((x) => x.n))); assert.equal(new Set(next.flights.map((f) => f.id)).size, next.flights.length);
  let gone = 0; for (const f of save.flights.filter((x) => !x.left && x.seats)) { const g = next.flights.find((x) => x.id === f.id), had = bookedBy(world, f, now).sold; assert.ok(g, f.id); const has = bookedBy(world, g, now).sold; gone += had - has; if (g.seats >= had) assert.ok(has >= had); } assert.equal(dropped.left, gone); assert.equal(dropped.lost, dropped.moved + dropped.left);
  const later = advance(next, now + 10 * DAY, world); assert.equal(later.cancelled.length, 0); for (const id of [1, 2]) { const list = later.flights.filter((f) => f.aircraft === id && f.landed); list.forEach((f, i) => assert.ok(!i || list[i - 1].to === f.from, f.id)); }
  assert.deepEqual(advance(advance(next, now + 3 * DAY, world), now + 10 * DAY, world), later);
});
test('a swap that an aircraft has no way to get to says where it is and where it had to be', () => {
  const reach = emptyKm(world, plan.craft), away = world.airports.map((a) => a.iata).filter(Boolean).find((iata) => ['MEL', 'SYD', 'HBA'].every((b) => iata !== b && plan.trip(iata, b).km > reach)), far = { ...save, fleet: [...save.fleet, { ...planeOne, id: 9, registration: 'VH-TSZ', at: away }] };
  const { save: same, problem } = exchangeFlights(far, { kind: 'swap', one: 1, other: 9 }, now, { ...world, airports: world.airports.filter((a) => a.iata === away || save.airports?.includes(a.iata) || plan.trip(away, a.iata).km > reach) }), [first] = problem.problems; assert.equal(same, far); assert.deepEqual([problem.aircraft, first.kind, first.problem, first.place], [9, 'start', 'range', away]); assert.ok(airportOf(world, first.to));
});
test('a flight can leave at another time on one day, and what waits for it follows', () => {
  const [first, back] = draft.legs, monday = refMonday(now), late = first.at + 60, next = setTimeOn(plan, draft.legs, first, 'Tue', late, monday), out = (legs, n) => Object.fromEntries(flightsOn(plan, legs, monday, monday + 6).filter((f) => f.n === n).map((f) => [weekday(f.day), localAt(f.leavesAt, f.zones[0]).minutes]));
  assert.equal(back.follows, first.n); const was = [out(draft.legs, first.n), out(draft.legs, back.n)], is = [out(next, first.n), out(next, back.n)];
  for (const d of WEEK) for (const i of [0, 1]) assert.equal(is[i][d] - was[i][d], d === 'Tue' ? 60 : 0);
  const same = setTimeOn(plan, next, next[0], 'Tue', first.at, monday); assert.equal(same[0].times, undefined);
  const copied = copyDay(next, 'Tue', ['Fri']); assert.equal(timeOn(copied[0], 'Fri'), late); assert.equal(timeOn(copied[0], 'Mon'), first.at);
  const moved = shiftWeek(plan, next, 30, now); assert.equal(timeOn(moved[0], 'Tue'), late + 30); assert.equal(timeOn(moved[0], 'Mon'), first.at + 30);
});
test('a week with a fault is offered ways to put it right, and each one does', () => {
  const [first, back, ...rest] = draft.legs, alone = { ...back, follows: null, shift: 0 }, broken = { soon: [first, { ...alone, at: first.at + 30 }], away: [first, ...rest.map((x, i) => (i ? x : { ...x, follows: null, shift: 0 }))], closed: [{ ...first, at: 0 }, back] };
  for (const [name, legs] of Object.entries(broken)) {
    const week = { ...draft, legs }, [problem] = weekProblems(world, save, week, now); if (!problem) { assert.equal(name, 'closed'); continue; }
    const fixes = fixesFor(world, save, week, now); assert.ok(fixes.length, `${name} (${problem.kind}) has no fix`); assert.equal(fixes[0].left, 0, name);
    for (const x of fixes) assert.ok(!weekProblems(world, save, { ...draft, legs: x.legs }, now).some((y) => y.kind === problem.kind && y.f?.n === problem.f?.n), `${name}: ${x.what}`);
  }
  assert.deepEqual(fixesFor(world, save, draft, now), []);
});
const daysOn = (n) => { let at = now; for (let i = 0; i < n; i++) at = nextMidnight(world, save, at); return at; }, noSeats = (f) => f.aircraft === 1 && f.seats && !f.left;
test('a week can wait for a date: the old one is flown until then and the new one from then on', () => {
  const from = daysOn(5), week = { ...draft, legs: shiftWeek(plan, draft.legs, 45, now), from }, { save: next, problem } = startWeek(save, week, now, world); assert.equal(problem, undefined);
  assert.deepEqual(next.timetables, save.timetables); assert.equal(next.queued.length, 1); assert.ok(isUsableSave(next, 1, world));
  const times = (list) => list.filter(noSeats).map((f) => [f.id, f.plannedLeavesAt]), before = new Map(times(save.flights)); for (const [id, at] of times(next.flights)) if (before.has(id)) assert.equal(at - before.get(id), at < from ? 0 : 45 * 60000, id);
  assert.equal(times(next.flights).length, times(save.flights).length); const early = advance(next, from - 1, world), begun = advance(next, from, world); assert.equal(early.queued.length, 1); assert.deepEqual(begun.queued, []); assert.deepEqual(begun.timetables[0].legs, week.legs);
  const later = advance(next, now + 14 * DAY, world); assert.equal(later.cancelled.length, 0); assert.deepEqual(advance(advance(advance(next, from - 5000, world), from + DAY, world), now + 14 * DAY, world), later);
  const list = later.flights.filter((f) => f.aircraft === 1 && f.landed); list.forEach((f, i) => assert.ok(!i || list[i - 1].to === f.from, f.id));
});
test('a waiting week can be taken back, and one more saved over it replaces it', () => {
  const from = daysOn(4), one = startWeek(save, { ...draft, legs: shiftWeek(plan, draft.legs, 45, now), from }, now, world).save, back = cancelQueued(one, 1, now, world).save, shape = (s) => s.flights.filter(noSeats).map((f) => [f.id, f.plannedLeavesAt, bookedBy(world, f, now).sold]);
  assert.deepEqual(back.queued, []); assert.deepEqual(shape(back), shape(advance(save, now, world))); assert.equal(cancelQueued(back, 1, now, world).problem, 'gone');
  const two = startWeek(one, { ...draft, legs: [], from: daysOn(6) }, now, world).save; assert.equal(two.queued.length, 1); assert.ok(!two.flights.some((f) => noSeats(f) && f.plannedLeavesAt >= daysOn(6))); assert.ok(two.flights.some((f) => noSeats(f) && f.plannedLeavesAt >= daysOn(5)));
  const done = advance(two, daysOn(8), world); assert.ok(!done.timetables.some((t) => t.aircraft === 1)); assert.equal(done.cancelled.length, 0);
});
test('people who would lose their booking are counted, and the safe date loses nobody', () => {
  const [a, b, ...rest] = draft.legs, less = { ...draft, legs: rest.map((x) => (x.follows === b.n ? { ...x, follows: null, shift: 0 } : x)) }, booked = save.flights.filter((f) => noSeats(f) && [a.n, b.n].includes(f.number) && f.plannedLeavesAt >= daysOn(1)).map((f) => bookedBy(world, f, now).sold);
  const upset = upsetBy(save, less, now, world); assert.equal(upset.lost, add(booked, (n) => n)); assert.equal(upset.flights, booked.filter(Boolean).length); assert.ok(upset.lost > 0);
  assert.equal(upsetBy(save, { ...less, from: upset.safe }, now, world).lost, 0); assert.equal(upsetBy(save, { ...draft, legs: shiftWeek(plan, draft.legs, 15, now) }, now, world).lost, 0);
});
test('one trip can go to another aircraft with everyone who booked, today or on a later date', () => {
  const trips = tripsIn(plan, draft.legs, now), last = trips.at(-1); assert.equal(trips.length, draft.legs.length / 2); assert.deepEqual(last.stops, ['MEL', 'HBA', 'MEL']);
  const idle = { ...save, timetables: save.timetables.filter((t) => t.aircraft === 1), flights: save.flights.filter((f) => f.aircraft === 1) };
  for (const from of [0, daysOn(5)]) {
    const { save: next, problem, dropped } = exchangeFlights(idle, { kind: 'trip', one: 1, other: 2, numbers: last.numbers, from }, now, world); assert.equal(problem, undefined); assert.equal(dropped.lost, 0);
    const later = advance(next, now + 12 * DAY, world); assert.equal(later.cancelled.length, 0); assert.deepEqual(later.queued, []);
    for (const f of later.flights.filter((x) => x.seats && !x.left)) assert.equal(f.aircraft === 2, last.numbers.includes(f.number)); assert.deepEqual(later.timetables.map((t) => t.legs.length), [draft.legs.length - 2, 2]);
  }
});
test('a copied week has numbers of its own and the same times', () => {
  const legs = copyWeek(world, save, draft.legs, 1, now); assert.ok(!legs.some((x) => used.includes(x.n))); assert.deepEqual(legs.map((x) => [x.from, x.to, x.at, x.days]), draft.legs.map((x) => [x.from, x.to, x.at, x.days])); assert.equal(legs.filter((x) => x.follows !== null).length, draft.legs.filter((x) => x.follows !== null).length);
});
test('suggested trips fit in the week and earn what they say', () => {
  const small = { ...draft, legs: draft.legs.slice(0, 2) }, list = ideasFor(world, save, small, [...WEEK], now); assert.ok(list.length); for (const x of list) { assert.deepEqual(weekProblems(world, save, { ...small, legs: x.legs }, now), []); assert.ok(x.adds > 0); }
  assert.ok(weekFacts(plan, small.legs, now).idle > weekFacts(plan, draft.legs, now).idle);
});
// People who had booked and lose their seat because the player changed something: a free seat on another flight that day first, then the cost for whoever is left.
const { perPassenger } = world.flying.droppedByChange, onSale = (s) => add(s.flights.filter((f) => noSeats(f) && !f.left), (f) => bookedBy(world, f, now).sold), badly = (s) => add(Object.values(s.ratings?.weeks ?? {}).flatMap((w) => Object.values(w)).flatMap((r) => Object.values(r)), (x) => x.missed ?? 0), alone = { ...save, timetables: save.timetables.filter((t) => t.aircraft === 1), flights: save.flights.filter((f) => f.aircraft === 1) };
test('dropping a trip seats people on the other flights that day, at the fare they paid, and charges for the rest', () => {
  const gone = tripsIn(plan, draft.legs, now).at(-1).numbers, less = { ...draft, legs: draft.legs.filter((x) => !gone.includes(x.n)) }, paid = (s) => add(s.flights.filter((f) => noSeats(f) && !f.left), (f) => bookedBy(world, f, now).sales), had = advance(alone, now, world), { save: next, dropped } = startWeek(alone, less, now, world);
  assert.ok(dropped.moved > 0); assert.equal(dropped.lost, dropped.moved + dropped.left); assert.equal(onSale(had) - onSale(next), dropped.left); assert.equal(had.cash - next.cash, dropped.cost); assert.equal(dropped.cost, dropped.left * perPassenger); assert.deepEqual(upsetBy(alone, less, now, world), dropped);
  if (!dropped.left) assert.ok(Math.abs(paid(next) - paid(had)) <= dropped.flights * less.legs.length); for (const f of next.flights.filter((x) => noSeats(x) && !x.left)) assert.ok(bookedBy(world, f, now).sold <= f.seats, f.id); assert.ok(isUsableSave(next, 1, world));
});
test('stopping a week costs what cancelling its flights would, lowers ratings, and is free from the safe date', () => {
  const stop = { ...draft, legs: [] }, had = advance(alone, now, world), { save: next, dropped } = startWeek(alone, stop, now, world), bill = next.ledger.at(-1);
  assert.equal(dropped.moved, 0); assert.ok(dropped.left > 0); assert.deepEqual([bill.bill, bill.amount], ['cancelled', -dropped.left * perPassenger]); assert.equal(had.cash - next.cash, dropped.cost); assert.ok(Math.abs(badly(next) - badly(had) - dropped.left) < 1);
  const dates = startDates(world, had, now); assert.ok(dates.includes(dropped.safe)); const late = startWeek(alone, { ...draft, legs: shiftWeek(plan, draft.legs, 45, now), from: dates.at(-1) }, now, world); assert.equal(late.problem, undefined); assert.equal(late.dropped.lost, 0); assert.equal(advance(late.save, dates.at(-1) + 3 * DAY, world).cancelled.length, 0);
  const waits = startWeek(alone, { ...stop, from: dropped.safe }, now, world); assert.equal(waits.dropped.lost, 0); assert.equal(waits.save.cash, had.cash); assert.equal(badly(waits.save), badly(had));
});
test('taking back a waiting week looks after whoever booked it, unless it was saved before that rule', () => {
  const from = daysOn(2), plus = withTrip(world, plan, { ...draft, legs: draft.legs.slice(0, 2) }, tripLegs(world, ['MEL', 'SYD', 'MEL'], used, timeFor(world, alone, { ...draft, legs: draft.legs.slice(0, 2) }, ['MEL', 'SYD', 'MEL'], used, [...WEEK], now), [...WEEK]), now), { save: one } = startWeek(alone, { ...plus, fares: faresFor(world, alone, plus, now), from }, now, world);
  assert.equal(one.queued[0].fair, true); assert.ok(isUsableSave(one, 1, world)); const at = now + DAY, before = advance(one, at, world), back = cancelQueued(before, 1, at, world); assert.ok(back.dropped.left > 0); assert.equal(before.cash - back.save.cash, back.dropped.left * perPassenger);
  const old = { ...before, queued: before.queued.map(({ fair, ...q }) => q) }, free = cancelQueued(old, 1, at, world); assert.equal(free.dropped.cost, 0); assert.equal(free.save.cash, before.cash); assert.equal(badly(free.save), badly(before));
  assert.equal('fair' in advance(one, daysOn(3), world).timetables[0], false);
});
test('only what the player chose costs anything: the same change made by the game is free', () => {
  const at = daysOn(1), had = advance(alone, at, world), away = (chosen) => act(alone, at, world, 'seats', (_, s, out) => { s.fleet = s.fleet.filter((a) => a.id !== 1); if (chosen) out.chosen(); return {}; });
  const free = away(false), paid = away(true); assert.deepEqual([free.problem, paid.problem], [undefined, undefined]); assert.equal(free.save.cash, had.cash); assert.equal(free.dropped, undefined); assert.ok(paid.dropped.left > 0); assert.equal(had.cash - paid.save.cash, paid.dropped.left * perPassenger);
});
