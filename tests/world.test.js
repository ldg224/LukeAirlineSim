import test from 'node:test';
import assert from 'node:assert/strict';
import { json } from './load.js';
import { distanceKm, sunAt, isDaylight, pointAt, duskLatitude } from '../sim/geo.js';
import { checkFounding, foundAirline, isUsableSave } from '../sim/airline.js';
const astro = json('data/astronomy.json'), airports = json('data/airports.json'), region = json('data/region.json'), map = json('config/settings.json').map;
const at = (c) => airports.find((a) => a.iata === c);

test('distances match published great-circle figures', () => {
  assert.ok(Math.abs(distanceKm(at('SYD'), at('MEL'), astro) - 706) < 8);
  assert.ok(Math.abs(distanceKm(at('SYD'), at('AKL'), astro) - 2157) < 15);
  assert.ok(distanceKm(at('NAN'), at('APW'), astro) < 1300, 'works across the date line');
});
test('the Sun is where the almanac says', () => {
  const june = sunAt(Date.UTC(2026, 5, 21, 12), astro), sept = sunAt(Date.UTC(2026, 8, 23, 0), astro);
  assert.ok(Math.abs(june.lat - 23.44) < 0.05); assert.ok(Math.abs(june.lon) < 1.5); assert.ok(Math.abs(sept.lat) < 0.3);
  assert.equal(isDaylight(at('SYD'), sunAt(Date.UTC(2026, 11, 26, 2), astro)), true);
  assert.equal(isDaylight(at('SYD'), sunAt(Date.UTC(2026, 11, 26, 14), astro)), false);
  assert.ok(!isDaylight({ lat: duskLatitude(150, june) - 1, lon: 150 }, june));
});
test('range ring points are the right distance away', () => {
  for (const b of [0, 90, 200]) assert.ok(Math.abs(distanceKm(at('SYD'), pointAt(at('SYD'), b, 3000, astro), astro) - 3000) < 1);
});
test('every airport is complete, unique and on the map', () => {
  assert.equal(new Set(airports.map((a) => a.iata)).size, airports.length);
  for (const a of airports) {
    const lon = a.lon < map.west ? a.lon + 360 : a.lon;
    assert.ok(lon >= map.west && lon <= map.east && a.lat >= map.south && a.lat <= map.north, a.iata);
    assert.ok(region.countries[a.country] && a.name, a.iata); new Intl.DateTimeFormat('en-AU', { timeZone: a.zone });
  }
});
test('founding rejects bad input and a good one survives saving', () => {
  const rules = json('data/founding.json');
  assert.deepEqual(Object.keys(checkFounding({}, rules, airports)).sort(), ['colour', 'home', 'iata', 'icao', 'name']);
  const input = { name: ' Test Air ', iata: 'T7', icao: 'TST', home: 'AKL', colour: '#0d7f86' };
  assert.deepEqual(checkFounding(input, rules, airports), {});
  const economy = json('data/economy.json'), a = foundAirline(input, 5, { economy, version: 1 });
  assert.deepEqual(a, foundAirline(input, 5, { economy, version: 1 })); assert.equal(a.airline.name, 'Test Air');
  assert.ok(isUsableSave(JSON.parse(JSON.stringify(a)), 1, airports)); assert.ok(!isUsableSave({ hello: 1 }, 1, airports)); assert.ok(!isUsableSave(null, 1, airports));
});
