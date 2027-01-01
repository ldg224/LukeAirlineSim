// The Used Market real players share: one list for everybody, and one owner for each aircraft on it.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world as raw } from './load.js';
import { bringForward, foundAirline, isUsableSave } from '../sim/airline.js'; import { act, advance } from '../sim/live.js'; import { DAY, HOUR } from '../sim/clock.js';
import { onlyThoseIn, sameWorld } from '../sim/living.js'; import { worldFor } from '../sim/faces.js'; import { cardOf, idFor, meet, metBy, readCard } from '../sim/players.js';
import { usedOn } from '../sim/aircraft-market.js'; import { rangesOf } from '../sim/systems/orders.js'; import { craftOf } from '../sim/fleet.js'; import { takeNow } from '../sim/systems/market.js'; import { claimName, claimedId, onSale } from '../sim/shared-market.js'; import { makeClaims } from '../app/online/claims.js'; import { CloudError } from '../app/online/cloud.js';

const base = onlyThoseIn({ ...raw, version: 1, living: { ...raw.living, on: true }, players: { ...raw.players, on: true } }), { shared } = base.market, FROM = Date.parse(shared.from), T = FROM + 5 * DAY;
const begin = (iata, home, at = T) => { const w = worldFor(base, null); return bringForward(foundAirline({ name: `Air ${iata}`, iata, icao: `X${iata[0]}R`, home, colour: '#07402f' }, at, w), w); };
const forAll = (save) => save.market.list.filter((x) => !x.held && !x.by), plain = (list) => list.map((x) => ({ ...x, free: 0 })), fly = (save, to) => advance(save, to, worldFor(base, save));
const told = (save, taken, now = save.advancedTo) => act(save, now, worldFor(base, save), 'living', (_, copy, out) => meet(worldFor(base, save), copy, out, [], { id: 'me-1', taken })).save;
const buy = (save, id, kind = 'lease', now = save.advancedTo + HOUR) => act(save, now, worldFor(base, save), 'market', (_, copy, out) => takeNow(worldFor(base, save), copy, out, { id, kind }, now));

