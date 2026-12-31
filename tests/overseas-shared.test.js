// Passengers between countries whose routes nobody looked up: the file is up to date, no airport gets more than its own total, and every new airport has somewhere to fly.
import test from 'node:test'; import assert from 'node:assert/strict'; import { world } from './load.js';
import { sharedOut } from '../tools/overseas-shared.mjs'; import { airportOf, overseasTraffic, wasRead, yearlyPassengers } from '../sim/demand.js';
const { pairs } = world.overseasShared, all = Object.entries(pairs).flatMap(([a, to]) => Object.entries(to).map(([b, n]) => [a, b, n * world.demand.overseas.shared.inHundreds]));

test('the file is what the rules give: if this fails, run node tools/overseas-shared.mjs and then node tools/living-routes.mjs', async () => { assert.deepEqual(pairs, await sharedOut(world)); });
test('the routes of an airport come to no more than its overseas passengers', () => {
  const sums = new Map(); for (const [a, b, n] of all) for (const x of [a, b]) sums.set(x, (sums.get(x) ?? 0) + n);
  for (const [iata, sum] of sums) { const total = 1000 * overseasTraffic(world, airportOf(world, iata)); assert.ok(sum <= total * 1.02, `${iata} ${sum} of ${total}`); }
});
test('every new airport with overseas passengers has a route, and it is taken as flown', () => {
  const on = new Set(all.flatMap(([a, b]) => [a, b])), listed = new Set(world.routesOverseas.routes.flatMap((r) => r.between));
  for (const a of world.airports) if (!wasRead(world, a) && 1000 * overseasTraffic(world, a) > world.overseasFlownToday.assumedAbove) assert.ok(on.has(a.iata) || listed.has(a.iata), a.iata);
  for (const [a, b, n] of all) assert.deepEqual(yearlyPassengers(world, airportOf(world, a), airportOf(world, b)), { people: n, source: 'overseas', flown: true });
});
