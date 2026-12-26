// The Airlines page's figures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { airlinesIn, weekOf } from '../sim/airlines.js';
import { allianceOf, allianceWeek } from '../sim/alliances.js';
import { everyAirline } from '../sim/world.js';

const now = Date.UTC(2026, 11, 28, 3), save = { seed: 'world-test', airline: { iata: '9C', home: 'SYD', name: 'New' }, fleet: [], timetables: [], routes: [], flights: [], cancelled: [] };
test('every airline is listed once, and together they fly every flight', () => {
  const all = everyAirline(world, save, now), [mine, ...others] = all; assert.equal(all.length, airlinesIn(world).length + 1);
  assert.deepEqual([mine.aircraft, mine.routes, mine.flights, mine.passengers, mine.filled, mine.liked, mine.onTime], [0, 0, 0, null, null, null, null]);
  const flown = [...weekOf(world, save, Math.floor(now / 864e5)).routes.values()].flat().reduce((n, r) => n + 2 * r.flights, 0); assert.equal(others.reduce((n, x) => n + x.flights, 0), flown);
  for (const x of others) assert.ok(x.passengers <= x.seats && x.aircraft > 0 && x.routes > 0, x.airline.name);
});

test('an airline is in one alliance at most, some are in none, and shared routes count once', () => {
  const list = world.alliances.alliances, ids = list.flatMap((x) => x.members), known = new Set(airlinesIn(world).map((x) => x.id)); assert.equal(new Set(ids).size, ids.length); assert.ok(ids.every((id) => known.has(id)) && ids.length < known.size);
  for (const a of list) { const x = allianceWeek(world, save, a, Math.floor(now / 864e5)), sum = x.members.reduce((n, m) => n + m.routes, 0); assert.ok(x.routes.size <= sum && x.routes.size > 0); assert.equal([...x.routes.values()].reduce((n, v) => n + v, 0), x.flights); assert.equal(allianceOf(world, a.members[0]), a); }
});
