import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { find, planCabin } from '../sim/cabin.js';
import { quoteFitting, storeAfter, sellStored, resaleOf, cabinFacts, sameCabin } from '../sim/fitting.js';
const starts = world.cabin.starts, copy = (x) => structuredClone(x), [plain, mixed] = starts.filter((s) => s.aircraft === starts[0].aircraft), line = (q, id) => q.lines.find((l) => l.id === id).amount, total = (list) => list.reduce((t, s) => t + s.count, 0);

test('the first fitting buys every seat and stores none of the seats the aircraft came with', () => {
  const q = quoteFitting(world, [], null, plain); assert.equal(q.seats.reduce((t, s) => t + s.buy, 0), q.plan.seats); assert.deepEqual(q.out, []); assert.equal(q.total, q.lines.reduce((t, l) => t + l.amount, 0));
  assert.equal(q.total, q.plan.cost.total, 'the design page and the fitting agree');
});
test('seats taken out are stored, and used first next time', () => {
  const first = quoteFitting(world, [], plain, mixed), store = storeAfter([], first); assert.ok(total(store) > 0);
  const back = quoteFitting(world, store, mixed, plain); assert.equal(line(back, 'seats'), 0); assert.ok(back.saved > 0);
  const after = storeAfter(store, back); assert.ok(after.every((s) => s.count > 0)); assert.equal(total(after), planCabin(mixed, find(world.aircraft, mixed.aircraft), world.cabin).seats, 'only the seats of the second cabin are left');
});
test('no seat is ever made or lost', () => {
  const store = [{ seat: plain.cabins[0].seat, count: 40 }], q = quoteFitting(world, store, mixed, plain), now = planCabin(mixed, find(world.aircraft, mixed.aircraft), world.cabin).seats;
  assert.equal(total(store) + now + q.seats.reduce((t, s) => t + s.buy, 0), total(storeAfter(store, q)) + q.plan.seats);
});
test('what stays is not paid for again', () => {
  const next = copy(mixed); next.wifi = world.cabin.wifi.at(-1).id; const q = quoteFitting(world, [], mixed, next);
  assert.equal(line(q, 'seats'), 0); assert.equal(line(q, 'equipment'), 0); assert.equal(line(q, 'facilities'), 0); assert.equal(line(q, 'wifi'), world.cabin.wifi.at(-1).price);
  assert.ok(quoteFitting(world, [], mixed, { ...copy(mixed), name: 'Another Name', id: 9 }).same); assert.ok(!sameCabin(mixed, next));
});
test('selling can only take what is there', () => {
  const seat = plain.cabins[0].seat, store = [{ seat, count: 10 }]; for (const n of [0, -1, 11, 1.5, NaN]) assert.equal(sellStored(store, seat, n), null);
  assert.deepEqual(sellStored(store, seat, 4), [{ seat, count: 6 }]); assert.deepEqual(sellStored(store, seat, 10), []); assert.ok(resaleOf(world, seat, 10) < find(world.cabin.seats, seat).price * 10);
});
test('the game reads a fitted cabin the same way as the one an aircraft came with', () => {
  for (const s of starts) { const f = cabinFacts(world, s); assert.equal(f.cabins.reduce((t, c) => t + c.seats, 0), f.seats); assert.ok(world.cabin.screens.some((x) => x.id === f.screens)); }
});
test('a better seat or more legroom counts for its own class only, and screens, wi-fi and food are left to the service rules', () => {
  const base = structuredClone(starts.find((s) => s.cabins.length > 1)), of = (d) => Object.fromEntries(cabinFacts(world, d).cabins.map((c) => [c.class, c.extraComfort])), was = of(base), last = base.cabins.length - 1, change = (edit) => { const d = structuredClone(base); edit(d); return of(d); };
  const roomy = change((d) => { d.cabins[last].pitchM += 0.05; }), kinds = base.cabins.map((c) => c.class); assert.ok(roomy[kinds[last]] > was[kinds[last]]); assert.equal(roomy[kinds[0]], was[kinds[0]]);
  assert.deepEqual(change((d) => { d.wifi = world.cabin.wifi.at(-1).id; for (const c of d.cabins) c.screens = world.cabin.screens.at(-1).id; }), was);
  // A bed on a big jet is a long way above the usual business seat, which is a recliner. Nothing else should come near that.
  for (const s of starts) for (const c of cabinFacts(world, s).cabins) assert.ok(Math.abs(c.extraComfort) < 4, `${s.id} ${c.class}`);
  assert.equal(new Set(starts.map((s) => `${s.aircraft} ${cabinFacts(world, s).fitted}`)).size, starts.length);
});
test('toilets, food space and wi-fi an aircraft already has cost nothing to keep', () => {
  const came = world.refits.cameWith; for (const o of world.leases.offers) { const d = structuredClone(starts.find((s) => s.aircraft === o.type)); Object.assign(d, came[o.type]); const free = quoteFitting(world, [], null, d).lines.filter((l) => ['facilities', 'wifi'].includes(l.id)); assert.ok(free.every((l) => l.amount === 0), o.id); assert.equal(world.aircraftRunning.aircraft.find((a) => a.id === o.id).wifi, came[o.type].wifi); }
});
