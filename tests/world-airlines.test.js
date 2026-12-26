// The Airlines page's figures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { airlinesIn, weekOf } from '../sim/airlines.js';
import { everyAirline } from '../sim/world.js';

const now = Date.UTC(2026, 11, 28, 3), save = { seed: 'world-test', airline: { iata: '9C', home: 'SYD', name: 'New' }, fleet: [], timetables: [], routes: [], flights: [], cancelled: [] };
test('every airline is listed once, and together they fly every flight', () => {
  const all = everyAirline(world, save, now), [mine, ...others] = all; assert.equal(all.length, airlinesIn(world).length + 1);
  assert.deepEqual([mine.aircraft, mine.routes, mine.flights, mine.passengers, mine.filled, mine.liked, mine.onTime], [0, 0, 0, null, null, null, null]);
  const flown = [...weekOf(world, save, Math.floor(now / 864e5)).routes.values()].flat().reduce((n, r) => n + 2 * r.flights, 0); assert.equal(others.reduce((n, x) => n + x.flights, 0), flown);
  for (const x of others) assert.ok(x.passengers <= x.seats && x.aircraft > 0 && x.routes > 0, x.airline.name);
});
