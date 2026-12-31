// A new airline's logo: chosen at the start, it is in the airline's first save and stays there.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world } from './load.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js'; import { newSister } from '../sim/systems/sisters.js';
const NOW = Date.UTC(2026, 11, 31, 4), logo = 'data:image/webp;base64,AAAA', input = { name: 'First Air', iata: '0Z', icao: 'FTZ', home: 'MEL', colour: '#07402f' }, found = (more) => bringForward(foundAirline({ ...input, ...more }, NOW, { economy: world.economy, version: 1 }), world);

test('a logo chosen at the start is kept, and one put off leaves nothing behind', () => {
  const s = found({ logo }), again = bringForward(JSON.parse(JSON.stringify(s)), world); assert.equal(again.airline.logo, logo); assert.ok(isUsableSave(again, 1, world));
  const none = found({}); assert.equal('logo' in none.airline, false); assert.ok(isUsableSave(none, 1, world));
});
test('another airline of the player’s starts with its own logo', () => {
  const made = bringForward(newSister(world, found({}), { n: 1, amount: 1e6, found: { ...input, name: 'Second Air', logo, at: NOW + 1 } }, 1), world); assert.equal(made.airline.logo, logo); assert.ok(isUsableSave(made, 1, world));
});
