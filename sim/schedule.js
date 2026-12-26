// Changes to one aircraft's whole week at once: trips with several stops, moving everything, making days alike, and swapping weeks with another aircraft.
// Everything here only plans. Nothing flies differently until the week is started.
import { DAY, WEEK, localAt, minutesOf, weekday } from './clock.js';
import { airportOf, routeId } from './demand.js';
import { layWeeks, marketAt, nextMidnight, planFor } from './live.js';
import { forecast, weekProblems } from './routes.js';
import { canFollow, flightsOn, moveDays, newLeg, nextNumbers, numbersTaken, partnerOf, refMonday, settle, tidyTimes, timeOn } from './timetable.js';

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

// One leg earlier or later, on every day it flies. Gives back null when a day with a time of its own would end up on another date than the rest.
function nudge(leg, minutes) {
  const by = Math.floor((leg.at + minutes) / allDay), inDay = (m) => m + minutes - by * allDay, times = Object.entries(leg.times ?? {}).filter(([d]) => leg.days.includes(d)).map(([d, m]) => [moveDays([d], by)[0], inDay(m)]);
  return times.every(([, m]) => m >= 0 && m < allDay) ? { ...leg, at: inDay(leg.at), days: moveDays(leg.days, by), ...(times.length && { times: Object.fromEntries(times) }) } : null;
}
// Moves every flight earlier or later by the same amount. Flights that wait for another move with it. Null when it can't be done to all of them.
export function shiftWeek(plan, legs, minutes, now) {
  const moved = legs.map((x) => (x.follows === null ? nudge(x, minutes) : x)); return moved.includes(null) ? null : settle(plan, moved, refMonday(now));
}
// Makes some days the same as another. A flight that waits for others belongs to the day the first of them leaves.
export function copyDay(legs, from, to) {
  const late = (leg) => { let days = 0; for (let x = leg; x && x.follows !== null; x = legs.find((y) => y.n === x.follows)) days += x.shift; return days; };
  return legs.map((leg) => { const by = late(leg), starts = moveDays(leg.days, -by), next = WEEK.filter((d) => (to.includes(d) ? starts.includes(from) : starts.includes(d))); const own = timeOn(leg, from), times = leg.follows === null && starts.includes(from) ? { ...leg.times, ...Object.fromEntries(to.map((d) => [d, own])) } : leg.times; return tidyTimes({ ...leg, days: WEEK.filter((d) => moveDays(next, by).includes(d)), ...(times && { times }) }); }).filter((leg) => leg.days.length);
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

// Ways to put right the first thing wrong with a week, best first. Each is tried on the whole week, and only offered when that fault goes and no more turn up.
// what is later or earlier (n, by minutes), wait (n leaves when the aircraft is ready), join (a new flight, from and to), remove (numbers) or leave-route (route).
export function fixesFor(world, save, draft, now) {
  const problems = weekProblems(world, save, draft, now), [p] = problems; if (!p) return [];
  const plan = planFor(world, planeOf(save, draft.aircraft), save), { stepMinutes: step, wholeWeek: { mostFixes } } = world.flying, { legs } = draft, monday = refMonday(now), up = (m) => Math.ceil(m / step) * step, legOf = (f) => f && legs.find((x) => x.n === f.n), leg = legOf(p.f), same = (x) => x.kind === p.kind && x.f?.n === p.f?.n && x.route === p.route, tries = [];
  const put = (what, next) => { if (next) tries.push({ ...what, legs: settle(plan, next, monday) }); }, swap = (one) => one && legs.map((x) => (x.n === one.n ? one : x));
  const move = (x, by) => put({ what: by > 0 ? 'later' : 'earlier', n: x.n, by: Math.abs(by) }, swap(nudge({ ...x, follows: null, shift: 0 }, by))), without = (gone) => legs.filter((x) => !gone.includes(x)).map((x) => (gone.some((g) => g.n === x.follows) ? { ...x, follows: null, shift: 0 } : x));
  const join = (after, to) => { const used = numbersTaken(save, draft), [n] = nextNumbers(world, used), days = problems.filter(same).map((x) => weekday((x.before ?? x.f).day)); put({ what: 'join', n, from: after.to, to }, [...legs, newLeg(n, after.to, to, { days: WEEK.filter((d) => days.includes(d)), follows: after.n, extra: world.flying.fill.extraMinutes })]); };
  if (p.kind === 'soon') { const before = legOf(p.before); if (canFollow(legs, leg, before)) put({ what: 'wait', n: leg.n }, swap({ ...leg, follows: before.n })); move(leg, up(p.need - p.has)); if (before !== leg) move(before, -up(p.need - p.has)); }
  if (p.kind === 'stuck') join(legOf(p.f), p.start);
  // It may only have been moved too early, so it can also wait for a flight that brings the aircraft there.
  if (p.kind === 'away') { const near = (x) => Math.abs(x.at - leg.at); for (const x of legs.filter((y) => y !== leg && canFollow(legs, leg, y)).sort((x, y) => near(x) - near(y)).slice(0, mostFixes)) put({ what: 'wait', n: leg.n }, swap({ ...leg, follows: x.n })); join(legOf(p.before), p.where); }
  if (p.kind === 'closed') { const at = localAt(p.at, airportOf(world, p.where).zone).minutes, wrap = (m) => ((m % allDay) + allDay) % allDay; move(leg, up(wrap(minutesOf(p.hours.until) - at))); move(leg, -(up(wrap(at - minutesOf(p.hours.from))) + step)); tries.sort((a, b) => a.by - b.by); }
  if (p.route) put({ what: 'leave-route', route: p.route }, without(legs.filter((x) => routeId(x.from, x.to) === p.route)));
  if (leg) { const other = partnerOf(legs, leg), gone = [leg, other].filter(Boolean); put({ what: 'remove', numbers: gone.map((x) => x.n) }, without(gone)); if (other) put({ what: 'remove', numbers: [leg.n] }, without([leg])); }
  const after = tries.map((x) => ({ ...x, left: x.legs.length ? weekProblems(world, save, { ...draft, legs: x.legs }, now) : [] })).filter((x) => !x.left.some(same) && x.left.length < Math.max(problems.length, 1) + (x.left[0]?.kind === p.kind ? 0 : 1));
  const says = (x) => [x.what, x.n, x.by, x.numbers].join(); return after.filter((x, i) => after.findIndex((y) => says(y) === says(x)) === i).map((x) => ({ ...x, left: x.left.length })).sort((a, b) => Boolean(a.left) - Boolean(b.left)).slice(0, mostFixes);
}
