// Where a flight there and back would go in one aircraft's week, which days it works on, and what it would add to the profit.
// The page shows this before the player adds it, so they can look around for the best place first.
import { MINUTE, DAY, WEEK, weekday, localAt, momentOf, minutesOf } from './clock.js';
import { settle, check, tooFull, fillWeek, homeBy, setDays, flightsBetween, refMonday, twoNumbers, newLeg, moveDays } from './timetable.js';
import { routeId } from './demand.js';
import { planFor, homeZone } from './live.js';
import { weekProblems, forecast } from './routes.js';
import { slotsFor } from './slots.js';

// Every mix of these days, the most days first, and among as many the ones with this day in them first.
function mixes(days, day) {
  const all = Array.from({ length: 2 ** days.length - 2 }, (_, i) => days.filter((_, k) => ((i + 1) >> k) & 1));
  return all.sort((a, b) => b.length - a.length || b.includes(day) - a.includes(day));
}

// spot is { row, minutes, lead }: a day of the normal week and a time on the airline's own clock, and how long before it to leave if there is room.
// Gives null over a flight.
// Otherwise { trip: { first, second, legs, days, leavesAt, homeAt, tight } }, where tight says days were left out because the week couldn't catch up after a delay, or { why } with the reason nothing fits there.
// extra is the spare minutes after each landing of the new flights. Where it is all that stops them flying every day, they go without it, and so does the landing just before them unless the player gave that one more than usual.
function fitAt(world, save, draft, ends, used, spot, now, from, extra = world.flying.fill.extraMinutes) {
  const usual = fitWith(world, save, draft, ends, used, spot, now, from, extra), days = (x) => x?.trip?.days.length ?? 0; if (!usual || days(usual) === WEEK.length || !['room', 'soon', 'full', undefined].includes(usual.why)) return usual;
  const squeezed = fitWith(world, save, draft, ends, used, spot, now, from, 0, true); return days(squeezed) > days(usual) ? squeezed : usual;
}
function fitWith(world, save, given, ends, used, spot, now, from, extra, squeeze = false) {
  let draft = given; const plan = planFor(world, save.fleet.find((a) => a.id === draft.aircraft), save), { stepMinutes, joinMinutes, fill } = world.flying, monday = refMonday(now), step = stepMinutes * MINUTE;
  const point = momentOf(monday + spot.row, spot.minutes, homeZone(world, save)), wanted = point - (spot.lead ?? 0) * MINUTE, near = flightsBetween(plan, draft.legs, point - WEEK.length * DAY, point + WEEK.length * DAY);
  let before = near.filter((f) => f.leavesAt <= point).at(-1); const next = near.find((f) => f.leavesAt > point), start = before?.to ?? ends[0];
  if (before?.landsAt > point) return null;
  if (!ends.includes(start)) return { why: 'away', where: start };

  const to = ends.find((x) => x !== start), out = { from: start, to }, back = { from: to, to: start };
  // Only the landing before the gap gives up its spare minutes. If a flight already waits for that one, its time would move, so it is left alone.
  if (squeeze && before?.leg.extra && before.leg.extra <= fill.extraMinutes && !draft.legs.some((x) => x.follows === before.n)) { before = { ...before, leg: { ...before.leg, extra: 0 } }; draft = { ...draft, legs: draft.legs.map((x) => (x.n === before.n ? before.leg : x)) }; }
  const long = plan.trip(start, to).ms + plan.trip(to, start).ms + (plan.ground(out, back).minutes + extra) * MINUTE;
  const ready = before ? before.landsAt + (plan.ground(before, out).minutes + before.leg.extra) * MINUTE : -Infinity, latest = next?.from === start ? next.leavesAt - long - plan.ground(back, next).minutes * MINUTE : Infinity;
  if (ready > latest) return { why: 'room' };
  const at = Math.floor(Math.max(ready, Math.min(latest, wanted)) / step) * step, waits = at - ready < joinMinutes * MINUTE;

  const [there, home] = twoNumbers(world, used, from), [first, second] = start === ends[0] ? [there, home] : [home, there], leaves = localAt(at, plan.trip(start, to).from.zone).minutes;
  const every = settle(plan, [...draft.legs, newLeg(first, start, to, { extra, at: leaves, with: second, follows: waits ? before.n : null }), newLeg(second, to, start, { extra, with: first, follows: first })], monday), { shift } = every.find((x) => x.n === second);
  const on = (days) => every.map((x) => (x.n === first ? { ...x, days } : x.n === second ? { ...x, days: moveDays(days, shift) } : x));
  // Days when it can't work, because an airport is closed or something is in the way, are left out.
  let days = [...WEEK], legs = on(days), problems = weekProblems(world, save, { ...draft, legs }, now), tight = false;
  while (problems.length) {
    // A week too full to catch up has no one day to blame, so the most days that leave it room are looked for.
    if (problems[0].kind === 'full' && !tight) {
      const some = mixes(days, WEEK[spot.row]).find((x) => !tooFull(plan, on(x), monday).length); if (!some) return { why: 'full', problem: problems[0] };
      tight = true; days = some; legs = on(days); problems = weekProblems(world, save, { ...draft, legs }, now); continue;
    }
    const bad = new Set(problems.flatMap((p) => [p.f, p.before, p.next].flatMap((f) => (f?.n === first ? [weekday(f.day)] : f?.n === second ? moveDays([weekday(f.day)], -shift) : [])))), left = days.filter((d) => !bad.has(d));
    if (!left.length || left.length === days.length) return { why: problems[0].kind, problem: problems[0] };
    days = left; legs = on(days); problems = weekProblems(world, save, { ...draft, legs }, now);
  }
  return { trip: { first, second, legs, days, leavesAt: at, homeAt: at + long - extra * MINUTE, tight } };
}
// The same, with what the trip adds to the profit of a normal week, and what those routes make without it (was). from is the flight numbers it goes out and comes back with, or the next free ones after them.
export function tripAt(world, save, draft, ends, id, used, spot, now, from, extra) {
  const found = fitAt(world, save, draft, ends, used, spot, now, from, extra); if (!found?.trip) return found;
  // What would let it fly on more days: 'sooner' is leaving straight after the flight before, and 'less' is that with half the extra time on the ground, or none, after the flights already there.
  const { days, tight } = found.trip, { stepMinutes } = world.flying, plan = planFor(world, save.fleet.find((a) => a.id === draft.aircraft), save), early = { ...spot, lead: (WEEK.length * DAY) / MINUTE };
  const more = (share) => fitAt(world, save, { ...draft, legs: share === 1 ? draft.legs : settle(plan, draft.legs.map((x) => ({ ...x, extra: Math.floor((x.extra * share) / stepMinutes) * stepMinutes })), refMonday(now)) }, ends, used, early, now, from, extra)?.trip?.days.length > days.length;
  const helps = !tight || !draft.legs.length ? null : more(1) ? 'sooner' : draft.legs.some((x) => x.extra) && [1 / 2, 0].some(more) ? 'less' : null;
  // Every route this aircraft flies is counted, because a new one takes over some of its rent from the others.
  const earns = (list) => [...new Set([id, ...list.map((x) => routeId(x.from, x.to))])].reduce((sum, one) => sum + forecast(world, save, { ...draft, legs: list, fares: { [one]: save.routes.find((r) => r.id === one), ...draft.fares } }, one, now).profit, 0);
  const was = earns(draft.legs); return { trip: { ...found.trip, helps, was, adds: earns(found.trip.legs) - was } };
}

