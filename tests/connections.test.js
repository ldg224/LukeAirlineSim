// People who change planes: which trips count, how many people make them, and that they only ever fill seats nobody else wants.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { fillWeek } from '../sim/timetable.js';
import { advance, bookedBy, callOff, marketOf, planFor, startWeek, tripsWith } from '../sim/live.js';
import { airportOf, headCharges, marketFor, routeId } from '../sim/demand.js';
import { DAY, HOUR, MINUTE } from '../sim/clock.js';
import { changeMs, fareInTrip, joinUp, longestKm, tripsFrom } from '../sim/connections.js';
import { meetings, weekByRoute } from '../sim/routes.js';
import { usualTimes } from '../sim/service.js';

const add = (list, of) => list.reduce((sum, x) => sum + of(x), 0), start = Date.parse('2026-12-07T00:00:00Z');
// One aircraft on each route, all from the same kind.
function airline(routes, inWorld = world, cheaper = 1) {
  let save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, start, { economy: { ...world.economy, startingCash: 1e9 }, version: 1 }), inWorld);
  save = leaseAircraft(save, world.leases.offers.find((o) => o.id === 'a220-asp'), 'VH-TSA', start, world.leases); save.fleet = routes.map(([from], i) => ({ ...structuredClone(save.fleet[0]), id: i + 1, registration: `VH-TS${'ABCDEF'[i]}`, at: from })); save.nextAircraftId = routes.length + 1;
  routes.forEach(([from, to], i) => {
    const used = new Set(save.timetables.flatMap((t) => t.legs.map((x) => x.n))), legs = fillWeek(planFor(inWorld, save.fleet[i], save), from, to, used, start), id = routeId(from, to), market = marketOf(inWorld, from, to);
    const next = startWeek(save, { aircraft: i + 1, legs, fares: { [id]: { ends: [from, to], fares: [from, to].map((c) => Math.round(market.fare(airportOf(inWorld, c), start) * cheaper)) } } }, start, inWorld); assert.equal(next.problem, undefined); save = next.save;
  });
  return save;
}
const HUB = [['MEL', 'HBA'], ['MEL', 'ADL'], ['MEL', 'SYD']], without = { ...world, connections: { ...world.connections, mostFlights: 1 } }, now = start + 20 * DAY, hub = advance(airline(HUB), now, world), landed = (s) => s.flights.filter((f) => f.landed && f.seats);
const flight = (id, from, to, leaves, lands, more = {}) => ({ id, from, to, km: marketOf(world, from, to).km, abroad: false, day: 0, leavesAt: leaves * HOUR, landsAt: lands * HOUR, ...more }), ways = (list, first = list[0]) => tripsFrom(world, 'AU', list, [first]).map((w) => w.map((f) => f.id).join());

