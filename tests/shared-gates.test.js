// Airport gates among real players: one set for everybody, the first to rent one has it, and nobody can take them all.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world as raw } from './load.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js'; import { act } from '../sim/live.js'; import { DAY, HOUR } from '../sim/clock.js'; import { onlyThoseIn } from '../sim/living.js'; import { worldFor } from '../sim/faces.js';
import { cardOf, idFor, meet, metBy, readCard } from '../sim/players.js'; import { allGatesAt, gatesAt, gatesHeld, holderOf, isForRent, mostGates, rentOf, rentsGates } from '../sim/gates.js'; import { leaveGate, loseGate, rentGate } from '../sim/systems/gates.js'; import { wordsFor } from '../sim/systems.js'; import { makeGates, gateName } from '../app/online/gates.js';

const base = onlyThoseIn({ ...raw, version: 1, living: { ...raw.living, on: true }, players: { ...raw.players, on: true } }), T = Date.parse(base.market.shared.from) + 5 * DAY;
const begin = (iata, home) => { const w = worldFor(base, null); return { ...bringForward(foundAirline({ name: `Air ${iata}`, iata, icao: `X${iata[0]}R`, home, colour: '#07402f' }, T, w), w), cash: 1e8 }; };
const gates = (save, job, now = T + HOUR) => { const w = worldFor(base, save); return act(save, now, w, 'gates', (mine, copy, out) => job(w, copy, mine, out)); }, rent = (save, gate, at = 'MEL', now) => gates(save, (w, copy, mine, out) => rentGate(w, copy, mine, out, { at, gate }), now), leave = (save) => gates(save, (w, copy, mine, out) => leaveGate(w, copy, mine, out, mine.list[0].id), T + 2 * HOUR).save;
const card = (save, uid, change = (x) => x) => readCard(base, idFor(uid, save), change(JSON.parse(JSON.stringify({ ...cardOf(worldFor(base, save), save, T + HOUR), sent: {} }))));
const meets = (save, uid, cards, kin = []) => { const me = { id: idFor(uid, save), kin, taken: [] }, w = worldFor(base, metBy(base, save, cards, me)), done = act(save, T + 3 * HOUR, w, 'living', (_, copy, out) => meet(w, copy, out, cards, me)); assert.equal(done.problem, undefined); return done.save; };
const who = (save, id, at = 'MEL') => holderOf(worldFor(base, save), at, gatesAt(base, at).find((g) => g.id === id), save), free = (at) => gatesAt(base, at).filter((g) => isForRent(base, at, g.id)).map((g) => g.id);
const a = begin('A1', 'MEL'), b = begin('B1', 'SYD'), [g, h] = free('MEL'), has = rent(a, g).save;

