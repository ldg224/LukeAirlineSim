// Medium and big checks in a hangar bay: which one an aircraft needs next, every day and place it could be done, what is in the way, and aircraft of the same kind that swap weeks so one of them is where the bay is.
// A stay is a booked check, in the shape sim/maintenance.js plans it: { kind, place, name, iata, cost, startsAt, until, resumesAt }, with by, who booked it: you, game or planner. The figures are under stays in data/maintenance.json.
import { DAY, HOUR, WEEK, localAt, momentOf } from './clock.js';
import { airportOf } from './demand.js';
import { craftOf, typeOf } from './fleet.js';
import { act, nextMidnight, planFor, startWeek } from './live.js';
import { barredBy, dueAt, hoursFor, mostAt, needsBay, placesFor, recordOf, sharesOf, stayOf, workOf } from './maintenance.js';
import { outlook } from './network.js';
import { noteOf, setNote } from './schedule.js';
import { soldUntil, stopsOf, weekOf } from './systems/maintenance.js';
import { flightsBetween } from './timetable.js';

const rulesOf = (world) => world.maintenance.stays, dayOf = (world, save, ms) => localAt(ms, airportOf(world, save.airline.home).zone).day;
export const aheadMs = (world) => rulesOf(world).weeks * WEEK.length * DAY;

// The check an aircraft needs in the next weeks and when it is due: { kind, due }, or null. A big check does the medium one too, so with both close it is one big check, by whichever comes first.
export function stayDue(world, save, plane, at) {
  const { checks, nearShare } = rulesOf(world), r = recordOf(save, plane); if (!r || r.bare) return null; const shares = sharesOf(world, save, plane, at); if (!checks.some((kind) => shares[kind] >= nearShare)) return null;
  const week = weekOf(world, save, plane, at), soon = checks.map((kind) => ({ kind, due: dueAt(world, save, plane, kind, at, week) })).filter((x) => x.due <= at + aheadMs(world)); return soon.length ? { kind: soon[0].kind, due: Math.min(...soon.map((x) => x.due)) } : null;
}
// The aircraft that need one booked, soonest first: [{ plane, kind, due }].
export const toBook = (world, save, at) => save.fleet.filter((plane) => !stayOf(world, recordOf(save, plane))).flatMap((plane) => { const next = stayDue(world, save, plane, at); return next ? [{ plane, ...next }] : []; }).sort((a, b) => a.due - b.due || a.plane.id - b.plane.id);

// What one flight of an aircraft usually earns, from the ones on sale now.
export function worthOf(world, save, plane) { const list = save.flights.filter((f) => f.aircraft === plane.id && f.seats && !f.left); return list.length ? list.reduce((n, f) => n + outlook(world, save, f).profit, 0) / list.length : 0; }
// The airline as if nothing were booked for an aircraft yet. A small check on the way is done in the big one.
const unbooked = (save, plane) => { const { stay: _, ...r } = recordOf(save, plane); return { ...save, maintenance: { ...save.maintenance, planes: { ...save.maintenance.planes, [plane.id]: { ...r, job: r.job?.kind === 'repair' ? r.job : null } } } }; };

