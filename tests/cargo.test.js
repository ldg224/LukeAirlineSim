// Freight: room under the floor, rates, shares, and the money level it took over from the old estimate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { craftOf } from '../sim/fleet.js';
import { fillWeek } from '../sim/timetable.js';
import { advance, startWeek, act, planFor, marketOf } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { weekByRoute } from '../sim/routes.js';
import { freightByRoute, freightShare, roomFor, bookedShare, flightKey, rateShare, paceOf, spaceOn, shippersAt } from '../sim/cargo.js';
import { DAY, HOUR } from '../sim/clock.js';
import { flightMoney } from '../sim/costs.js';

const now = Date.UTC(2027, 4, 12, 21), reload = (s) => JSON.parse(JSON.stringify(s)), id = routeId('MEL', 'HBA');
function flying() {
  let save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: world.economy, version: 1 }), world);
  save = leaseAircraft(save, world.leases.offers.find((o) => o.id === 'a220-asp'), 'VH-TSA', now, world.leases); save.fleet[0].at = 'MEL';
  const ends = id.split('-'), legs = fillWeek(planFor(world, save.fleet[0], save), 'MEL', 'HBA', new Set(), now), fares = { [id]: { ends, fares: ends.map((c) => Math.round(marketOf(world, ...ends).fare(airportOf(world, c), now))) } };
  return startWeek(save, { aircraft: 1, legs, fares }, now, world).save;
}
const save = flying(), at = (percent) => act(save, now, world, 'cargo', (mine) => { mine.rates[id] = percent; }).save, week = (s) => freightByRoute(world, s, weekByRoute(world, s, now))[0];

test('people and bags leave less room for freight, and never less than none', () => {
  const craft = craftOf(world, save.fleet[0]); assert.ok(roomFor(world, craft, 0, 600) > roomFor(world, craft, craft.seats, 600) && roomFor(world, craft, craft.seats, 600) > 0); assert.ok(roomFor(world, craft, craft.seats, 600) >= roomFor(world, craft, craft.seats, craft.rangeKm)); assert.equal(roomFor(world, craft, 10000, 600), 0);
  for (const t of world.aircraftTypes.types) for (const km of [300, t.rangeKm]) assert.ok(roomFor(world, { type: t.id, seats: t.typicalSeats, fuelKgPerKm: t.fuelKgPerKm }, t.typicalSeats, km) >= 0);
});
test('a lower rate brings in more freight but no more than fits', () => {
  const [low, usual, high] = [60, 100, 160].map((p) => week(at(p))); assert.ok(low.kg > usual.kg && usual.kg > high.kg); assert.ok(low.share > usual.share); for (const w of [low, usual, high]) assert.ok(w.kg <= w.room + 1e-6 && w.sales > 0); assert.ok(freightShare(world, save, 'MEL', 'HBA') < 1);
});
test('at the usual rate freight earns what the old estimate did', () => {
  const w = week(save), old = weekByRoute(world, save, now)[0].week.sold * world.fares.freight.perPassenger; assert.ok(Math.abs(w.profit - old) < old * 0.15, `${w.profit} ${old}`);
});
test('landed flights carry freight in their money, and a closed game matches an open one', () => {
  const start = at(80); let live = start; for (let h = 11; h <= 24 * 6; h += 11) live = reload(advance(live, now + h * HOUR, world)); live = advance(live, now + 6 * DAY, world); const shut = advance(start, now + 6 * DAY, world); assert.deepEqual(reload(live), reload(shut));
  const flown = shut.flights.filter((f) => f.landed); assert.ok(flown.length && flown.every((f) => f.money.freight > 0 && f.money.ground < 0)); assert.ok(isUsableSave(reload(shut), 1, world));
});
test('an older save gets the usual rates, and bookings fill up as a flight comes near', () => {
  const old = reload(save); delete old.cargo; assert.deepEqual(bringForward(old, world).cargo, { rates: {}, base: 100, flights: {} }); assert.ok(bookedShare(world, now + 100 * HOUR, now) < bookedShare(world, now + 20 * HOUR, now)); assert.equal(bookedShare(world, now + HOUR, now), 1);
});
test('rates pass down from the airline to a route to one flight, and a flight keeps the one it left with', () => {
  const [f] = save.flights, set = act(save, now, world, 'cargo', (mine) => { mine.base = 90; }).save, own = act(set, now, world, 'cargo', (mine) => { mine.rates[id] = 110; mine.flights[flightKey(f.number, f.day)] = 150; }).save;
  assert.equal(rateShare(set, id), 0.9); assert.equal(rateShare(own, id), 1.1); assert.equal(rateShare(own, id, f.number, f.day), 1.5); assert.ok(shippersAt(world, 90) > 0 && shippersAt(world, 120) < 0);
  const flown = advance(own, f.landsAt + HOUR, world), kept = act(flown, f.landsAt + HOUR, world, 'cargo', (mine) => { mine.rates[id] = 60; }).save; assert.equal(rateShare(kept, id, f.number, f.day), 1.5); assert.ok(isUsableSave(reload(kept), 1, world)); assert.equal(Object.keys(advance(kept, now + 20 * DAY, world).cargo.flights).includes(flightKey(f.number, f.day)), false);
});
test('pace says which flights are behind, and freight space lists direct flights and one stop', () => {
  const soon = save.flights.filter((f) => f.leavesAt < now + DAY), pace = (s) => soon.map((f) => paceOf(world, s, f, now)); assert.ok(pace(save).every((x) => x > 0.75 && x < 1.25)); assert.ok(pace(at(150))[0] < pace(save)[0]); assert.equal(paceOf(world, save, { ...soon[0], leavesAt: now + 20 * DAY }, now), null);
  const day = soon[0].day, x = spaceOn(world, save, 'MEL', 'HBA', day, now); assert.ok(x.direct.some((y) => y.flight) && x.direct.some((y) => y.airline)); assert.ok(Math.abs(x.direct.reduce((n, y) => n + y.share, 0) - 1) < 1e-9); assert.ok(spaceOn(world, save, 'HBA', 'DRW', day, now).links.every((y) => y.via && y.room > 0));
});
test('a flight sent empty, only to move the aircraft, earns and pays nothing for freight', () => {
  const [f] = save.flights, plane = save.fleet.find((a) => a.id === f.aircraft), craft = craftOf(world, plane), money = (more) => flightMoney(world, save, { plane, craft, number: f.number, from: f.from, to: f.to, km: f.km, abroad: f.abroad, hours: 1, leavesAt: f.leavesAt, day: f.day, by: {}, ...more }, 0, 0);
  assert.ok(money().made.freight > 0); assert.equal(money({ empty: true }).made.freight, 0); assert.ok(money({ empty: true }).spent.ground < money().spent.ground);
});
