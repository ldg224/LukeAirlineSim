// What everyone shares after The Great Reset: how much each country's airlines may fly to another, and the landings and take-offs at the busiest airports.
// Before it, data/rights.json and data/slots.json say what the real airlines leave. After it nobody is there on the first day, so all of it is free, and whoever flies first has it.
import { airportOf } from './demand.js';
import { limitFor } from './rights.js';
import { rightsUsed } from './routes.js';

import { skiesOf } from './living-skies.js';

// ---- Between countries ----
// All of a limit, for a country's airlines together: what is left today and what they fly today (flown in data/living-routes.json).
const wholeOf = (world, limit) => (limit.allowed && !limit.unlimited ? { ...limit, left: limit.left + (world.livingRoutes.flown[limit.group] ?? 0) } : limit);
const known = new WeakMap();
// The limit an airline from some countries flies a route under. Where it is at home in both, the easier one counts.
export function limitOn(world, me, r) {
  if (!r.abroad) return null; if (!known.has(world.rights)) known.set(world.rights, new Map()); const mine = known.get(world.rights), key = `${[...me.nations].join()} ${r.id}`;
  if (!mine.has(key)) { const [a, b] = r.ends.map((x) => airportOf(world, x)), all = r.nations.filter((n) => me.nations.has(n)).map((n) => wholeOf(world, limitFor(world, n, a, b))); mine.set(key, all.find((l) => l.allowed && l.unlimited) ?? all.find((l) => l.allowed) ?? all[0] ?? { allowed: false }); }
  return mine.get(key);
}
// The same, only where there is one to keep to.
export function limitedOn(world, me, r) { const limit = limitOn(world, me, r); return limit?.group && !limit.unlimited ? limit : null; }
// What the player's own flights use, by limit. Kept while their weeks stay the same.
const yours = new WeakMap();
function yourUse(world, save) {
  if (!yours.has(save.timetables)) yours.set(save.timetables, new Map([...rightsUsed(world, save, save.timetables.map((t) => ({ plane: save.fleet.find((p) => p.id === t.aircraft), legs: t.legs })).filter((x) => x.plane))].map(([group, g]) => [group, g.used]))); return yours.get(save.timetables);
}
// How much of a limit nobody uses yet, in its own unit. The player's flights count too.
export const limitRoom = (world, save, limit) => limit.left + limit.over - (skiesOf(world, save).used.get(limit.group) ?? 0) - (yourUse(world, save).get(limit.group) ?? 0);
// A limit as the player finds it now: what the other airlines leave of it. In today's world it is the limit itself.
export function limitNow(world, save, limit) {
  if (!save?.living || limit.now || limit.unlimited || !limit.allowed) return limit; return { ...wholeOf(world, limit), left: Math.max(0, wholeOf(world, limit).left - (skiesOf(world, save).used.get(limit.group) ?? 0)), now: true };
}
