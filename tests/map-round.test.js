// A map with no left or right end: which copy of a place is used, and that lines take the short way round.
import test from 'node:test';
import assert from 'node:assert/strict';
import { json, world } from './load.js';
import { roundOf } from '../app/map-round.js';
import { projection } from '../app/map.js';
import { createPainter } from '../app/map-paint.js';
import { frameOf } from '../app/map-ground.js';

const { map } = json('config/settings.json'), round = roundOf(map), to = projection(map), at = (iata) => { const a = world.airports.find((x) => x.iata === iata); return { x: to.x(to.unwrap(a.lon)), y: to.y(a.lat) }; }, close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ${b}`);
const degrees = (a, b) => (round.short(a, b).x - a.x) / to.perDeg;

test('the map goes once round, and the part around the home is on it', () => {
  assert.ok(round.whole); close(round.turn, map.widthPx); for (const a of world.airports) { const p = at(a.iata); assert.ok(p.x >= 0 && p.x < map.widthPx && p.y > 0 && p.y < map.heightPx, a.iata); }
  assert.ok(map.around.west >= map.west && map.around.east <= map.east && map.around.south >= map.south && map.around.north <= map.north);
});
test('flights take the short way round, whichever side of the map’s end they are on', () => {
  const [syd, lax, jfk, lhr] = ['SYD', 'LAX', 'JFK', 'LHR'].map(at);
  assert.ok(degrees(syd, lax) > 85 && degrees(syd, lax) < 95, 'east over the Pacific'); assert.ok(degrees(jfk, lhr) > 70 && degrees(jfk, lhr) < 76, 'east over the Atlantic'); close(degrees(lhr, jfk), -degrees(jfk, lhr)); assert.equal(round.short(syd, at('MEL')).x, at('MEL').x);
  for (const a of world.airports) assert.ok(Math.abs(degrees(syd, at(a.iata))) <= 180);
});
test('something across the end of the map is drawn at both sides, and never more often than it is seen', () => {
  const { turn } = round, half = turn / 4; assert.deepEqual(round.copies(turn - 5, turn + 5, -half, half), [-turn]); assert.deepEqual(round.copies(turn - 5, turn + 5, 0, turn), [-turn, 0]); assert.deepEqual(round.copies(half, half, 0, turn - 1), [0]); assert.deepEqual(round.copies(half, half, turn, turn + 5), []);
  close(round.within(-1), turn - 1); close(round.within(turn + 1), 1); close(round.near(1, turn), turn + 1); close(round.near(turn - 1, 0), -1);
});
test('places either side of the end are shown close together', () => {
  const xs = round.together([at('JFK').x, at('LHR').x, at('LIS').x]); assert.ok((Math.max(...xs) - Math.min(...xs)) / to.perDeg < 76); const [a, b] = round.together([at('SYD').x, at('MEL').x]); close(a - b, at('SYD').x - at('MEL').x); assert.deepEqual(round.together([5]), [5]);
});
test('a map of one region is as it always was', () => {
  const part = roundOf({ widthPx: 100, west: 90, east: 230 }); assert.ok(!part.whole); assert.equal(part.near(5, 1000), 5); assert.equal(part.within(-5), -5); assert.deepEqual(part.copies(0, 10, 5, 50), [0]); assert.deepEqual(part.copies(0, 10, 20, 50), []); const b = { x: 9 }; assert.equal(part.short({ x: 0 }, b), b); assert.deepEqual(part.together([1, 99]), [1, 99]);
});
test('every square of the coastline is painted from the right side of the end', () => {
  const kept = globalThis.Path2D; globalThis.Path2D = class {}; try {
    const frame = frameOf(map), painter = createPainter({ style: json('data/map-ground.json'), outline: { land: '', states: '', countries: '' }, frame }), px = 100, z = 2, many = px * 2 ** z;
    for (let i = 0; i < 2 ** z; i++) {
      const lefts = []; let left = 0; painter.ground({ setTransform: (_, __, ___, ____, x) => { left = x; }, fillRect() {}, fill() { lefts.push(left); }, stroke() {} }, { z, i, j: 1, px }, 1, {});
      // Every dot across it lies on one of the copies.
      for (let x = 0; x <= px; x += px / 4) assert.ok(lefts.some((l) => x >= l - 1e-6 && x <= l + frame.wide * many + 1e-6), `${i} ${x}`); assert.ok(lefts.length <= 2);
    }
  } finally { globalThis.Path2D = kept; }
});
