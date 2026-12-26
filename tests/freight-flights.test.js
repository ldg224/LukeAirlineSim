// Flights with freight only, on an aircraft turned into a freighter: planned, flown, paid and shown like any other.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { craftOf } from '../sim/fleet.js';
import { hourlyUpkeep } from '../sim/maintenance.js';
import { coverFor } from '../sim/maintenance-plans.js';
import { maintenance } from '../sim/systems/maintenance.js';
import { advance, carries, marketOf, planFor, startWeek } from '../sim/live.js';
import { fillWeek } from '../sim/timetable.js';
import { airportOf, routeId } from '../sim/demand.js';
import { DAY } from '../sim/clock.js';
import { fillAll } from '../sim/systems.js';
import { freightOn, roomFor, spaceOn } from '../sim/cargo.js';
import { fullLoadKm, loadLimit, mostLoad } from '../sim/payload.js';
import { freighterOf } from '../sim/freighters.js';
import { crewAndGates, loadOf, numbersOf, outlook } from '../sim/network.js';
import { turnsAt } from '../sim/gates.js';
import { needOf } from '../sim/personnel.js';
import { forecast, weekByRoute } from '../sim/routes.js';
import { today, whileAway } from '../sim/summary.js';
import { flightResults, perSeat } from '../sim/finance.js';
import { routeRows } from '../sim/pricing.js';

const begun = Date.UTC(2027, 1, 9, 21), types = Object.keys(world.freighters.types), type = types[1], from = 'MEL', to = 'SYD', id = routeId(from, to);
const plane = (n, freighter, kind = type) => { const start = world.cabin.starts.find((s) => s.aircraft === kind), { id: _, ...cabin } = start; return { id: n, type: kind, registration: `VH-TS${'ABC'[n - 1]}`, at: from, built: begun - 4000 * DAY, hours: 1, cycles: 1, checkedAt: begun - 100 * DAY, engines: 'CFM56-7B', leasedAt: begun, deposit: 0, weekly: 0, bought: { price: 2e7 }, ...(freighter ? { freighter: { at: begun, price: 1 } } : { cabin }) }; };
const airline = (...fleet) => fillAll(world, { ...bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: from, colour: '#07402f' }, begun, { economy: world.economy, version: 1 }), world), cash: 9e8, nextAircraft: fleet.length + 1, fleet });
function flying(save, n, used = new Set()) { const ends = id.split('-'), own = save.fleet.find((a) => a.id === n), legs = fillWeek(planFor(world, own, save), from, to, used, begun), done = startWeek(save, { aircraft: n, legs, fares: { [id]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), begun)) } } }, begun, world); assert.ok(done.save, JSON.stringify(done.problems ?? done.problem)); return done.save; }
const numbers = (save) => new Set(save.timetables.flatMap((t) => t.legs.map((x) => x.n))), later = begun + 15 * DAY, near = (a, b, share) => assert.ok(Math.abs(a - b) <= Math.abs(b) * share, `${a} ${b}`);

