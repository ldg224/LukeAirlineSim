import test from 'node:test';
import assert from 'node:assert/strict';
import { makeNames, nameKeys } from '../app/online/names.js';

// The store as config/firestore.rules makes it: the first one in has it.
function store() { const kept = new Map(); return { kept, player: (uid) => ({ account: () => ({ uid }), namesOf: async (who) => [...kept].filter(([, by]) => by.startsWith(`${who}-`)).map(([key]) => ({ key, at: -Infinity })), claimNameFor: async (key, by) => { if (!kept.has(key)) kept.set(key, by); return kept.get(key); }, dropName: async (key) => { kept.delete(key); } }) }; }
const air = (name, iata, icao) => ({ name, iata, icao });

test('a name is the same whatever its spaces and capitals', () => { assert.deepEqual(nameKeys(air('Sky  Blue!', 'S1', 'SKB')), nameKeys(air('SKYBLUE', 'S1', 'SKB'))); });
test('two who start at the same moment can’t both have a code, and the one who misses out keeps nothing', async () => {
  const s = store(), [a, b] = ['a', 'b'].map((uid) => makeNames({ cloud: s.player(uid), now: () => 0, keptMs: 10 }));
  assert.deepEqual(await a.take(air('One', 'Q1', 'ONE'), 'a-1'), []); assert.deepEqual(await b.take(air('Two', 'Q1', 'TWO'), 'b-1'), ['iata']); assert.deepEqual([...s.kept.keys()].sort(), ['iata-Q1', 'icao-ONE', 'name-one']);
  assert.deepEqual(await b.take(air('Two', 'Q2', 'TWO'), 'b-1'), []); assert.deepEqual(await a.take(air('One', 'Q1', 'ONE'), 'a-1'), []);
});
test('airlines from before are written down, a new name frees the old one, and one just taken is left alone', async () => {
  let at = 0; const s = store(), n = makeNames({ cloud: s.player('a'), now: () => at, keptMs: 10 }), old = [{ airline: air('Old', 'O1', 'OLD'), by: 'a-1' }];
  await n.settle(old); assert.equal(s.kept.size, 3); assert.deepEqual(await n.take(air('New', 'O1', 'OLD'), 'a-1'), []); await n.settle(old); assert.ok(s.kept.has('name-new'));
  at = 100; await n.settle([{ airline: air('New', 'O1', 'OLD'), by: 'a-1' }]); assert.deepEqual([...s.kept.keys()].sort(), ['iata-O1', 'icao-OLD', 'name-new']);
});
test('a name given up soon after it was taken is free at once', async () => {
  const s = store(), n = makeNames({ cloud: s.player('a'), now: () => 0, keptMs: 1e6 }), as = (name) => [{ airline: air(name, 'O1', 'OLD'), by: 'a-1' }]; await n.take(as('Two')[0].airline, 'a-1'); await n.settle(as('Two')); await n.settle(as('Three')); assert.ok(!s.kept.has('name-two') && s.kept.has('name-three'));
});
test('a code somebody already had before this stays theirs, and the game goes on', async () => { const s = store(); s.kept.set('iata-O1', 'b-1'); const n = makeNames({ cloud: s.player('a'), now: () => 0, keptMs: 10 }); await n.settle([{ airline: air('Old', 'O1', 'OLD'), by: 'a-1' }]); assert.equal(s.kept.get('iata-O1'), 'b-1'); assert.equal(s.kept.get('icao-OLD'), 'a-1'); });
