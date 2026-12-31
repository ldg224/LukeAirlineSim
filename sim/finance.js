// The figures on the Finance pages. All of it comes from the books (each day's flight money by name) and the ledger (everything else), so the pages can never disagree.
import { DAY, HOUR, WEEK as DAYS, localAt, mondayOf } from './clock.js';
import { airportOf } from './demand.js';
import { airportWeekly } from './costs.js';
import { carries, homeZone, billsDue } from './live.js';
import { outlook, sharesOf } from './network.js';
import { ownedBy } from './systems.js';
import { owedIn, owedOn } from './rewards.js';

const add = (list, of) => list.reduce((sum, x) => sum + of(x), 0), WEEK = DAYS.length, OLD = { deposit: 'deposits' };
export const billOf = (x) => x.bill ?? OLD[x.kind];
const dayOf = (world, save, ms) => localAt(ms, homeZone(world, save)).day;

// Every sum of money the airline has made or paid, as { day, side, bill, amount }. side is flight or other. The starting money isn't earned, so it is left out.
export function moneyOf(world, save) {
  const zone = homeZone(world, save), flown = Object.entries(save.books).flatMap(([day, book]) => Object.entries(book).map(([bill, amount]) => ({ day: Number(day), side: 'flight', bill, amount })));
  return [...flown, ...save.ledger.filter((x) => x.kind !== 'flight' && x.kind !== 'founding').map((x) => ({ day: localAt(x.at, zone).day, side: 'other', bill: billOf(x), amount: x.amount }))];
}
const groupOf = (world, { side, bill, amount }) => world.accounts.groups.find((g) => g[side].includes(bill))?.id ?? (side === 'other' ? 'fixed' : amount > 0 ? 'revenue' : 'flights');
export const lineName = (world, side, bill) => { const b = world.bills.find((x) => x.id === bill); return world.accounts.names[`${side}:${bill}`] ?? b.long ?? b.name; };

// Weeks from Monday to Sunday at home, or four of them at a time. The last one is still running.
export function periodsOf(world, save, now, weeks, most) {
  const today = dayOf(world, save, now), first = dayOf(world, save, save.foundedAt), length = weeks * WEEK, last = mondayOf(today) + WEEK - length, list = [];
  for (let from = last; list.length < most && from + length > first; from -= length) list.unshift({ from, until: from + length, running: from === last });
  return list;
}
// Profit and loss for some stretches of days. Each group has its lines, and an amount for every period.
export function profitAndLoss(world, save, periods) {
  const sums = new Map(), index = (day) => periods.findIndex((p) => day >= p.from && day < p.until), none = () => periods.map(() => 0);
  for (const x of moneyOf(world, save)) { const i = index(x.day); if (i < 0) continue; const group = groupOf(world, x), key = `${group}|${x.side}|${x.bill}`; if (!sums.has(key)) sums.set(key, { group, side: x.side, bill: x.bill, amounts: none() }); sums.get(key).amounts[i] += x.amount; }
  const groups = world.accounts.groups.map((g) => { const place = (x) => { const list = g[x.side], i = list.indexOf(x.bill); return (x.side === 'flight' ? 0 : g.flight.length) + (i < 0 ? list.length : i); }, lines = [...sums.values()].filter((x) => x.group === g.id).sort((a, b) => place(a) - place(b)); return { id: g.id, name: g.name, about: g.about, lines, totals: periods.map((_, i) => add(lines, (x) => x.amounts[i])) }; });
  const total = (...ids) => periods.map((_, i) => add(groups.filter((g) => ids.includes(g.id)), (g) => g.totals[i])), operating = total('revenue', 'flights', 'fixed'), revenue = total('revenue');
  return { periods, groups, revenue, operating, margin: operating.map((x, i) => (revenue[i] ? x / revenue[i] : null)), change: total('revenue', 'flights', 'fixed', 'assets') };
}
// The last whole period against the one before it, or this one against the last while there are too few.
export const pairToCompare = (periods) => { const last = periods.length - (periods.length > 2 ? 2 : 1); return last > 0 ? [last, last - 1] : null; };
export function profitAWeek(world, save, now, weeks) {
  const today = dayOf(world, save, now), from = Math.max(dayOf(world, save, save.foundedAt), today - weeks * WEEK), days = Math.max(WEEK, today - from);
  return (profitAndLoss(world, save, [{ from, until: today }]).operating[0] * WEEK) / days;
}