test('a freighter flies freight only, earns money for it, and stays usable after closing and reopening', () => {
  const save = flying(airline(plane(1, true)), 1), after = advance(save, later, world), landed = after.flights.filter((f) => f.landed && f.freight); assert.ok(landed.length > 20);
  for (const f of landed) { assert.equal(f.seats, 0); assert.equal(f.sold, 0); assert.ok(carries(f)); assert.ok(f.money.freight > 0); assert.equal(f.money.tickets, undefined); assert.equal(f.money.service, undefined); assert.equal(Object.values(f.money).reduce((n, x) => n + x, 0), f.profit); }
  assert.ok(isUsableSave(JSON.parse(JSON.stringify(after)), 1, world));
  let steps = JSON.parse(JSON.stringify(save)); for (let at = begun + DAY; at <= later; at += DAY) steps = JSON.parse(JSON.stringify(advance(steps, at, world))); assert.equal(Math.round(steps.cash), Math.round(after.cash));
});
test('the forecast for a freighter is a real number, close to what it then makes', () => {
  const save = flying(airline(plane(1, true)), 1), [{ week }] = weekByRoute(world, save, begun); for (const x of [week.profit, week.low, week.high, ...Object.values(week.made), ...Object.values(week.sums)]) assert.ok(Number.isFinite(x), JSON.stringify(week.sums));
  const flown = advance(save, begun + 22 * DAY, world).flights.filter((f) => f.landed && f.freight && f.leavesAt >= begun + 8 * DAY), each = flown.reduce((n, f) => n + f.profit, 0) / flown.length, sure = Object.values(week.made).reduce((n, x) => n + x, 0) - Object.entries(week.sums).filter(([k]) => !['leases', 'airports'].includes(k)).reduce((n, [, x]) => n + x, 0); near(each, sure / week.flights, 0.2);
});
test('a freighter and a passenger aircraft share a route, and the passenger flights still carry people', () => {
  const alone = flying(airline(plane(1, false), plane(2, true)), 1), both = flying(alone, 2, numbers(alone)), a = weekByRoute(world, alone, begun)[0].week, b = weekByRoute(world, both, begun)[0].week;
  assert.equal(Math.round(a.sold), Math.round(b.sold)); assert.equal(a.seats, b.seats); assert.ok(b.flights > a.flights); assert.ok(b.made.freight > a.made.freight);
  const after = advance(both, later, world), people = after.flights.filter((f) => f.landed && f.seats); assert.ok(people.length && people.every((f) => !f.freight)); assert.ok(after.flights.some((f) => f.landed && f.freight));
});
test('Pricing lists a route once somebody can sit on it, and not when only a freighter flies it', () => {
  const alone = flying(airline(plane(1, true), plane(2, false)), 1); assert.equal(routeRows(world, alone, begun).length, 0);
  const [row] = routeRows(world, flying(alone, 2, numbers(alone)), begun); assert.equal(row.id, id); assert.ok(row.seats > 0 && row.cabins.length);
});
test('a freighter has its own room and load, and never carries more than either', () => {
  for (const kind of types) { const craft = craftOf(world, plane(1, true, kind)), f = freighterOf(world, kind); assert.equal(mostLoad(world, craft), f.payloadKg); assert.equal(loadLimit(world, craft, 1), f.payloadKg); assert.ok(loadLimit(world, craft, craft.rangeKm) < f.payloadKg); assert.ok(fullLoadKm(world, craft) > 0); assert.ok(roomFor(world, craft, 0, 1) <= f.payloadKg); }
  const save = flying(airline(plane(1, true)), 1), craft = craftOf(world, save.fleet[0]), x = freightOn(world, save, { craft, from, to, km: 700 }, 0); assert.ok(x.kg > 0 && x.kg <= x.room);
});
test('it takes no gate and no cabin crew, but is handled and flown by pilots', () => {
  const save = flying(airline(plane(1, true)), 1), f = save.flights.find((y) => y.freight), hands = crewAndGates(world, save, f); assert.ok(hands.pilots > 0); assert.equal(hands.crew, 0); assert.equal(hands.from, null);
  assert.equal(turnsAt(world, save, to, begun, begun + 7 * DAY).length, 0); const need = needOf(world, save, save.timetables); assert.equal(need.crew, 0); assert.ok(Object.values(need.pilots).some((n) => n > 0));
});
test('every summary counts its flights without counting seats it never had', () => {
  const save = advance(flying(airline(plane(1, true)), 1), later, world), now = save.advancedTo, day = today(save, now, airportOf(world, from).zone, 15), away = whileAway(save, now - 2 * DAY, now, 15), rows = flightResults(world, save, now, 7);
  assert.equal(day.load, null); assert.ok(away.landed > 0); assert.equal(away.empty.length, 0); assert.equal(away.passengers, 0); assert.ok(rows.length && rows.every((x) => Number.isFinite(x.cost) && Number.isFinite(x.shared))); assert.equal(perSeat(rows), null);
  const f = save.flights.find((y) => y.freight && !y.left), load = loadOf(world, save, f); assert.ok(load.freight > 0 && load.freight <= load.room); assert.equal(load.people, 0); assert.ok(Number.isFinite(outlook(world, save, f).profit)); assert.ok(numbersOf(world, save, now).length);
  assert.ok(spaceOn(world, save, f.from, f.to, f.day, now).direct.some((x) => x.flight?.id === f.id));
});
test('loading takes longer for a bigger freighter, and longer than turning a passenger aircraft around', () => {
  const minutes = (kind, freighter) => { const own = plane(1, freighter, kind), save = airline(own); return planFor(world, own, save).ground({ from: to, to: from }, { from, to }); }, all = types.map((kind) => ({ kind, m3: freighterOf(world, kind).m3, ...minutes(kind, true) }));
  assert.ok(minutes(type, true).minutes > minutes(type, false).minutes); for (const x of all) { assert.ok(x.minutes >= 60 && x.minutes <= 240, `${x.kind} ${x.minutes}`); assert.ok(!x.jobs.some((j) => /Passenger|Clean|Food|Bags/.test(j.name))); }
  const most = all.reduce((a, b) => (b.m3 > a.m3 ? b : a)); assert.ok(all.every((x) => x.minutes <= most.minutes));
});
test('it costs as much upkeep as the same aircraft with its usual seats, and has faults like any other', () => {
  const each = types.map((kind) => { const craft = craftOf(world, plane(1, true, kind)), cost = hourlyUpkeep(world, craft); assert.equal(cost, hourlyUpkeep(world, { ...craft, freight: false, seats: craft.typicalSeats })); return { seats: craft.typicalSeats, cost }; }).sort((a, b) => a.seats - b.seats);
  assert.ok(each.at(-1).cost > each[0].cost); const save = flying(airline(plane(1, true)), 1), flight = save.flights.find((f) => f.freight), always = { ...world, maintenance: { ...world.maintenance, faults: { ...world.maintenance.faults, chance: [[0, 1], [1, 1]] } } };
  assert.equal(maintenance.holds(always, save, save.fleet[0], flight).why, world.maintenance.faults.why); assert.equal(maintenance.holds(always, save, save.fleet[0], { ...flight, freight: undefined }), null);
});
test('a spare freighter never stands in for a passenger flight, even one with nobody booked', () => {
  const spareIs = (freighter) => { const save = flying(airline(plane(1, false), plane(2, freighter)), 1); save.maintenance.spares = [{ aircraft: 2, iata: from }]; const flight = { ...save.flights.find((f) => f.seats && f.from === from), sold: 0 }; return coverFor(world, save, flight, begun)?.id ?? null; };
  assert.equal(spareIs(false), 2); assert.equal(spareIs(true), null);
});
test('the forecast before a week starts is the one it has once started, for freighters and for passenger aircraft', () => {
  const planOf = (save, n, used) => { const ends = id.split('-'); return { aircraft: n, legs: fillWeek(planFor(world, save.fleet.find((a) => a.id === n), save), from, to, used, begun), fares: { [id]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), begun)) } } }; };
  const same = (save, plan, what) => { const was = forecast(world, save, plan, id, begun), done = startWeek(save, plan, begun, world); assert.ok(done.save, what); const all = weekByRoute(world, done.save, begun); if (!plan.legs.length) { assert.equal(was.made.freight ?? 0, all.filter((x) => x.route.id === id).reduce((n, x) => n + (x.week.made.freight ?? 0), 0), what); return done.save; }
    const is = all.find((x) => x.route.id === id).week; for (const key of ['freight', 'tickets']) near(was.made[key] ?? 0, is.made[key] ?? 0, 1e-9); near(was.profit, is.profit, 1e-9); assert.ok(was.flights > 2, what); return done.save; };
  for (const kind of types) same(airline(plane(1, true, kind)), planOf(airline(plane(1, true, kind)), 1, new Set()), kind);
  const one = same(airline(plane(1, false), plane(2, true), plane(3, false)), planOf(airline(plane(1, false)), 1, new Set()), 'passengers'), two = same(one, planOf(one, 2, numbers(one)), 'a freighter beside it'), three = same(two, planOf(two, 3, numbers(two)), 'a third');
  // A week that already flies: fewer flights, and then none.
  const mine = three.timetables.find((t) => t.aircraft === 2), { fares } = planOf(three, 2, new Set()), fewer = { aircraft: 2, fares, legs: mine.legs.map((x) => ({ ...x, days: x.days.slice(0, 3) })) }, a = forecast(world, three, fewer, id, begun), all = forecast(world, three, { ...fewer, legs: mine.legs }, id, begun);
  near(all.made.freight, weekByRoute(world, three, begun).find((x) => x.route.id === id).week.made.freight, 1e-9); assert.ok(a.made.freight < all.made.freight); const none = forecast(world, three, { ...fewer, legs: [] }, id, begun); assert.ok(none.made.freight > 0 && none.made.freight < all.made.freight);
});
