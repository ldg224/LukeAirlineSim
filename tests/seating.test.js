// Cabins: who wants which, what they pay, and that nobody is ever sold a seat that isn't there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft } from './first-four.js';
import { craftOf } from '../sim/fleet.js';
import { fillWeek } from '../sim/timetable.js';
import { advance, startWeek, act, planFor, marketOf, bookedBy } from '../sim/live.js';
import { forecast } from '../sim/routes.js';
import { airportOf, routeId, shareOut } from '../sim/demand.js';
import { cabinsOn, seatBooked, wantedShares, cabinFare } from '../sim/seating.js';
import { DAY, HOUR } from '../sim/clock.js';

const now = Date.UTC(2027, 4, 12, 21), add = (list, value) => list.reduce((n, x) => n + value(x), 0), reload = (s) => JSON.parse(JSON.stringify(s));
function flying(home, to, offer, times = 1) {
  let save = bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home, colour: '#07402f' }, now, { economy: { ...world.economy, startingCash: 1e8 }, version: 1 }), world);
  save = leaseAircraft(save, world.leases.offers.find((o) => o.id === offer), 'VH-TSA', now, world.leases); save.fleet[0].at = home;
  const id = routeId(home, to), ends = id.split('-'), legs = fillWeek(planFor(world, save.fleet[0], save), home, to, new Set(), now), fares = { [id]: { ends, fares: ends.map((c) => Math.round(marketOf(world, ...ends).fare(airportOf(world, c), now) * times)) } };
  return { save: startWeek(save, { aircraft: 1, legs, fares }, now, world).save, legs, fares, id };
}
const price = (save, at, change) => act(save, at, world, 'pricing', (mine, s, out) => { change(mine); out.resell(); }).save;
const week = ({ save, legs, fares, id }) => forecast(world, save, { aircraft: 1, legs, fares }, id, now);