// Every day and place one check could start before a moment, at most one for each: { day, job, fits, out, lost, trip, late, barred, total, early }. out is how many flights it leaves out, all of them not on sale yet, and lost what those usually earn. early is what the time still left on the last check is worth, as a check done sooner comes round sooner.
// blocked are the player's own and rented bays that are taken: { day, place, by }, with the aircraft in the way.
export function waysFor(world, save, plane, kind, now, { until = now + aheadMs(world), from = now, worth = worthOf(world, save, plane) } = {}) {
  const seen = unbooked(save, plane), sold = soldUntil(world, save, now), need = stayDue(world, save, plane, now), due = need?.kind === kind ? need.due : dueAt(world, save, plane, kind, now, weekOf(world, save, plane, now)), unused = due > now ? Math.max(0, 1 - sharesOf(world, save, plane, now)[kind]) / (due - now) : 0, last = until + 2 * hoursFor(world, save, plane, kind) * HOUR, stops = stopsOf(world, seen, plane, now, last), t = save.timetables.find((x) => x.aircraft === plane.id);
  const flights = t?.legs.length ? flightsBetween(planFor(world, plane, save), t.legs, Math.max(now, t.since), last).map((f) => f.leavesAt) : [], ways = new Map(), blocked = [];
  for (const stop of stops) for (let start = Math.max(stop.from, from); start < Math.min(stop.until, until); start += DAY) {
    const day = dayOf(world, save, start);
    for (const p of placesFor(world, seen, plane, kind, stop.at, start)) {
      const end = start + p.ms, fits = end <= stop.until; if (!fits && start < sold) continue;
      if (!p.free) { if (p.own || p.contract) blocked.push({ day, place: p.id, by: inTheWay(seen, p.id, start, end) }); continue; }
      const resumesAt = fits ? end : stops.find((x) => x.at === stop.at && x.until >= end)?.until ?? end, out = fits ? 0 : flights.filter((at) => at >= start && at < resumesAt).length, lost = Math.round(out * Math.max(0, worth));
      const way = { day, job: { kind, place: p.id, name: p.name, iata: p.iata, cost: p.cost, startsAt: start, until: end, resumesAt }, fits, out, lost, trip: p.trip, late: start > due, barred: barredBy(world, seen, plane, kind, stop.at, p), total: p.cost + lost, early: Math.round((p.cost + lost) * unused * Math.max(0, due - start)) }, key = `${day} ${p.id}`, was = ways.get(key); if (!was || way.total < was.total) ways.set(key, way);
    }
  }
  return { due, blocked, ways: [...ways.values()].sort((a, b) => a.job.startsAt - b.job.startsAt || a.total - b.total) };
}
// Where an aircraft is at the end of each day, from its week, or null while it is in the air or before today: [{ day, at }].
export function sleepsAt(world, save, plane, now, first, days) {
  const zone = airportOf(world, save.airline.home).zone, stops = stopsOf(world, unbooked(save, plane), plane, now, momentOf(first + days + 1, 0, zone), null);
  return Array.from({ length: days }, (_, i) => { const night = momentOf(first + i + 1, 0, zone); return { day: first + i, at: night <= now ? null : stops.find((s) => s.from <= night && s.until > night)?.at ?? null }; });
}
const inTheWay = (save, place, from, until) => Object.entries(save.maintenance.planes).filter(([, r]) => workOf(r).some((job) => job.place === place && job.startsAt < until && job.until > from)).map(([id]) => Number(id));
// The best of them: before it is due, not against a rule of the player's, and then the cheapest, counting the flights left out and the time left unused.
export const order = (a, b) => Boolean(a.barred) - Boolean(b.barred) || a.late - b.late || a.total + a.early - b.total - b.early || a.job.startsAt - b.job.startsAt;
export const bestOf = (ways) => ways.reduce((a, b) => (!a || order(b, a) < 0 ? b : a), null);

// Puts a check into an aircraft's record. A small one it was due for by then is done with it.
export function putStay(world, save, plane, job, now) {
  const r = recordOf(save, plane); if (r.job && r.job.startsAt > now && r.job.kind !== 'repair' && (needsBay(world, r.job.kind) || r.job.until > job.startsAt)) r.job = null;
  if (!r.job && job.startsAt < nextMidnight(world, save, now)) { r.job = job; delete r.stay; } else r.stay = job; return { job };
}
export function dropStay(world, save, plane) { const r = recordOf(save, plane); if (r.job && needsBay(world, r.job.kind)) r.job = null; delete r.stay; return {}; }
// Why a booked check can't be moved, or null. It can until it starts.
export const cantMoveStay = (world, save, plane, now) => { const job = stayOf(world, recordOf(save, plane)); return job && job.startsAt <= now ? 'started' : null; };

// ---- What the player does ----
// change is { aircraft, kind, place, day } to book or move a check, or { aircraft, drop: true } to take it off the plan.
export function changeStay(before, change, clock, world) {
  const now = Math.max(clock, before.advancedTo), done = act(before, now, world, 'maintenance', (_, save) => {
    const plane = save.fleet.find((a) => a.id === change.aircraft), r = plane && recordOf(save, plane); if (!r) return { problem: { kind: 'gone' } }; if (cantMoveStay(world, save, plane, now)) return { problem: { kind: 'started' } }; const was = stayOf(world, r);
    if (change.drop) { dropStay(world, save, plane); return { was }; }
    const way = waysFor(world, save, plane, change.kind, now, { worth: 0 }).ways.find((x) => x.job.place === change.place && x.day === change.day); if (!way) return { problem: { kind: 'full' } }; dropStay(world, save, plane); return { was, ...putStay(world, save, plane, { ...way.job, by: 'you' }, now) };
  });
  if (done.problem) return { save: before, problem: done.problem }; const { was, job } = done.answer; return again(world, done.save, change.aircraft, was, job, now);
}
// Days that were kept off sale for a check that has moved go on sale again.
function again(world, save, aircraft, was, job, now) {
  const t = save.timetables.find((x) => x.aircraft === aircraft); if (!t?.legs.length || !was || was.resumesAt <= was.until || was.startsAt >= soldUntil(world, save, now)) return { save, job };
  const done = startWeek(save, { aircraft, legs: t.legs, fares: {} }, now, world); return done.problem ? { save, job } : { save: done.save, job };
}

