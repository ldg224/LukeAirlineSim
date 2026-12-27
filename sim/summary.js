// The figures on the dashboard, worked out from the save. Times are always passed in; nothing here reads a clock.
// A flight is { number, aircraft, from, to, km, leavesAt, landsAt, lateMinutes, seats, sold, profit }, with the times it really leaves and lands.
// A bill in the ledger is { at, kind: 'bill', bill, amount }, where bill is an id in data/bills.json and the amount is below zero.
import { bookedBy, carries, inSteps } from './live.js';

const DAY = 24 * 60 * 60 * 1000;
const add = (list, value) => list.reduce((total, x) => total + value(x), 0);

// The calendar day somewhere, as text that sorts and compares, such as 2026-12-26.
// Setting up a calendar is slow, so each time zone's is kept.
const calendars = new Map();
export function dayOf(ms, zone) {
  if (!calendars.has(zone)) calendars.set(zone, new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }));
  return calendars.get(zone).format(ms);
}
const dayBefore = (day, n) => new Date(Date.parse(day) - n * DAY).toISOString().split('T')[0];

// The part of a payment that is an aircraft's deposit: it comes back when the lease ends, so it isn't money lost. What the lessor keeps for leaving early is.
const depositIn = (x) => x.deposit ?? (x.kind === 'deposit' || ['deposits', 'deposits-back'].includes(x.bill) ? x.amount : 0);
// How cash has moved lately, with deposits on their own. The line is empty while nothing has changed, because a flat line says nothing.
export function cashLately(save, now, days, points) {
  const from = Math.max(save.foundedAt, now - days * DAY), step = (now - from) / (points - 1), line = Array(points).fill(0);
  // Each payment counts from the first point after it, then the points are added up along the line.
  for (const x of save.ledger) if (x.at <= now) line[x.at <= from ? 0 : Math.min(points - 1, Math.ceil((x.at - from) / step))] += x.amount;
  for (let i = 1; i < points; i++) line[i] += line[i - 1];
  const lately = save.ledger.filter((x) => x.at > now - days * DAY && x.at <= now && x.kind !== 'founding'), deposits = add(lately, depositIn);
  return { change: add(lately, (x) => x.amount) - deposits, deposits, line: line.some((v) => v !== line[0]) ? line : [] };
}

// Today so far at home. Only flights that have left count for punctuality and load factor. A flight with nobody and nothing on board, to get an aircraft to its route,
// costs money like any other, but it is counted on its own.
export function today(save, now, zone, lateAfterMinutes) {
  const day = dayOf(now, zone), recent = save.flights.filter((f) => f.leavesAt <= now && f.landsAt > now - 2 * DAY);
  const left = recent.filter((f) => carries(f) && dayOf(f.leavesAt, zone) === day), landed = recent.filter((f) => f.landsAt <= now && dayOf(f.landsAt, zone) === day);
  const late = left.filter((f) => f.lateMinutes >= lateAfterMinutes).length, seatKm = add(left, (f) => f.seats * f.km), full = landed.filter(carries);
  return { profit: add(landed, (f) => f.profit), landed: full.length, empty: landed.length - full.length, left: left.length, late,
    onTime: left.length ? 1 - late / left.length : null, load: seatKm ? add(left, (f) => f.sold * f.km) / seatKm : null };
}

export const flyingNow = (save, now) => save.flights.filter((f) => f.leavesAt <= now && f.landsAt > now);

// Flights in the air, latest first, then the next to leave.
export const flightBoard = (save, now, rows) => [...flyingNow(save, now).sort((a, b) => b.lateMinutes - a.lateMinutes || a.landsAt - b.landsAt), ...save.flights.filter((f) => f.leavesAt > now).sort((a, b) => a.leavesAt - b.leavesAt)].slice(0, rows);

// The whole days before today, oldest first. Every page that says how the last few days went uses these, so their figures agree.
export const daysBefore = (now, zone, days) => { const end = dayOf(now, zone); return Array.from({ length: days }, (_, i) => dayBefore(end, days - i)); };
// What each of those days made, from the day the airline began. Empty until a flight has landed in one of them.
export function profitByDay(save, now, zone, days) {
  const began = dayOf(save.foundedAt, zone), list = daysBefore(now, zone, days).filter((day) => day >= began).map((day) => ({ day, profit: 0, landed: 0 }));
  const byDay = new Map(list.map((d) => [d.day, d])), from = now - (days + 2) * DAY;
  for (const f of save.flights) { const d = f.landsAt > from && f.landsAt <= now && byDay.get(dayOf(f.landsAt, zone)); if (d) { d.profit += f.profit; d.landed += 1; } }
  return list.some((d) => d.landed) ? list : [];
}

