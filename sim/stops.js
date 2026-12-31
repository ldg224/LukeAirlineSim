// The quickest way for an empty aircraft to reach an airport, landing for fuel where it is further than it can fly in one go.
import { airportOf } from './demand.js';
import { distanceKm, flightHours } from './geo.js';
import { emptyKm } from './payload.js';

const known = new WeakMap(), inside = (store, key, make) => { if (!store.has(key)) store.set(key, make()); return store.get(key); };
// Airport codes from the first to the last, or null when there is no way at all. plan is the aircraft's planner, fits(airport, craft) says if it can use an airport's runways.
export function wayThere(world, plan, from, to, fits) { return inside(inside(known, plan, () => new Map()), `${from}-${to}`, () => find(world, plan.craft, from, to, fits, plan.ground)); }

function find(world, craft, from, to, fits, ground) {
  const start = airportOf(world, from), end = airportOf(world, to); if (from === to || !end || !fits(end, craft)) return null;
  const km = (a, b) => distanceKm(a, b, world.astronomy), hours = (d) => flightHours(d, craft, world.flying), onGround = ground({ from, to }, { from: to, to: from }).minutes / 60, reach = emptyKm(world, craft);
  // Nothing is quicker than going there in one go.
  if (km(start, end) <= reach) return [from, to];
  const spots = new Map(world.airports.filter((a) => a === start || fits(a, craft)).map((a) => [a.iata, a]));
  // Always goes on from the airport with the best chance of being on the quickest way: the hours so far, and the least it could still take from there.
  const still = (a) => { const left = km(a, end); return Math.max(1, Math.ceil(left / reach)) * world.flying.groundAndClimbHours + left / craft.cruiseKmh; }, open = new Map([[from, { a: start, so: 0, all: still(start), before: null }]]), done = new Map();
  while (open.size) {
    let best = null; for (const x of open.values()) if (!best || x.all < best.all || (x.all === best.all && x.a.iata < best.a.iata)) best = x;
    open.delete(best.a.iata); done.set(best.a.iata, best);
    if (best.a === end) { const way = []; for (let x = best; x; x = x.before) way.unshift(x.a.iata); return way; }
    for (const b of spots.values()) {
      if (done.has(b.iata)) continue; const far = km(best.a, b); if (far > reach) continue;
      const so = best.so + (best.before ? onGround : 0) + hours(far), all = so + (b === end ? 0 : onGround + still(b)); if (!(open.get(b.iata)?.all <= all)) open.set(b.iata, { a: b, so, all, before: best });
    }
  }
  return null;
}
