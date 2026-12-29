// A game left open notices a new version, and not while files from an earlier visit could be mixed in.
import test from 'node:test'; import assert from 'node:assert/strict'; import { isNewer } from '../app/newer.js';
test('a new version is noticed at once, unless the page was only just opened', () => {
  assert.equal(isNewer(1000, 1000, 9000, 600), false); assert.equal(isNewer(1000, 900, 9000, 600), false); assert.equal(isNewer(1000, 2000, 9000, 600), true); assert.equal(isNewer(1000, 2000, 100, 600), false);
  assert.equal(isNewer(1000, null, 9000, 600), false); assert.equal(isNewer(NaN, 2000, 9000, 600), false);
});
