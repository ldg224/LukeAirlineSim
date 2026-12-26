// Changes to one aircraft's whole week at once: trips with several stops, moving everything, making days alike, and swapping weeks with another aircraft.
// Everything here only plans. Nothing flies differently until the week is started.
import { DAY, WEEK } from './clock.js';
import { airportOf, routeId } from './demand.js';
import { layWeeks, marketAt, nextMidnight, planFor } from './live.js';
import { forecast, weekProblems } from './routes.js';
import { flightsOn, moveDays, newLeg, nextNumbers, refMonday, settle } from './timetable.js';

const add = (list, of) => list.reduce((sum, x) => sum + of(x), 0), allDay = 24 * 60;
const planeOf = (save, id) => save.fleet.find((a) => a.id === id);

// What a week adds up to: flights, hours in the air, how much of the week that is, and the airport it spends the most time waiting at.
export function weekFacts(plan, legs, now) {
  const monday = refMonday(now), week = flightsOn(plan, legs, monday, monday + WEEK.length - 1), hours = add(week, (f) => f.hours), waits = new Map();
  week.forEach((f, i) => { const next = week[i + 1], until = next?.leavesAt ?? week[0].leavesAt + WEEK.length * DAY; waits.set(f.to, (waits.get(f.to) ?? 0) + Math.max(0, until - f.landsAt)); });
  const [longest] = [...waits].sort((a, b) => b[1] - a[1]);
  return { flights: week.length, byDay: WEEK.map((_, i) => week.filter((f) => f.day === monday + i).length), hours, hoursADay: hours / WEEK.length, share: hours / (WEEK.length * 24), restsAt: longest?.[0] ?? null };
}

// The legs of a trip that calls at several airports in turn, each flight waiting for the one before it.
export function tripLegs(world, stops, used, at, days) {
  const taken = new Set(used), numbers = []; while (numbers.length < stops.length) { const pair = nextNumbers(world, taken); pair.forEach((n) => taken.add(n)); numbers.push(...pair); }
  return stops.slice(1).map((to, i) => newLeg(numbers[i], stops[i], to, { at, days: [...days], extra: world.flying.fill.extraMinutes, follows: i ? numbers[i - 1] : null }));
}
// The first time of day when a trip fits in the week on all of these days, or null.
export function timeFor(world, save, draft, stops, used, days, now) {
  const { fill, joinMinutes } = world.flying, plan = planFor(world, planeOf(save, draft.aircraft), save), [h, m] = fill.from.split(':').map(Number), start = h * 60 + m;
  for (let after = 0; after < allDay; after += joinMinutes) { const at = (start + after) % allDay, next = withTrip(world, plan, draft, tripLegs(world, stops, used, at, days), now); if (!weekProblems(world, save, next, now).length) return at; }
  return null;
}
export const withTrip = (world, plan, draft, legs, now) => ({ ...draft, legs: settle(plan, [...draft.legs, ...legs], refMonday(now)) });
// Fares for every route in a week: the draft's, then what the route costs now, then the usual fare for a new one.
export function faresFor(world, save, { legs, fares }, now) {
  const at = refMonday(now); return Object.fromEntries([...new Set(legs.map((x) => routeId(x.from, x.to)))].map((id) => {
    const known = save.routes.find((r) => r.id === id); if (fares[id]) return [id, fares[id]]; if (known) return [id, { ends: known.ends, fares: [...known.fares], ...(known.byDay && { byDay: { ...known.byDay } }) }];
    const first = legs.find((x) => routeId(x.from, x.to) === id), ends = [first.from, first.to], market = marketAt(world, save, ...ends, now, at); return [id, { ends, fares: ends.map((c) => market.fare(airportOf(world, c), now)) }];
  }));
}

// Moves every flight earlier or later by the same amount. Flights that wait for another move with it.
export function shiftWeek(plan, legs, minutes, now) {
  return settle(plan, legs.map((x) => { if (x.follows !== null) return x; const at = x.at + minutes, by = Math.floor(at / allDay); return { ...x, at: at - by * allDay, days: moveDays(x.days, by) }; }), refMonday(now));
}
// Makes some days the same as another. A flight that waits for others belongs to the day the first of them leaves.
export function copyDay(legs, from, to) {
  const late = (leg) => { let days = 0; for (let x = leg; x && x.follows !== null; x = legs.find((y) => y.n === x.follows)) days += x.shift; return days; };
  return legs.map((leg) => { const by = late(leg), starts = moveDays(leg.days, -by), next = WEEK.filter((d) => (to.includes(d) ? starts.includes(from) : starts.includes(d))); return { ...leg, days: WEEK.filter((d) => moveDays(next, by).includes(d)) }; }).filter((leg) => leg.days.length);
}

// The profit of a normal week with this plan, and with the week the aircraft flies now, on every route either of them touches.
export function weekResult(world, save, draft, now) {
  const legs = save.timetables.find((t) => t.aircraft === draft.aircraft)?.legs ?? [], ids = (list) => list.filter((x) => x.days.length).map((x) => routeId(x.from, x.to)), all = [...new Set([...ids(legs), ...ids(draft.legs)])], fares = faresFor(world, save, { legs: [...legs, ...draft.legs], fares: draft.fares }, now), old = faresFor(world, save, { legs: [...legs, ...draft.legs], fares: {} }, now);
  const sum = (week, prices) => add(all, (id) => forecast(world, save, { aircraft: draft.aircraft, legs: week, fares: prices }, id, now).profit); return { is: sum(draft.legs, fares), was: sum(legs, old) };
}

// Two aircraft take each other's weeks from tomorrow. Passengers go with the flight number. lost is how many won't fit in a smaller aircraft.
export function swapWeeks(before, one, other, clock, world) {
  const now = Math.max(clock, before.advancedTo), legsOf = (id) => before.timetables.find((t) => t.aircraft === id)?.legs ?? [], rest = before.timetables.filter((t) => t.aircraft !== one && t.aircraft !== other), from = nextMidnight(world, before, now);
  const weeks = [[one, legsOf(other)], [other, legsOf(one)]].map(([aircraft, legs]) => ({ aircraft, legs: settle(planFor(world, planeOf(before, aircraft), before), legs, refMonday(now)), fares: {}, from }));
  for (const [i, week] of weeks.entries()) {
    if (!week.legs.length) continue; const twin = weeks[1 - i], save = { ...before, timetables: [...rest, ...(twin.legs.length ? [{ aircraft: twin.aircraft, legs: twin.legs, since: 0 }] : [])] }, problems = weekProblems(world, save, week, now).filter((p) => p.kind !== 'start' && !p.swapFree); if (problems.length) return { save: before, problem: { problems, aircraft: week.aircraft } };
  }
  const done = layWeeks(before, weeks, clock, world); if (done.problem) return { save: before, problem: { problems: [{ kind: 'start', problem: done.problem, to: done.to, place: planeOf(before, done.aircraft).at }], aircraft: done.aircraft } };
  return { save: done.save, starts: done.starts, lost: done.lost };
}
