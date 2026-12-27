// Turning an aircraft into a freighter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world as loaded } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { craftKey, craftOf, isUsableAircraft, typeOf } from '../sim/fleet.js';
import { act } from '../sim/live.js';
import { fittingFor } from '../sim/systems/seats.js';
import { waysOn } from '../sim/maintenance-plans.js';
import { conversionFor, convert, freighterOf } from '../sim/freighters.js';
import { DAY } from '../sim/clock.js';
import { fillAll } from '../sim/systems.js';

// The rules are tried with converting on offer, whatever the data says today.
const offering = (offered) => ({ ...loaded, freighters: { ...loaded.freighters, offered } }), world = offering(true);
const begun = Date.UTC(2027, 1, 9, 21), types = Object.keys(world.freighters.types), empty = { ...bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, begun, { economy: world.economy, version: 1 }), world), cash: 9e8 };
const does = (save, run, now = begun) => act(save, now, world, 'seats', (_, copy, out) => run(copy, out)), convertible = types[1];
const owned = () => { const type = world.aircraftTypes.types.find((t) => t.id === convertible), start = world.cabin.starts.find((s) => s.aircraft === type.id); return fillAll(world, { ...empty, nextAircraft: 2, fleet: [{ id: 1, type: type.id, registration: 'VH-TSA', at: 'MEL', built: begun - 4000 * DAY, hours: 1, cycles: 1, checkedAt: begun - 30 * DAY, engines: world.aircraftMarket.types.find((t) => t.id === type.id).engines[0], came: start?.id, cabin: start ? { ...structuredClone(start), name: 'Mine' } : undefined, leasedAt: begun, deposit: 0, weekly: 0, bought: { price: 2e7 } }] }); };

test('every type that can be converted is in the game, with room, a load, a price and hours', () => {
  for (const id of types) { const t = world.aircraftTypes.types.find((x) => x.id === id), f = freighterOf(world, id); assert.ok(t && f.m3 > 0 && f.price > 0 && f.hours > 0, id); assert.ok(f.payloadKg < t.maxTakeOffKg / 2, id); }
  assert.equal(freighterOf(world, 'none'), null);
});
test('converting is paid for, takes the time it said, empties the cabin into storage and is for good', () => {
  const save = owned(), [plane] = save.fleet, seats = craftOf(world, plane).seats, quote = conversionFor(world, save, plane, begun); assert.equal(quote.why, null); assert.ok(seats > 0);
  const done = does(save, (s, out) => convert(world, s, out, 1, begun)); assert.equal(done.problem, undefined); const [now] = done.save.fleet;
  assert.equal(save.cash - done.save.cash, quote.price); assert.equal(now.readyAt, begun + quote.hours * DAY / 24); assert.equal(done.save.seats.store.reduce((n, s) => n + s.count, 0), seats);
  const craft = craftOf(world, now); assert.ok(craft.freight); assert.equal(craft.seats, 0); assert.deepEqual(craft.cabins, []); assert.ok(craft.typicalSeats > 0); assert.notEqual(craftKey(now), craftKey(plane));
  assert.ok(isUsableAircraft(world, JSON.parse(JSON.stringify(now)))); assert.ok(isUsableSave(JSON.parse(JSON.stringify(done.save)), 1, world));
  assert.equal(conversionFor(world, done.save, now, begun), null); assert.equal(does(done.save, (s, out) => convert(world, s, out, 1, begun)).problem.kind, 'type');
  const design = world.cabin.starts.find((s) => s.aircraft === typeOf(world, now)); assert.equal(fittingFor(world, done.save, now, design, now.readyAt).why, 'type'); assert.equal(waysOn(world, done.save, now, now.readyAt).ways.length, 2);
});
test('it says why an aircraft can not be converted yet', () => {
  const save = owned(), [plane] = save.fleet, why = (s, p = plane) => conversionFor(world, s, p, begun)?.why;
  assert.equal(why(save, { ...plane, bought: undefined, lease: { until: begun } }), 'leased'); assert.equal(why({ ...save, cash: 1 }), 'cash'); assert.equal(why(save, { ...plane, readyAt: begun + DAY }), 'busy');
  assert.equal(why({ ...save, timetables: [{ aircraft: 1, legs: [{ days: [1] }] }] }), 'week'); assert.equal(why({ ...save, flights: [{ aircraft: 1, landed: false, leavesAt: begun }] }), 'flights');
  const other = world.aircraftTypes.types.find((t) => !types.includes(t.id)); assert.equal(conversionFor(world, save, { ...plane, type: other.id }, begun), null);
});
test('nothing can be converted while it is not on offer, and one already converted stays a freighter', () => {
  const save = owned(), off = offering(false), [plane] = save.fleet; assert.equal(conversionFor(off, save, plane, begun), null);
  const done = act(save, begun, off, 'seats', (_, copy, out) => convert(off, copy, out, 1, begun)); assert.equal(done.problem.kind, 'type'); assert.equal(save.cash, 9e8); assert.equal(save.fleet[0].freighter, undefined);
  const made = does(save, (s, out) => convert(world, s, out, 1, begun)).save; assert.ok(craftOf(off, made.fleet[0]).freight); assert.ok(isUsableAircraft(off, made.fleet[0])); assert.ok(isUsableSave(JSON.parse(JSON.stringify(made)), 1, off));
});