test('everybody sees the same aircraft with the same numbers, wherever and whenever they began', () => {
  let a = begin('A1', 'BNE'), b = begin('B1', 'PER', T + 9 * DAY); assert.ok(forAll(a).length > 20);
  for (const days of [10, 24, 45]) { const now = T + days * DAY + 13 * HOUR; a = fly(a, now); b = fly(b, now); assert.deepEqual(plain(forAll(a)), plain(forAll(b))); assert.ok(forAll(a).length > 20, `${days} days`); }
  const all = [0, 20, 40, 60].flatMap((n) => onSale(base, T + n * DAY)), byId = new Map(all.map((x) => [x.id, x.registration])); assert.equal(new Set(byId.values()).size, byId.size);
});
test('it opens with aircraft in every part of the world an airline can start in', () => {
  const { areas } = base.founding.homes, open = onSale(base, FROM), land = (x) => base.airports.find((a) => a.iata === x.at).country, share = Math.floor(shared.first / areas.length); assert.equal(open.length, shared.first); assert.equal(new Set(open.map((x) => x.registration)).size, open.length);
  for (const { name, countries } of areas) assert.ok(open.filter((x) => countries.includes(land(x))).length >= share, name); assert.ok(open.every((x) => base.market.reasons[x.because.id]));
});
test('the list is the same played live or caught up, and however it is asked for', () => {
  const s = begin('A1', 'BNE'); let slow = s; for (let n = 1; n <= 12; n++) slow = fly(slow, T + n * DAY); assert.deepEqual(plain(forAll(slow)), plain(forAll(fly(s, T + 12 * DAY))));
  const other = { ...base, market: { ...base.market } }, late = onSale(other, T + 50 * DAY); assert.deepEqual(late, onSale(base, T + 50 * DAY)); assert.deepEqual(onSale(other, T), onSale(base, T));
});
test('what somebody else took is gone, and stays gone', () => {
  const s = begin('A1', 'BNE'), x = forAll(s)[3]; let t = told(s, [x.id]); assert.ok(!t.market.list.some((y) => y.id === x.id)); assert.equal(buy(t, x.id).problem.kind, 'gone');
  t = fly(t, T + 3 * DAY); assert.ok(!t.market.list.some((y) => y.id === x.id)); assert.ok(isUsableSave(JSON.parse(JSON.stringify(t)), 1, worldFor(base, t)));
});
test('what this airline took is in its fleet once, and never comes back to the list', () => {
  const s = begin('A1', 'BNE'), x = forAll(s)[0], done = buy(s, x.id); assert.equal(done.problem, undefined); let t = done.save;
  assert.equal(t.fleet.filter((p) => p.registration === x.registration).length, 1); t = told(fly(t, T + 2 * DAY), []); assert.ok(!t.market.list.some((y) => y.id === x.id || y.registration === x.registration));
});
test('aircraft held for a new airline are its own: nobody else sees them, and they need no claim', () => {
  const a = begin('A1', 'BNE'), b = begin('B1', 'BNE'), held = a.market.list.filter((x) => x.held); assert.equal(held.length, base.market.held.count);
  for (const x of held) { assert.equal(claimName(base, x), null); assert.ok(!forAll(b).some((y) => y.registration === x.registration)); assert.ok(Number(x.id) >= shared.ownFrom); }
  const t = buy(a, held[0].id).save; assert.equal(t.fleet.length, 1); assert.ok(!t.market.list.some((x) => x.held)); assert.deepEqual(plain(forAll(t)), plain(forAll(b)));
});
test('an airline from before the list was shared gets it, and keeps its aircraft', () => {
  const s = begin('A1', 'BNE'), x = forAll(s)[0], had = buy(s, x.id).save, old = structuredClone(had); delete old.market.shared; delete old.market.took; delete old.market.taken; old.market.next = 54; old.market.list = old.market.list.slice(0, 5).map((y, i) => ({ ...y, id: String(i + 1) }));
  const t = bringForward(old, worldFor(base, old)); assert.equal(t.market.shared, shared.list); assert.equal(t.fleet.length, 1); assert.ok(!forAll(t).some((y) => y.registration === x.registration)); assert.deepEqual(plain(forAll(t)), plain(forAll(had)));
});
test('an aircraft another player already flies is not for sale, claimed or not', () => {
  const s = begin('A1', 'BNE'), x = forAll(s)[0], owner = buy(begin('B1', 'PER'), x.id).save, card = readCard(base, idFor('b', owner), JSON.parse(JSON.stringify({ ...cardOf(worldFor(base, owner), owner, T + HOUR), sent: {} }))), w = worldFor(base, metBy(base, s, [card]));
  const t = act(s, T + HOUR, w, 'living', (_, copy, out) => meet(w, copy, out, [card], { id: 'a-1', taken: [] })).save; assert.ok(forAll(s).some((y) => y.id === x.id)); assert.ok(!forAll(t).some((y) => y.registration === x.registration));
});
test("a player's second airline sees the same list, without what the first one took or was held", () => {
  const first = buy(begin('A1', 'BNE'), forAll(begin('A1', 'BNE'))[0].id).save, second = begin('B1', 'PER'), next = { ...second, ...sameWorld(base, first, second) };
  assert.deepEqual(plain(forAll(next)), plain(forAll(first))); assert.equal(next.market.list.filter((x) => x.held).length, base.market.held.count); assert.deepEqual(next.market.took, []); assert.equal(new Set(next.market.list.map((x) => x.id)).size, next.market.list.length);
});

