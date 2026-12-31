// Which new places a player sees on Routes, and the filters over them.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world } from './load.js';
import { foundAirline } from '../sim/airline.js'; import { typeFacts } from '../sim/fleet.js'; import { rivalFlights } from '../sim/demand.js'; import { longEnough } from '../sim/live.js'; import { choosePlaces, destinationsFrom } from '../sim/routes.js';

const save = foundAirline({ name: 'Turtle Air', iata: 'T1', icao: 'TUR', home: 'MEL', colour: '#07402f' }, Date.UTC(2027, 0, 4), world);
const crafts = Object.values(world.aircraftTypes.types ?? world.aircraftTypes).filter((t) => t.id).map((t) => typeFacts(world, t.id)).sort((a, b) => a.runwayM - b.runwayM), small = crafts[0], big = crafts.at(-1), pair = [small, big], every = destinationsFrom(world, save, pair, 'MEL'), pick = (filters) => choosePlaces(world, every, pair, filters);

test('no filter shows every place at least one aircraft can fly to', () => { assert.ok(every.length); assert.deepEqual(pick({}), every); assert.ok(every.every((x) => x.can.length === x.able && x.able > 0)); });
test('choosing an aircraft hides runways too short for it, and all hides what any of them can\'t use', () => {
  const short = every.filter((x) => !longEnough(x.a, big)), left = pick({ suits: big.name }); assert.ok(short.length, 'some places suit only the small one'); assert.ok(left.length);
  assert.ok(left.every((x) => longEnough(x.a, big) && x.market.km <= big.rangeKm)); assert.ok(short.every((x) => !left.includes(x))); assert.ok(pick({ suits: small.name }).some((x) => short.includes(x)));
  assert.deepEqual(pick({ suits: 'all' }), every.filter((x) => pair.every((c) => longEnough(x.a, c) && x.market.km <= c.rangeKm)));
});
test('country, distance, rivals, night bans and slots each keep only what they say, and work together', () => {
  const country = every[0].a.country, bans = world.curfews.curfews.map((c) => c.iata), slots = world.slots.airports.map((x) => x.iata), near = every.map((x) => x.market.km).sort((a, b) => a - b)[Math.floor(every.length / 2)];
  const checks = { country: [country, (x) => x.a.country === country], upTo: [String(near), (x) => x.market.km <= near] }; for (const [id, has] of [['rivals', (x) => rivalFlights(x.market) > 0], ['ban', (x) => bans.includes(x.a.iata)], ['slots', (x) => slots.includes(x.a.iata)]]) { checks[`${id} yes`] = ['yes', has]; checks[`${id} no`] = ['no', (x) => !has(x)]; }
  for (const [key, [value, keeps]] of Object.entries(checks)) assert.deepEqual(pick({ [key.split(' ')[0]]: value }), every.filter(keeps), key);
  assert.deepEqual(pick({ country, upTo: String(near), ban: 'no' }), every.filter((x) => x.a.country === country && x.market.km <= near && !bans.includes(x.a.iata)));
});
