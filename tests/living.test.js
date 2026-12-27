// The airlines that run themselves after The Great Reset, and the setting that decides which world a new airline starts in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { airlinesNow, isLiving } from '../sim/living.js';
import { airlinesIn } from '../sim/airlines.js';

const START = Date.UTC(2027, 0, 4), after = { ...world, living: { ...world.living, on: true } };
const begin = (w) => bringForward(foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'MEL', colour: '#07402f' }, START, w), w);

test('one setting decides the world a new airline starts in, and an airline stays in the world it started in', () => {
  const now = begin(world), then = begin(after);
  assert.ok(!isLiving(now)); assert.ok(isLiving(then)); assert.ok(isUsableSave(then, then.version, world));
  assert.ok(!isLiving(bringForward(now, after))); assert.ok(isLiving(bringForward(then, world)));
});
test('before the reset every airline is flying, and on its first day only those near the player are there, with money and nothing else', () => {
  assert.deepEqual(airlinesNow(world, begin(world)), airlinesIn(world).map((x) => x.id)); const save = begin(after), there = Object.values(save.living.airlines), near = airlinesIn(world).filter((x) => !world.demand.overseas.asia.includes(x.nations[0]));
  assert.deepEqual(airlinesNow(after, save), near.map((x) => x.id)); assert.ok(there.every((x) => x.cash === world.economy.startingCash && !x.planes.length && !Object.keys(x.routes).length));
});