test('everyone wants one cabin, and more of them pay for comfort when they fly for work or fly far', () => {
  const [near, work, far] = [['MEL', 'OOL'], ['MEL', 'CBR'], ['SYD', 'SIN']].map((x) => wantedShares(world, ...x)); for (const list of [near, work, far]) { assert.ok(Math.abs(add(list, (c) => c.share) - 1) < 1e-9); assert.ok(list.every((c) => c.share > 0)); }
  assert.ok(work[0].share > near[0].share); assert.ok(far[0].share > near[0].share);
});
test('at the usual fares an aircraft earns what its cabins used to together, and one with a single cabin is untouched', () => {
  const one = flying('MEL', 'HBA', 'a220-asp'), f = week(one), craft = craftOf(world, one.save.fleet[0]), before = (add(one.fares[one.id].fares, (v) => v) / 2) * (1 + (craft.businessSeats / craft.seats) * (world.cabinFares.classes.business.times[0][1] - 1));
  assert.ok(Math.abs(f.made.tickets / f.sold / before - 1) < 0.01, f.made.tickets / f.sold / before); assert.ok(Math.abs(add(Object.values(f.cabins), (c) => c.sold) - f.sold) < 1e-6);
  const single = flying('MEL', 'SYD', 'a321neo-sin'), [cabin, ...more] = cabinsOn(world, single.save, craftOf(world, single.save.fleet[0]), single.id, 206); assert.equal(more.length, 0); assert.deepEqual([cabin.share, cabin.fare, cabin.seats], [1, 206, 232]);
  assert.ok(single.save.flights.filter((x) => x.seats).every((x) => !x.cabins && x.each === x.fare));
});
test('a dearer cabin loses people, some to the one behind it, and a cheaper one wins them back', () => {
  const one = flying('MEL', 'HBA', 'a220-asp'), share = (percent) => { const s = price(one.save, now, (mine) => { if (percent) mine.cabins.business = percent; }), list = cabinsOn(world, s, craftOf(world, s.fleet[0]), one.id, 199); return { front: list[0], back: list[1], all: add(list, (c) => c.share), fare: cabinFare(world, s, one.id, 'business', 199) }; };
  const [low, usual, high] = [60, 0, 160].map(share); assert.ok(low.front.share > usual.front.share && usual.front.share > high.front.share); assert.ok(high.back.share > usual.back.share && low.back.share < usual.back.share); assert.ok(high.all < usual.all && Math.abs(usual.all - 1) < 1e-3 && low.all > 1); assert.ok(Math.abs(high.fare - usual.fare * 1.6) <= 1);
  const own = price(one.save, now, (mine) => { mine.cabins.business = 60; mine.routes[one.id] = { business: 160 }; }); assert.equal(cabinFare(world, own, one.id, 'business', 199), high.fare);
});
test('an aircraft with only business seats is filled by the few who want them, not by everyone', () => {
  const { save, id } = flying('MEL', 'HBA', 'a220-asp'), craft = craftOf(world, save.fleet[0]), [only, ...more] = cabinsOn(world, save, { ...craft, fitted: 'all business', seats: 73, cabins: [{ class: 'business', seats: 73 }] }, id, 199);
  assert.equal(more.length, 0); const list = wantedShares(world, 'MEL', 'HBA'), upTo = list.slice(0, list.findIndex((c) => c.id === only.id) + 1); assert.ok(Math.abs(only.share - add(upTo, (c) => c.share)) < 1e-3);
});
test('better seats win people for their own cabin only', () => {
  const { save, id } = flying('MEL', 'HBA', 'a220-asp'), craft = craftOf(world, save.fleet[0]), lists = [undefined, 2].map((extraComfort) => cabinsOn(world, save, { ...craft, fitted: `test ${extraComfort}`, cabins: craft.cabins.map((c) => (c.class === 'business' ? { ...c, extraComfort } : c)) }, id, 199));
  assert.ok(lists[1][0].share > lists[0][0].share); assert.ok(lists[1][1].share <= lists[0][1].share);
});
test('people whose cabin is sold out move back or to another flight, and none are lost while there is room for them', () => {
  const m = { ...marketOf(world, 'MEL', 'HBA'), rivalFlightsAWeek: 0 }, f = (front, back, share = 0.5) => ({ leaves: 600, lands: 675, fare: 199, seats: front + back, hours: 1.25, cabins: [{ id: 'business', seats: front, share }, { id: 'economy', seats: back, share: 1 - share }] });
  const { by, asked, want } = shareOut(world, m, 199, 'Wed', [f(10, 1e6), f(1e6, 1e6)]); assert.equal(by[0].business, 10); assert.ok(by[1].business > asked[1] / 2); assert.ok(Math.abs(add(want, (x) => x) - add(asked, (x) => x)) < 1e-6);
  const tight = shareOut(world, m, 199, 'Wed', [f(10, 20), f(5, 30)]); assert.deepEqual(tight.by, [{ business: 10, economy: 20 }, { business: 5, economy: 30 }]);
});
test('no cabin ever holds more people than its seats, bookings keep their price, and the books agree, whatever is changed and when', () => {
  const { save: first, id } = flying('MEL', 'HBA', 'a220-asp', 0.8), sums = new Map(); let s = first, sold = 0;
  const changes = [(m) => { m.cabins.business = 60; }, (m) => { m.cabins.business = 200; }, (m) => { m.routes[id] = { business: 90 }; }, (m) => { m.dates.push({ id: 1, from: Math.floor(now / DAY) + 9, until: Math.floor(now / DAY) + 12, percent: 30, routes: [] }); }, (m) => { m.routes = {}; m.cabins = {}; }];
  for (let i = 1; i <= 90; i++) {
    const at = now + i * 9 * HOUR; s = i % 15 ? advance(s, at, world) : price(s, at, changes[i / 15 - 1] ?? (() => {}));
    for (const f of s.flights.filter((x) => x.seats)) {
      const { sold: n, sales, by } = bookedBy(world, f, at), was = sums.get(f.id) ?? { n: 0, sales: 0 }; assert.equal(add(Object.values(by), (x) => x), n, f.id); assert.ok(by.business <= 10 && by.economy <= 127 && Object.values(by).every((x) => Number.isInteger(x) && x >= 0), f.id);
      assert.ok(n >= was.n && sales >= was.sales - 1, `${f.id} ${n} ${was.n}`); sums.set(f.id, { n, sales }); if (f.left) { assert.equal(f.cabins, undefined); assert.equal(f.sold, n); sold += n; }
    }
    assert.ok(isUsableSave(reload(s), 1, world));
  }
  assert.ok(sold > 0); assert.equal(s.cash, add(s.ledger, (x) => x.amount) - 0);
});
test('an airline saved before cabins sold on their own flies on, and its next change seats everyone who had booked', () => {
  const { save } = flying('MEL', 'HBA', 'a220-asp'), old = reload(advance(save, now + 3 * DAY, world)); delete old.pricing; for (const f of old.flights) { delete f.cabins; delete f.by; }
  assert.ok(isUsableSave(old, 1, world)); const open = bringForward(old, world), at = now + 3 * DAY, before = open.flights.filter((f) => !f.left).map((f) => bookedBy(world, f, at).sold);
  const later = advance(open, at + 2 * DAY, world); assert.ok(later.flights.some((f) => f.left && f.sold > 0 && !f.by)); assert.ok(later.flights.some((f) => f.cabins));
  const next = price(open, at, () => {}), list = next.flights.filter((f) => !f.left); assert.deepEqual(list.map((f) => bookedBy(world, f, at).sold), before); assert.ok(list.every((f) => f.cabins && f.cabins.every((c) => c.held <= c.seats)));
  assert.deepEqual(seatBooked([{ id: 'business', seats: 2 }, { id: 'economy', seats: 5 }], 6, { business: 4 }).map((c) => c.held), [2, 4]);
});
test('a First cabin takes its people from the cabin behind it, so nothing changes until an aircraft has one', () => {
  const front = { id: 'first', name: 'First', code: 'F' }, more = { ...world, cabin: { ...world.cabin, classes: [front, ...world.cabin.classes.filter((c) => c.id !== front.id)] } }, sum = (list) => add(list, (c) => c.share);
  for (const pair of [['MEL', 'HBA'], ['SYD', 'SIN']]) { const [a, b, ...rest] = wantedShares(more, ...pair), now0 = wantedShares({ ...world, cabin: { ...world.cabin, classes: more.cabin.classes.slice(1) } }, ...pair); assert.ok(a.share > 0 && b.share > a.share); assert.ok(Math.abs(a.share + b.share - now0[0].share) < 1e-12); assert.ok(Math.abs(sum([a, b, ...rest]) - 1) < 1e-9); }
  const old = reload(flying('MEL', 'HBA', 'a220-asp').save); for (const p of old.service.profiles) delete p.cabins[front.id]; const open = bringForward(old, more); assert.ok(isUsableSave(open, 1, more)); assert.ok(open.service.profiles.every((p) => JSON.stringify(p.cabins[front.id]) === JSON.stringify(p.cabins[more.cabin.classes[1].id])));
});
