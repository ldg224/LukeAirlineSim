import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { json, world } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft, typeFacts, offersLeft, depositFor, checkLetters, suggestLetters, giveLetters } from '../sim/fleet.js';
const leases = json('data/leases.json'), rules = json('data/registrations.json'), airports = json('data/airports.json'), economy = json('data/economy.json');
const start = () => foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'AKL', colour: '#0d7f86' }, 5, { economy, version: 1 });

test('leasing takes the deposit once, and that aircraft leaves the market', () => {
  const before = start(), offer = leases.offers[0], after = leaseAircraft(before, offer, 'ZK-TST', 9, leases);
  assert.equal(after.cash, before.cash - depositFor(offer, leases)); assert.equal(before.fleet.length, 0, 'the old save is not touched');
  assert.equal(after.fleet[0].registration, 'ZK-TST'); assert.ok(!offersLeft(after, leases).includes(offer));
  assert.equal(leaseAircraft(after, offer, 'ZK-TSU', 9, leases), null, 'cannot be leased twice');
  assert.equal(leaseAircraft({ ...before, cash: 1 }, offer, 'ZK-TST', 9, leases), null, 'cannot be leased without the deposit');
  assert.ok(isUsableSave(JSON.parse(JSON.stringify(after)), 1, world));
});
test('registrations must be three letters and unique', () => {
  const fleet = [{ registration: 'ZK-TST' }];
  assert.ok(checkLetters('T1', 'ZK-', rules, [])); assert.ok(checkLetters('TST', 'ZK-', rules, fleet)); assert.equal(checkLetters('TSU', 'ZK-', rules, fleet), '');
  assert.equal(suggestLetters('TST', 'ZK-', rules, fleet), 'TSU'); assert.equal(suggestLetters('TSZ', 'ZK-', rules, [{ registration: 'ZK-TSZ' }]), 'TSA');
});
test('a big airline never runs out of letters, and aircraft once given none get their own', () => {
  const fleet = []; for (let i = 0; i < 700; i++) fleet.push({ registration: `VH-${suggestLetters('TST', 'VH-', rules, fleet)}` });
  assert.equal(new Set(fleet.map((a) => a.registration)).size, 700); assert.ok(fleet.every((a) => /^VH-[A-Z]{3}$/.test(a.registration))); assert.equal(fleet[26].registration, 'VH-TTT'); assert.match(suggestLetters('ZZZ', 'VH-', rules, [{ registration: 'VH-ZZZ' }]), /^ZZA$/);
  const good = fleet.slice(0, 26), save = { airline: { icao: 'TST' }, fleet: [...good, { id: 27, registration: 'VH-' }, { id: 28, registration: 'VH-' }], orders: { nextId: 2, waiting: [{ id: 1, registration: 'VH-' }] } }, mended = giveLetters(save, rules), all = [...mended.fleet, ...mended.orders.waiting].map((a) => a.registration);
  assert.equal(new Set(all).size, 29); assert.ok(all.every((x) => /^VH-[A-Z]{3}$/.test(x))); assert.deepEqual(mended.fleet.slice(0, 26), good); assert.equal(giveLetters(mended, rules), mended);
});
test('an airline saved before leasing existed still opens', () => {
  const { fleet, nextAircraftId, ...old } = start();
  assert.ok(isUsableSave(old, 1, world)); assert.deepEqual(bringForward(old, world).fleet, []); assert.equal(bringForward(old, world).nextAircraftId, 1);
});
test('every offer is parked at a real airport and its type has a picture, and every country has a prefix', () => {
  for (const o of leases.offers) { assert.ok(airports.some((a) => a.iata === o.at), o.id); assert.ok(typeFacts(world, o.type).drawing, o.id); }
  for (const { drawing } of world.aircraft.filter((a) => a.drawing)) for (const size of ['', '-small']) assert.ok(existsSync(new URL(`../assets/planes/${drawing}${size}.webp`, import.meta.url)), drawing);
  for (const c of Object.keys(json('data/region.json').countries)) assert.ok(rules.prefixes[c], c);
});

test('a damaged save is turned away, whatever part of it is damaged', () => {
  const good = JSON.parse(JSON.stringify(leaseAircraft(start(), leases.offers[0], 'ZK-TST', 9, leases))), { id, name, ...layout } = world.cabin.starts[0];
  good.cabins = [{ ...layout, id: 1, name: 'One', aircraft: world.aircraft[0].id }]; good.nextCabinId = 2;
  good.routes = [{ id: 'AKL-SYD', ends: ['AKL', 'SYD'], openedAt: 9, fares: [200, 200] }];
  good.flights = [{ id: '1-1970-01-01', number: 1, aircraft: 1, route: 'AKL-SYD', from: 'AKL', to: 'SYD', km: 2157, abroad: true, day: 0, plannedLeavesAt: 1, plannedLandsAt: 2, leavesAt: 1, landsAt: 2, lateMinutes: 0, onSaleAt: 0, fare: 200, each: 200, seats: 10, sold: 5, profit: 3, held: 0, heldSales: 0, since: 0, want: 5 }];
  const usable = (change) => { const s = structuredClone(good); change(s); return isUsableSave(s, 1, world); };
  assert.ok(usable(() => {}));
  const damage = [(s) => { s.cabins[0].aircraft = 'zzz'; }, (s) => { s.cabins[0] = null; }, (s) => { s.cabins[0].id = '<img>'; }, (s) => { s.cabins[0].cabins = []; }, (s) => { s.cabins[0].cabins[0].rows = 1e9; }, (s) => { s.cabins[0].cabins[0].seat = 'gone'; }, (s) => { s.cabins[0].cabins[0].pitchM = 0; },
    (s) => { s.fleet[0].offer = 'gone'; }, (s) => { s.fleet[0].at = 'ZZZ'; }, (s) => { s.flights[0].to = 'ZZZ'; }, (s) => { s.flights[0].profit = null; }, (s) => { s.ledger[0].amount = 'x'; }, (s) => { s.ledger.push({ at: 1, kind: 'bill', bill: 'gone', amount: -1 }); }, (s) => { s.airline.name = 5; }, (s) => { s.airline.home = 'ZZZ'; }, (s) => { s.cash = null; }, (s) => { delete s.airline; }];
  damage.forEach((change, i) => assert.equal(usable(change), false, `damage ${i} got through`));
  // A flight with any detail missing would stop the game after it had replaced the player's airline.
  for (const part of Object.keys(good.flights[0])) if (part !== 'abroad') assert.equal(usable((s) => { delete s.flights[0][part]; }), false, `a flight without ${part} got through`);
});
test('a big airline never runs out of registrations, or gets one twice', () => {
  const rules = world.registrations, fleet = []; for (let i = 0; i < 80; i++) fleet.push({ registration: `VH-${suggestLetters('ZZY', 'VH-', rules, fleet)}` });
  assert.equal(new Set(fleet.map((a) => a.registration)).size, 80); assert.ok(fleet.every((a) => new RegExp(rules.pattern).test(a.registration.slice(3)))); assert.deepEqual([fleet[0], fleet[1], fleet[2], fleet[26]].map((a) => a.registration), ['VH-ZZY', 'VH-ZZZ', 'VH-ZZA', 'VH-AAY']);
});
