import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js';

const now = Date.UTC(2027, 0, 4), found = () => foundAirline({ name: 'Test Air', iata: 'TT', icao: 'TTT', home: 'MEL', colour: '#07402f' }, now, { ...world, version: 1 });
const paid = (bill, amount, more) => ({ at: now, kind: 'spend', bill, amount, ...more });
// An airline as it was saved before the cut, having paid for cabins and for other things.
const older = () => { const { priceCut: _, ...save } = found(); return { ...save, cash: 1000000, ledger: [...save.ledger, paid('refits', -600000, { aircraft: 1 }), paid('refits', -400001, { order: 1 }), paid('refits', -250000, { aircraft: 1, work: 'equipment' }), paid('wages', -5000)] }; };

test('an older airline gets back most of what it paid for cabins, once, on a line of its own', () => {
  const back = Math.round(1000001 * world.cabin.priceCut.refundShare), before = older(), lines = before.ledger.length, after = bringForward(before, world), line = after.ledger.at(-1);
  assert.equal(after.cash, 1000000 + back); assert.deepEqual([line.bill, line.kind, line.amount], ['cabin-refund', 'income', back]); assert.equal(before.ledger.length, lines); assert.ok(isUsableSave(after, 1, world));
  const again = bringForward(after, world); assert.equal(again.cash, after.cash); assert.equal(again.ledger.length, after.ledger.length);
});
test('one that got something back at an earlier cut gets the rest of its share, not all of it again', () => {
  const save = { ...older(), priceCut: world.cabin.priceCut.number - 1 }; save.ledger = [...save.ledger, { at: now, kind: 'income', bill: 'cabin-refund', amount: 500001 }];
  assert.equal(bringForward(save, world).cash, 1000000 + Math.round(500000 * world.cabin.priceCut.refundShare));
});
test('a new airline, and one that never paid for a cabin, get nothing back', () => {
  const fresh = found(); assert.equal(fresh.priceCut, world.cabin.priceCut.number);
  const later = bringForward({ ...fresh, ledger: [...fresh.ledger, paid('refits', -100000)] }, world); assert.equal(later.cash, fresh.cash);
  const { priceCut: _, ...plain } = fresh; assert.equal(bringForward(plain, world).ledger.length, plain.ledger.length);
});
