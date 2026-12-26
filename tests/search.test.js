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
test('one search finds pages, airlines, alliances and aircraft types, in groups', () => {
  const save = { fleet: [], cabins: [], routes: [] }, find = (text) => searchAll(all, save, text), groups = (text) => [...new Set(find(text).map((x) => x.group))], { searchEach, searchResults } = all.settings.ui;
  assert.deepEqual(find('seat').map((x) => x.title), ['Seat Inventory', 'Seat Explorer']); assert.equal(find('ledger')[0].go, '#ledger'); assert.equal(find('finance overview')[0].go, '#finance');
  const airline = world.airlines.airlines[0], alliance = world.alliances.alliances[0], type = world.aircraftTypes.types[0];
  assert.ok(find(airline.name).some((x) => x.go === `#airlines/${airline.id}`)); assert.equal(find(airline.iata).find((x) => x.group === 'Airlines').go, `#airlines/${airline.id}`); assert.equal(find(alliance.name)[0].go, `#alliances/${alliance.id}`); assert.ok(find(type.name).some((x) => x.go === `#manufacturers/${type.id}`));
  // The best match leads, whatever kind it is, and nothing matches only because of the words we put around it.
  assert.equal(groups('routes')[0], 'Pages'); assert.equal(groups('sydney')[0], 'Airports'); assert.ok(find('air').find((x) => x.group === 'Airlines').all < world.airlines.airlines.length);
  for (const text of ['a', 's', 'australia']) { const list = find(text), each = Map.groupBy(list, (x) => x.group), most = each.size > 1 ? searchEach : searchResults; for (const [name, some] of each) { assert.ok(some.length <= most, `${text} ${name}`); assert.equal(some.length, some[0].shown); assert.ok(some[0].all >= some[0].shown); } }
  assert.deepEqual(find(' '), []); assert.deepEqual(find('zzzz'), []);
});
