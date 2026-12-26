import test from 'node:test';
import assert from 'node:assert/strict';
import { pack, unpack } from '../app/pack.js';

const flight = (i) => ({ id: `101-${i}`, number: 101, aircraft: 1, route: 'HBA-MEL', from: 'MEL', to: 'HBA', km: 617.4, day: 20000 + i, seats: 137, sold: 100 + (i % 30), left: true, landed: true, money: { tickets: 20000 + i, fuel: -3000 } });
const save = { version: 1, cash: 5, airline: { name: 'Test, "Air"' }, flights: [...Array.from({ length: 400 }, (_, i) => flight(i)), { id: '901-1', number: 901, seats: 0, why: null, money: {} }], ledger: [{ at: 1, kind: 'founding', amount: 5 }, { at: 2, kind: 'bill', bill: 'leases', amount: -1, aircraft: 1 }], days: [], notes: [{ id: 1, at: 3, kind: 'x', extra: { a: [1, { b: 2 }] } }] };

test('a big save comes back exactly as it was, and is far smaller', () => { const small = pack(save, 1); assert.deepEqual(unpack(small), save); assert.ok(small.length < JSON.stringify(save).length * 0.5); });
test('a small save and a backup stay plain', () => { assert.equal(pack(save, 1e9), JSON.stringify(save)); assert.deepEqual(unpack(JSON.stringify(save, null, 2)), save); });
