import test from 'node:test';
import assert from 'node:assert/strict';
const box = new Map(); let room = Infinity;
globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => { if (v.length > room) throw new Error('full'); box.set(k, v); }, removeItem: (k) => box.delete(k) };
const { put, putRaw, openText, hurry } = await import('../app/shelf.js');
const big = (n) => JSON.stringify({ n, list: Array.from({ length: 4000 }, (_, i) => i) }), kept = (key, text) => new Promise((done) => put(key, text, 1000, done));

test('a small airline goes in at once, as it is', () => { let told; put('a', '{"n":1}', 1000, (ok) => { told = ok; }); assert.equal(told, true); assert.equal(box.get('a'), '{"n":1}'); });
test('a big one is squashed, opens the same, and fits where it would not have', async () => { room = big(1).length - 1; assert.equal(await kept('b', big(1)), true); assert.equal(await openText(box.get('b')), big(1)); room = 10; assert.equal(await kept('b', big(2)), false); assert.equal(await openText(box.get('b')), big(1)); room = Infinity; });
test('many saves in a row end with the newest, and everyone is told', async () => { let told = 0; for (let i = 0; i < 30; i++) put('c', big(i), 1000, () => { told++; }); await kept('c', big(30)); assert.equal(told, 30); assert.equal(await openText(box.get('c')), big(30)); });
test('an airline removed while it is being squashed stays removed', async () => { put('d', big(1), 1000, () => assert.fail('it was saved')); putRaw('d', null); await kept('x', big(1)); await kept('x', big(2)); assert.equal(box.has('d'), false); });
test('closing the page saves what is still waiting, or leaves the last good copy', async () => {
  let told = 0; put('e', big(1), 1000, () => { told++; }); put('e', big(2), 1000, () => { told++; }); hurry(); assert.equal(box.get('e'), big(2)); assert.equal(told, 2); await kept('x', big(3)); await kept('x', big(4)); assert.equal(box.get('e'), big(2));
  await kept('f', big(1)); room = big(1).length - 1; const last = kept('f', big(2)); hurry(); assert.equal(await openText(box.get('f')), big(1)); await last; assert.equal(await openText(box.get('f')), big(2)); room = Infinity;
});
