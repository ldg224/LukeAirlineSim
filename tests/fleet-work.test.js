import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { craftOf } from '../sim/fleet.js';
import { act, advance, startWeek, planFor, marketOf } from '../sim/live.js';
import { fillWeek } from '../sim/timetable.js';
import { airportOf, routeId } from '../sim/demand.js';
import { DAY } from '../sim/clock.js';
import { leaseEnd, usedOn } from '../sim/aircraft-market.js';
import { takeUsed } from '../sim/systems/orders.js';
import { equipmentFor, withEquipment } from '../sim/equipment.js';
import { flightsOnRoute, savedOnRoute, savedWeek } from '../sim/new-flight.js';
import { weekProblems } from '../sim/routes.js';
import { availabilityOf, extendLease, ferry, historyOf, isFerrying, longerLease, numbersFor, refit, refitQuote, rename, routeCheck, setNumber, setNumbers } from '../sim/fleet-work.js';

const begun = Date.UTC(2027, 1, 9, 21), offer = world.leases.offers.find((o) => o.id === 'a220-asp');
const airline = () => ({ ...leaseAircraft(bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, begun, { economy: world.economy, version: 1 }), world), offer, 'VH-TSA', begun, world.leases), cash: 5e7 });
const does = (save, run, now = begun, system = 'orders') => act(save, now, world, system, (_, copy, out) => run(copy, out)), id = 1, sound = (save) => assert.ok(isUsableSave(JSON.parse(JSON.stringify(save)), 1, world));
function flying() { const save = airline(), [plane] = save.fleet, route = routeId('MEL', 'HBA'), ends = route.split('-'), legs = fillWeek(planFor(world, plane, save), 'MEL', 'HBA', new Set(), begun); return startWeek(save, { aircraft: plane.id, legs, fares: { [route]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), begun)) } } }, begun, world).save; }