test('a gate somebody rents shows their name to the others, who can’t rent it until it is given up', () => {
  assert.deepEqual(card(has, 'a').gates, [{ at: 'MEL', gate: g }]); const met = meets(b, 'b', [card(has, 'a')]); assert.equal(who(met, g), idFor('a', a)); assert.equal(who(met, h), 'offered'); assert.equal(rent(met, g).problem.kind, 'gone'); assert.equal(rent(met, h).problem, undefined); assert.ok(isUsableSave(JSON.parse(JSON.stringify(met)), 1, worldFor(base, met)));
  const later = meets(met, 'b', [card(leave(has), 'a')]); assert.equal(who(later, g), 'offered'); assert.equal(rent(later, g).problem, undefined); assert.equal(who(meets(met, 'b', []), g), 'offered');
});
test('every player sees the same gates for rent, at every airport', () => {
  const met = meets(b, 'b', [card(has, 'a')]); for (const { iata } of base.gates.airports.filter((x) => rentsGates(base, x.iata))) { const w = worldFor(base, met); assert.deepEqual(gatesAt(w, iata).filter((x) => isForRent(w, iata, x.id)).map((x) => x.id), free(iata), iata); assert.equal(mostGates(w, met, iata), Math.max(1, Math.floor(free(iata).length / base.gates.perPlayer.oneIn))); }
});
test('every gate the page says is for rent can be rented', () => {
  for (const { iata } of base.gates.airports.filter((x) => rentsGates(base, x.iata))) for (const x of allGatesAt(base, iata)) assert.equal(holderOf(worldFor(base, a), iata, x, a) === 'offered', !rent(a, x.id, iata).problem, `${iata} ${x.id}`);
});
test('one player can only rent their share of an airport, all their airlines together', () => {
  const most = mostGates(base, a, 'MEL'), list = free('MEL'); let s = a; for (const id of list.slice(0, most)) s = rent(s, id).save; assert.equal(gatesHeld(s, 'MEL'), most); assert.equal(rent(s, list[most]).problem.kind, 'most'); assert.equal(rent(s, free('SYD')[0], 'SYD').problem, undefined);
  const second = meets(b, 'a', [], [card(s, 'a')]); assert.equal(gatesHeld(second, 'MEL'), most); assert.equal(rent(second, list[most]).problem.kind, 'most'); const other = meets(b, 'b', [card(s, 'a')]); assert.equal(gatesHeld(other, 'MEL'), 0); assert.equal(rent(other, list[most]).problem, undefined);
});
test('a made-up card can’t take more than its share, or gates that aren’t for rent', () => {
  const said = (list) => card(a, 'a', (x) => ({ ...x, gates: list })).gates, shared = gatesAt(base, 'MEL').find((x) => !isForRent(base, 'MEL', x.id)); assert.equal(said(free('MEL').map((gate) => ({ at: 'MEL', gate }))).length, mostGates(base, a, 'MEL'));
  assert.deepEqual(said([{ at: 'MEL', gate: shared.id }, { at: 'XXX', gate: g }, { at: 'MEL', gate: '<b>' }, null, 'x', { at: 'MEL', gate: g }, { at: 'MEL', gate: g }]), [{ at: 'MEL', gate: g }]); assert.deepEqual(said('x'), []);
});
test('one that was somebody else’s goes back with the last rent, and the Inbox says so', () => {
  const lost = gates(has, (w, copy, mine, out) => loseGate(w, copy, mine, out, mine.list[0].id)).save; assert.equal(lost.gates.list.length, 0); assert.equal(lost.cash - has.cash, rentOf(base, gatesAt(base, 'MEL').find((x) => x.id === g))); const words = wordsFor(worldFor(base, lost), lost, lost.notes.at(-1), {}); assert.match(words.title, /Another Airline/);
});
test('one given up soon after it was rented is free at once', async () => {
  const s = store(), p = makeGates({ cloud: s.player('a'), now: () => 0, keptMs: 1e6 }), x = { at: 'MEL', gate: '1' }; await p.take(x, 'a-1'); await p.settle([{ by: 'a-1', list: [x] }]); await p.settle([{ by: 'a-1', list: [] }]); assert.equal(s.kept.size, 0);
});
// The store as config/firestore.rules makes it.
function store() { const kept = new Map(); return { kept, player: (uid) => ({ account: () => ({ uid }), gatesOf: async (x) => [...kept].filter(([, by]) => by.startsWith(`${x}-`)).map(([key]) => ({ key, at: -Infinity })), claimGate: async (key, by) => { await null; if (!kept.has(key)) kept.set(key, by); return kept.get(key); }, dropGate: async (key) => { kept.delete(key); } }) }; }
test('two who press Rent at the same moment can’t both have it', async () => {
  const s = store(), [p, q] = ['a', 'b'].map((uid) => makeGates({ cloud: s.player(uid), now: () => 0, keptMs: 10 })), x = { at: 'KUL', gate: 'T2-K1/L1' }; assert.deepEqual((await Promise.all([p.take(x, 'a-1'), q.take(x, 'b-1')])).filter(Boolean).length, 1); assert.deepEqual([...s.kept.keys()], ['KUL T2-K1~L1']); assert.ok(!gateName(x).includes('/'));
});
test('what is given up is freed, one just taken is left alone, and one that is somebody else’s is told', async () => {
  let at = 0; const s = store(), p = makeGates({ cloud: s.player('a'), now: () => at, keptMs: 10 }), x = { at: 'MEL', gate: '1' }, y = { at: 'MEL', gate: '2' }; s.kept.set('MEL 2', 'b-1'); assert.ok(await p.take(x, 'a-1')); assert.deepEqual(await p.settle([{ by: 'a-1', list: [] }]), []); assert.ok(s.kept.has('MEL 1'));
  at = 100; assert.deepEqual(await p.settle([{ by: 'a-1', list: [x, y] }]), [{ by: 'a-1', ...y }]); assert.ok(s.kept.has('MEL 1')); await p.settle([{ by: 'a-1', list: [] }]); assert.deepEqual([...s.kept.keys()], ['MEL 2']); await p.take(x, 'a-1'); await p.giveBack(x); assert.ok(!s.kept.has('MEL 1'));
});
