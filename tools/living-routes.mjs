// Writes data/living-routes.json: every pair of airports some airline flies today, which is where the airlines that run themselves can fly. Finding them means looking at every two airports in each country, so it is done here and not each time the game opens.
// Run it after changing airports, routes or how passengers are worked out:   node tools/living-routes.mjs
// tests/living-costs.test.js says when it needs running again.
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function flownNow(world) { const { marketsFrom } = await import('../sim/markets.js'), [home] = world.airports; return marketsFrom(world, home.iata, null).filter((x) => x.market.peopleAWeek > 0).map((x) => x.id).sort(); }
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { world } = await import('../tests/load.js'), routes = await flownNow(world), about = 'Every pair of airports some airline flies today, worked out from the airports, the published routes and how many people travel. Written by tools/living-routes.mjs, and checked by a test';
  writeFileSync(fileURLToPath(new URL('../data/living-routes.json', import.meta.url)), `${JSON.stringify({ about, estimate: ['routes'], routes: routes.join(' ') }, null, 2)}\n`); console.log(`${routes.length} routes`);
}
