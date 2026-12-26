// Where a flight there and back would go in one aircraft's week, which days it works on, and what it would add to the profit.
// The page shows this before the player adds it, so they can look around for the best place first.
import { MINUTE, DAY, WEEK, weekday, localAt, momentOf, minutesOf } from './clock.js';
import { settle, flightsBetween, refMonday, nextNumbers, newLeg, moveDays } from './timetable.js';
import { routeId } from './demand.js';
import { planFor, homeZone } from './live.js';
import { weekProblems, forecast } from './routes.js';

// spot is { row, minutes, lead }: a day of the normal week and a time on the airline's own clock, and how long before it to leave if there is room.
// Gives null over a flight.
// Otherwise { trip: { first, second, legs, days, leavesAt, homeAt } }, or { why } with the reason nothing fits there.
function fitAt(world, save, draft, ends, used, spot, now) {
  const plan = planFor(world, save.fleet.find((a) => a.id === draft.aircraft), save), { stepMinutes, joinMinutes, fill } = world.flying, monday = refMonday(now), step = stepMinutes * MINUTE;
  const point = momentOf(monday + spot.row, spot.minutes, homeZone(world, save)), wanted = point - (spot.lead ?? 0) * MINUTE, near = flightsBetween(plan, draft.legs, point - WEEK.length * DAY, point + WEEK.length * DAY);
  const before = near.filter((f) => f.leavesAt <= point).at(-1), next = near.find((f) => f.leavesAt > point), start = before?.to ?? ends[0];
  if (before?.landsAt > point) return null;
  if (!ends.includes(start)) return { why: 'away', where: start };

  const to = ends.find((x) => x !== start), out = { from: start, to }, back = { from: to, to: start }, extra = fill.extraMinutes;
  const long = plan.trip(start, to).ms + plan.trip(to, start).ms + (plan.ground(out, back).minutes + extra) * MINUTE;
  const ready = before ? before.landsAt + (plan.ground(before, out).minutes + before.leg.extra) * MINUTE : -Infinity, latest = next?.from === start ? next.leavesAt - long - plan.ground(back, next).minutes * MINUTE : Infinity;
  if (ready > latest) return { why: 'room' };
  const at = Math.floor(Math.max(ready, Math.min(latest, wanted)) / step) * step, waits = at - ready < joinMinutes * MINUTE;

  const [odd, even] = nextNumbers(world, used), [first, second] = start === ends[0] ? [odd, even] : [even, odd], leaves = localAt(at, plan.trip(start, to).from.zone).minutes;
  const every = settle(plan, [...draft.legs, newLeg(first, start, to, { extra, at: leaves, follows: waits ? before.n : null }), newLeg(second, to, start, { extra, follows: first })], monday), { shift } = every.find((x) => x.n === second);
  const on = (days) => every.map((x) => (x.n === first ? { ...x, days } : x.n === second ? { ...x, days: moveDays(days, shift) } : x));
  // Days when it can't work, because an airport is closed or something is in the way, are left out.
  let days = [...WEEK], legs = on(days), problems = weekProblems(world, save, { ...draft, legs }, now);
  while (problems.length) {
    const bad = new Set(problems.flatMap((p) => [p.f, p.before, p.next].flatMap((f) => (f?.n === first ? [weekday(f.day)] : f?.n === second ? moveDays([weekday(f.day)], -shift) : [])))), left = days.filter((d) => !bad.has(d));
    if (!left.length || left.length === days.length) return { why: problems[0].kind, problem: problems[0] };
    days = left; legs = on(days); problems = weekProblems(world, save, { ...draft, legs }, now);
  }
  return { trip: { first, second, legs, days, leavesAt: at, homeAt: at + long - extra * MINUTE } };
}
// The same, with what the trip adds to the profit of a normal week.
export function tripAt(world, save, draft, ends, id, used, spot, now) {
  const found = fitAt(world, save, draft, ends, used, spot, now); if (!found?.trip) return found;
  // Every route this aircraft flies is counted, because a new one takes over some of its rent from the others.
  const earns = (list) => [...new Set([id, ...list.map((x) => routeId(x.from, x.to))])].reduce((sum, one) => sum + forecast(world, save, { ...draft, legs: list, fares: { [one]: save.routes.find((r) => r.id === one), ...draft.fares } }, one, now).profit, 0);
  return { trip: { ...found.trip, adds: earns(found.trip.legs) - earns(draft.legs) } };
}

// Where an aircraft that already has flights could still fit this route: { by: 'day', days, minutes }, the first good time on the airline's own clock,
// { by: 'night' } when only the hours outside the usual flying day are left, or null when there is no room at all.
export function roomFor(world, save, draft, ends, used, now) {
  const plan = planFor(world, save.fleet.find((a) => a.id === draft.aircraft), save), zone = homeZone(world, save), monday = refMonday(now), start = momentOf(monday, 0, zone), clock = (ms) => localAt(ms, zone).minutes, from = minutesOf(world.flying.fill.from), until = minutesOf(world.flying.fill.until);
  const landings = flightsBetween(plan, draft.legs, start, start + WEEK.length * DAY).map((f) => localAt(f.landsAt, zone)); let best = null, night = false;
  for (const row of WEEK.keys()) for (const minutes of [from, ...landings.filter((x) => x.day === monday + row).map((x) => x.minutes)].sort((a, b) => a - b)) {
    const { trip } = fitAt(world, save, draft, ends, used, { row, minutes }, now) ?? {}; if (!trip) continue;
    const leaves = clock(trip.leavesAt), home = clock(trip.homeAt); if (leaves < from || home > until || home < leaves) { night = true; continue; }
    if (trip.days.length > (best?.days.length ?? 0)) best = { by: 'day', days: trip.days, minutes: leaves }; if (best.days.length === WEEK.length) return best;
  }
  return best ?? (night ? { by: 'night' } : null);
}