// Flights that have landed lately, with the shared costs each one has to help pay: rent by hours, airport bills by flights, everything else that is fixed by hours.
export function flightResults(world, save, now, days) {
  const from = now - days * DAY, hours = (f) => (f.plannedLandsAt - f.plannedLeavesAt) / HOUR, all = save.flights.filter((f) => f.landed), known = new Map();
  const kept = now - world.accounts.routeDays * DAY, fixed = world.accounts.groups.find((g) => g.id === 'fixed'), others = -add(save.ledger.filter((x) => x.at > kept && x.kind !== 'flight' && x.kind !== 'founding' && groupOf(world, { side: 'other', bill: billOf(x) }) === fixed.id && !['leases', 'airports'].includes(billOf(x))), (x) => x.amount), flown = add(all.filter((f) => f.landsAt > kept), hours);
  const shares = (f) => { const key = `${f.aircraft}|${f.from}|${f.to}|${carries(f)}`; if (!known.has(key)) known.set(key, sharesOf(world, save, f)); return known.get(key); };
  return all.filter((f) => f.landsAt > from).map((f) => { const { leases, airports } = shares(f), more = flown ? (others * hours(f)) / flown : 0, revenue = add(Object.values(f.money ?? {}).filter((x) => x > 0), (x) => x), cost = revenue - f.profit; return { f, revenue, cost, shared: Math.round(leases + airports + more), leases, airports, others: Math.round(more), profit: f.profit }; });
}
export function byRoute(rows) {
  const routes = new Map(); for (const x of rows) { const key = x.f.route ?? ''; if (!routes.has(key)) routes.set(key, { route: key, flights: 0, seats: 0, sold: 0, revenue: 0, cost: 0, shared: 0, profit: 0, seatKm: 0, filledKm: 0 }); const r = routes.get(key); r.flights += 1; r.seats += x.f.seats; r.sold += x.f.sold; r.seatKm += x.f.seats * x.f.km; r.filledKm += x.f.sold * x.f.km; for (const k of ['revenue', 'cost', 'shared', 'profit']) r[k] += x[k]; }
  return [...routes.values()];
}
// What one seat earns and costs for each kilometre it flies, freight-only flights left out, and how full flights must be to pay for everything.
export function perSeat(all) {
  const rows = all.filter((x) => !x.f.freight);
  const seatKm = add(rows, ({ f }) => f.seats * f.km), filledKm = add(rows, ({ f }) => f.sold * f.km), revenue = add(rows, (x) => x.revenue), cost = add(rows, (x) => x.cost + x.shared); if (!seatKm || !filledKm || !revenue) return null;
  const load = filledKm / seatKm; return { earns: revenue / seatKm, costs: cost / seatKm, ticket: add(rows, ({ f }) => f.sales ?? 0) / filledKm, load, flying: add(rows, (x) => x.cost) / seatKm, needs: (load * cost) / revenue };
}

// Every bill that is known already, in date order.
export function comingUp(world, save, now, days) {
  const until = now + days * DAY, every = world.leases.rentEveryDays * DAY, used = (iata) => save.timetables.some((t) => t.legs.some((x) => x.days.length && (x.from === iata || x.to === iata))), list = billsDue(world, save, now, until).map((b) => ({ ...b, amount: -Math.round(b.amount) }));
  const weekly = (x, item) => { for (let at = x.billAt; at <= until; at += every) if (at > now) list.push({ at, ...item }); };
  for (const a of save.fleet) if (a.weekly && a.billAt) weekly(a, { bill: 'leases', aircraft: a.id, amount: -a.weekly });
  for (const s of save.stations) if (s.billAt && used(s.iata)) weekly(s, { bill: 'airports', airport: s.iata, amount: -airportWeekly(world, airportOf(world, s.iata)) });
  return list.sort((a, b) => a.at - b.at || (a.bill < b.bill ? -1 : 1));
}
// Cash at the end of each day: what it was, and what it is likely to be from the bills that are known and the flights on sale. Days with nothing on sale yet repeat the week before.
// A computer whose clock has gone back to before the airline began still gets today.
export function cashAhead(world, save, now, back, ahead) {
  const today = dayOf(world, save, now), first = Math.min(today, Math.max(dayOf(world, save, save.foundedAt), today - back)), moved = new Map(), put = (map, day, amount) => map.set(day, (map.get(day) ?? 0) + amount);
  for (const x of save.ledger) put(moved, Math.max(first, dayOf(world, save, x.at)), x.amount);
  let cash = 0; const was = Array.from({ length: today - first + 1 }, (_, i) => ({ day: first + i, cash: (cash += moved.get(first + i) ?? 0) })); was.at(-1).cash = cash = save.cash;
  const earned = new Map(), bills = new Map(), last = dayOf(world, save, save.onSaleUntil ?? now) - 1; for (const f of save.flights) if (!f.landed) put(earned, dayOf(world, save, f.landsAt), outlook(world, save, f).profit);
  for (const b of comingUp(world, save, now, ahead)) put(bills, dayOf(world, save, b.at), b.amount);
  const flying = (day) => (day > last && day - WEEK > today ? flying(day - WEEK) : earned.get(day) ?? 0);
  cash += flying(today) + (bills.get(today) ?? 0); const next = Array.from({ length: ahead }, (_, i) => ({ day: today + i + 1, cash: Math.round(cash += flying(today + i + 1) + (bills.get(today + i + 1) ?? 0)) }));
  return { was, next };
}

