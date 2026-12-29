// A game left open notices a new version, and not before old files have run out.
import test from 'node:test'; import assert from 'node:assert/strict'; import { isNewer } from '../app/newer.js';
test('a new version is offered once, when the old files can no longer be mixed in', () => {
  const mine = 1000, kept = 600; assert.equal(isNewer(mine, { at: 1000, now: 9000 }, kept), false); assert.equal(isNewer(mine, { at: 2000, now: 2100 }, kept), false); assert.equal(isNewer(mine, { at: 2000, now: 2600 }, kept), true);
  assert.equal(isNewer(mine, null, kept), false); assert.equal(isNewer(NaN, { at: 2000, now: 9000 }, kept), false);
});
