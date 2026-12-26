// A player's several airlines (app/sisters.js) going from one device to another through one account.
import test from 'node:test';
import assert from 'node:assert/strict';
import { json, world as data } from './load.js';
const world = { ...data, settings: json('config/settings.json') }, rules = json('config/online.json'), { game } = world.settings;
// Each device has its own storage, and disk is the one in use.
let disk = new Map(); globalThis.localStorage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => { disk.set(k, v); }, removeItem: (k) => { disk.delete(k); } }; const names = () => [...disk.keys()];
const { foundAirline, bringForward } = await import('../sim/airline.js'), { leaseAircraft } = await import('../sim/fleet.js'), { fillAll } = await import('../sim/systems.js'), { idOf } = await import('../sim/systems/sisters.js');
const { makeSisters, openBackup } = await import('../app/sisters.js'), { put } = await import('../app/shelf.js'), { browser } = await import('../app/store.js'), { pack, unpack } = await import('../app/pack.js'), { makeBundle } = await import('../app/online/bundle.js'), { isWaiting, makeSync } = await import('../app/online/sync.js');

let moment = 0; const later = () => start + DAY + ++moment;
const start = Date.parse('2026-12-07T00:00:00Z'), DAY = 24 * 60 * 60 * 1000, second = { name: 'Second Air', iata: 'Z9', icao: 'SEC', home: 'BNE', colour: world.founding.colour };
function first() {
  let save = bringForward(foundAirline({ ...second, name: 'First Air', iata: 'T7', icao: 'TST', home: 'MEL' }, start, { economy: { ...world.economy, startingCash: 1e8 }, version: game.saveVersion }), world);
  save = leaseAircraft(save, world.leases.offers[0], 'VH-TSA', start, world.leases); const [one] = save.fleet; save.fleet = [...'ABCDEF'].map((x, i) => ({ ...structuredClone(one), id: i + 1, registration: `VH-TS${x}` })); save.nextAircraftId = save.fleet.length + 1; return fillAll(world, save);
}
// The online store: the newest copy, which only a device that has it can replace.
function store() { let kept = null, clock = 0; return { sends: 0, head: async () => kept?.head ?? null, load: async () => kept, async save(uid, { text, at, stamp, root }, head) { assert.equal(head?.time ?? null, kept?.head.time ?? null); this.sends++; kept = { text, head: { time: `t${++clock}`, at, stamp, root, parts: 1 } }; return { time: kept.head.time, parts: 1 }; } }; }
// One device, with the game's own storage of several airlines, squashed from a size the test can choose.
function device(cloud, { squashFrom = game.squashFromLetters } = {}) {
  const own = new Map(), at = { ...world, settings: { ...world.settings, game: { ...game, squashFromLetters: squashFrom } } }, d = { own, save: null, lost: 0 }; let played;
  const box = makeBundle({ saveKey: game.saveKey, others: rules.keys.others, store: { ...browser, names } });
  d.box = box; d.sisters = makeSisters({ world: at, now: later, current: () => d.save, swap: (next) => { d.save = next; }, changed: (flown) => d.changed(flown), unread: () => assert.fail('unreadable') });
  d.sync = makeSync({ cloud, uid: 'me', rules, airlines: box, read: (k) => disk.get(k) ?? null, write: (k, v) => { disk.set(k, v); return true; }, now: later, usable: (t) => Boolean(openBackup(world, t)), lost: () => { d.lost++; }, newer: () => { d.fresh = true; } });
  d.changed = (flown = false) => { const now = box.played(); d.sync.changed(flown, now !== played); played = now; };
  d.on = (job) => { disk = own; return job(); };
  // Closed once everything is saved, then opened again with nothing left from before.
  d.open = () => d.on(async () => { await d.sync.settle(); own.clear(); await d.sync.settle(); played = box.played(); d.sisters.again(true); d.save = await d.sisters.read(); await d.sisters.settle(); await d.sync.settle(); });
  d.keep = (flown) => d.on(() => new Promise((done) => { put(d.sisters.key(), pack(d.save, game.packFromLetters), squashFrom, () => { d.changed(flown); done(); }); }));
  d.look = () => d.on(async () => { const { sisters } = d; return (await sisters.all()).map(({ save }) => [save.airline.name, Math.round(save.cash), save.fleet.map((a) => a.registration).join(), save.sisters.sent.length]); });
  return d;
}

