// The figures on the dashboard, worked out from the save. Times are always passed in; nothing here reads a clock.
// A flight is { number, aircraft, from, to, km, leavesAt, landsAt, lateMinutes, seats, sold, profit }, with the times it really leaves and lands.
// A bill in the ledger is { at, kind: 'bill', bill, amount }, where bill is an id in data/bills.json and the amount is below zero.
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

export const balanceAt = (save, ms) => add(save.ledger.filter((x) => x.at <= ms), (x) => x.amount);

// How cash has moved lately. The line is empty while nothing has changed, because a flat line says nothing.
export function cashLately(save, now, days, points) {
  const from = Math.max(save.foundedAt, now - days * DAY), step = (now - from) / (points - 1), line = Array(points).fill(0);
  // Each payment counts from the first point after it, then the points are added up along the line.
  for (const x of save.ledger) if (x.at <= now) line[x.at <= from ? 0 : Math.min(points - 1, Math.ceil((x.at - from) / step))] += x.amount;
  for (let i = 1; i < points; i++) line[i] += line[i - 1];
  return { change: add(save.ledger.filter((x) => x.at > now - days * DAY && x.at <= now && x.kind !== 'founding'), (x) => x.amount), line: line.some((v) => v !== line[0]) ? line : [] };
}

// Today so far at home. Only flights that have left count for punctuality and load factor.
export function today(save, now, zone, lateAfterMinutes) {
  const day = dayOf(now, zone), recent = save.flights.filter((f) => f.leavesAt <= now && f.landsAt > now - 2 * DAY);
  const left = recent.filter((f) => dayOf(f.leavesAt, zone) === day), landed = recent.filter((f) => f.landsAt <= now && dayOf(f.landsAt, zone) === day);
  const late = left.filter((f) => f.lateMinutes >= lateAfterMinutes).length, seatKm = add(left, (f) => f.seats * f.km);
  return { profit: add(landed, (f) => f.profit), landed: landed.length, left: left.length, late,
    onTime: left.length ? 1 - late / left.length : null, load: seatKm ? add(left, (f) => f.sold * f.km) / seatKm : null };
}

export const flyingNow = (save, now) => save.flights.filter((f) => f.leavesAt <= now && f.landsAt > now);

// Flights in the air, latest first, then the next to leave.
export const flightBoard = (save, now, rows) => [...flyingNow(save, now).sort((a, b) => b.lateMinutes - a.lateMinutes || a.landsAt - b.landsAt), ...save.flights.filter((f) => f.leavesAt > now).sort((a, b) => a.leavesAt - b.leavesAt)].slice(0, rows);

// Whole days before today, oldest first. Empty until a flight has landed in one of them.
export function profitByDay(save, now, zone, days) {
  const end = dayOf(now, zone), list = Array.from({ length: days }, (_, i) => ({ day: dayBefore(end, days - i), profit: 0, landed: 0 }));
  const byDay = new Map(list.map((d) => [d.day, d])), from = now - (days + 2) * DAY;
  for (const f of save.flights) { const d = f.landsAt > from && f.landsAt <= now && byDay.get(dayOf(f.landsAt, zone)); if (d) { d.profit += f.profit; d.landed += 1; } }
  return list.some((d) => d.landed) ? list : [];
}

// Bills due soon, one entry for each kind: when the first payment is due, when the last is, and what they come to.
// Rent starts with an aircraft's first flight and comes round every few days after that.
export function billsAhead(save, now, days, rentEveryDays) {
  const began = new Map();
  for (const f of save.flights) if (!(began.get(f.aircraft) <= f.leavesAt)) began.set(f.aircraft, f.leavesAt);
  const due = save.fleet.flatMap((a) => {
    const first = began.get(a.id), every = rentEveryDays * DAY;
    if (!(first <= now)) return [];
    const next = first + Math.ceil((now - first) / every || 1) * every;
    return next <= now + days * DAY ? [{ kind: 'leases', at: next, amount: a.weekly }] : [];
  });
  return due.length ? [{ kind: 'leases', at: Math.min(...due.map((b) => b.at)), last: Math.max(...due.map((b) => b.at)), amount: add(due, (b) => b.amount) }] : [];
}

// What happened while the game was closed, or null if nothing did.
export function whileAway(save, since, now, lateAfterMinutes) {
  const landed = save.flights.filter((f) => f.landsAt > since && f.landsAt <= now), bills = save.ledger.filter((x) => x.kind === 'bill' && x.at > since && x.at <= now);
  if (!landed.length && !bills.length) return null;
  const late = save.flights.filter((f) => f.leavesAt > since && f.leavesAt <= now && f.lateMinutes >= lateAfterMinutes);
  const most = (list, value) => list.reduce((top, x) => (top === null || value(x) > value(top) ? x : top), null);
  return { landed: landed.length, profit: add(landed, (f) => f.profit), passengers: add(landed, (f) => f.sold), best: most(landed, (f) => f.profit), worst: most(late, (f) => f.lateMinutes), bills };
}

// What needs the player's attention. For now that is any cabin design its aircraft could not fly with.
export const problemsToFix = (save, planOf) => save.cabins.flatMap((cabin) => { const [problem] = planOf(cabin).problems; return problem ? [{ kind: 'cabin', cabin, problem }] : []; });

// Which first steps are done. Each step in data/checklist.json names one of these.
export function stepsDone(save, now, countryOf) {
  const landed = save.flights.filter((f) => f.landsAt <= now);
  return { leased: save.fleet.length > 0, designed: save.cabins.length > 0, route: save.flights.length > 0, landed: landed.length > 0, abroad: landed.some((f) => countryOf(f.from) !== countryOf(f.to)), base: false };
}
