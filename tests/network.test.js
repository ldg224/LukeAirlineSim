// The Network pages: what they add up to has to match the engine, and a new flight number must not change what was sold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { fillWeek, partnerOf } from '../sim/timetable.js';
import { advance, startWeek, planFor, marketOf, bookedBy, homeZone, callOff, goesWith } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { airportWeekly } from '../sim/costs.js';
import { DAY, localAt, weekday } from '../sim/clock.js';
import { forecast, peopleIn, routeTotals, routeWeeks, whoCarries } from '../sim/routes.js';
import { appealOf, crewAndGates, linesOn, loadOf, networkOf, numbersOf, holderOf, flightsOnDay, flightById, outlook, sharesOf, breakEven, flagsOf, sellingOf, besideOf, everyNumber, resultsOf, numberProblem, numbersFrom, renumber, renumberAll, stateOf } from '../sim/network.js';

const add = (list, of) => list.reduce((sum, x) => sum + of(x), 0), start = Date.parse('2026-12-07T00:00:00Z');
function fly(save, aircraft, from, to, now, trips) {
  const plan = planFor(world, save.fleet.find((a) => a.id === aircraft), save), used = new Set(save.timetables.flatMap((t) => t.legs.map((x) => x.n))), legs = fillWeek(plan, from, to, used, now).slice(0, trips), id = routeId(from, to), market = marketOf(world, from, to);
  const next = startWeek(save, { aircraft, legs, fares: { [id]: { ends: [from, to], fares: [from, to].map((c) => Math.round(market.fare(airportOf(world, c), now))) } } }, now, world); assert.equal(next.problem, undefined); return next.save;
}
let save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, start, { economy: { ...world.economy, startingCash: 1e8 }, version: 1 }), world);
world.leases.offers.slice(0, 2).forEach((o, i) => { save = leaseAircraft(save, o, `VH-TS${'AB'[i]}`, start, world.leases); });
save = fly(save, 1, 'MEL', 'HBA', start, 4); save = fly(save, 2, 'MEL', 'SYD', start);
const now = start + 12 * DAY, running = advance(save, now, world), zone = homeZone(world, running);

