// The Flight Map's aircraft and what Flight Search finds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { heightNow, inTheAir, shareFlown } from '../sim/sky.js';
import { planeShape } from '../app/plane-shape.js';
import { boardAt } from '../sim/boards.js';
import { planesOf } from '../sim/rival-planes.js';
import { straightThere, tripsFor, SORTS } from '../sim/trips.js';
import { airportOf, isAbroad } from '../sim/demand.js';
import { DAY, HOUR, localAt, MINUTE } from '../sim/clock.js';
import { bringForward, foundAirline } from '../sim/airline.js';
import { advance } from '../sim/live.js';

const now = Date.UTC(2026, 11, 28, 3), save = { seed: 'sky-test', airline: { iata: '9C', home: 'SYD' }, fleet: [], timetables: [], routes: [], flights: [], cancelled: [] };
const day = localAt(now, airportOf(world, 'SYD').zone).day + 1, ask = { from: 'SYD', to: 'MEL', day, cabin: 'economy', people: 1, sort: 'best' };

test('what is in the air matches the airport boards, and is the same each time', () => {
  const sky = inTheAir(world, save, now); assert.ok(sky.length); assert.deepEqual(sky, inTheAir(world, save, now)); assert.equal(new Set(sky.map((f) => f.id)).size, sky.length);
  for (const f of sky) assert.ok(f.leavesAt <= now && f.landsAt > now && shareFlown(f, now) >= 0 && shareFlown(f, now) < 1);
  const due = sky.filter((f) => f.to === 'SYD' && f.landsAt < now + 60 * MINUTE).map((f) => f.number), board = new Set(boardAt(world, save, 'SYD', now, true, { before: 0, after: 24 }).map((f) => f.number));
  assert.ok(due.length); for (const n of due) assert.ok(board.has(n), n);
});

test('nonstop flights share out everyone, and nobody sells more than they have', () => {
  const list = straightThere(world, save, 'SYD', 'MEL', day, now); assert.ok(Math.abs(list.reduce((n, f) => n + f.share, 0) - 1) < 1 / 1000);
  for (const f of list) assert.ok(f.left.economy >= 0 && f.left.economy <= f.seats && f.fares.economy > 0);
});

test('nearly every flight in the air has an aircraft of the airline’s own, and no aircraft is on two', () => {
  const home = { ...save, foundedAt: now }, sky = inTheAir(world, home, now), busiest = sky[0].airline, regs = new Map(planesOf(world, home, busiest, now).filter((p) => p.flight).map((p) => [p.flight.number, p.registration])), theirs = sky.filter((f) => f.airline === busiest);
  assert.ok(theirs.filter((f) => regs.has(f.number)).length >= theirs.length - 1); assert.equal(new Set(regs.values()).size, regs.size);
});

test('after The Great Reset every flight in the air names one of its airline’s aircraft', () => {
  const start = Date.UTC(2027, 0, 4), later = start + 7 * DAY, after = { ...world, living: { ...world.living, on: true } }, home = advance(bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, start, after), after), later, after), sky = Array.from({ length: 24 }, (_, i) => inTheAir(after, home, later - i * HOUR)).flat();
  assert.ok(sky.length); for (const f of sky) assert.ok(home.living.airlines[f.airline].planes.some((p) => p.registration === f.registration && p.type === f.type), `${f.number} ${f.registration}`);
});

test('a change leaves enough time and stays with one airline', () => {
  const { change } = world.flightSearch, { list } = tripsFor(world, save, { ...ask, from: 'HBA', to: 'CNS' }, now), changes = list.filter((x) => x.legs.length > 1); assert.ok(changes.length);
  for (const { legs: [a, b], waits: [waits], airline, fare } of changes) { assert.equal(a.to, b.from); assert.ok(a.airline === airline && b.airline === airline && fare < a.fares.economy + b.fares.economy); const abroad = [a, b].some((f) => isAbroad(world, airportOf(world, f.from), airportOf(world, f.to))); assert.ok(waits >= change[abroad ? 'abroadMinutes' : 'homeMinutes'] * MINUTE && waits <= change.longestWaitMinutes * MINUTE); }
});

