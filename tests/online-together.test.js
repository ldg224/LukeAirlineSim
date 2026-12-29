// Several accounts, and several devices of one, on one online store at once: what each of them ends up seeing.
import test, { mock } from 'node:test'; import assert from 'node:assert/strict'; import { world as raw } from './load.js'; import { makeStore } from './store-help.js';
import { squash, unsquash } from '../app/squash.js'; import { startWeek, takeListing } from './players-help.js'; import { advance, callOff } from '../sim/live.js'; import { bringForward, foundAirline } from '../sim/airline.js'; import { DAY, HOUR, MINUTE } from '../sim/clock.js'; import { onlyThoseIn } from '../sim/living.js'; import { worldFor } from '../sim/faces.js'; import { cardOf } from '../sim/players.js';
import { onSale } from '../sim/shared-market.js'; import { makePlayers } from '../app/online/players.js'; import { makeNames } from '../app/online/names.js'; import { makeGates } from '../app/online/gates.js'; import { makeClaims } from '../app/online/claims.js';

const base = onlyThoseIn({ ...raw, version: 1, living: { ...raw.living, on: true }, players: { ...raw.players, on: true } }), T = Date.parse(base.market.shared.from) + 5 * DAY, { sending } = base.players;
const begin = (name, iata, icao, at = T) => { const w = worldFor(base, null); return bringForward(foundAirline({ name, iata, icao, home: 'MEL', colour: '#07402f' }, at, w), w); };
const textOf = (...saves) => squash(JSON.stringify({ airlines: saves.map((s) => ({ ...cardOf(worldFor(base, s), s, T), sent: {} })) }));
const setup = () => { const store = makeStore(T); mock.method(globalThis, 'fetch', store.fetch); mock.timers.enable({ apis: ['setTimeout', 'setInterval'] }); const page = Object.assign(new EventTarget(), { hidden: false }), had = globalThis.document; globalThis.document = page; return { store, page, end() { globalThis.document = had; mock.timers.reset(); mock.restoreAll(); } }; };
const open = (store, uid, saves = [], more = {}) => makePlayers({ world: base, cloud: store.device(uid), now: () => store.at, saves: async () => saves, met() {}, lostGates() {}, ...more });
const names = (p) => p.everyone().map((c) => c.face.name).sort(), later = async (store, ms) => { store.at += ms; mock.timers.tick(ms); const from = performance.now(); for (let i = 0; i < 200 || performance.now() - from < 100; i++) await new Promise((done) => setImmediate(done)); };
const air = (name, iata, icao) => ({ name, iata, icao });
const both = async (job) => { const all = setup(); try { await job(all); } finally { all.end(); } };

