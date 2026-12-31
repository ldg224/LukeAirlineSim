import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { typeFacts } from '../sim/fleet.js';
import { equipmentFor, withEquipment } from '../sim/equipment.js';
import { fullLoadKm, loadLimit, mostLoad, usualLoad } from '../sim/payload.js';
import { loadFor } from '../sim/range.js';

const craftFor = (id, more = {}) => ({ ...withEquipment(world, typeFacts(world, id), id, more), ...more });
test('every type carries its most on a short flight, less further out, and never less than a full cabin', () => {
  for (const { id } of world.aircraftTypes.types) {
    const craft = craftFor(id), { rangeKm } = craft, at = (share) => loadLimit(world, craft, rangeKm * share), full = fullLoadKm(world, craft);
    assert.equal(at(0), mostLoad(world, craft), id); assert.ok(Math.abs(at(1) - usualLoad(world, craft)) < usualLoad(world, craft) / 100, id); assert.ok(loadLimit(world, craft, rangeKm * 2) >= usualLoad(world, craft), id);
    for (const share of [0.25, 0.5, 0.75, 1]) assert.ok(at(share) <= at(share - 0.25), `${id} ${share}`);
    assert.ok(full >= 0 && full <= rangeKm, id); assert.ok(mostLoad(world, craft) - loadLimit(world, craft, full) < 1, id);
  }
});
test('winglets leave more for the load, and extra tanks weigh something', () => {
  for (const { id } of world.aircraftTypes.types) {
    const can = equipmentFor(world, id), plain = craftFor(id), { rangeKm } = plain;
    if (can.winglets) assert.ok(loadLimit(world, craftFor(id, { winglets: true }), rangeKm) > loadLimit(world, plain, rangeKm), id);
    if (can.tanks) { const more = craftFor(id, { tanks: can.tanks.most }); assert.ok(loadFor(world, more, 0) < loadFor(world, plain, 0) || more.rangeKm > plain.rangeKm, id); }
  }
});