test('an aircraft is free, busy or flying a week, and says when', () => {
  const save = airline(), [plane] = save.fleet; assert.equal(availabilityOf(world, save, plane, begun).state, 'now'); assert.equal(availabilityOf(world, save, { ...plane, readyAt: begun + 3 * DAY }, begun).state, 'soon'); assert.equal(availabilityOf(world, save, { ...plane, readyAt: begun + 30 * DAY }, begun).state, 'later');
  const busy = flying(); assert.equal(availabilityOf(world, busy, busy.fleet[0], begun).state, 'working');
});
test('a week that was planned and never started is told apart from a free aircraft, until it starts or is cleared', () => {
  const save = airline(), [plane] = save.fleet, route = routeId('MEL', 'HBA'), legs = fillWeek(planFor(world, plane, save), 'MEL', 'HBA', new Set(), begun), kept = { ...save, drafts: [{ aircraft: plane.id, legs, fares: {} }] };
  assert.equal(savedWeek(save, plane.id), null); assert.equal(savedWeek(kept, plane.id).legs, legs); assert.equal(flightsOnRoute(kept, route).length, 0);
  assert.equal(savedOnRoute(kept, route).reduce((n, x) => n + (x.back ? 2 : 1), 0), legs.length); assert.equal(savedOnRoute(kept, routeId('MEL', 'SYD')).length, 0);
  const busy = flying(); busy.drafts = kept.drafts; assert.equal(savedWeek(busy, plane.id), null); assert.equal(savedOnRoute(busy, route).length, 0);
  assert.equal(savedWeek({ ...kept, drafts: [{ aircraft: plane.id, legs: [], fares: {} }] }, plane.id), null);
});
test('a longer lease costs what it said, and never past the limit', () => {
  const save = airline(), [plane] = save.fleet, next = longerLease(world, plane, 3, begun), done = does(save, (s, out) => extendLease(world, s, out, id, 3, begun)); assert.equal(done.problem, undefined);
  const [now] = done.save.fleet; assert.equal(save.cash - done.save.cash, next.due); assert.equal(now.weekly, next.weekly); assert.equal(leaseEnd(world, now), next.until); assert.ok(next.until > leaseEnd(world, plane)); sound(done.save);
  let s = done.save, many = 0; for (;;) { const more = does(s, (c, out) => extendLease(world, c, out, id, 5, begun)); if (more.problem) { assert.equal(more.problem.kind, 'long'); break; } s = more.save; assert.ok(++many < 5); }
  assert.equal(does({ ...save, cash: -1 }, (c, out) => extendLease(world, c, out, id, 5, begun)).problem?.kind, longerLease(world, plane, 5, begun).due ? 'cash' : undefined);
});
test('an empty flight moves a free aircraft, and is refused when it cannot go', () => {
  const save = airline(), done = does(save, (s, out) => ferry(world, s, out, id, 'HBA', begun)), after = advance(done.save, begun + 2 * DAY, world); assert.equal(after.fleet[0].at, 'HBA'); assert.ok(Math.abs(save.cash - after.cash - done.answer.cost) < save.cash * 0.01);
  assert.equal(does(save, (s, out) => ferry(world, s, out, id, save.fleet[0].at, begun)).problem.kind, 'reach'); assert.equal(does(flying(), (s, out) => ferry(world, s, out, id, 'SYD', begun)).problem.kind, 'week');
});
test('a new registration changes nothing that is flying, and two aircraft never share a name or number', () => {
  const save = flying(), later = begun + 5 * DAY, was = advance(save, later, world), done = does(save, (s) => rename(world, s, id, 'ABC', later) , later, 'seats'); assert.equal(done.save.fleet[0].registration, 'VH-ABC'); assert.equal(done.save.cash, was.cash); assert.deepEqual(done.save.flights, was.flights); sound(done.save);
  assert.equal(does(save, (s) => rename(world, s, id, 'A', later), later, 'seats').problem.kind, 'letters');
  const two = does(save, (s, out) => takeUsed(world, s, out, { id: usedOn(world, s, later).find((x) => !x.offer).id, finance: 'lease', years: 5, letters: 'TSB' }, later), later).save; assert.deepEqual(numbersFor(world, two, [1, 2], 'T7-', 1), ['T7-01', 'T7-02']);
  const one = does(two, (s) => setNumber(world, s, 1, 'T7-01'), later, 'seats').save; assert.equal(does(one, (s) => setNumber(world, s, 2, 'T7-01'), later, 'seats').problem.kind, 'used'); assert.deepEqual(does(one, (s) => setNumbers(world, s, [2], 'T7-', 1), later, 'seats').save.fleet[1].number, 'T7-02'); assert.equal(does(one, (s) => setNumbers(world, s, [2], 'MUCH-TOO-LONG', 1), later, 'seats').problem.kind, 'length');
});
test('winglets save fuel and tanks add range, for the price shown', () => {
  let save = airline(); const x = usedOn(world, save, begun).find((u) => { const can = equipmentFor(world, u.type); return can.winglets && can.tanks; }); assert.ok(x); save = does(save, (s, out) => takeUsed(world, s, out, { id: x.id, finance: 'lease', years: 5, letters: 'TSB' }, begun)).save;
  const [, plane] = save.fleet, was = craftOf(world, plane), ask = { engines: plane.engines, winglets: true, tanks: 2 }, quote = refitQuote(world, save, plane, ask, begun), done = does(save, (s, out) => refit(world, s, out, plane.id, ask, begun), begun, 'maintenance'); assert.equal(done.problem, undefined); assert.equal(save.cash - done.save.cash, quote.cost); sound(done.save);
  const now = craftOf(world, done.save.fleet[1]); assert.ok(now.fuelKgPerKm < was.fuelKgPerKm); assert.ok(now.rangeKm > was.rangeKm); assert.equal(done.save.fleet[1].readyAt, quote.readyAt); assert.equal(historyOf(world, done.save, done.save.fleet[1]).list[0].kind, 'refitted');
  assert.equal(does(done.save, (s, out) => refit(world, s, out, plane.id, { ...ask, winglets: false }, begun + 30 * DAY), begun + 30 * DAY, 'maintenance').problem.kind, 'type'); assert.equal(does(save, (s, out) => refit(world, s, out, plane.id, { ...ask, tanks: 9 }, begun), begun, 'maintenance').problem.kind, 'type');
  assert.equal(does(save, (s, out) => refit(world, s, out, 1, { engines: save.fleet[0].engines, winglets: true, tanks: 0 }, begun), begun, 'maintenance').problem.kind, 'type');
});
test('an aircraft without extras is exactly as it was, and every type listed is real', () => {
  const facts = { fuelKgPerKm: 3, rangeKm: 5000 }; assert.equal(withEquipment(world, facts, 'a320-200', {}), facts);
  for (const kind of ['winglets', 'tanks']) for (const type of Object.keys(world.equipment[kind].types)) assert.ok(world.aircraftTypes.types.some((t) => t.id === type), type);
  const craft = craftOf(world, airline().fleet[0]), trip = planFor(world, airline().fleet[0], airline()).trip('MEL', 'HBA'); assert.equal(routeCheck(world, craft, trip).can, true); assert.equal(routeCheck(world, { ...craft, rangeKm: 10 }, trip).can, false);
});
test('an empty flight too long for one go lands for fuel, and costs all of its parts', () => {
  const save = airline(), [plane] = save.fleet, go = (to) => does(save, (s, out) => ferry(world, s, out, id, to, begun)), far = world.airports.map((a) => a.iata).filter((iata) => iata !== plane.at).map((iata) => ({ iata, km: planFor(world, plane, save).trip(plane.at, iata).km })).sort((a, b) => b.km - a.km).map((x) => ({ ...x, done: go(x.iata) })).find((x) => !x.done.problem);
  assert.ok(far.km > craftOf(world, plane).rangeKm, `${far.iata} ${far.km}`); const { flight, cost } = far.done.answer; assert.ok(flight.stops.length); assert.equal(cost, flight.cost); assert.equal(flight.legs.length, flight.stops.length + 1);
  const after = advance(far.done.save, flight.landsAt + DAY, world); assert.equal(after.fleet[0].at, far.iata); sound(after);
});
test('extra tanks can’t come out while a week needs them, running or waiting, and a week already too far is left alone', () => {
  let save = airline(); const x = usedOn(world, save, begun).find((u) => equipmentFor(world, u.type).tanks), most = equipmentFor(world, x.type).tanks.most, later = begun + 40 * DAY; save = does(save, (s, out) => takeUsed(world, s, out, { id: x.id, finance: 'lease', years: 5, letters: 'TSB' }, begun)).save;
  const plain = craftOf(world, save.fleet[1]).rangeKm, tanks = (s, n, now, engines = s.fleet[1].engines) => does(s, (c, out) => refit(world, c, out, 2, { engines, winglets: Boolean(c.fleet[1].winglets), tanks: n }, now), now, 'maintenance');
  save = tanks(save, most, begun).save; const plane = save.fleet[1], reach = craftOf(world, plane).rangeKm, week = (s, to, from = 0) => { const id = routeId('MEL', to), ends = id.split('-'), legs = fillWeek(planFor(world, plane, s), 'MEL', to, new Set(), later); return { aircraft: 2, legs, from, fares: { [id]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), later)) } } }; };
  const to = (least, limit) => world.airports.map((a) => a.iata).filter((c) => c !== 'MEL').find((c) => { const { km } = marketOf(world, 'MEL', c); if (km <= least || km > limit) return false; const w = week(save, c); return w.legs.length && !weekProblems(world, save, w, later).length; }), far = to(plain, reach), near = to(0, plain); assert.ok(far && near);
  const running = startWeek(save, week(save, far), later, world).save, waiting = startWeek(save, week(save, far, later + 5 * DAY), later, world).save; assert.equal(running.timetables.length, 1); assert.equal(waiting.queued.length, 1);
  for (const s of [running, waiting]) { const done = tanks(s, 0, later); assert.equal(done.problem.kind, 'range'); assert.ok(done.problem.over > 0); assert.equal(done.aircraft, 2); assert.equal(done.save.fleet[1].tanks, most); }
  assert.equal(tanks(startWeek(save, week(save, near), later, world).save, 0, later).problem, undefined);
  // An airline whose week was too far all along can still change the aircraft, and its flights stay.
  const old = structuredClone(running); old.fleet[1].tanks = 0; const same = tanks(old, 1, later); assert.notEqual(same.problem?.kind, 'range'); if (!same.problem) assert.equal(same.save.timetables.length, 1);
});
test('an aircraft is flying empty from when it first leaves until it gets there, and not before or after', () => {
  const f = (leavesAt, more) => ({ aircraft: 1, leavesAt, seats: 0, ...more }), gone = { left: true, landed: true }, up = { left: true }, is = (...flights) => isFerrying({ flights }, 1);
  assert.equal(is(), false); assert.equal(is(f(1), f(2, { seats: 180 })), false, 'not left yet'); assert.equal(is(f(2, { seats: 180 }), f(1, up)), true); assert.equal(is(f(1, gone), f(2), f(3, { seats: 180 })), true, 'landed for fuel');
  assert.equal(is(f(1, gone), f(2, { seats: 180 })), false, 'has got there'); assert.equal(is(f(1, { ...up, seats: 180 })), false); assert.equal(is(f(1, { ...up, freight: true })), false); assert.equal(is({ ...f(1, up), aircraft: 2 }), false);
});
