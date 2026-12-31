// Where Will You Fly Next counts the same aircraft that the Used Market holds for a new airline.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { foundAirline, bringForward } from '../sim/airline.js';
import { YOU } from '../sim/market.js';
import { aircraftToTry } from '../sim/routes.js';

const now = Date.UTC(2027, 0, 4), living = { ...world, living: { ...world.living, on: true } }, found = (w) => bringForward(foundAirline({ name: 'First Air', iata: 'BZ', icao: 'BZZ', home: 'MEL', colour: world.founding.colour }, now, w), w);

test('a new airline tries routes with the aircraft held for it, and nobody else’s', () => {
  const save = found(living), mine = save.market.list.filter((x) => x.held?.airline === YOU); assert.equal(mine.length, world.market.held.count);
  const other = save.market.list.find((x) => !x.held); other.held = { airline: 'other', until: Infinity };
  const tried = aircraftToTry(living, save); assert.deepEqual(tried.map((x) => x.id), mine.map((x) => x.type)); assert.ok(tried.every((x) => x.craft.rangeKm > 0));
  for (const x of mine) x.held = null; assert.equal(aircraftToTry(living, save).length, world.founding.firstTypes.length, 'with none held, the first ones anybody could start with');
});
