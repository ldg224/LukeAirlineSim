// Writes data/living-routes.json: every pair of airports some airline flies today, which is where the airlines that run themselves can fly. Finding them means looking at every two airports, so it is done here and not each time the game opens.
// Run it after changing airports, routes or how passengers are worked out:   node tools/living-routes.mjs
// tests/living-costs.test.js says when it needs running again.
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function flownNow(world) { const { findFlown } = await import('../sim/markets.js'), { airportOf, marketFor, routeId } = await import('../sim/demand.js'); return findFlown(world).filter((ends) => marketFor(world, ...ends.map((x) => airportOf(world, x))).peopleAWeek > 0).map((ends) => routeId(...ends)).sort(); }
// How much of each limit between countries today's airlines use in a week, in the limit's own unit. With what data/rights.json says is left, that is all of it.
export async function limitsFlown(world, routes) {
  const { airlinesOn } = await import('../sim/airlines.js'), { limitFor, usedBy } = await import('../sim/rights.js'), { airportOf, isAbroad } = await import('../sim/demand.js'), { craftOf } = await import('../sim/fleet.js'), day = Date.parse(world.rights.readOn) / (24 * 60 * 60 * 1000), flown = {}, nation = (c) => world.rights.countryFor[c] ?? c;
  for (const id of routes) { const [a, b] = id.split('-').map((x) => airportOf(world, x)); if (!isAbroad(world, a, b)) continue;
    for (const x of airlinesOn(world, {}, id, day)) { const { nations } = world.airlines.airlines.find((y) => y.id === x.airline), home = nations.map(nation).find((c) => [a, b].some((y) => nation(y.country) === c)), limit = home && limitFor(world, home, a, b); if (!limit?.allowed || limit.unlimited) continue;
      flown[limit.group] = (flown[limit.group] ?? 0) + usedBy(limit, craftOf(world, { id: 1, type: x.type, came: world.cabin.starts.find((s) => s.aircraft === x.type).id, engines: world.aircraftMarket.types.find((t) => t.id === x.type).engines[0], hours: 0, cycles: 0 }), x.flights); } }
  return Object.fromEntries(Object.entries(flown).sort(([a], [b]) => (a < b ? -1 : 1)).map(([group, n]) => [group, Math.round(n)]));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { world } = await import('../tests/load.js'), routes = await flownNow(world), flown = await limitsFlown(world, routes), about = 'Every pair of airports some airline flies today, worked out from the airports, the published routes and how many people travel. flown is how much of each limit between countries (data/rights.json) today\u2019s airlines use in a week, in seats, flights or Boeing 747s as the limit counts it. Written by tools/living-routes.mjs, and checked by a test';
  writeFileSync(fileURLToPath(new URL('../data/living-routes.json', import.meta.url)), `${JSON.stringify({ about, estimate: ['routes', 'flown'], flown, routes: routes.join(' ') }, null, 2)}\n`); console.log(`${routes.length} routes`);
}
