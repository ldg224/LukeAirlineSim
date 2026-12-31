import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { craftOf, typeFacts } from '../sim/fleet.js';
import { emptyKm, kmWith, fullestRange, loadFor, peopleLoad, rangeOf, typeRange } from '../sim/range.js';
import { act, advance, farFlights, startWeek } from '../sim/live.js';
import { wordsFor } from '../sim/systems.js';
import { weekProblems } from '../sim/routes.js';
import { DAY } from '../sim/clock.js';
import { airline, week } from './made-up.js';
import { isUsableSave } from '../sim/airline.js';
import { distanceKm } from '../sim/geo.js';
import { airportOf, routeId } from '../sim/demand.js';

const { types } = world.aircraftTypes, one = (id, more = {}) => ({ ...typeFacts(world, id), ...more }), km = (a, b) => distanceKm(airportOf(world, a), airportOf(world, b), world.astronomy);
test('every type weighs less than it can take off with, and really goes a bit less far than its maker says', () => {
  for (const t of types) {
    assert.ok(t.emptyKg > 0 && t.emptyKg + peopleLoad(world, one(t.id)) < t.maxTakeOffKg, t.id); assert.ok(typeRange(world, t) < t.rangeKm && typeRange(world, t) > t.rangeKm * 0.6, `${t.id} ${typeRange(world, t)} of ${t.rangeKm}`);
    assert.equal(typeFacts(world, t.id).rangeKm, typeRange(world, t)); assert.ok(emptyKm(world, one(t.id)) >= typeRange(world, t), t.id);
  }
});
test('more people mean less range, and less fuel burnt means more', () => {
  for (const t of types) {
    const at = (seats, more) => rangeOf(world, one(t.id, { seats, ...more })); assert.ok(at(t.mostSeats) <= at(t.typicalSeats) && at(t.typicalSeats) <= at(Math.round(t.typicalSeats / 2)), t.id);
    assert.ok(at(t.typicalSeats, { fuelKgPerKm: t.fuelKgPerKm * 0.95 }) > at(t.typicalSeats), t.id);
  }
});
test('the most it can carry that far, and how far it goes with that much, are the same rule', () => {
  for (const t of types) { const craft = one(t.id), load = peopleLoad(world, craft), far = kmWith(world, craft, load); assert.ok(Math.abs(loadFor(world, craft, far) - load) < 1, t.id); }
});
test('extra tanks take a cabin with room to spare further, and one already at its heaviest no further', () => {
  const type = types.find((t) => t.id === 'a319-100'), at = (seats, tanks) => rangeOf(world, one(type.id, { seats, tanks }));
  assert.ok(at(type.typicalSeats, 1) > at(type.typicalSeats, 0)); const big = types.find((t) => t.id === 'a320-200'); assert.ok(rangeOf(world, one(big.id, { tanks: 1 })) < rangeOf(world, one(big.id)));
});
test('ranges fit the flights airlines really make', () => {
  // The longest A220 flight found, Riga to Tenerife, is 4,774 km, and nobody flies one from Singapore to Melbourne. Both ready cabins and the usual seats are tried.
  for (const s of world.cabin.starts.filter((x) => x.aircraft.startsWith('a220'))) { const craft = craftOf(world, { id: 1, type: s.aircraft, came: s.id, built: 0 }); assert.ok(craft.rangeKm > 4774 && craft.rangeKm < km('SIN', 'MEL'), `${s.id} ${craft.rangeKm}`); }
  // Flights these types have really made for years, with about the seats they made them with: Sydney to Perth, Perth to Singapore, Rome to Buenos Aires (11,150 km) and Perth to London (14,500 km). The rule is for ordinary days with a full cabin, so the very longest can be a few hundredths out.
  for (const [type, seats, far] of [['b737-800', 174, km('SYD', 'PER')], ['a320-200', 180, km('PER', 'SIN')], ['a330-200', 246, 11150], ['b787-9', 236, 14500]]) { const goes = typeRange(world, types.find((t) => t.id === type), seats); assert.ok(goes > far * 0.97, `${type} ${goes}`); }
});

