// Names and codes other airlines have: nobody can start with one, and nobody who already has one ever loses it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { codesFor, homesFor } from '../sim/starting.js';
import { bringForward, checkFounding, checkTaken, foundAirline, isUsableSave } from '../sim/airline.js';
import { airlinesIn } from '../sim/airlines.js';

const [other] = airlinesIn(world), start = Date.parse('2026-12-07T00:00:00Z'), input = { name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: world.founding.colour };
test('every other airline keeps its name and both codes to itself, and says who it is', () => {
  for (const a of airlinesIn(world)) { const problems = checkTaken(world, { ...input, name: ` ${a.name.toUpperCase()} `, iata: a.iata, icao: a.icao }); for (const id of ['name', 'iata', 'icao']) assert.ok(problems[id].includes(a.name), `${a.name} ${id}`); }
  assert.deepEqual(checkTaken(world, { ...input, iata: '', icao: '', name: '' }), {});
});
test('codes nobody has are free', () => { const all = airlinesIn(world).flatMap((a) => [a.iata, a.icao]), free = ['A', 'B', 'C', 'Q'].flatMap((x) => ['0', '1', '2', '3'].map((y) => x + y)).find((c) => !all.includes(c)); assert.deepEqual(checkTaken(world, { ...input, iata: free, icao: 'ZZQ' }), {}); });
test('an airline that already has a taken name and codes still opens, keeps them and can change the rest', () => {
  const mine = { ...input, name: other.name, iata: other.iata, icao: other.icao }, save = bringForward(foundAirline(mine, start, { economy: world.economy, version: 1 }), world);
  assert.equal(isUsableSave(JSON.parse(JSON.stringify(save)), 1, world), true); assert.deepEqual(checkFounding(mine, world.founding, world.airports), {});
  assert.deepEqual(checkTaken(world, { ...mine, name: 'Something New' }, mine), {}); assert.deepEqual(checkTaken(world, mine, mine), {});
  const [, second] = airlinesIn(world); assert.ok(checkTaken(world, { ...mine, iata: second.iata }, mine).iata);
});
test('codes offered for a name are free, follow the rules and suit the name', () => {
  for (const name of ['Wattle Air', 'Quantas', 'Zz', 'Émile 9', 'Flying Doctors of the Far West']) for (const id of ['iata', 'icao']) { const list = codesFor(world, name, id); assert.equal(new Set(list).size, list.length); for (const code of list) { assert.equal(checkTaken(world, { [id]: code })[id], undefined); assert.equal(checkFounding({ [id]: code }, world.founding, world.airports)[id], undefined); } if (name.length > 2) assert.ok(list.length, `${name} ${id}`); }
  assert.deepEqual(codesFor(world, '', 'iata'), []);
});
test('every part of the region has homes to suggest, best first, and no airport is in two', () => {
  const seen = new Set(); for (const { name } of world.founding.homes.areas) { const list = homesFor(world, name); assert.ok(list.length, name); list.forEach((x, i) => { assert.ok(!seen.has(x.airport.iata)); seen.add(x.airport.iata); assert.ok(!i || list[i - 1].routes >= x.routes); }); }
  assert.ok(homesFor(world, world.founding.homes.areas[0].name)[0].routes > 0);
});