test('a card written down just before one that was seen already is still found', () => both(async ({ store }) => {
  const p = open(store, 'a'); store.put('players/b', { data: { bytesValue: await textOf(begin('Bee Air', 'B1', 'BEE')) } }, T); await p.look();
  store.put('players/c', { data: { bytesValue: await textOf(begin('Sea Air', 'C1', 'SEA')) } }, T - 2000); await p.look(); assert.deepEqual(names(p), ['Bee Air', 'Sea Air']);
}));
test('everybody is found, however many players there are', () => both(async ({ store }) => {
  const data = { bytesValue: await textOf(begin('Bee Air', 'B1', 'BEE')) }, many = sending.mostPlayers * 2 + 5; for (let i = 0; i < many; i++) store.put(`players/p${i}`, { data }, T - i * 1000); const p = open(store, 'a'); await p.look(); assert.equal(p.everyone().length, many);
}));
test('every aircraft that is taken is found, however many there are', () => both(async ({ store }) => {
  const many = sending.mostClaims * 2 + 5; for (let i = 0; i < many; i++) store.put(`market/${base.market.shared.list}-${i + 1}`, { by: { stringValue: 'b-1' } }, T - i * 1000); const c = makeClaims({ world: base, cloud: store.device('a'), now: () => store.at }); await c.look(); assert.equal(c.others('a-1').length, many);
}));
test('a page left open stops showing an airline whose account is gone, and an aircraft nobody has any more', () => both(async ({ store }) => {
  const x = onSale(base, T)[0], save = begin('Ay Air', 'A1', 'AYE'), b = makeClaims({ world: base, cloud: store.device('b'), now: () => store.at }); store.put('players/b', { data: { bytesValue: await textOf(begin('Bee Air', 'B1', 'BEE')) } }); await b.take(x, 'b-1');
  const p = open(store, 'a'); await p.look(); assert.equal(p.everyone().length, 1); assert.deepEqual(p.forSave(save).me.taken, [x.id]);
  store.drop('players/b'); await b.giveBack(x); for (let ms = 0; ms <= sending.everyoneMs; ms += sending.lookMs) await later(store, sending.lookMs); assert.equal(p.everyone().length, 0); assert.deepEqual(p.forSave(save).me.taken, []);
}));
test('coming back to a tab that was hidden looks at once, and so does being online again', () => both(async ({ store, page }) => {
  const p = open(store, 'a'); await p.look(); page.hidden = true; await later(store, 20 * MINUTE); store.put('players/b', { data: { bytesValue: await textOf(begin('Bee Air', 'B1', 'BEE')) } }); assert.equal(p.everyone().length, 0);
  page.hidden = false; page.dispatchEvent(new Event('visibilitychange')); await later(store, 1); assert.equal(p.everyone().length, 1);
}));
test('a look that fails is tried again sooner than the next one', () => both(async ({ store }) => {
  store.put('players/b', { data: { bytesValue: await textOf(begin('Bee Air', 'B1', 'BEE')) } }); const p = open(store, 'a'); store.down = true; await p.look(); store.down = false; await later(store, sending.everyMs); assert.equal(p.everyone().length, 1);
}));
test('a gate or name already freed on another device doesn’t stop the rest from being freed', () => both(async ({ store }) => {
  const [one, two] = [1, 2].map(() => makeGates({ cloud: store.device('a'), now: () => store.at, keptMs: 1000 })), [x, y, z] = ['1', '2', '3'].map((gate) => ({ at: 'MEL', gate })), has = (...list) => [{ by: 'a-1', list }];
  await one.take(x, 'a-1'); await one.take(y, 'a-1'); store.at += 5000; await one.settle(has(x, y)); await two.settle(has(x, y)); await two.settle(has(y)); assert.deepEqual(store.names('gates'), ['MEL 2']);
  assert.ok(await makeGates({ cloud: store.device('b'), now: () => store.at, keptMs: 1000 }).take(x, 'b-1')); await one.settle(has(z)); assert.deepEqual(store.names('gates'), ['MEL 1', 'MEL 3']);
  const n = [1, 2].map(() => makeNames({ cloud: store.device('a'), now: () => store.at, keptMs: 1000 })), as = (...x) => [{ airline: air(...x), by: 'a-1' }]; for (const d of n) await d.settle(as('Old', 'O1', 'OLD')); await n[0].settle(as('New', 'N1', 'NEW')); await n[1].settle(as('New', 'N1', 'NEW')); assert.deepEqual(store.names('names'), ['iata-N1', 'icao-NEW', 'name-new']);
}));
test('a code given up on another device, and taken by somebody since, can’t be had again', () => both(async ({ store }) => {
  const [one, two, b] = ['a', 'a', 'b'].map((uid) => makeNames({ cloud: store.device(uid), now: () => store.at, keptMs: 1000 })), old = air('Old', 'O1', 'OLD'), next = air('New', 'N1', 'NEW'); await one.settle([{ airline: old, by: 'a-1' }]); await two.settle([{ airline: old, by: 'a-1' }]);
  await two.settle([{ airline: next, by: 'a-1' }]); assert.deepEqual(await b.take(air('Bee', 'O1', 'BEE'), 'b-1'), []); assert.deepEqual(await one.take(air('New', 'O1', 'NEW'), 'a-1'), ['iata']);
}));
test('a device that hasn’t heard yet doesn’t free a gate or code just taken on another one', () => both(async ({ store }) => {
  const make = (how) => [1, 2].map(() => how({ cloud: store.device('a'), now: () => store.at, keptMs: sending.namesKeptMs })), [g, h] = make(makeGates), [n, m] = make(makeNames), x = { at: 'MEL', gate: '1' };
  await g.take(x, 'a-1'); await n.take(air('New', 'N1', 'NEW'), 'a-1'); store.at += 5000; await h.settle([{ by: 'a-1', list: [] }]); await m.settle([{ airline: air('Old', 'O1', 'OLD'), by: 'a-1' }]); assert.deepEqual(store.names('gates'), ['MEL 1']); assert.ok(store.names('names').includes('iata-N1'));
  store.at += sending.namesKeptMs; await h.settle([{ by: 'a-1', list: [] }]); assert.deepEqual(store.names('gates'), []);
}));
test('when a player closes their last airline, its card, names and gates go', () => both(async ({ store }) => {
  const save = begin('Ay Air', 'A1', 'AYE'), p = open(store, 'a', [save]); await p.look(); p.changed(); await later(store, sending.afterMs); assert.deepEqual(store.names('players'), ['a']); assert.equal(store.names('names').length, 3); await makeGates({ cloud: store.device('a'), now: () => T, keptMs: 1 }).take({ at: 'MEL', gate: '1' }, `a-${save.foundedAt}`); store.at += 2 * sending.namesKeptMs;
  await p.closed(async () => false); assert.deepEqual(store.names('players'), ['a'], 'not while the account has an airline'); const q = open(store, 'a'); await q.look(); await q.closed(async () => true); for (const kind of ['players', 'names', 'gates']) assert.deepEqual(store.names(kind), [], kind);
}));
const cardIn = async (store, uid) => { const [d] = [...store.docs.entries()].filter(([name]) => name.endsWith(`players/${uid}`)).map(([, x]) => x); return d ? JSON.parse(await unsquash(d.fields.data.bytesValue)).airlines : null; };
test('a card that could not be sent goes later by itself', () => both(async ({ store }) => {
  const p = open(store, 'a', [begin('Ay Air', 'A1', 'AYE')]); await p.look(); store.down = true; p.changed(); await later(store, sending.afterMs); assert.equal(await cardIn(store, 'a'), null);
  store.down = false; await later(store, sending.everyMs); assert.equal((await cardIn(store, 'a'))[0].name, 'Ay Air');
}));
test('others hear of a cancelled flight within minutes, even if nothing else happens', () => both(async ({ store }) => {
  let save = startWeek(base, takeListing(base, begin('Ay Air', 'A1', 'AYE', T - DAY), T - DAY + HOUR), 'SYD', 100); save = advance(save, T, worldFor(base, save)); const p = open(store, 'a', [], { saves: async () => [save] }), off = async () => JSON.stringify((await cardIn(store, 'a'))[0].planes).includes('"called":true');
  await p.look(); p.changed(); await later(store, sending.afterMs); assert.equal(await off(), false);
  const done = callOff(save, save.flights.find((f) => f.leavesAt > store.at + 6 * HOUR && f.seats).id, store.at, worldFor(base, save)); assert.ok(!done.problem); save = done.save; p.changed();
  await later(store, sending.everyMs); assert.equal(await off(), false, 'not each time'); await later(store, sending.flightsMs); assert.equal(await off(), true);
}));
test('a result stays as it was first sent, for everybody', () => both(async ({ store }) => {
  const save = begin('Ay Air', 'A1', 'AYE'), values = (n) => Object.fromEntries(base.ladder.measures.map(({ id }) => [id, n])), put = (n) => { save.ladder = { ...save.ladder, season: 1, rounds: [{ round: 1, rows: [{ airline: 'you', people: n, values: values(n) }] }] }; }; put(5);
  const p = open(store, 'a', [save]); await p.look(); p.changed(); await later(store, sending.afterMs); assert.equal((await cardIn(store, 'a'))[0].rounds[0].people, 5); const { sent } = (await cardIn(store, 'a'))[0];
  put(9); save.airline.colour = '#112233'; p.changed(); await later(store, sending.hourlyMs); const [card] = await cardIn(store, 'a'); assert.equal(card.colour, '#112233'); assert.equal(card.rounds[0].people, 5); assert.deepEqual(card.rounds[0].values, values(5)); assert.deepEqual(card.sent, sent); assert.equal(p.forSave(save).me.told['1.1'].people, 5);
}));
