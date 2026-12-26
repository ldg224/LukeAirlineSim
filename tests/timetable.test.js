import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { DAY, WEEK, weekday, localAt, momentOf, minutesOf, isWithin, offsetAt } from '../sim/clock.js';
import { foundAirline } from '../sim/airline.js';
import { leaseAircraft } from '../sim/fleet.js';
import { airportOf, routeId } from '../sim/demand.js';
import { planFor, marketOf } from '../sim/live.js';
import { fillWeek, addTrip, partnerOf, check, settle, newLeg, flightsBetween, refMonday, canFollow, nextNumbers } from '../sim/timetable.js';
import { weekProblems, forecast, routeChecks, isFull, placesFrom } from '../sim/routes.js';
const now = Date.UTC(2026, 11, 26, 3), day = (y, m, d) => Date.UTC(y, m - 1, d) / DAY, offerId = (word) => world.leases.offers.find((o) => o.id.startsWith(word)).id;
const airline = (home, ...words) => words.reduce((s, w, i) => leaseAircraft(s, world.leases.offers.find((o) => o.id === offerId(w)), `VH-TS${'ABC'[i]}`, now, world.leases), foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home, colour: '#07402f' }, now, { economy: world.economy, version: 1 }));
const plan = (word) => planFor(world, { id: 1, offer: offerId(word) }), usual = (a, b, times = 1) => ({ [routeId(a, b)]: { ends: [a, b], fares: [a, b].map((c) => marketOf(world, a, b).fare(airportOf(world, c), now) * times) } });

