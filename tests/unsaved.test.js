// What the player is part way through changing is still there after a refresh, until it is saved, undone or no longer fits.
import test from 'node:test'; import assert from 'node:assert/strict'; import { unsaved } from '../app/unsaved.js';
test('unsaved changes last until they are saved or undone, for one airline and one page at a time', () => {
  const held = {}, store = { read: (key) => held[key] ?? null, write: (key, value) => { if (value === null) delete held[key]; else held[key] = value; } }, open = (foundedAt, name) => unsaved({ world: { settings: { game: { unsavedKey: 'k' } } }, save: { foundedAt } }, name, store);
  open(1, 'a').write('x', { n: 1 }); open(1, 'b').write('x', { n: 2 }); open(2, 'a').write('x', { n: 3 });
  assert.deepEqual([open(1, 'a').read('x'), open(1, 'b').read('x'), open(2, 'a').read('x')], [{ n: 1 }, { n: 2 }, { n: 3 }]);
  assert.equal(open(1, 'a').read('something else'), null); assert.equal(open(3, 'a').read('x'), null);
  open(1, 'a').write('x', null); assert.equal(open(1, 'a').read('x'), null); assert.deepEqual(open(1, 'b').read('x'), { n: 2 });
  open(1, 'b').write('x', null); open(2, 'a').write('x', null); assert.deepEqual(held, {}); held.k = 'not JSON'; assert.equal(open(1, 'a').read('x'), null);
});