// Bills due soon, one entry for each kind: when the first payment is due, when the last is, and what they come to.
// Each aircraft and airport has its own day, which starts with its first flight. weeklyOf gives an airport's bill.
// more is what the other parts of the game will charge: { bill, at, amount }.
export function billsAhead(save, now, days, weeklyOf, more = []) {
  const soon = (x) => x.billAt > now && x.billAt <= now + days * DAY, inUse = (iata) => save.timetables.some((t) => t.legs.some((x) => x.from === iata || x.to === iata));
  const due = [...save.fleet.filter(soon).map((a) => ({ kind: 'leases', at: a.billAt, amount: a.weekly })), ...save.stations.filter((x) => soon(x) && inUse(x.iata)).map((x) => ({ kind: 'airports', at: x.billAt, amount: weeklyOf(x.iata) })), ...more.map((b) => ({ kind: b.bill, at: b.at, amount: Math.round(b.amount) }))];
  return [...new Set(due.map((b) => b.kind))].map((kind) => { const mine = due.filter((b) => b.kind === kind), at = mine.map((b) => b.at); return { kind, at: Math.min(...at), last: Math.max(...at), amount: add(mine, (b) => b.amount) }; });
}

// What happened between two moments, or null if nothing did. empty holds the flights with nothing on board: their cost is in the profit, but they are not counted as flights landed.
export function whileAway(save, since, now, lateAfterMinutes) {
  const down = save.flights.filter((f) => f.landsAt > since && f.landsAt <= now), landed = down.filter(carries), empty = down.filter((f) => !carries(f)), bills = save.ledger.filter((x) => x.kind === 'bill' && x.at > since && x.at <= now);
  if (!down.length && !bills.length) return null;
  const late = save.flights.filter((f) => carries(f) && f.leavesAt > since && f.leavesAt <= now && f.lateMinutes >= lateAfterMinutes);
  const most = (list, value) => list.reduce((top, x) => (top === null || value(x) > value(top) ? x : top), null);
  return { landed: landed.length, empty, profit: add(down, (f) => f.profit), passengers: add(landed, (f) => f.sold), best: most(landed, (f) => f.profit), worst: most(late, (f) => f.lateMinutes), bills };
}
// Moves the airline forward to now and tells what happened since the game was last open. It goes a few weeks at a time and collects the flights on the way,
// because older ones are put away as daily totals, so the report covers the whole time however long that was.
// It goes in stretches of ms, and says the moment it has reached after each (inSteps in live.js).
export function* forward(before, since, now, world, ms) {
  const from = Math.max(since, before.advancedTo), flights = new Map(); let save = yield* inSteps(before, from, world, ms);
  while (save.advancedTo < now) { save = yield* inSteps(save, Math.min(now, save.advancedTo + world.flying.keepDays * DAY), world, ms); for (const f of save.flights) if (f.leavesAt <= now && f.landsAt > from) flights.set(f.id, f); }
  return { save, report: whileAway({ flights: [...flights.values()], ledger: save.ledger }, from, now, world.flying.lateAfterMinutes) };
}

// The route an aircraft without a week flew last, if the airline still has it, or else its first route. null while it has none.
export const lastRoute = (save, plane) => save.routes.find((r) => r.id === save.flights.findLast((f) => f.aircraft === plane.id && f.route)?.route) ?? save.routes[0] ?? null;
// What needs the player's attention: aircraft that cost rent but have no flights, cabin designs that could not fly, and what the other parts of the game say.
export const problemsToFix = (save, planOf, notices = []) => [
  ...notices.map((notice) => ({ kind: 'notice', notice })),
  ...save.fleet.filter((a) => a.firstFlightAt && !save.timetables.some((t) => t.aircraft === a.id)).map((plane) => ({ kind: 'idle', plane })),
  ...save.cabins.flatMap((cabin) => { const [problem] = planOf(cabin).problems; return problem ? [{ kind: 'cabin', cabin, problem }] : []; }),
];

// Which first steps are done. Each step in data/checklist.json names one of these.
export const stepsDone = (save) => ({ leased: save.fleet.length > 0, route: Boolean(save.milestones.route), landed: Boolean(save.milestones.landed), designed: save.cabins.length > 0, abroad: Boolean(save.milestones.abroad), base: Boolean(save.personnel?.bases?.length) });
// The first flight with passengers that landed, or null once old flights have been put away and it can't be known.
export const firstLanded = (save) => (save.days.length || save.dayTotals?.length ? null : save.flights.filter((f) => f.landed && f.seats).reduce((top, f) => (!top || f.landsAt < top.landsAt ? f : top), null));
// Seats sold so far on flights that leave in the next few hours, or null when there are none.
export function bookedAhead(world, save, now, hours) {
  const next = save.flights.filter((f) => f.seats && f.leavesAt > now && f.leavesAt <= now + hours * 60 * 60 * 1000); return next.length ? { flights: next.length, seats: add(next, (f) => f.seats), sold: add(next, (f) => bookedBy(world, f, now).sold) } : null;
}
