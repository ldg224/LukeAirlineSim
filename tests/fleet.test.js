import test from 'node:test';
import assert from 'node:assert/strict';
import { json } from './load.js';
import { foundAirline, bringForward, isUsableSave } from '../sim/airline.js';
import { leaseAircraft, offersLeft, depositFor, checkLetters, suggestLetters } from '../sim/fleet.js';
const leases = json('data/leases.json'), rules = json('data/registrations.json'), airports = json('data/airports.json'), photos = json('data/photos.json'), economy = json('data/economy.json');
const start = () => foundAirline({ name: 'Test Air', iata: 'T7', icao: 'TST', home: 'AKL', colour: '#0d7f86' }, 5, { economy, version: 1 });

test('leasing takes the deposit once, and that aircraft leaves the market', () => {
  const before = start(), offer = leases.offers[0], after = leaseAircraft(before, offer, 'ZK-TST', 9, leases);
  assert.equal(after.cash, before.cash - depositFor(offer, leases)); assert.equal(before.fleet.length, 0, 'the old save is not touched');
  assert.equal(after.fleet[0].registration, 'ZK-TST'); assert.ok(!offersLeft(after, leases).includes(offer));
  assert.equal(leaseAircraft(after, offer, 'ZK-TSU', 9, leases), null, 'cannot be leased twice');
  assert.equal(leaseAircraft({ ...before, cash: 1 }, offer, 'ZK-TST', 9, leases), null, 'cannot be leased without the deposit');
  assert.ok(isUsableSave(JSON.parse(JSON.stringify(after)), 1, airports));
});
test('registrations must be three letters and unique', () => {
  const fleet = [{ registration: 'ZK-TST' }];
  assert.ok(checkLetters('T1', 'ZK-', rules, [])); assert.ok(checkLetters('TST', 'ZK-', rules, fleet)); assert.equal(checkLetters('TSU', 'ZK-', rules, fleet), '');
  assert.equal(suggestLetters('TST', 'ZK-', rules, fleet), 'TSU'); assert.equal(suggestLetters('TSZ', 'ZK-', rules, [{ registration: 'ZK-TSZ' }]), 'TSA');
});
test('an airline saved before leasing existed still opens', () => {
  const { fleet, nextAircraftId, ...old } = start();
  assert.ok(isUsableSave(old, 1, airports)); assert.deepEqual(bringForward(old).fleet, []); assert.equal(bringForward(old).nextAircraftId, 1);
});
test('every offer is parked at a real airport and has a photo, and every country has a prefix', () => {
  for (const o of leases.offers) { assert.ok(airports.some((a) => a.iata === o.at), o.id); assert.ok(photos[o.photo]?.shows, o.id); }
  for (const c of Object.keys(json('data/region.json').countries)) assert.ok(rules.prefixes[c], c);
});