test('the order, cabin and seats asked for are kept', () => {
  for (const sort of Object.keys(SORTS)) { const { list } = tripsFor(world, save, { ...ask, sort }, now); list.forEach((x, i) => assert.ok(!i || SORTS[sort](world)(list[i - 1], x) <= 0, sort)); }
  assert.ok(tripsFor(world, save, { ...ask, cabin: 'business' }, now).list.every((x) => x.fares.business > x.fares.economy));
  const many = tripsFor(world, save, { ...ask, people: 9, full: true }, now); assert.equal(many.list.filter((x) => x.full).length, many.soldOut); assert.ok(many.list.every((x) => x.leavesAt > now));
  assert.equal(tripsFor(world, save, { ...ask, to: 'SYD' }, now).list.length, 0);
  for (const x of tripsFor(world, save, { ...ask, to: 'SIN' }, now).list) { assert.deepEqual(Object.keys(x.fares), Object.keys(x.leftIn)); assert.ok(Object.values(x.leftIn).reduce((n, v) => n + v, 0) <= x.legs[0].seats + 2, x.number); }
  const any = tripsFor(world, save, { ...ask, cabin: 'any' }, now).list, only = tripsFor(world, save, ask, now).list; assert.ok(any.length >= only.length);
  for (const x of any) { assert.equal(x.fare, x.fares[x.kind]); assert.ok(!(x.leftIn[x.kind] < ask.people)); for (const [k, f] of Object.entries(x.fares)) assert.ok(f >= x.fare || x.leftIn[k] < ask.people, x.number); }
});

test('every type has its own shape seen from above, made from its real size', () => {
  const { drawing, heights, keyType } = world.flightMap, { types } = world.aircraftTypes, ids = new Set(types.map((t) => t.id));
  for (const id of [...drawing.atTail, ...heights.unpressurised, keyType]) assert.ok(ids.has(id), id);
  for (const t of types) {
    const shape = planeShape(world, t.id), xy = shape.path.match(/-?[\d.]+ -?[\d.]+/g).map((p) => p.split(' ').map(Number)), [xs, ys] = [0, 1].map((i) => xy.map((p) => p[i])); assert.ok(xy.flat().every(Number.isFinite), t.id);
    assert.ok(Math.abs(Math.max(...ys) - t.wingspanM / 2) < 1, `${t.id} is as wide as its wings`); assert.ok(Math.max(...xs) <= t.lengthM / 2 + 1 && Math.min(...xs) >= -t.lengthM / 2 - 2, `${t.id} is as long as it is`); assert.ok(ys.every((y) => ys.some((o) => Math.abs(o + y) < 0.02)), `${t.id} is the same on both sides`);
    assert.equal(planeShape(world, t.id), shape, 'drawn once');
  }
});

test('how high and how fast an aircraft is goes up, across and down', () => {
  for (const { id, body, cruiseKmh } of world.aircraftTypes.types) {
    const f = { type: id, leavesAt: now, landsAt: now + 5 * 3600e3 }, at = (minutes) => heightNow(world, f, now + minutes * 60e3), { cruise } = world.flightMap.heights[world.flightMap.heights.unpressurised.includes(id) ? 'low' : body];
    assert.equal(at(0).feet, 0); assert.equal(at(300).feet, 0); assert.deepEqual([at(5).way, at(150).way, at(295).way], [1, 0, -1], id); assert.equal(at(150).feet, cruise); assert.equal(at(150).kmh, cruiseKmh); assert.ok(at(5).kmh < cruiseKmh && at(5).kmh > 0);
  }
  // A short hop never gets as high as it could.
  const hop = { type: world.flightMap.keyType, leavesAt: now, landsAt: now + 20 * 60e3 }; assert.ok(heightNow(world, hop, now + 10 * 60e3).feet < world.flightMap.heights.narrow.cruise);
});

test('every type says which of its figures are estimates in a way its page can read', () => {
  for (const t of world.aircraftTypes.types) assert.ok(t.estimate === undefined || Array.isArray(t.estimate), t.id);
});
