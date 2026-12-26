// The other airlines' aircraft: real-looking, never two alike, and in one place at a time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { airlinesIn, fleetOf, seatsIn, typeOf } from '../sim/airlines.js';
import { localAt } from '../sim/clock.js';
import { airportOf } from '../sim/demand.js';
import { cabinOf, planesOf } from '../sim/rival-planes.js';

const now = Date.parse('2027-01-14T03:00:00Z'), save = { seed: 'q', fleet: [], foundedAt: Date.parse('2026-12-26T00:00:00Z') }, all = airlinesIn(world).map((x) => ({ x, list: planesOf(world, save, x.id, now) }));
test('every aircraft has its own registration, and each airline has as many as its fleet says', () => {
  const names = all.flatMap(({ list }) => list.map((p) => p.registration)); assert.equal(new Set(names).size, names.length);
  for (const { x, list } of all) assert.equal(list.length, fleetOf(world, save, x.id, localAt(now, airportOf(world, x.home).zone).day).reduce((n, f) => n + f.aircraft, 0));
  const { x, list } = all[0], again = planesOf(world, { ...save, fleet: [{ registration: list[0].registration }] }, x.id, now); assert.ok(again.every((p) => p.registration !== list[0].registration));
});
test('an aircraft is flying or on the ground, and was built when its type was made', () => {
  for (const { list } of all) for (const p of list) { const t = typeOf(world, p.type), year = new Date(p.builtAt).getUTCFullYear(); assert.ok(airportOf(world, p.at)); assert.ok(year >= t.inService && p.builtAt <= now, `${p.registration} ${p.type} ${year}`); if (p.flight) assert.ok(p.flight.leavesAt <= now && p.flight.landsAt > now); if (p.next) assert.ok(p.next.leavesAt > now); }
  assert.deepEqual(planesOf(world, save, all[0].x.id, now), all[0].list);
});
test('the seat plans fit, and hold about as many seats as the airline sells', () => {
  for (const { x } of all) for (const type of x.types) { const c = cabinOf(world, x, type); if (!c) continue; assert.equal(c.plan.problems.length, 0, `${x.id} ${type}`); assert.ok(c.plan.seats <= seatsIn(world, x, typeOf(world, type)) + 6, `${x.id} ${type}`); }
});
