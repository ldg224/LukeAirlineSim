// The figures on the dashboard, worked out from the save. Times are always passed in; nothing here reads a clock.
// A flight is { number, aircraft, from, to, km, leavesAt, landsAt, lateMinutes, seats, sold, profit }, with the times it really leaves and lands.
// A bill in the ledger is { at, kind: 'bill', bill, amount }, where bill is an id in data/bills.json and the amount is below zero.
const DAY = 24 * 60 * 60 * 1000;
const add = (list, value) => list.reduce((total, x) => total + value(x), 0);

// The calendar day somewhere, as text that sorts and compares, such as 2026-12-26.
export const dayOf = (ms, zone) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
const dayBefore = (day, n) => new Date(Date.parse(day) - n * DAY).toISOString().split('T')[0];

export const balanceAt = (save, ms) => add(save.ledger.filter((x) => x.at <= ms), (x) => x.amount);

// How cash has moved lately. The line is empty while nothing has changed, because a flat line says nothing.
export function cashLately(save, now, days, points) {
  const from = Math.max(save.foundedAt, now - days * DAY), line = Array.from({ length: points }, (_, i) => balanceAt(save, from + ((now - from) * i) / (points - 1)));
  return { change: add(save.ledger.filter((x) => x.at > now - days * DAY && x.at <= now && x.kind !== 'founding'), (x) => x.amount), line: line.some((v) => v !== line[0]) ? line : [] };
}

// Today so far at home. Only flights that have left count for punctuality and load factor.
export function today(save, now, zone, lateAfterMinutes) {
  const day = dayOf(now, zone), left = save.flights.filter((f) => f.leavesAt <= now && dayOf(f.leavesAt, zone) === day), landed = save.flights.filter((f) => f.landsAt <= now && dayOf(f.landsAt, zone) === day);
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
  for (const f of save.flights) { const d = f.landsAt <= now && list.find((x) => x.day === dayOf(f.landsAt, zone)); if (d) { d.profit += f.profit; d.landed += 1; } }
  return list.some((d) => d.landed) ? list : [];
}

// Bills due soon. Rent starts with an aircraft's first flight and comes round every few days after that.
export function billsAhead(save, now, days, rentEveryDays) {
  const due = save.fleet.flatMap((a) => {
    const first = Math.min(...save.flights.filter((f) => f.aircraft === a.id).map((f) => f.leavesAt)), every = rentEveryDays * DAY;
    if (!(first <= now)) return [];
    const next = first + Math.ceil((now - first) / every || 1) * every;
    return next <= now + days * DAY ? [{ kind: 'leases', at: next, amount: a.weekly }] : [];
  });
  return due.length ? [{ kind: 'leases', at: Math.min(...due.map((b) => b.at)), amount: add(due, (b) => b.amount) }] : [];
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
