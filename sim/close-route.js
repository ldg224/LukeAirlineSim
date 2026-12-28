// Closing a route: which flights have to go with it, and then the closing itself (closeRoute in live.js).
// A flight never goes alone. It goes with the ones after it until the aircraft is back where that flight left from, so no aircraft is asked to leave from somewhere it isn't.
import { DAY, WEEK } from './clock.js';
import { routeId } from './demand.js';
import { flightsBetween, refMonday } from './timetable.js';
import { closeWeeks, planFor } from './live.js';

const onRoute = (x, id) => routeId(x.from, x.to) === id;
// The flight numbers of a week that go when this route does. It looks two weeks on, so a trip that runs over the end of a week is seen whole.
export function goneWith(plan, legs, id, now) {
  const from = refMonday(now) * DAY, all = flightsBetween(plan, legs, from, from + 2 * WEEK.length * DAY), gone = new Set(legs.filter((x) => onRoute(x, id)).map((x) => x.n));
  all.forEach((f, i) => { if (!onRoute(f, id)) return; const back = all.findIndex((x, j) => j >= i && x.to === f.from); if (back >= 0) for (const x of all.slice(i, back + 1)) gone.add(x.n); });
  return gone;
}
const without = (legs, gone) => legs.filter((x) => !gone.has(x.n)).map((x) => (gone.has(x.follows) ? { ...x, follows: null, shift: 0 } : x));

// Closes a route. Today's flights still go. Gives { save, dropped, others } or { save, problem }: dropped is what happened to everyone who had booked, as in startWeek, and others are the flights on other routes that went too, { n, from, to }.
export function closeRoute(before, id, clock, world) {
  const now = Math.max(clock, before.advancedTo), others = new Map(), cut = (t) => {
    if (!t.legs.some((x) => onRoute(x, id))) return t.legs; const gone = goneWith(planFor(world, before.fleet.find((a) => a.id === t.aircraft), before), t.legs, id, now);
    for (const { n, from, to } of t.legs) if (gone.has(n) && routeId(from, to) !== id) others.set(n, { n, from, to }); return without(t.legs, gone);
  };
  const done = closeWeeks(before, id, cut, clock, world); return done.problem ? done : { ...done, others: [...others.values()] };
}
