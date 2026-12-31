// Writes data/overseas-shared.json: how many people a year fly between two countries on the routes nobody looked up. Each airport's overseas passengers, less those on its routes with figures of their own,
// are shared out between the places it could fly to, more to the busy and near ones, until every airport's routes come to its own total. The rules are overseas.shared in data/demand.json.
// Run it after changing airports, their traffic, routes-overseas.json or those rules, and then tools/living-routes.mjs:   node tools/overseas-shared.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function sharedOut(world) {
  const { airportOf, isAbroad, overseasTraffic, routeId, wasRead, yearlyPassengers } = await import('../sim/demand.js'), { distanceKm } = await import('../sim/geo.js');
  const rules = world.demand.overseas.shared, above = world.overseasFlownToday.assumedAbove, published = new Set(world.routesOverseas.routes.map((r) => routeId(...r.between)));
  const airports = world.airports.map((a) => ({ a, left: 1000 * overseasTraffic(world, a), isNew: !wasRead(world, a) })).filter((x) => x.left > 0), byCode = new Map(airports.map((x) => [x.a.iata, x]));
  // What the routes with figures of their own take isn't there to share out.
  const known = new Map([...world.overseasFlownToday.pairs, ...world.routesOverseas.routes.map((r) => r.between)].map((p) => [routeId(...p), p]));
  for (const pair of known.values()) { const { people } = yearlyPassengers(world, ...pair.map((x) => airportOf(world, x))); for (const x of pair) if (byCode.has(x)) byCode.get(x).left = Math.max(0, byCode.get(x).left - people); }
  let pairs = airports.flatMap((x, i) => airports.slice(i + 1).filter((y) => (x.isNew || y.isNew) && x.left && y.left && isAbroad(world, x.a, y.a) && !published.has(routeId(x.a.iata, y.a.iata))).map((y) => ({ ends: [x, y], people: x.left * y.left * (distanceKm(x.a, y.a, world.astronomy) + rules.nearKm) ** rules.distancePower })));
  const off = () => { const sums = new Map(); for (const p of pairs) for (const e of p.ends) sums.set(e, (sums.get(e) ?? 0) + p.people); return (e) => e.left / sums.get(e); };
  const balance = () => { for (let n = 0; n < rules.rounds; n++) { const by = off(); for (const p of pairs) p.people *= Math.sqrt(by(p.ends[0]) * by(p.ends[1])); } const by = off(); for (const p of pairs) p.people *= Math.min(1, ...p.ends.map(by)); };
  balance();
  // Routes too thin to fly are dropped and their people go to the others, but every new airport keeps its best few.
  for (let turn = 0; turn < rules.turns; turn++) {
    const lists = new Map(); for (const p of pairs) for (const e of p.ends) if (e.isNew) lists.set(e, [...(lists.get(e) ?? []), p]);
    const best = new Set([...lists.values()].flatMap((list) => list.sort((p, q) => q.people - p.people).slice(0, rules.keep))); pairs = pairs.filter((p) => p.people > above || best.has(p)); balance();
  }
  const out = {}; for (const p of pairs) { const people = Math.round(p.people / rules.inHundreds); if (!people) continue; const [a, b] = p.ends.map((e) => e.a.iata).sort(); (out[a] ??= {})[b] = people; }
  return Object.fromEntries(Object.keys(out).sort().map((a) => [a, Object.fromEntries(Object.entries(out[a]).sort(([x], [y]) => (x < y ? -1 : 1)))]));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { world } = await import('../tests/load.js'), pairs = await sharedOut(world), about = 'Hundreds of passengers a year, both ways, between airports in two countries on routes nobody looked up. Worked out from each airport\u2019s own overseas total. Written by tools/overseas-shared.mjs, and checked by a test';
  writeFileSync(fileURLToPath(new URL('../data/overseas-shared.json', import.meta.url)), `{\n  "about": ${JSON.stringify(about)},\n  "estimate": ["pairs"],\n  "pairs": {\n${Object.entries(pairs).map(([a, to]) => `    "${a}": ${JSON.stringify(to)}`).join(',\n')}\n  }\n}\n`); console.log(`${Object.values(pairs).reduce((n, to) => n + Object.keys(to).length, 0)} routes shared out`);
}
