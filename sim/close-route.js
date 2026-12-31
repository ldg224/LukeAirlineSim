// Closing a route: which flights have to go with it, and then the closing itself (closeRoute in live.js).
// A flight never goes alone. It goes with the ones after it until the aircraft is back where that flight left from, so no aircraft is asked to leave from somewhere it isn't.
import { routeId } from './demand.js';
import { goneWith, without } from './timetable.js';
import { closeWeeks, planFor } from './live.js';

// Which flights go with a route is worked out in timetable.js.
export { goneWith };

// Closes a route. Today's flights still go. Gives { save, dropped, others } or { save, problem }: dropped is what happened to everyone who had booked, as in startWeek, and others are the flights on other routes that went too, { n, from, to }.
export function closeRoute(before, id, clock, world) {
  const now = Math.max(clock, before.advancedTo), others = new Map(), cut = (t) => {
    if (!t.legs.some((x) => routeId(x.from, x.to) === id)) return t.legs; const gone = goneWith(planFor(world, before.fleet.find((a) => a.id === t.aircraft), before), t.legs, id, now);
    for (const { n, from, to } of t.legs) if (gone.has(n) && routeId(from, to) !== id) others.set(n, { n, from, to }); return without(t.legs, gone);
  };
  const done = closeWeeks(before, id, cut, clock, world); return done.problem ? done : { ...done, others: [...others.values()] };
}
