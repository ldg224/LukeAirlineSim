// Cities, and the states and regions of each country.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './load.js';
import { citiesIn, cityOf, regionName, regionOfAirport, regionsIn, serving } from '../sim/places.js';

const lands = Object.keys(world.region.countries);
test('every city is in one of our countries, with people, a time zone and a region that exists', () => {
  const all = citiesIn(world); assert.equal(new Set(all.map((c) => c.id)).size, all.length);
  for (const c of all) { assert.ok(lands.includes(c.country) && c.people > 0 && c.zone, c.name); assert.ok(!c.region || regionName(world, c.region), c.name); assert.doesNotThrow(() => new Intl.DateTimeFormat('en-AU', { timeZone: c.zone })); }
  for (const code of lands) assert.ok(citiesIn(world, { country: code }).length, code); assert.equal(cityOf(world, 'none'), null);
});
test('an airport’s region is in its own country, and every airport with one is listed there once', () => {
  let listed = 0; for (const code of lands) for (const r of regionsIn(world, code)) { listed += r.airports.length; assert.ok(r.airports.every((a) => a.country === code), r.name); }
  const known = world.airports.filter((a) => regionOfAirport(world, a.iata)); assert.equal(listed, known.length); assert.ok(known.length > world.airports.length * 0.9);
  assert.equal(regionName(world, regionOfAirport(world, 'SYD')), 'New South Wales'); assert.equal(regionName(world, regionOfAirport(world, 'CGK')), 'Banten');
});
test('a city lists the airports close enough to serve it, or else the closest one', () => {
  const far = citiesIn(world).map((c) => serving(world, c)).find((l) => l[0].km > world.countryPages.servesKm); assert.equal(far.length, 1);
  const sydney = serving(world, citiesIn(world, { region: regionOfAirport(world, 'SYD') })[0]); assert.equal(sydney[0].airport.iata, 'SYD'); sydney.forEach((x, i) => assert.ok(x.km <= world.countryPages.servesKm && (!i || x.km >= sydney[i - 1].km)));
});
