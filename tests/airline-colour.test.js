// Every airline gets a colour of its own from its logo.
import test from 'node:test'; import assert from 'node:assert/strict';
import { world } from './load.js'; import { colourFor, mainColours } from '../sim/airline-colour.js'; import { colourFrom } from '../sim/systems/brand.js';
const { colour: rules } = world.airlineRules, dots = (...list) => list.flatMap(([n, ...dot]) => Array.from({ length: n }, () => dot).flat()), blue = [16, 100, 216, 255], gold = [212, 172, 48, 255], white = [255, 255, 255, 255];
const parts = (hex) => hex.match(/[0-9a-f]{2}/g).map((x) => parseInt(x, 16));
test('a logo gives its main colours, most first, and white, black and clear parts don\'t count', () => {
  const [first, second, ...more] = mainColours(world, dots([500, ...white], [300, 0, 0, 0, 255], [400, 200, 0, 0, 0], [60, ...blue], [30, ...gold], [1, 30, 200, 60, 255])); assert.deepEqual(more, []);
  const [r, g, b] = parts(first), [r2, g2, b2] = parts(second); assert.ok(b > g && g > r, first); assert.ok(r2 > g2 && g2 > b2, second); assert.deepEqual(mainColours(world, dots([500, ...white], [90, 20, 20, 20, 255])), []);
});
test('a dark colour is made bright enough to see', () => { const [c] = mainColours(world, dots([50, 40, 0, 60, 255])), p = parts(c), mid = (Math.max(...p) + Math.min(...p)) / 2 / 255; assert.ok(mid >= rules.light[0] - 0.01, c); assert.ok(p[2] > p[0] && p[0] > p[1], c); });
test('an airline takes its logo\'s next colour when another airline is close to the main one', () => {
  const both = mainColours(world, dots([60, ...blue], [40, ...gold])); assert.equal(colourFor(world, both, []), both[0]); assert.equal(colourFor(world, both, [both[0]]), both[1]); assert.equal(colourFor(world, both, both), both[0], 'its main one when all are taken');
});
test('a logo without a colour gets a spare one unlike the others', () => { const given = []; for (const _ of rules.spare) given.push(colourFor(world, [], given)); assert.equal(given[0], rules.spare[0]); assert.equal(new Set(given).size, rules.spare.length); });
test('painting aircraft keeps the colour a logo gave', () => {
  const brand = { fleet: 1, liveries: [{ id: 1, painted: { a: { tones: ['#c8102e'] } } }] }, as = (airline) => colourFrom(world, { airline, brand }); assert.equal(as({ logo: 'x', colour: '#1064d8' }), '#1064d8'); assert.equal(as({ colour: '#1064d8' }), '#c8102e'); assert.equal(as({ logo: 'x', colour: world.founding.colour }), '#c8102e');
});
