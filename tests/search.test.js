// What the search boxes find, and in what order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { json, world } from './load.js';
import { searchAirports, searchAll } from '../app/picker.js';
const all = { ...world, region: json('data/region.json'), settings: json('config/settings.json') };
const codes = (text) => searchAirports(all, text).map((x) => x.code);

test('the airport you mean comes first', () => {
  for (const [text, code] of [['sydney', 'SYD'], ['western sydney', 'WSI'], ['wsi', 'WSI'], ['sin', 'SIN'], ['melbourne', 'MEL'], ['bali', 'DPS'], ['denpasar', 'DPS'], ['noumea', 'NOU'], ['whakatane', 'WHK'], ['sydney airport', 'SYD'], ["nuku'alofa", 'TBU'], ['nukualofa', 'TBU']]) assert.equal(codes(text)[0], code, text);
  assert.deepEqual(codes('  '), []); assert.deepEqual(codes('zzzz'), []);
});
test('words are matched from their start', () => {
  const save = { fleet: [{ id: 1, offer: world.leases.offers[2].id, registration: 'ZK-WHK' }], cabins: [{ id: 1, name: 'Business and Economy' }], routes: [{ id: 'HBA-MEL', ends: ['MEL', 'HBA'] }] };
  const titles = (text) => searchAll(all, save, text).map((x) => x.title);
  assert.equal(titles('sin')[0], 'Singapore'); assert.equal(titles('business')[0], 'Business and Economy'); assert.equal(titles('econ')[0], 'Business and Economy'); assert.equal(titles('zk')[0], 'ZK-WHK');
  assert.equal(titles('hobart')[0], 'Hobart'); assert.ok(titles('hobart').includes('Melbourne to Hobart')); assert.equal(titles('melbourne to')[0], 'Melbourne to Hobart');
  assert.equal(searchAll(all, { ...save, service: { profiles: [{ id: 4, name: 'Short and Sweet' }] } }, 'sweet')[0].go, '#service/4');
});
