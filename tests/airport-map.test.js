// The aircraft the Airport Map can show the range of.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { rangesOf } from '../app/views/map.js';

test('every kind of aircraft is offered once, the player’s own first, and two with one name say how far they fly', () => {
  const km = (n) => `${n} km`, type = (part) => world.aircraftMarket.types.find((t) => t.id.startsWith(part)).id, fleet = ['a320', 'a320', 'saab340'].map((x, i) => ({ id: i + 1, type: type(x), built: 0 })), list = rangesOf(world, { fleet }, km);
  assert.equal(new Set(list.map((t) => t.label)).size, list.length); assert.equal(new Set(list.map((t) => t.id)).size, list.length); assert.ok(list.every((t) => typeof t.id === 'string' && t.rangeKm > 0 && t.runwayM > 0)); assert.ok(list[0].name.includes('A320') && list[1].name.includes('340')); assert.equal(list.filter((t) => t.name === list[1].name).length, 1, 'one a new airline could start with isn’t there twice');
  // One of the first four aircraft can have a range of its own.
  const [first, second] = rangesOf(world, { fleet: [] }, km), old = { ...world.leases.offers[0], rangeKm: first.rangeKm + 1 }, two = rangesOf({ ...world, leases: { ...world.leases, offers: [old] } }, { fleet: [{ id: 1, offer: old.id }] }, km); assert.deepEqual(two.slice(0, 2).map((t) => t.label), [old.rangeKm, first.rangeKm].map((n) => `${first.name}, ${n} km`)); assert.equal(two[2].label, second.name);
});