test('clocks are right around the region and when daylight saving changes', () => {
  assert.equal(weekday(day(2026, 12, 26)), 'Sat'); assert.deepEqual(localAt(now, 'Australia/Sydney'), { day: day(2026, 12, 26), minutes: 14 * 60 }); assert.deepEqual(localAt(now, 'Australia/Darwin').minutes, 12 * 60 + 30);
  for (const zone of new Set(world.airports.map((a) => a.zone))) for (const d of [day(2026, 12, 26), day(2027, 4, 4), day(2027, 9, 26), day(2027, 10, 3)]) for (const m of [0, 330, 810]) { const ms = momentOf(d, m, zone); assert.deepEqual(localAt(ms, zone), { day: d, minutes: m }, zone); }
  const skipped = momentOf(day(2027, 10, 3), 2 * 60 + 30, 'Australia/Sydney'); assert.equal(localAt(skipped, 'Australia/Sydney').minutes, 3 * 60 + 30, 'a time that is skipped moves on an hour'); assert.equal(offsetAt(now, 'Australia/Brisbane'), 10 * 36e5);
  assert.ok(isWithin(minutesOf('23:30'), { from: '23:00', until: '06:00' }) && isWithin(0, { from: '23:00', until: '06:00' }) && !isWithin(minutesOf('06:00'), { from: '23:00', until: '06:00' }));
});
test('a filled week works all year, starts and ends in the same place, and leaves time between flights', () => {
  for (const [word, a, b] of [['a220', 'MEL', 'HBA'], ['a321', 'MEL', 'SYD'], ['saab', 'SYD', 'WGA'], ['a321', 'SYD', 'SIN'], ['a321', 'PER', 'DPS'], ['atr', 'CHC', 'WLG'], ['a220', 'BNE', 'POM'], ['a321', 'NAN', 'PPT'], ['saab', 'ADL', 'MGB']]) {
    const p = plan(word), legs = fillWeek(p, a, b, new Set(), now), name = `${a} ${b}`; assert.deepEqual(check(p, legs, now), [], name); assert.ok(legs.length >= 2 && legs.length % 2 === 0, name);
    const list = flightsBetween(p, legs, now, now + 7 * DAY); list.slice(1).forEach((f, i) => { assert.equal(f.from, list[i].to, name); assert.ok(f.leavesAt - list[i].landsAt >= (p.ground(list[i], f).minutes + world.flying.fill.extraMinutes) * 6e4 || f.leg.follows === null, name); });
  }
});
test('two airlines\' weeks never share a flight number', () => {
  const p = plan('a220'), first = fillWeek(p, 'MEL', 'HBA', new Set(), now), used = new Set(first.map((x) => x.n)), second = fillWeek(p, 'MEL', 'SYD', used, now);
  assert.ok(second.every((x) => !used.has(x.n))); assert.deepEqual(nextNumbers(world, new Set([101])), [103, 104]);
});
test('a leg that waits moves when the one before it moves, over midnight too', () => {
  const p = plan('a220'), d = refMonday(now), legs = settle(p, [newLeg(101, 'MEL', 'HBA', { at: 600 }), newLeg(102, 'HBA', 'MEL', { follows: 101 })], d), was = legs[1].at, later = settle(p, legs.map((x) => (x.n === 101 ? { ...x, at: 690 } : x)), d);
  assert.equal(later[1].at, was + 90); assert.equal(later[1].shift, 0);
  const night = settle(p, legs.map((x) => (x.n === 101 ? { ...x, at: 1380, days: ['Mon'] } : { ...x, days: ['Mon'] })), d); assert.equal(night[1].shift, 1); assert.deepEqual(night[1].days, ['Tue'], 'its day moves along with it');
  const back = settle(p, night.map((x) => (x.n === 101 ? { ...x, at: 600 } : x)), d); assert.deepEqual(back[1].days, ['Mon']); assert.equal(canFollow(legs, legs[0], legs[1]), false, 'two legs cannot wait for each other');
  assert.equal(settle(p, [legs[1]], d)[0].follows, null, 'the leg it waited for was removed');
});
test('mistakes in a week are named', () => {
  const p = plan('a220'), d = refMonday(now), kinds = (legs) => [...new Set(check(p, settle(p, legs, d), now).map((x) => x.kind))];
  assert.deepEqual(kinds([newLeg(101, 'MEL', 'HBA', { at: 600 })]), ['stuck']); assert.deepEqual(kinds([newLeg(101, 'MEL', 'HBA', { at: 600 }), newLeg(102, 'HBA', 'MEL', { at: 690 })]), ['soon']);
  assert.deepEqual(kinds([newLeg(101, 'MEL', 'HBA', { at: 600 }), newLeg(102, 'HBA', 'MEL', { at: 800 }), newLeg(103, 'HBA', 'MEL', { at: 1000 })]), ['away']);
  assert.ok(kinds([newLeg(101, 'MEL', 'SYD', { at: 1380 }), newLeg(102, 'SYD', 'MEL', { at: 600 })]).includes('closed')); assert.deepEqual(kinds([]), []);
});
test('a week that breaks only when the clocks change is caught beforehand', () => {
  const p = plan('a220'), { minutes } = p.trip('SYD', 'BNE'), need = p.ground({ from: 'SYD', to: 'BNE' }, { from: 'BNE', to: 'SYD' }).minutes, left = momentOf(refMonday(now), 600, 'Australia/Sydney'), at = localAt(left + (minutes + need) * 6e4, 'Australia/Brisbane').minutes;
  // Brisbane keeps its clocks still, so when Sydney's go back in April the first flight lands an hour later there.
  const legs = [newLeg(101, 'SYD', 'BNE', { at: 600 }), newLeg(102, 'BNE', 'SYD', { at })], [bad] = check(p, legs, now); assert.equal(bad?.kind, 'soon'); assert.ok(bad.date > now, 'says when'); assert.deepEqual(check(p, settle(p, [legs[0], { ...legs[1], follows: 101 }], refMonday(now)), now), [], 'waiting for the aircraft never breaks');
});
test('a week that could never catch up after a long delay is refused', () => {
  const p = plan('a220'), d = refMonday(now), full = (a, b, more) => { let legs = fillWeek(p, a, b, new Set(), now); for (let i = 0; i < more; i++) { const [out, back] = nextNumbers(world, new Set(legs.map((x) => x.n))); legs = settle(p, [...legs, newLeg(out, a, b, { follows: legs.at(-1).n, extra: 20 }), newLeg(back, b, a, { follows: out, extra: 20 })], d); } return check(p, legs, now).map((x) => x.kind); };
  assert.deepEqual(full('SYD', 'ADL', 0), []); assert.deepEqual(full('SYD', 'ADL', 1), ['full']);
});
test('adding a flight adds the one back too, after the last flight of the day', () => {
  const p = plan('a220'), d = refMonday(now), used = (legs) => new Set(legs.map((x) => x.n)), add = (legs, a, b) => addTrip(p, legs, [a, b], used(legs), d).legs, one = add([], 'MEL', 'HBA'), two = add(one, 'MEL', 'HBA');
  assert.deepEqual(one.map((x) => [x.n, x.from, x.to]), [[101, 'MEL', 'HBA'], [102, 'HBA', 'MEL']]); assert.deepEqual(check(p, one, now), []); assert.deepEqual(two.map((x) => x.n), [101, 102, 103, 104]); assert.equal(two[2].follows, 102); assert.deepEqual(check(p, two, now), []);
  assert.deepEqual(add(one, 'SYD', 'MEL').slice(2).map((x) => [x.n, x.from, x.to]), [[104, 'MEL', 'SYD'], [103, 'SYD', 'MEL']], 'it starts from the end the aircraft is at'); assert.deepEqual(check(p, add(one, 'SYD', 'MEL'), now), []);
  assert.equal(partnerOf(two, two[0]), two[1]); assert.equal(partnerOf(two, two[3]), two[2]); assert.equal(partnerOf([two[0]], two[0]), null);
});
test('a flight over the date line still makes a week', () => {
  const p = plan('a321'), legs = fillWeek(p, 'NAN', 'PPT', new Set(), now), list = flightsBetween(p, legs, now, now + 7 * DAY), east = list.find((f) => f.to === 'PPT'); assert.ok(localAt(east.landsAt, east.zones[1]).day < localAt(east.landsAt, east.zones[0]).day);
});
test('the week is refused when the route is not allowed, too far, or full', () => {
  const s = airline('MEL', 'a220', 'saab'), kinds = (aircraft, a, b) => weekProblems(world, s, { aircraft, legs: fillWeek(planFor(world, s.fleet[aircraft - 1]), a, b, new Set(), now) }, now).map((x) => x.kind);
  assert.deepEqual(kinds(1, 'DPS', 'SIN'), ['rights']); assert.deepEqual(kinds(2, 'MEL', 'PER'), ['range']); assert.deepEqual(kinds(1, 'MEL', 'NAN'), ['limit']); assert.deepEqual(kinds(1, 'MEL', 'HBA'), []);
  const c = routeChecks(world, s, planFor(world, s.fleet[0]).craft, 'MEL', 'NAN'); assert.equal(isFull(world, s, planFor(world, s.fleet[0]).craft, 1, c.limit), true);
  assert.ok(!placesFrom(world, s, planFor(world, s.fleet[0]).craft, 'SYD', 40).some((x) => x.a.iata === 'NAN'), 'a full route is not suggested');
});
test('the forecast answers to fares, times and more flights', () => {
  const s = airline('MEL', 'a220'), id = routeId('MEL', 'HBA'), legs = fillWeek(planFor(world, s.fleet[0]), 'MEL', 'HBA', new Set(), now), f = (l, times) => forecast(world, s, { aircraft: 1, legs: l, fares: usual('MEL', 'HBA', times) }, id, now), normal = f(legs, 1), two = f(legs.slice(0, 2), 1);
  assert.equal(normal.flights, legs.length * WEEK.length); assert.ok(normal.low < normal.profit && normal.profit <= normal.high && normal.load > 0 && normal.load <= 1); assert.ok(f(legs, 1.4).load < normal.load); assert.ok(f(legs, 0.8).load > normal.load); assert.ok(two.sold < normal.sold && two.share < normal.share);
  assert.ok(Math.abs(normal.sales - Object.values(normal.sums).reduce((n, x) => n + x, 0) - normal.profit) < 1e-6); assert.equal(f([], 1).flights, 0); assert.equal(f([], 1).profit, 0);
});
