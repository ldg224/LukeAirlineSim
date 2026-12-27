// The Airport Map: the aircraft it can show the range of, and finding a place on the picture and back again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world, json } from './load.js';
import { rangesOf } from '../app/views/map.js';
import { projection } from '../app/map.js';
import { firstPlanes } from '../sim/fleet.js';

test('every kind of aircraft the player has is offered once, a few to start with until there are any, and two with one name say how far they fly', () => {
  const km = (n) => `${n} km`, type = (part) => world.aircraftMarket.types.find((t) => t.id.startsWith(part)).id, fleet = ['a320', 'a320', 'saab340'].map((x, i) => ({ id: i + 1, type: type(x), built: 0 })), list = rangesOf(world, { fleet }, km);
  assert.equal(new Set(list.map((t) => t.label)).size, list.length); assert.equal(new Set(list.map((t) => t.id)).size, list.length); assert.ok(list.every((t) => typeof t.id === 'string' && t.rangeKm > 0 && t.runwayM > 0)); assert.ok(list[0].name.includes('A320') && list[1].name.includes('340')); assert.equal(list.length, 2, 'only the player’s own once there are any');
  // One of the first four aircraft can have a range of its own.
  const starts = rangesOf(world, { fleet: [] }, km), [first] = starts, old = { ...world.leases.offers[0], rangeKm: first.rangeKm + 1 }, two = rangesOf({ ...world, leases: { ...world.leases, offers: [old] } }, { fleet: [{ id: 1, offer: old.id }, { id: 2, type: firstPlanes(world)[0].type, built: 0 }] }, km); assert.ok(starts.length > 1); assert.deepEqual(two.map((t) => t.label), [old.rangeKm, first.rangeKm].map((n) => `${first.name}, ${n} km`));
});

test('a point on the map turns back into the same place, on both sides of the date line', () => {
  const to = projection(json('config/settings.json').map);
  for (const [lat, lon] of [[-37.67, 144.84], [21.3, -157.9], [0, 180], [-45, 100]]) { const x = to.x(to.unwrap(lon)), y = to.y(lat); assert.ok(Math.abs(to.lat(y) - lat) < 1e-9); assert.ok(Math.abs(to.lon(x) - lon) < 1e-9 || Math.abs(Math.abs(to.lon(x) - lon) - 360) < 1e-9); }
});
