// The Flight Map's aircraft and what Flight Search finds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { inTheAir, shareFlown } from '../sim/sky.js';
import { boardAt } from '../sim/boards.js';
import { planesOf } from '../sim/rival-planes.js';
import { straightThere, tripsFor, SORTS } from '../sim/trips.js';
import { airportOf, isAbroad } from '../sim/demand.js';
import { localAt, MINUTE } from '../sim/clock.js';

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

test('every type has a shape seen from above', () => {
  const { shapes, fourEngines, rearEngines } = world.flightMap, types = world.aircraftTypes.types ?? world.aircraftTypes, ids = new Set(types.map((t) => t.id));
  for (const t of types) assert.ok(shapes[t.body], t.id); for (const id of [...fourEngines, ...rearEngines]) assert.ok(ids.has(id), id);
  assert.deepEqual([...fourEngines].sort(), types.filter((t) => t.engines.startsWith('4')).map((t) => t.id).sort());
});

test('every type says which of its figures are estimates in a way its page can read', () => {
  for (const t of world.aircraftTypes.types) assert.ok(t.estimate === undefined || Array.isArray(t.estimate), t.id);
});