// Where an aircraft that already has flights could still fit this route: { by: 'day', days, minutes }, the first good time on the airline's own clock,
// { by: 'night' } when only the hours outside the usual flying day are left, or null when there is no room at all.
export function roomFor(world, save, draft, ends, used, now, extra) {
  const plan = planFor(world, save.fleet.find((a) => a.id === draft.aircraft), save), zone = homeZone(world, save), monday = refMonday(now), start = momentOf(monday, 0, zone), clock = (ms) => localAt(ms, zone).minutes, from = minutesOf(world.flying.fill.from), until = minutesOf(world.flying.fill.until);
  const landings = flightsBetween(plan, draft.legs, start, start + WEEK.length * DAY).map((f) => localAt(f.landsAt, zone)); let best = null, night = false;
  for (const row of WEEK.keys()) for (const minutes of [from, ...landings.filter((x) => x.day === monday + row).map((x) => x.minutes)].sort((a, b) => a - b)) {
    const { trip } = fitAt(world, save, draft, ends, used, { row, minutes }, now, undefined, extra) ?? {}; if (!trip) continue;
    const leaves = clock(trip.leavesAt), home = clock(trip.homeAt); if (leaves < from || home > until || home < leaves) { night = true; continue; }
    if (trip.days.length > (best?.days.length ?? 0)) best = { by: 'day', days: trip.days, minutes: leaves }; if (best.days.length === WEEK.length) return best;
  }
  return best ?? (night ? { by: 'night' } : null);
}