test('a trip leaves time to change, and more when a flight crosses a border', () => {
  const { inside, abroad } = world.connections.leastMinutes, one = flight('a', 'HBA', 'MEL', 1, 2), after = (minutes, more) => flight('b', 'MEL', 'ADL', 2 + minutes / 60, 4, more);
  assert.deepEqual(ways([one, after(inside)]), ['a,b']); assert.deepEqual(ways([one, after(inside - 1)]), []); assert.deepEqual(ways([one, after(inside, { abroad: true })]), []); assert.equal(changeMs(world, one, after(0, { abroad: true })), abroad * MINUTE);
});
test('a trip never goes too far around, back where it started or on for more flights than allowed', () => {
  const { shortKm, longKm, shortTimes, longTimes } = world.connections.detour; assert.equal(longestKm(world, shortKm), shortKm * shortTimes); assert.ok(Math.abs(longestKm(world, longKm * 2) - longKm * 2 * longTimes) < 1e-6);
  assert.deepEqual(ways([flight('a', 'HBA', 'PER', 1, 5), flight('b', 'PER', 'MEL', 7, 11)]), []); assert.deepEqual(ways([flight('a', 'HBA', 'MEL', 1, 2), flight('b', 'MEL', 'HBA', 3, 4)]), []);
  const long = [flight('a', 'HBA', 'MEL', 1, 2), flight('b', 'MEL', 'ADL', 3, 4), flight('c', 'ADL', 'PER', 5, 8)]; assert.ok(ways(long).includes('a,b,c')); assert.ok(!tripsFrom({ ...world, connections: { ...world.connections, mostFlights: 2 } }, 'AU', long, [long[0]]).some((w) => w.length > 2));
  assert.deepEqual(ways([flight('a', 'HBA', 'MEL', 1, 2), flight('b', 'MEL', 'ADL', 2 + world.connections.longestHours, 4 + world.connections.longestHours)]), []);
});
test('of two trips that end on the same flight, people take the one that leaves later', () => {
  const list = [flight('a', 'HBA', 'MEL', 1, 2), flight('b', 'HBA', 'MEL', 4, 5), flight('c', 'MEL', 'ADL', 6, 7)]; assert.deepEqual(tripsFrom(world, 'AU', list, list.slice(0, 2)).map((w) => w.map((f) => f.id).join()), ['b,c']);
});
test('an airline with nowhere to change earns the same as before, to the dollar', () => {
  const plan = [['MEL', 'HBA']], one = advance(airline(plan), now, world), other = advance(airline(plan, without), now, without); assert.equal(one.cash, other.cash); assert.deepEqual(one.flights, other.flights);
});
const keeping = (usual) => ({ ...world, connections: { ...world.connections, hold: { ...world.connections.hold, usual } } }), none = keeping('off');
test('with no seats held, people who change planes only fill seats nobody else wants, and pay less than two tickets', () => {
  const hub = advance(airline(HUB, none), now, none), plain = advance(airline(HUB, without), now, without), before = new Map(plain.flights.map((f) => [f.id, f])); assert.ok(add(landed(hub), (f) => f.joined ?? 0) > 0); assert.ok(add(landed(plain), (f) => f.joined ?? 0) === 0);
  for (const f of landed(hub)) { const was = before.get(f.id); assert.ok(f.sold <= f.seats); assert.ok(Math.abs(f.sold - (f.joined ?? 0) - was.sold) <= 1, f.id); assert.ok(f.sales >= was.sales - f.fare); if (f.joined > 2) assert.ok((f.sales - was.sales) / f.joined < f.fare); }
  const gain = hub.cash / plain.cash; assert.ok(gain > 1 && gain < 1.1);
});
test('it is the same however often the airline is brought forward, and the save stays usable', () => {
  let small = airline(HUB); for (let at = start; at < now; at += 7 * HOUR) small = advance(small, at, world); small = advance(small, now, world);
  assert.equal(small.cash, hub.cash); assert.deepEqual(small.flights, hub.flights); assert.ok(isUsableSave(JSON.parse(JSON.stringify(hub)), 1, world)); assert.ok(!isUsableSave({ ...hub, flights: hub.flights.map((f) => (f.join ? { ...f, join: { want: 'x' } } : f)) }, 1, world));
});
test('a new route brings people to the flights it meets, and those booked keep their seats', () => {
  const two = advance(airline(HUB.slice(0, 1)), now, world), plane = { ...structuredClone(hub.fleet[1]), at: 'MEL' }, more = { ...two, fleet: [...two.fleet, plane], nextAircraftId: 3 }, week = hub.timetables.find((t) => t.aircraft === 2), id = routeId('MEL', 'ADL');
  assert.ok(two.flights.every((f) => !f.join)); const next = startWeek(more, { aircraft: 2, legs: week.legs, fares: { [id]: hub.routes.find((r) => r.id === id) } }, now, world).save, mine = (s) => s.flights.filter((f) => f.aircraft === 1 && !f.left);
  assert.ok(mine(next).some((f) => f.join?.want > 0)); for (const f of mine(two)) assert.equal(bookedBy(world, next.flights.find((x) => x.id === f.id), now).sold, bookedBy(world, f, now).sold);
  const f = mine(next).find((x) => x.from === 'HBA' && x.join?.want > 1), trips = tripsWith(world, next, f); assert.ok(Math.abs(add(trips, (t) => t.people) - f.join.want) < 0.01); assert.ok(trips.every((t) => t.way.some((x) => x.id === f.id)));
  const off = callOff(next, f.id, now, world); assert.equal(off.problem, undefined); assert.ok(!off.save.flights.some((x) => x.id === f.id));
});
test('a flight number lists what it meets, with how long there is to change', () => {
  const f = hub.flights.find((x) => x.from === 'MEL' && x.to === 'ADL' && !x.left), { before, after } = meetings(world, hub, f.number, now), least = world.connections.leastMinutes.inside; assert.ok(before.length && !after.some((r) => r.people > 0 && r.to === 'MEL'));
  for (const r of before) { assert.notEqual(r.from, 'ADL'); assert.equal(r.to, 'MEL'); if (r.short) { assert.ok(r.short <= world.connections.nearMissMinutes); assert.equal(r.people, 0); } else { assert.ok(r.wait >= least); assert.ok(r.people > 0); } }
  const [day] = before[0].days, one = meetings(world, hub, f.number, now, { day }); assert.ok(one.before.every((r) => r.days.length === 1 && r.days[0] === day)); assert.ok(add(weekByRoute(world, hub, now), (r) => r.week.changing) > 0);
});
test('the discount on a trip comes off the fare, never off what airports and governments charge', () => {
  const home = { from: 'MEL', abroad: false, leavesAt: start }, away = { ...home, abroad: true }, off = 1 - world.connections.discountPercent / 100, charges = headCharges(world, airportOf(world, 'MEL'), true, start);
  assert.equal(fareInTrip(world, home, 200), 200 * off); assert.ok(Math.abs(fareInTrip(world, away, 500) - (charges + (500 - charges) * off)) < 1e-9); assert.equal(fareInTrip(world, away, charges / 2), charges / 2);
});
test('people would rather fly direct than change planes, wherever somebody flies direct', () => {
  const at = (h) => start + h * HOUR, leg = (n, from, to, leaves, lands) => ({ n, id: `${n}`, from, to, day: Math.floor(start / DAY), leavesAt: at(leaves), landsAt: at(lands), leaves: 60 * 9, lands: 60 * 12, km: 1, abroad: false, pay: 0, times: 1, fare: 200, cabins: [{ id: 'economy', seats: 100, share: 1, fare: 200 }] }), flights = [leg(1, 'HBA', 'MEL', 0, 1), leg(2, 'MEL', 'SYD', 3, 4)];
  const people = (rivalFlightsAWeek, changeTimes) => { const w = { ...world, connections: { ...world.connections, changeTimes } }, market = { ...marketFor(world, airportOf(world, 'HBA'), airportOf(world, 'SYD')), rivalFlightsAWeek, rivalHours: 2 }; return add(joinUp(w, 'AU', { flights, firsts: flights, straight: () => ({ market, usual: 300, mine: [] }), room: () => ({ economy: 1e6 }) }).trips, (t) => t.want); };
  assert.ok(people(20, 0.1) < people(20, 1) / 5); assert.ok(people(20, 0.1) > 0); assert.ok(Math.abs(people(0, 0.1) - people(0, 1)) < 1e-6);
});
// Two flights that meet, with the cabins and seats asked for, on a trip nobody flies direct.
function cabinTrip(first, second = first, fares = {}) {
  const prices = { economy: 200, business: Math.round(200 * usualTimes(world, 'business', 'HBA', 'MEL')), ...fares }, leg = (id, from, to, leaves, seats) => ({ n: id, id, from, to, day: Math.floor(start / DAY), leavesAt: start + leaves * HOUR, landsAt: start + (leaves + 1) * HOUR, leaves: 540, lands: 600, km: 1, abroad: false, pay: 0, times: 1, fare: 200, cabins: Object.keys(seats).map((k) => ({ id: k, seats: seats[k], fare: prices[k] })) });
  const flights = [leg('a', 'HBA', 'MEL', 0, first), leg('b', 'MEL', 'SYD', 3, second)], market = { ...marketFor(world, airportOf(world, 'HBA'), airportOf(world, 'SYD')), rivalFlightsAWeek: 0 };
  return joinUp(world, 'AU', { flights, firsts: flights, straight: () => ({ market, usual: 300, mine: [] }), room: (f) => Object.fromEntries(f.cabins.map((c) => [c.id, c.seats])) });
}
const part = (fare) => fare * (1 - world.connections.discountPercent / 100), roomy = { business: 1000, economy: 1000 };
test('people who change planes take premium cabins too, and pay that cabin’s fare', () => {
  const { trips: [t], on } = cabinTrip(roomy), x = on.get('a'), business = Math.round(200 * usualTimes(world, 'business', 'HBA', 'MEL'));
  assert.ok(x.by.business.want > 0 && x.by.economy.want > x.by.business.want); assert.ok(Math.abs(x.by.business.want + x.by.economy.want - x.want) < 1e-9); assert.ok(Math.abs(x.by.business.each - part(business)) < 1e-9); assert.ok(Math.abs(x.by.economy.each - part(200)) < 1e-9); assert.ok(x.each > part(200)); assert.ok(Math.abs(t.people - t.want) < 1e-9);
});
test('a full Economy no longer keeps them out of empty Business seats', () => {
  const { on } = cabinTrip({ business: 1000, economy: 0 }); assert.ok(on.get('a').want > 0); assert.deepEqual(Object.keys(on.get('a').by), ['business']);
});
test('they sit in Economy on the flight that has no Business, and a sold out Business steps some of them back', () => {
  const mixed = cabinTrip(roomy, { economy: 1000 }).on; assert.ok(mixed.get('a').by.business.want > 0); assert.equal(mixed.get('b').by, undefined); assert.ok(Math.abs(mixed.get('a').want - mixed.get('b').want) < 1e-9);
  const open = cabinTrip(roomy).trips[0], shut = cabinTrip({ business: 0, economy: 1000 }).trips[0]; assert.ok(shut.people < open.people && shut.people > open.want * 0.8); assert.ok(!shut.seated[0].get('business'));
});
test('a dearer Business loses some of them', () => {
  const usual = cabinTrip(roomy).on.get('a').by.business.want, dear = cabinTrip(roomy, roomy, { business: 900 }).on.get('a').by.business.want; assert.ok(dear < usual / 2);
});
// Two full flights, or one, with people who only want each: locals is how many of the 100 seats they fill on each.
function fullTrip(locals, hold, fares = [200, 200]) {
  const leg = (id, from, to, leaves, fare) => ({ n: id, id, from, to, day: Math.floor(start / DAY), leavesAt: start + leaves * HOUR, landsAt: start + (leaves + 1) * HOUR, leaves: 540, lands: 600, km: 1, abroad: false, pay: 0, times: 1, fare, cabins: [{ id: 'economy', seats: 100, fare }] });
  const flights = [leg('a', 'HBA', 'MEL', 0, fares[0]), leg('b', 'MEL', 'SYD', 3, fares[1])], market = { ...marketFor(world, airportOf(world, 'HBA'), airportOf(world, 'SYD')), rivalFlightsAWeek: 0 };
  return joinUp(world, 'AU', { hold, flights, firsts: flights, straight: () => ({ market, usual: 300, mine: [] }), room: (f) => ({ economy: 100 - locals[flights.findIndex((x) => x.id === f.id)] }) });
}
test('a seat is held for a trip that pays more than the local fare it turns away', () => {
  assert.equal(fullTrip([100, 0], null).on.size, 0); const { on, trips: [t] } = fullTrip([100, 0], 0); assert.ok(t.people > 0); assert.ok(Math.abs(on.get('a').out.economy - t.people) < 1e-9); assert.equal(on.get('b').out, undefined);
});
test('no seat is held when both flights are full, as two local fares pay more than one trip', () => { assert.equal(fullTrip([100, 100], 0).on.size, 0); });
test('a trip into a much longer flight can be worth turning someone away from both', () => { assert.equal(fullTrip([100, 100], 0, [900, 900]).on.size, 0); assert.ok(fullTrip([100, 0], 0.2, [100, 900]).on.get('a').out.economy > 0); assert.equal(fullTrip([100, 0], 0.2, [900, 100]).on.size, 0); });
test('empty seats are used before anyone is turned away, and the margin decides the close calls', () => {
  const some = fullTrip([99.5, 0], 0), t = some.trips[0]; assert.ok(Math.abs(some.on.get('a').want - some.on.get('a').out.economy - 0.5) < 1e-9); assert.ok(t.people <= t.want + 1e-9); assert.equal(fullTrip([100, 0], 5).on.size, 0);
});
test('with seats held a full flight carries more connecting people, never more people than seats, and keeps those booked', () => {
  const every = keeping('any'), cheap = (w) => advance(airline(HUB, w, 0.6), now, w), off = cheap(none), any = cheap(every);
  assert.ok(add(landed(any), (f) => f.joined ?? 0) >= add(landed(off), (f) => f.joined ?? 0)); for (const f of landed(any)) assert.ok(f.sold <= f.seats && (f.joined ?? 0) <= f.sold, f.id); assert.ok(isUsableSave(JSON.parse(JSON.stringify(any)), 1, world)); assert.ok(isUsableSave({ ...any, pricing: { ...any.pricing, hold: 'off' } }, 1, world)); assert.ok(!isUsableSave({ ...any, pricing: { ...any.pricing, hold: 'x' } }, 1, world));
});
test('a Business that is better for its price draws more of the people changing', () => {
  const at = (feels) => { const prices = { economy: 200, business: Math.round(200 * usualTimes(world, 'business', 'HBA', 'MEL')) }; const mk = (id, from, to, leaves) => ({ n: id, id, from, to, day: Math.floor(start / DAY), leavesAt: start + leaves * HOUR, landsAt: start + (leaves + 1) * HOUR, leaves: 540, lands: 600, km: 1, abroad: false, pay: 0, times: 1, fare: 200, cabins: [{ id: 'business', seats: 1000, fare: prices.business, feels }, { id: 'economy', seats: 1000, fare: 200, feels: 200 }] }); const flights = [mk('a', 'HBA', 'MEL', 0), mk('b', 'MEL', 'SYD', 3)], market = { ...marketFor(world, airportOf(world, 'HBA'), airportOf(world, 'SYD')), rivalFlightsAWeek: 0 }; return joinUp(world, 'AU', { flights, firsts: flights, straight: () => ({ market, usual: 300, mine: [] }), room: () => ({ business: 1000, economy: 1000 }) }).on.get('a').by.business.want; };
  assert.ok(at(180) > at(200) && at(200) > at(230));
});