// What an airline that planned its flights under the older, longer ranges meets: they carry on, stop on the day set, and the rest of its week stays.
const older = { ...world, rangeRules: { ...world.rangeRules, headwindKmh: 0, spareShare: 0, alternateKm: { ...world.rangeRules.alternateKm, narrow: 0 }, holdHours: 0, stops: { ...world.rangeRules.stops, stopsFrom: '' } } }, stops = Date.parse(world.rangeRules.stops.stopsFrom);
test('flights that are too far carry on until their day, then stop, and everyone who had booked is looked after for free', () => {
  const now = stops - 3 * DAY, save = airline('SIN', ['a220-asp'], now), far = save.fleet[0], craft = craftOf(older, far), to = world.airports.map((a) => a.iata).filter((x) => x !== 'SIN' && airportOf(world, x).runways.some((r) => r.lengthM >= craft.runwayM)).find((x) => km('SIN', x) > craftOf(world, far).rangeKm + 50 && km('SIN', x) < craft.rangeKm && !weekProblems(older, save, week(save, 1, 'SIN', x, now), now).length); assert.ok(to);
  const begun = startWeek(save, week(save, 1, 'SIN', to, now), now, older).save; assert.equal(begun.timetables.length, 1); assert.equal(weekProblems(world, begun, week(save, 1, 'SIN', to, now), now)[0].kind, 'range');
  const [warned, ...others] = farFlights(world, begun); assert.equal(others.length, 0); assert.equal(warned.route, routeId('SIN', to)); assert.ok(warned.over > 0); assert.equal(farFlights(older, begun).length, 0);
  const before = advance(begun, warned.at - 1, world); assert.equal(advance(begun, warned.at + 60000, world).timetables.length, 0); assert.ok(!advance(begun, warned.at + 60000, world).flights.some((f) => f.seats && !f.left)); assert.equal(before.timetables.length, 1); assert.ok(!before.notes.some((n) => n.kind === 'too-far'));
  const after = advance(begun, stops + 10 * DAY, world), [note, ...more] = after.notes.filter((n) => n.kind === 'too-far'); assert.equal(more.length, 0); assert.equal(note.aircraft, 1); assert.ok(note.over > 0);
  assert.equal(after.timetables.length, 0); assert.ok(!after.flights.some((f) => f.seats && !f.left)); assert.ok(after.cancelled.length || after.notes.some((n) => n.kind === 'cancelled') || !before.flights.some((f) => f.sold && !f.left)); assert.ok(isUsableSave(JSON.parse(JSON.stringify(after)), 1, world));
  // The same whether it was open all along or closed for the whole time.
  let live = begun; for (let at = now; at < stops + 10 * DAY; at += DAY / 3) live = advance(live, at, world); assert.deepEqual(advance(live, stops + 10 * DAY, world), after);
  // With no date set they carry on for good.
  const never = { ...world, rangeRules: { ...world.rangeRules, stops: { ...world.rangeRules.stops, stopsFrom: '' } } }; assert.equal(advance(begun, stops + 10 * DAY, never).timetables.length, 1);
});
test('an airline whose flights are all in range is the same with the date or without it', () => {
  const now = stops - 2 * DAY, save = airline('MEL', ['a220-asp', 'atr72-chc'], now), begun = startWeek(save, week(save, 1, 'MEL', 'HBA', now), now, world).save, never = { ...world, rangeRules: { ...world.rangeRules, stops: { ...world.rangeRules.stops, stopsFrom: '' } } };
  assert.deepEqual(advance(begun, stops + 9 * DAY, world), advance(begun, stops + 9 * DAY, never));
});
test('help with the new ranges is money and a message, and isn’t counted as profit', () => {
  const save = airline('SIN', ['a220-asp'], stops - DAY), amount = 1000 * world.leases.depositWeeks, done = act(save, save.advancedTo, world, 'inbox', (_, copy, out) => { out.receive('support', amount); out.tell('range-help', { aircraft: 2, amount }); }); assert.equal(done.problem, undefined);
  assert.equal(done.save.cash - save.cash, amount); assert.ok(isUsableSave(JSON.parse(JSON.stringify(done.save)), 1, world)); assert.ok(world.accounts.groups.find((x) => x.id === 'assets').other.includes('support'));
  const words = wordsFor(world, done.save, done.save.notes.at(-1), { money: String, count: (n, x) => `${n} ${x}` }); assert.match(words.text, new RegExp(String(amount))); assert.doesNotMatch(words.text, /undefined|NaN/);
});

test('the range with the most seats is the least an aircraft could go, whatever cabin it gets', () => {
  for (const t of types) { const usual = one(t.id), least = fullestRange(world, usual); assert.equal(least, Math.min(typeRange(world, t), typeRange(world, t, t.mostSeats)), t.id); for (const seats of [t.typicalSeats, t.mostSeats]) assert.ok(rangeOf(world, { ...usual, seats }) >= least, t.id); }
});
