// The fuel price goes by the date alone and never jumps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { DAY } from '../sim/clock.js';
import { perKg, perLitre, pricesBetween, usualPerLitre } from '../sim/fuel.js';

const start = Date.parse('2026-12-26T00:00:00Z'), days = pricesBetween(world, start, start + 3650 * DAY).map((x) => x.price / usualPerLitre(world));
test('fuel costs the same all day and changes once a day', () => {
  const noon = Date.parse('2026-12-27T02:00:00Z'); assert.equal(perLitre(world, noon), perLitre(world, noon + DAY / 4)); assert.notEqual(perLitre(world, noon), perLitre(world, noon + DAY));
});
test('fuel moves like the real price, without sudden jumps or silly prices', () => {
  assert.ok(days.every((x, i) => !i || Math.abs(x / days[i - 1] - 1) < 0.03)); assert.ok(Math.min(...days) > 0.55 && Math.max(...days) < 1.7);
  const mean = days.reduce((a, b) => a + b) / days.length; assert.ok(Math.abs(mean - 1) < 0.15, `average ${mean}`); assert.ok(Math.max(...days) / Math.min(...days) > 1.4);
});
test('the plain price a kilogram is the usual price', () => assert.ok(Math.abs(usualPerLitre(world) / world.flightCosts.fuel.kgPerLitre - world.flightCosts.fuelPerKg) < 0.01 && perKg(world, start) > 0));