test('the network counts every flight a week once for each end', () => {
  const net = networkOf(running), week = add(running.timetables, (t) => add(t.legs, (x) => x.days.length));
  assert.equal(net.flights, week); assert.equal(add(net.airports, (a) => a.flights), 2 * week); assert.equal(net.airports[0].iata, 'MEL'); assert.equal(net.airports[0].routes.length, 2);
});
test('the map draws the routes flown now, and an empty flight only while it is in the air', () => {
  const has = (s, at, a, b) => linesOn(s, at).some((x) => x.join() === [a, b].sort().join()), empty = { id: 'e', aircraft: 1, number: 9001, from: 'PER', to: 'ADL', seats: 0, leavesAt: now + DAY, landsAt: now + DAY + 1000 }, sent = { ...running, flights: [...running.flights, empty] };
  assert.ok(has(running, now, 'MEL', 'HBA') && has(running, now, 'MEL', 'SYD')); assert.equal(has(sent, now, 'PER', 'ADL'), false, 'before it leaves'); assert.equal(has(sent, empty.leavesAt, 'PER', 'ADL'), true, 'in the air'); assert.equal(has(sent, empty.landsAt, 'PER', 'ADL'), false, 'after it lands');
  const stopped = { ...running, timetables: running.timetables.filter((t) => t.aircraft !== 1), flights: running.flights.filter((f) => f.aircraft !== 1 || f.landed) }; assert.ok(stopped.flights.some((f) => [f.from, f.to].includes('HBA'))); assert.equal(has(stopped, now, 'MEL', 'HBA'), false, 'a route that is flown no more'); assert.ok(has(stopped, now, 'MEL', 'SYD'));
});
test('every flight number is listed with the local times it really flies', () => {
  const list = numbersOf(world, running, now); assert.equal(list.length, add(running.timetables, (t) => t.legs.length));
  for (const x of list) { const f = running.flights.find((y) => y.number === x.n && !y.known); assert.equal(localAt(f.plannedLeavesAt, airportOf(world, x.from).zone).minutes, x.leaves); assert.equal(localAt(f.plannedLandsAt, airportOf(world, x.to).zone).minutes, x.lands); }
});
test('each flight is on exactly one day', () => {
  const today = localAt(now, zone).day, days = Array.from({ length: 60 }, (_, i) => today - 30 + i); assert.equal(add(days, (d) => flightsOnDay(running, d, zone).length), running.flights.length + running.cancelled.length);
});
test('what a flight is likely to make is what it makes, and a landed one is what it made', () => {
  const later = advance(running, now + 9 * DAY, world); let same = 0;
  for (const f of running.flights.filter((x) => !x.left && x.plannedLeavesAt < now + 8 * DAY)) { const real = flightById(later, f.id), guess = outlook(world, running, f); assert.equal(guess.sure, false); assert.equal(guess.sold, real.sold); assert.ok(Math.abs(guess.profit - real.profit) <= real.sales * 0.01 + 50, `${f.id} ${guess.profit} ${real.profit}`); same += 1; }
  assert.ok(same > 50); const done = running.flights.find((f) => f.landed); assert.deepEqual(outlook(world, running, done), { sold: done.sold, sales: done.sales, money: done.money, profit: done.profit, sure: true });
});
test('the parts of the weekly bills add up to the bills', () => {
  const week = running.flights.filter((f) => f.seats && f.day >= localAt(now, zone).day + 1 && f.day <= localAt(now, zone).day + 7), sums = week.map((f) => sharesOf(world, running, f));
  assert.ok(Math.abs(add(sums, (x) => x.leases) - add(running.fleet, (a) => a.weekly)) < week.length); assert.ok(Math.abs(add(sums, (x) => x.airports) - add(['MEL', 'HBA', 'SYD'], (c) => airportWeekly(world, airportOf(world, c)))) < 2 * week.length);
});
test('at break even the flight pays for itself and its part of the bills', () => {
  const f = running.flights.find((x) => !x.left && breakEven(world, running, x) !== null), even = breakEven(world, running, f), { sold, profit } = outlook(world, running, f), shares = sharesOf(world, running, f);
  assert.ok(even > 0 && even < 1); assert.equal(sold / f.seats > even, profit - shares.leases - shares.airports > 0);
});
test('selling starts at nothing and never goes down', () => {
  for (const f of running.flights.filter((x) => x.landed && x.seats).slice(0, 20)) { const line = sellingOf(world, f, 40).map(([, share]) => share); assert.equal(line.at(-1), f.sold / f.seats); line.forEach((x, i) => assert.ok(!i || x >= line[i - 1])); }
});
test('the flights before and after are the same aircraft, one after the other', () => {
  const f = running.flights.find((x) => x.aircraft === 2 && !x.left), { before, after, groundBefore, groundAfter } = besideOf(world, running, f); assert.equal(before.to, f.from); assert.equal(after.from, f.to); assert.ok(groundBefore.planned >= groundBefore.needs); assert.ok(groundAfter.planned >= groundAfter.needs);
});
test('results by flight number add up to every flight', () => {
  const all = resultsOf(world, running.flights.filter((f) => f.seats)), by = numbersOf(world, running, now).map((x) => resultsOf(world, running.flights.filter((f) => f.number === x.n)));
  assert.equal(add(by, (x) => x.profit), all.profit); assert.equal(add(by, (x) => x.flights), all.flights); assert.ok(all.onTime > 0 && all.onTime <= 1);
});
test('a flight that is late, losing or nearly empty is pointed out', () => {
  const f = { ...running.flights.find((x) => x.landed && x.seats), lateMinutes: 45, profit: -10, sold: 1 }; assert.deepEqual(flagsOf(world, running, f, now), ['late', 'loss', 'quiet']); assert.equal(stateOf(world, f, now), 'landed');
});
test('a new number is only for that flight, keeps its way back and what was sold, and the airline carries on', () => {
  const [leg] = running.timetables[0].legs, other = partnerOf(running.timetables[0].legs, leg), booked = running.flights.filter((f) => !f.landed && [leg.n, other.n].includes(f.number));
  assert.equal(numberProblem(world, running, leg.n, 0), 'range'); assert.equal(numberProblem(world, running, leg.n, running.timetables[1].legs[0].n), 'used'); assert.equal(numberProblem(world, running, leg.n, world.flying.emptyNumber), 'empty'); assert.equal(renumber(running, leg.n, 10000, now, world).problem, 'range');
  const was = JSON.stringify(running), { save: next, names } = renumber(running, leg.n, 742, now, world); assert.equal(JSON.stringify(running), was); assert.deepEqual([...names], [[leg.n, 742]]); const { legs } = next.timetables[0], moved = legs.find((x) => x.n === 742); assert.equal(partnerOf(legs, moved).n, other.n); assert.equal(partnerOf(legs, partnerOf(legs, moved)), moved); const back = renumber(next, other.n, 35, now, world).save.timetables[0].legs; assert.equal(partnerOf(back, back.find((x) => x.n === 742)).n, 35);
  for (const f of booked) { const to = names.get(f.number) ?? f.number, id = f.id.replace(String(f.number), String(to)), g = flightById(next, id); assert.equal(g.number, to); assert.deepEqual(bookedBy(world, g, now), bookedBy(world, f, now)); }
  assert.ok(isUsableSave(JSON.parse(JSON.stringify(next)), 1, world)); assert.equal(next.flights.filter((f) => f.landed && f.number === leg.n).length, running.flights.filter((f) => f.landed && f.number === leg.n).length);
  const later = advance(next, now + 14 * DAY, world), once = new Set(later.flights.map((f) => f.id)); assert.equal(once.size, later.flights.length); assert.ok(later.flights.some((f) => f.number === 742 && f.landed)); assert.ok(!later.flights.some((f) => f.number === leg.n && f.plannedLeavesAt > now));
  for (const f of later.flights.filter((x) => x.number === 742)) assert.ok(leg.days.includes(weekday(f.day)));
});
test('a route\'s weeks hold every flight that landed, also after old flights are packed away', () => {
  const later = advance(running, now + 40 * DAY, world), id = routeId('MEL', 'HBA'), weeks = routeWeeks(later, id, later.advancedTo, 12), all = routeTotals(weeks, 600), kept = later.flights.filter((f) => f.landed && f.route === id), old = later.days.filter((d) => d.route === id);
  assert.ok(old.length); assert.equal(weeks.length, 12); assert.equal(all.flights, kept.length + add(old, (d) => d.flights)); assert.equal(Math.round(all.profit), Math.round(add(kept, (f) => f.profit) + add(old, (d) => d.profit)));
  assert.ok(Math.abs(all.perSeatKm - all.perPassengerKm * all.load) < 1e-9); assert.equal(routeTotals(routeWeeks(later, 'AAA-BBB', later.advancedTo, 4), 600).load, null);
});
test('several flights can be numbered again at once, also over numbers they already had', () => {
  const list = numbersOf(world, running, now).map((x) => x.n), low = Math.min(...list), done = renumberAll(running, list, low + 200, now, world), after = numbersOf(world, done.save, now).map((x) => x.n); assert.equal(done.problem, undefined);
  assert.equal(new Set(after).size, list.length); assert.equal(Math.min(...after), low + 200); assert.ok(isUsableSave(JSON.parse(JSON.stringify(done.save)), 1, world)); assert.equal(new Set(done.save.flights.map((f) => f.id)).size, done.save.flights.length);
  const sold = (s) => add(s.flights.filter((f) => !f.landed), (f) => bookedBy(world, f, now).sold); assert.equal(sold(done.save), sold(running));
  assert.equal(numbersFrom(world, running, list, low + 2).problem, 'flown'); const fresh = { ...running, flights: running.flights.filter((f) => !f.landed) }, over = renumberAll(fresh, list, low + 2, now, world); assert.equal(over.problem, undefined); assert.equal(new Set(over.save.flights.map((f) => f.id)).size, over.save.flights.length);
  assert.equal(numbersFrom(world, running, [low], list.find((n) => n > low)).problem, 'used'); assert.equal(numbersFrom(world, running, list, world.flying.numbers.highest).problem, 'range');
});
test('what a route cost stays true after its flights are packed away, and everyone on it adds up to all its seats and passengers', () => {
  const later = advance(running, now + 40 * DAY, world), id = routeId('MEL', 'HBA'), weeks = routeWeeks(later, id, later.advancedTo, 12); assert.ok(weeks.every((w) => w.spent >= 0 && w.spent + w.profit >= w.sales - 12 * w.flights)); assert.ok(add(weeks, (w) => w.spent) > 0);
  const packed = { ...later, days: later.days.map(({ spent, ...d }) => d) }; assert.ok(routeWeeks(packed, id, later.advancedTo, 12).some((w) => w.spent === null));
  const route = running.routes.find((r) => r.id === id), week = forecast(world, running, { aircraft: 1, legs: running.timetables[0].legs, fares: { [id]: route } }, id, now), all = whoCarries(world, running, id, week, route.fares, now);
  assert.ok(all.length > 1 && all[0].own); for (const key of ['room', 'passengers']) assert.ok(Math.abs(add(all, (x) => x[key]) - 1) < 1e-6); assert.ok(all.every((x) => Object.values(x.cabins).every((v) => v > 0))); assert.ok(peopleIn(world, running, id, Math.floor(now / DAY)) > 0);
});
test('cancelling one flight takes its way back too, looks after everyone, and stays when the week is changed', () => {
  const at = now + 60 * 60 * 1000, base = advance(running, at, world), f = base.flights.find((x) => x.from === 'MEL' && !x.left && x.leavesAt > at + 3 * DAY), pair = goesWith(base, f.id); assert.equal(pair.length, 2); assert.equal(pair[1].to, 'MEL'); const had = add(pair, (x) => bookedBy(world, x, at).sold);
  const done = callOff(base, f.id, at, world); const { lost, moved: seatsFound, left, cost } = done.dropped, seated = (s) => add(s.flights.filter((x) => x.seats && !x.left), (x) => bookedBy(world, x, at).sold); assert.equal(lost, had); assert.equal(seatsFound + left, had); assert.ok(seatsFound > 0, 'some get a seat on another flight that day'); assert.equal(seated(base) - seated(done.save), left); assert.equal(Math.round(base.cash - done.save.cash), cost); assert.equal(cost, left * world.flying.droppedByChange.perPassenger); assert.deepEqual(callOff(base, f.id, at, world, true).dropped, done.dropped); assert.ok(pair.every((x) => !done.save.flights.some((y) => y.id === x.id) && done.save.cancelled.some((y) => y.id === x.id))); assert.ok(isUsableSave(JSON.parse(JSON.stringify(done.save)), 1, world));
  const week = done.save.timetables.find((x) => x.aircraft === f.aircraft), again = startWeek(done.save, { aircraft: week.aircraft, legs: week.legs, fares: {} }, at, world).save; assert.ok(!again.flights.some((x) => x.id === f.id));
  const numbered = renumber(done.save, f.number, 601, at, world).save, moved = pair.map((x) => done.save.cancelled.find((y) => y.id === x.id)); assert.ok(!numbered.flights.some((x) => x.day === f.day && x.number === 601)); assert.equal(moved.length, 2);
  const later = advance(done.save, f.leavesAt + 2 * DAY, world); assert.equal(later.cancelled.length, done.save.cancelled.length, 'nothing else is cancelled because of it'); assert.equal(callOff(base, base.flights.find((x) => x.landed).id, at, world).problem, 'back');
});
test('a flight says why people choose it, what it carries and who flies it', () => {
  const f = running.flights.find((x) => x.from === 'MEL' && x.to === 'HBA' && !x.left), look = appealOf(world, running, f), load = loadOf(world, running, f), hands = crewAndGates(world, running, f);
  assert.ok(look.reasons.length > 5 && look.reasons.every((r) => r.times > 0)); assert.ok(look.cabins.every((c) => c.likely <= c.seats + 1e-6 && c.booked <= c.likely + 1)); assert.ok(load.people > 0 && load.people + load.bags + load.freight <= load.most + 1); assert.ok(hands.pilots >= 2 && hands.crew >= 1);
  assert.ok(running.flights.filter((x) => x.landed && x.seats).slice(-3).every((x) => appealOf(world, running, x).cabins.length));
});
test('All Flights has every flying number once, and a first week that still waits to start says when', () => {
  assert.deepEqual(everyNumber(world, running, now), numbersOf(world, running, now)); const [first, second] = running.timetables, since = now + 2 * DAY;
  const waiting = { ...running, timetables: [first], queued: [{ ...second, since, cut: since }, { ...first, since, cut: since }] }, list = everyNumber(world, waiting, now);
  assert.equal(list.length, first.legs.length + second.legs.length); assert.equal(new Set(list.map((x) => x.n)).size, list.length);
  for (const x of list) assert.equal(x.starts, x.plane.id === second.aircraft ? since : undefined);
});
test('All Flights has the flights of weeks not started yet, as their numbers are taken too, and says who has a number', () => {
  const [first, second] = running.timetables, [a, b] = first.legs, more = { ...first, legs: first.legs.map((x) => (x === a ? { ...x, n: 7001 } : x)) }, save = { ...running, timetables: [first], queued: [], drafts: [{ ...second, fares: {} }, more] }, list = everyNumber(world, save, now), of = (n) => list.find((x) => x.n === n);
  assert.deepEqual(new Set(list.map((x) => x.n)), new Set([...first.legs, ...second.legs].map((x) => x.n).concat(7001))); assert.equal(new Set(list.map((x) => x.n)).size, list.length);
  assert.equal(of(a.n).draft, undefined); assert.equal(of(b.n).draft, undefined); assert.ok(of(7001).draft); assert.ok(second.legs.every((x) => of(x.n).draft));
  const [taken] = second.legs; assert.equal(numberProblem(world, save, a.n, taken.n), 'used'); assert.deepEqual(holderOf(save, taken.n), { leg: taken, aircraft: second.aircraft, starts: false }); assert.equal(holderOf(save, a.n).starts, true); assert.equal(holderOf(save, 8888), null);
  const { save: next } = renumber(save, taken.n, 7100, now, world); assert.ok(next.drafts[0].legs.some((x) => x.n === 7100)); assert.ok(!numberProblem(world, next, a.n, taken.n));
});
