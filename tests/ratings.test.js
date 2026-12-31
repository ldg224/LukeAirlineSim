// What passengers thought, why they choose this airline, and that a closed game rates the same flights as an open one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { cabinFacts } from '../sim/fitting.js';
import { craftOf } from '../sim/fleet.js';
import { fillWeek } from '../sim/timetable.js';
import { advance, startWeek, act, planFor, marketOf } from '../sim/live.js';
import { airportOf, routeId } from '../sim/demand.js';
import { comfortMark, marksFor, ratingOf, routeReasons, wholeOf, missed, newRatings, ratedCabins } from '../sim/ratings.js';
import { DAY, HOUR } from '../sim/clock.js';

const now = Date.UTC(2027, 4, 12, 21), add = (list, value) => list.reduce((n, x) => n + value(x), 0), reload = (s) => JSON.parse(JSON.stringify(s)), today = Math.floor(now / DAY);
function flying(home, to, offer, times = 1) {
  let save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home, colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: 1e8 }, version: 1 }), world);
  save = leaseAircraft(save, world.leases.offers.find((o) => o.id === offer), 'VH-TSA', now, world.leases); save.fleet[0].at = home;
  const id = routeId(home, to), ends = id.split('-'), legs = fillWeek(planFor(world, save.fleet[0], save), home, to, new Set(), now), fares = { [id]: { ends, fares: ends.map((c) => Math.round(marketOf(world, ...ends).fare(airportOf(world, c), now) * times)) } };
  return { save: startWeek(save, { aircraft: 1, legs, fares }, now, world).save, id };
}
const later = (s, days) => advance(s, now + days * DAY, world);

test('nobody has an opinion before a flight lands, and everyone who lands has one', () => {
  const { save, id } = flying('MEL', 'HBA', 'a220-asp'); assert.equal(ratingOf(world, save), null); assert.deepEqual(ratedCabins(world, save), []);
  const after = later(save, 5), flown = after.flights.filter((f) => f.landed), all = ratingOf(world, after); assert.ok(flown.length > 5); assert.ok(Math.abs(all.people - add(flown, (f) => f.sold)) < 1); assert.equal(ratingOf(world, after, { route: id }).whole, all.whole);
  assert.ok(Object.values(all.marks).every((v) => v >= 0 && v <= world.ratings.marks) && all.prompt > 0 && all.prompt <= 1); assert.equal(ratedCabins(world, after).length, new Set(craftOf(world, after.fleet[0]).cabins.map((c) => c.class)).size); assert.ok(isUsableSave(reload(after), 1, world));
});
test('dear fares, late flights and bad seats lose marks, one thing at a time', () => {
  const after = later(flying('MEL', 'HBA', 'a220-asp').save, 3), f = after.flights.find((x) => x.landed && x.lateMinutes < 5), kind = Object.keys(f.by)[0], marks = (more, s = after) => marksFor(world, s, { ...f, ...more })[kind].marks, base = marks({});
  const dear = marks({ fare: f.fare * 1.4 }), late = marks({ lateMinutes: 120 }); assert.ok(dear.fare < base.fare && dear.late === base.late); assert.ok(late.late < base.late && late.fare === base.fare); assert.ok(wholeOf(world, dear) < wholeOf(world, base));
  assert.ok(marks({}, { ...after, pricing: { ...after.pricing, cabins: { [kind]: 200 } } }).fare < base.fare);
});
test('a cancelled flight hurts being on time and nothing else', () => {
  const after = later(flying('MEL', 'HBA', 'a220-asp').save, 3), before = ratingOf(world, after), f = after.flights.find((x) => x.landed); missed(world, after, after.ratings, { ...f, by: undefined, sold: 500 }, today + 3); const then = ratingOf(world, after);
  assert.ok(then.marks.late < before.marks.late && then.prompt < before.prompt); assert.equal(then.marks.fare, before.marks.fare); assert.equal(Math.round(then.missed), 500);
});
test('only the last few weeks count', () => {
  const after = later(flying('MEL', 'HBA', 'a220-asp').save, 45); assert.ok(Object.keys(after.ratings.weeks).length <= world.ratings.weeksKept); assert.ok(after.ratings.days.length <= world.ratings.daysKept);
});
test('closed for days or open all along, with special fares running, the airline ends up exactly the same', () => {
  const start = act(flying('MEL', 'HBA', 'a220-asp').save, now, world, 'pricing', (mine, s, out) => { mine.dates.push({ id: 1, from: today + 2, until: today + 5, percent: 25, routes: [] }); mine.nextId = 2; out.resell(); }).save, days = 9;
  let open = reload(start); for (let h = 7; h < days * 24; h += 7) open = advance(open, now + h * HOUR, world); open = later(open, days); const closed = later(reload(start), days); assert.deepEqual(closed, open); assert.ok(ratingOf(world, closed).people > 0);
});
test('an airline from before ratings gets them for the flights it still remembers', () => {
  const after = later(flying('MEL', 'HBA', 'a220-asp').save, 5), old = reload(after); delete old.ratings; const open = bringForward(old, world); assert.deepEqual(open.ratings, after.ratings); const bare = reload(flying('MEL', 'HBA', 'a220-asp').save); delete bare.ratings; assert.deepEqual(bringForward(bare, world).ratings, newRatings());
});
test('every route says what draws people and what loses them', () => {
  const reasons = (times) => routeReasons(world, flying('MEL', 'HBA', 'a220-asp', times).save, now)[0].reasons, usual = reasons(1), dear = reasons(1.3), cheap = reasons(0.8);
  assert.ok(Math.abs(usual.fare - 1) < 0.02); assert.ok(dear.fare < 1 && cheap.fare > 1); assert.equal(dear.time, usual.time); assert.ok(Math.abs(usual.service - 1) < 0.02 && Math.abs(usual.seat - 1) < 1e-9);
  assert.deepEqual(routeReasons(world, bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, now, { economy: world.economy, version: 1 }), world), now), []);
});
test('beds beat recliners on long flights, make no difference on short ones, and never lower a mark', () => {
  const seats = { recliner: { extraComfort: 1.67, lies: 0 }, bed: { extraComfort: 1.51, lies: 1 }, angled: { extraComfort: 1.51, lies: 0.5 } }, mark = (id, hours) => comfortMark(world, { cabins: [{ class: 'business', seats: 16, ...seats[id] }] }, { hours, cabins: [{ id: 'business' }] }, 'business');
  assert.ok(mark('bed', 9) > mark('recliner', 9) + 0.3); assert.ok(mark('bed', 4.5) > mark('recliner', 4.5)); assert.ok(Math.abs(mark('bed', 1.5) - mark('recliner', 1.5)) < 0.15); assert.ok(mark('angled', 9) > mark('angled', 1.5) && mark('angled', 9) < mark('bed', 9));
  assert.equal(mark('recliner', 9), mark('recliner', 1.5)); for (let h = 1; h < 16; h++) assert.ok(mark('bed', h + 1) >= mark('bed', h) && mark('bed', h) <= world.ratings.marks);
  const usual = world.cabin.seats.filter((s) => s.bedLengthM || s.kind === 'angled'); assert.ok(usual.length && usual.every((s) => world.cabin.seatComfort.kinds[s.kind].lies > 0), 'every bed counts as one');
  const beds = world.cabin.starts.map((s) => cabinFacts(world, s).cabins).flat(); assert.ok(beds.every((c) => c.lies >= 0 && c.lies <= 1) && beds.some((c) => c.lies === 1)); assert.ok(beds.filter((c) => c.class === 'economy').every((c) => c.lies === 0));
});