// A full week of return trips that keeps to half hours with a slot left. Where one is full, the aircraft waits a little longer before that flight, as long as it is still home in time.
// Days that have no slot even then are left out of that trip. If no trip could go on any day, the plain week comes back, and the page says what is full.
// Gives { legs, short }, with short for the airports that made it leave something out.
export function fillAround(world, save, aircraft, ends, used, now, from, extra = world.flying.fill.extraMinutes) {
  const plan = planFor(world, save.fleet.find((a) => a.id === aircraft), save), plain = fillWeek(plan, ...ends, used, now, from, extra), monday = refMonday(now); if (!save.slots) return { legs: plain, short: [] };
  const full = (legs) => slotsFor(world, save, { aircraft, legs }, now).full.filter((s) => legs.some((x) => x.n === s.n)); if (!full(plain).length) return { legs: plain, short: [] };
  // One trip after another. Each is two flights, and waiting before the first of them means a longer stop after the trip before it.
  const { boxMinutes } = world.slots, { mostExtraMinutes } = world.flying, waits = Array.from({ length: Math.floor((mostExtraMinutes - extra) / boxMinutes) + 1 }, (_, i) => i * boxMinutes), ways = waits.flatMap((before) => waits.map((away) => ({ before, away }))).sort((a, b) => a.before + a.away - b.before - b.away);
  const late = !homeBy(plan, plain, monday), lost = (legs) => new Set(full(legs).map((s) => `${Math.floor(plain.findIndex((x) => x.n === s.n) / 2)} ${s.flightDay}`)).size; let waited = plain;
  for (let i = 0; i < plain.length; i += 2) {
    let best = null;
    for (const { before, away } of ways) {
      const legs = settle(plan, waited.map((x, k) => (k === i - 1 || k === i ? { ...x, extra: x.extra + (k === i ? away : before) } : x)).map((x, k) => (k === 0 && i === 0 ? { ...x, at: x.at + before } : x)), monday);
      if (legs.some((x) => x.extra > mostExtraMinutes) || check(plan, legs, now).length || !(late || homeBy(plan, legs, monday))) continue; const days = lost(legs.slice(0, i + 2)); if (!best || days < best.days) best = { legs, days }; if (!days) break;
    }
    if (best) waited = best.legs;
  }
  const clear = (legs) => {
    const short = new Set();
    for (;;) { const none = full(legs); if (!none.length) return { legs: settle(plan, legs.filter((x) => x.days.length), monday), short: [...short] }; for (const s of none) { const leg = legs.find((x) => x.n === s.n); short.add(s.at); legs = setDays(legs, leg, leg.days.filter((d) => d !== weekday(s.flightDay))); } }
  };
  const count = ({ legs }) => legs.reduce((sum, x) => sum + x.days.length, 0), [a, b] = [plain, waited].map(clear), best = count(b) > count(a) ? b : a; return best.legs.length ? best : { legs: plain, short: [] };
}
