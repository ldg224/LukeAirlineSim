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
import { availabilityOf, extendLease, ferry, historyOf, longerLease, numbersFor, refit, refitQuote, rename, routeCheck, setNumber, setNumbers } from '../sim/fleet-work.js';

const begun = Date.UTC(2027, 1, 9, 21), offer = world.leases.offers.find((o) => o.id === 'a220-asp');
const airline = () => ({ ...leaseAircraft(bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, begun, { economy: world.economy, version: 1 }), world), offer, 'VH-TSA', begun, world.leases), cash: 5e7 });
const does = (save, run, now = begun, system = 'orders') => act(save, now, world, system, (_, copy, out) => run(copy, out)), id = 1, sound = (save) => assert.ok(isUsableSave(JSON.parse(JSON.stringify(save)), 1, world));
function flying() { const save = airline(), [plane] = save.fleet, route = routeId('MEL', 'HBA'), ends = route.split('-'), legs = fillWeek(planFor(world, plane, save), 'MEL', 'HBA', new Set(), begun); return startWeek(save, { aircraft: plane.id, legs, fares: { [route]: { ends, fares: ends.map((c) => marketOf(world, ...ends).fare(airportOf(world, c), begun)) } } }, begun, world).save; }

test('an aircraft is free, busy or flying a week, and says when', () => {
  const save = airline(), [plane] = save.fleet; assert.equal(availabilityOf(world, save, plane, begun).state, 'now'); assert.equal(availabilityOf(world, save, { ...plane, readyAt: begun + 3 * DAY }, begun).state, 'soon'); assert.equal(availabilityOf(world, save, { ...plane, readyAt: begun + 30 * DAY }, begun).state, 'later');
  const busy = flying(); assert.equal(availabilityOf(world, busy, busy.fleet[0], begun).state, 'working');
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