// ---- Swapping weeks ----
// Two aircraft passengers can't tell apart: the same type, seats and equipment, so whoever has booked keeps their seat.
const inside = (world, plane) => { const { seats, cabins, rangeKm, freight } = craftOf(world, plane); return JSON.stringify([typeOf(world, plane), plane.freighter ? 1 : 0, seats, cabins, rangeKm, Boolean(freight), plane.winglets ?? '', plane.tanks ?? '']); };
export const canSwap = (world, a, b) => a.id !== b.id && inside(world, a) === inside(world, b);
const isBusy = (world, save, plane, now) => save.queued.some((q) => q.aircraft === plane.id) || plane.readyAt > now || recordOf(save, plane).bare || !save.timetables.some((t) => t.aircraft === plane.id && t.legs.length);
// The first time from a moment that both stand at the same airport, before the last flight on sale leaves: { at, iata }, or null.
export function meetingOf(world, save, a, b, now, from = now + DAY) {
  const last = soldUntil(world, save, now), [mine, theirs] = [a, b].map((plane) => stopsOf(world, save, plane, now, last)); for (const x of mine) for (const y of theirs) { const at = Math.max(x.from, y.from, from); if (x.at === y.at && at < Math.min(x.until, y.until, last)) return { at, iata: x.at }; } return null;
}
// From that moment each flies what the other would have. Every flight keeps its number, time, price and passengers, and a week's name and labels go with it.
export function swapWeeks(world, save, a, b, at) {
  const other = { [a.id]: b.id, [b.id]: a.id }, notes = [noteOf(save, a.id), noteOf(save, b.id)]; if (save.weekNotes) { setNote(save, a.id, notes[1]); setNote(save, b.id, notes[0]); } save.flights = save.flights.map((f) => (other[f.aircraft] && !f.left && f.plannedLeavesAt >= at ? { ...f, aircraft: other[f.aircraft] } : f)); save.timetables = save.timetables.map((t) => (other[t.aircraft] ? { ...t, aircraft: other[t.aircraft] } : t)).sort((x, y) => x.aircraft - y.aircraft);
  // Small checks and engine changes were planned for the nights of the old week, so they are planned again.
  for (const plane of [a, b]) { const r = recordOf(save, plane); if (r.job?.startsAt >= at) r.job = null; if (r.visit?.startsAt >= at) delete r.visit; }
}
const swapped = (world, save, a, b, at) => { const next = { ...save, maintenance: { ...save.maintenance, planes: { ...save.maintenance.planes, [a.id]: { ...recordOf(save, a) }, [b.id]: { ...recordOf(save, b) } } } }; swapWeeks(world, next, a, b, at); return next; };
// The other aircraft whose week would do better for this check, the best first: [{ other, at, iata, way, saves }]. best is the cheapest way without swapping.
export function swapsFor(world, save, plane, kind, now, best, until = now + aheadMs(world)) {
  if (isBusy(world, save, plane, now)) return []; const list = [];
  for (const other of save.fleet) {
    if (!canSwap(world, plane, other) || isBusy(world, save, other, now) || stayOf(world, recordOf(save, other))) continue; const meets = meetingOf(world, save, plane, other, now); if (!meets) continue;
    const after = swapped(world, save, plane, other, meets.at), way = bestOf(waysFor(world, after, plane, kind, now, { from: meets.at, until }).ways); if (way && !way.barred && (!best || order(way, best) < 0)) list.push({ other, ...meets, way, saves: best ? best.total - way.total : 0 });
  }
  return list.sort((a, b) => order(a.way, b.way) || a.other.id - b.other.id);
}
// For the player: swaps the two weeks and books the check that was offered with it.
export function takeSwap(before, { aircraft, other, kind }, clock, world) {
  const now = Math.max(clock, before.advancedTo), done = act(before, now, world, 'maintenance', (_, save) => {
    const [a, b] = [aircraft, other].map((id) => save.fleet.find((p) => p.id === id)); if (!a || !b || cantMoveStay(world, save, a, now) || !canSwap(world, a, b) || isBusy(world, save, a, now) || isBusy(world, save, b, now) || stayOf(world, recordOf(save, b))) return { problem: { kind: 'gone' } };
    const meets = meetingOf(world, save, a, b, now), was = stayOf(world, recordOf(save, a)); if (!meets || (was && was.resumesAt > was.until && was.startsAt < soldUntil(world, save, now))) return { problem: { kind: 'gone' } }; dropStay(world, save, a); swapWeeks(world, save, a, b, meets.at);
    const way = bestOf(waysFor(world, save, a, kind, now, { from: meets.at }).ways); return way ? putStay(world, save, a, { ...way.job, by: 'you' }, now) : { problem: { kind: 'full' } };
  }); return done.problem ? { save: before, problem: done.problem } : { save: done.save, ...done.answer };
}

// ---- What the game does ----
// The safety net: the first bay that is free, for a check nobody has booked. It isn't cheap, but no flight already sold is ever cancelled for it.
export function firstBay(world, save, plane, kind, now) { const quick = (a, b) => Boolean(a.barred) - Boolean(b.barred) || a.job.startsAt - b.job.startsAt || a.job.until - b.job.until || a.total - b.total, way = waysFor(world, save, plane, kind, now, { worth: 0 }).ways.sort(quick)[0]; return way && !way.barred ? way.job : null; }