// Things that are bought lose value evenly over their life. Each part of the airline lists what it owns: { bill, cost, at, kind, name }, with kind in accounts.json, or none for things that keep their value.
export function worthOf(world, item, at) {
  const rule = world.accounts.writeDown[item.kind]; if (!rule) return item.cost;
  const age = Math.max(0, at - item.at) / (rule.years * world.loans.weeksAYear * WEEK * DAY); return Math.round(item.cost * Math.max(rule.left, 1 - age * (1 - rule.left)));
}
// The accounts: what the airline owns and owes, and what it earned between two days. Something that was sold says what it cost and when it was bought, in the ledger.
export function statements(world, save, now, from = -Infinity, owned = ownedBy(world, save, now)) {
  const zone = homeZone(world, save), day = (ms) => localAt(ms, zone).day, list = moneyOf(world, save), sold = save.ledger.filter((x) => x.cost && x.boughtAt).map((x) => ({ bill: x.boughtAs ?? 'aircraft-bought', cost: x.cost, at: x.boughtAt, kind: x.writeDown ?? 'aircraft', soldAt: x.at, amount: x.amount, soldAs: x.bill })), items = [...owned, ...sold];
  const flow = (...bills) => add(list.filter((x) => x.side === 'other' && bills.includes(x.bill)), (x) => x.amount), started = add(save.ledger.filter((x) => x.kind === 'founding'), (x) => x.amount);
  const debt = flow('loans', 'loan-payments'), points = owedIn(save), before = Number.isFinite(from) ? owedOn(save, from - 1) : 0, keeps = save.ledger.filter((x) => x.deposit), lost = (x) => x.deposit - (x.bill === 'deposits-back' ? x.amount : 0), deposits = -flow('deposits', 'deposits-back') - add(keeps, lost), onOrder = -flow('aircraft-bought') - add(items.filter((x) => x.bill === 'aircraft-bought'), (x) => x.cost), kinds = new Map(); for (const x of owned) kinds.set(x.bill, (kinds.get(x.bill) ?? 0) + worthOf(world, x, now));
  const own = [{ id: 'cash', amount: save.cash }, { id: 'deposits', amount: deposits }, { id: 'on-order', amount: onOrder }, ...[...kinds].map(([id, amount]) => ({ id, amount }))].filter((x) => x.amount || x.id === 'cash'), assets = add(own, (x) => x.amount);
  // Money that only changed shape, such as cash into an aircraft, is not earned or spent.
  const swaps = ['deposits', 'deposits-back', 'loans', 'loan-payments', 'aircraft-bought'], lines = new Map(), put = (side, bill, amount) => { const key = `${side}|${bill}`; if (!lines.has(key)) lines.set(key, { side, bill, amount: 0 }); lines.get(key).amount += amount; };
  for (const x of list) if (x.day >= from && !(x.side === 'other' && swaps.includes(x.bill))) put(x.side, x.bill, x.amount);
  for (const x of items) if (day(x.at) >= from && !swaps.includes(x.bill)) put('other', x.bill, x.cost);
  const starts = Number.isFinite(from) ? now - (day(now) - from) * DAY : 0, value = (x, at) => (at <= x.at ? x.cost : worthOf(world, x, at)); let down = 0, gain = 0;
  for (const x of items) { const end = x.soldAt ?? now; if (day(end) < from) continue; down += value(x, starts) - value(x, end); if (x.soldAt) { gain += x.amount - value(x, end); put('other', x.soldAs, -x.amount); } }
  // A deposit that didn't come back in full when an aircraft was handed back.
  const kept = add(keeps.filter((x) => day(x.at) >= from), lost), all = [...lines.values()].filter((x) => x.amount), income = all.filter((x) => x.amount > 0), costs = all.filter((x) => x.amount < 0), earned = add(all, (x) => x.amount) - down + gain - kept - (points - before), equity = assets - debt - points;
  return { own, assets, debt, points, pointsUp: points - before, equity, started, kept: equity - started, revenue: income, costs, down, gain, deposits: kept, earned };
}