test('the airlines are kept online under the same names as in the browser', () => { assert.equal(rules.keys.others, game.sistersKey); });
for (const [words, options] of [['three airlines', {}], ['three airlines, each squashed,', { squashFrom: 1000 }]]) test(`${words} go from the PC to the phone and back, with every move`, async () => {
  const cloud = store(), pc = device(cloud, options), phone = device(cloud, options); pc.save = first(); await pc.keep(); await pc.open();
  await pc.on(async () => { await pc.sisters.start(second, 7e6); await pc.sisters.start({ ...second, name: 'Third Air', iata: 'Y8', icao: 'THI' }, 6e6).then((x) => assert.equal(x.problem, undefined)); const [a, , c] = (await pc.sisters.all()).map((x) => idOf(x.save)); await pc.sisters.move(a, c, { aircraft: 3 }); await pc.sync.settle(); });
  await phone.open(); assert.deepEqual(await phone.look(), await pc.look()); assert.equal((await phone.look()).length, 3);
  await phone.on(async () => { const [a, b, c] = (await phone.sisters.all()).map((x) => idOf(x.save)); await phone.sisters.move(c, b, { aircraft: 1 }); await phone.sisters.move(a, b, { amount: 2e6 }); await phone.sync.settle(); });
  await pc.open(); assert.deepEqual(await pc.look(), await phone.look()); assert.equal((await pc.look())[1][2], 'VH-TSC'); assert.equal((await pc.look())[1][1], 9e6); assert.deepEqual([pc.lost, phone.lost], [0, 0]);
  // Opening another one is no change, but the other device opens the same one next.
  const { sends } = cloud; await phone.on(async () => { phone.sisters.choose(2); phone.save = await phone.sisters.read(); }); await phone.keep(true); await phone.on(async () => { assert.equal(isWaiting(phone.sync.note()), false); await phone.sync.settle(); }); assert.equal(cloud.sends, sends + 1);
  await pc.open(); assert.equal(pc.save.airline.name, 'Second Air'); assert.equal(pc.lost, 0); await pc.on(async () => { const text = await pc.box.text(); assert.equal(unpack(pc.box.listOf(text)[pc.box.playedIn(text)]).airline.name, 'Second Air'); });
  // The PC removes the very first one while the phone is playing the second: the second takes its place on both.
  await pc.on(() => { pc.sisters.choose(1); pc.sisters.drop(); return pc.sync.settle(); }); await phone.on(async () => { await phone.sync.settle(); phone.sisters.again(); phone.save = await phone.sisters.read(); }); assert.deepEqual(await phone.look(), await pc.look()); assert.deepEqual((await phone.look()).map(([name]) => name).sort(), ['Second Air', 'Third Air']); assert.equal(phone.own.has(game.saveKey), true); assert.equal(phone.lost, 0);
});
test('money moved while the airlines are being read for sending is never in both', async () => {
  const pc = device(store(), { squashFrom: 1000 }), set = (all) => { for (const [key, value] of all) pc.own.set(key, value); }; pc.save = first(); await pc.keep(); await pc.open();
  await pc.on(async () => {
    await pc.sisters.start(second, 7e6); const [a, b] = (await pc.sisters.all()).map((x) => idOf(x.save)), before = new Map(pc.own), was = await pc.box.text(); await pc.sisters.move(a, b, { amount: 1e6 }); const after = new Map(pc.own); assert.notEqual(await pc.box.text(), was);
    set(before); const reading = pc.box.text(); set(after); assert.equal(await reading, was);
  });
});
test('with accounts on, nothing about an airline is ever written in the browser', async () => {
  const own = disk = new Map([['lukeairlinesim.look', 'dark']]), { takeOver, readText, writeText } = await import('../app/store.js'), { makeHolder } = await import('../app/online/bundle.js'); takeOver(makeHolder((key) => key === game.saveKey || key.startsWith(game.sistersKey)));
  try {
    let save = first(); const sisters = makeSisters({ world, now: later, current: () => save, swap: (next) => { save = next; }, changed: () => {}, unread: () => assert.fail('unreadable') }); let done = false; put(game.saveKey, pack(save, game.packFromLetters), 1000, (kept) => { done = kept; }); assert.equal(done, true, 'at once, however big it is');
    await sisters.start(second, 7e6); sisters.choose(2); assert.equal((await sisters.all()).length, 2); assert.ok(readText(game.saveKey)); writeText('lukeairlinesim.look', 'light'); assert.deepEqual([...own], [['lukeairlinesim.look', 'light']]);
  } finally { takeOver(null); }
});