// A store like the real one: the first one in stays, and a second is refused.
function makeStore() {
  const docs = new Map(); let clock = T, broken = false;
  return { docs, breaks: (x) => { broken = x; }, for: (uid) => ({
    claims: async (since) => [...docs].filter(([, x]) => x.at > since).map(([name, x]) => ({ name, ...x })),
    claim: async (name, by) => { if (broken) throw new CloudError('offline', 'No connection'); assert.ok(by.startsWith(uid)); await null; if (!docs.has(name)) docs.set(name, { by, at: new Date(clock += 1000).toISOString() }); return docs.get(name).by; },
    unclaim: async (name) => { docs.delete(name); },
  }) };
}
test('when two players take one aircraft at the same moment, exactly one has it', async () => {
  const store = makeStore(), [a, b] = ['a', 'b'].map((uid) => makeClaims({ world: base, cloud: store.for(uid), now: () => T })), x = onSale(base, T)[0];
  const got = await Promise.all([a.take(x, 'a-1'), b.take(x, 'b-1')]); assert.equal(got.filter(Boolean).length, 1); assert.equal(await a.look() || await b.look(), false);
  assert.deepEqual(a.others('a-1'), got[0] ? [] : [x.id]); assert.deepEqual(b.others('b-1'), got[1] ? [] : [x.id]); assert.equal(claimedId(base, claimName(base, x)), x.id);
});
test('one that was claimed and never bought is still there for whoever claimed it, and one given back is for everyone', async () => {
  const store = makeStore(), a = makeClaims({ world: base, cloud: store.for('a'), now: () => T }), again = makeClaims({ world: base, cloud: store.for('a'), now: () => T }), b = makeClaims({ world: base, cloud: store.for('b'), now: () => T }), x = onSale(base, T)[0];
  assert.ok(await a.take(x, 'a-1')); await again.look(); assert.deepEqual(again.others('a-1'), []); assert.ok(await again.take(x, 'a-1')); assert.ok(!await again.take(x, 'a-2'), 'not for the same player’s other airline');
  assert.ok(!await b.take(x, 'b-1')); await a.giveBack(x); assert.ok(await b.take(x, 'b-1'));
});
test('without a connection nothing is taken', async () => { const store = makeStore(), a = makeClaims({ world: base, cloud: store.for('a'), now: () => T }); store.breaks(true); await assert.rejects(a.take(onSale(base, T)[0], 'a-1'), /No connection/); assert.equal(store.docs.size, 0); });
test('new airports are parking places only for aircraft that come up for sale from the day the world opens', async () => {
  const { parkingFor } = await import('../sim/aircraft-market.js'), { json, world: w } = await import('./load.js'), { parkedIn, everywhereFrom } = json('data/orders.json').used, first = Date.parse(everywhereFrom) / 864e5, facts = { runwayM: 1500 }, countries = (day) => new Set(parkingFor(w, facts, day).map((a) => a.country));
  assert.ok([...countries(first - 1)].every((c) => parkedIn.includes(c))); assert.ok([...countries(first)].some((c) => !parkedIn.includes(c)));
});
test('an aircraft goes as far once it is yours as the list says, and never less far than with the most seats', () => {
  const s = begin('A1', 'BNE'), w = worldFor(base, s), list = usedOn(w, s, T); for (const x of list) { const { now, least, mostSeats } = rangesOf(w, x); assert.ok(least > 0 && least <= now, x.id); assert.ok(mostSeats >= 1, x.id); }
  const x = list.find((y) => !y.held && y.weekly * 60 < s.cash), done = buy(s, x.id); assert.equal(done.problem, undefined); const mine = done.save.fleet.at(-1); assert.equal(craftOf(w, mine).rangeKm, rangesOf(w, x).now);
});

test('a second lot fills the list without changing the number of anything on the first', () => {
  const { more } = shared, begins = Date.parse(more.from), at = begins + 2 * DAY;
  const alone = onSale({ ...base, market: { ...base.market, shared: { ...shared, more: { ...more, from: '2030-01-01' } } } }, at), both = onSale({ ...base, market: { ...base.market } }, at);
  const first = both.filter((x) => Number(x.id) < more.idFrom), extra = both.filter((x) => Number(x.id) >= more.idFrom);
  assert.deepEqual(first, alone);
  assert.ok(extra.length >= Object.values(more.mix).reduce((a, b) => a + b, 0)); assert.ok(extra.every((x) => Number(x.id) < shared.ownFrom && more.mix[x.type]));
  assert.equal(new Set(both.map((x) => x.registration)).size, both.length);
  for (const type of Object.keys(more.mix)) assert.ok(extra.some((x) => x.type === type), type);
  // The same whether a game looked early or only later.
  const late = { ...base, market: { ...base.market } }, early = { ...base, market: { ...base.market } }; onSale(early, begins);
  assert.deepEqual(onSale(early, at + 40 * DAY), onSale(late, at + 40 * DAY));
});

test('an airline sees the second lot, and can take one with a claim of its own', () => {
  const s = begin('A1', 'BNE'), mine = forAll(s).filter((x) => Number(x.id) >= shared.more.idFrom); assert.ok(forAll(s).length > 200 && mine.length > 150);
  const x = mine.sort((a, b) => a.weekly - b.weekly)[0], name = claimName(base, x); assert.match(name, /^[a-z0-9]{1,20}-[0-9]{1,6}$/); assert.equal(claimedId(base, name), x.id);
  const done = buy(s, x.id).save; assert.equal(done.fleet.length, 1); assert.ok(!forAll(done).some((y) => y.id === x.id)); assert.ok(!forAll(told(s, [x.id])).some((y) => y.id === x.id));
});
