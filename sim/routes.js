// May this aircraft fly this route, what is wrong with a planned week, and what the week is likely to earn.
import { settledWith } from './cabin-care.js';
import { MINUTE, HOUR, DAY, WEEK, weekday, localAt, momentOf } from './clock.js';
import { rivalFlights, airportOf, routeId, shareOut, leavingAppeal, likelySold } from './demand.js';
import { flightMoney, airportWeekly, total } from './costs.js';
import { effectOn, usualTimes } from './service.js';
import { planned, pullOf } from './systems/sisters.js';
import { cabinFare, cabinsOn } from './seating.js';
import { airlinesOn, airlineOf } from './airlines.js';
import { cabinOf } from './rival-planes.js';
import { wayThere } from './stops.js';
import { check, flightsBetween, refMonday } from './timetable.js';
import { canChange, changeMs, holdMargin, joinUp } from './connections.js';
import { asIfShared, AS_IF, dealBy, partnerIn, partnersAt, shareFor, sharedOn, theyFly, wholeTerms } from './codeshares.js';
import { limitFor, usedBy } from './rights.js';
import { limitNow } from './living-limits.js';
import { swayOf, problemsWith } from './systems.js';
import { dayOf, daysBefore } from './summary.js';
import { planFor, marketOf, marketAt, marketToday, numberFare, fareFor, spentOn, startOf, weeksWith as servedWeeks, longEnough, homeZone, hiredOn } from './live.js';
import { firstPlanes } from './fleet.js';
import { YOU } from './living-skies.js';
import { hiredWays, keyOf, normalWeek } from './contract-flights.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0);
const placed = (save, id) => save.fleet.find((a) => a.id === id);

// The checks shown at the top of a route. ok is null when nobody has recorded the answer.
export function routeChecks(world, save, craft, from, to) {
  const [a, b] = [from, to].map((c) => airportOf(world, c)), { km } = marketOf(world, from, to), home = airportOf(world, save.airline.home), limit = limitNow(world, save, limitFor(world, home.country, a, b));
  const strip = (x) => (x.runways.length ? longEnough(x, craft) : null), short = [a, b].find((x) => strip(x) === false), unknown = [a, b].find((x) => strip(x) === null), shut = [a, b].map((x) => world.curfews.curfews.find((c) => c.iata === x.iata)).filter(Boolean);
  return { limit, range: { ok: km <= craft.rangeKm, over: km - craft.rangeKm }, runway: { ok: short ? false : unknown ? null : true, at: short ?? unknown ?? null }, curfews: shut, rights: { ok: limit.allowed } };
}

// Can the aircraft get to this route from where it is parked, by flying there empty, with stops for fuel?
export const canReach = (world, save, plane, ends) => ends.some((x) => x === plane.at || wayThere(world, planFor(world, plane, save), plane.at, x, longEnough));

// Out-and-back flights a week under one limit, across every aircraft. If the two directions differ, the larger counts.
export function rightsUsed(world, save, weeks) {
  const home = airportOf(world, save.airline.home).country, groups = new Map();
  for (const { plane, legs } of weeks) {
    const { craft } = planFor(world, plane, save), pairs = new Map();
    for (const x of legs) { const id = routeId(x.from, x.to), p = pairs.get(id) ?? { from: x.from, to: x.to, out: 0, back: 0 }; p[x.from === p.from ? 'out' : 'back'] += x.days.length; pairs.set(id, p); }
    for (const [id, p] of pairs) {
      const limit = limitFor(world, home, airportOf(world, p.from), airportOf(world, p.to)); if (!limit.allowed || limit.unlimited) continue;
      const g = groups.get(limit.group) ?? { limit, used: 0, routes: new Set() }; g.used += usedBy(limit, craft, Math.max(p.out, p.back)); g.routes.add(id); groups.set(limit.group, g);
    }
  }
  return groups;
}
const weeksWith = (save, aircraft, legs) => [...save.timetables.filter((t) => t.aircraft !== aircraft).map((t) => ({ plane: placed(save, t.aircraft), legs: t.legs })), { plane: placed(save, aircraft), legs }];
// How much of a route's limit is left for one more flight, with this week planned.
export function rightsLeft(world, save, aircraft, legs, limit) { const g = rightsUsed(world, save, weeksWith(save, aircraft, legs)).get(limit.group); return limitNow(world, save, limit).left - (g?.used ?? 0); }

// True when the real airlines and this airline's other aircraft leave no room for even one return trip.
export const isFull = (world, save, craft, aircraft, limit) => limit.allowed && !limit.unlimited && rightsLeft(world, save, aircraft, [], limit) + limit.over < usedBy(limit, craft, 1);

// Everything that stops a planned week from starting, most basic first. An empty list means it can start.
export function weekProblems(world, save, { aircraft, legs }, now) {
  const plane = placed(save, aircraft), plan = planFor(world, plane, save), { craft } = plan, list = [];
  for (const id of new Set(legs.map((x) => routeId(x.from, x.to)))) {
    const [a, b] = id.split('-'), c = routeChecks(world, save, craft, a, b);
    if (!c.rights.ok) list.push({ kind: 'rights', route: id, why: c.limit.why }); else if (!c.range.ok) list.push({ kind: 'range', route: id, over: c.range.over }); else if (!c.runway.ok) list.push({ kind: 'runway', route: id, at: c.runway.at.iata, known: c.runway.ok !== null });
  }
  if (list.length) return list;
  for (const g of rightsUsed(world, save, weeksWith(save, aircraft, legs)).values()) { const limit = limitNow(world, save, g.limit); if (g.used > limit.left + limit.over) list.push({ kind: 'limit', limit, over: g.used - limit.left, routes: [...g.routes] }); }
  list.push(...check(plan, legs, now));
  if (!list.length && save.cash < 0 && legs.some((x) => x.days.length && !flownRoutes(save).some((r) => r.route.id === routeId(x.from, x.to)))) list.push({ kind: 'money' });
  if (!list.length) list.push(...problemsWith(world, save, { aircraft, legs }, now).map((x) => ({ kind: 'other', ...x })));
  if (!list.length && legs.some((x) => x.days.length)) { const start = startOf(world, save, plane, legs, now); if (start.problem) list.push({ kind: 'start', ...start }); }
  return list;
}

// Every aircraft's flights in one week from the Monday the forecasts use.
export function layOut(world, save, weeks, now) {
  const zone = homeZone(world, save), monday = refMonday(now), start = momentOf(monday, 0, zone), end = momentOf(monday + WEEK.length, 0, zone);
  const hired = normalWeek(world, save, weeks, { from: localAt(now, zone).day }); return weeks.map(({ plane, legs }) => { const plan = planFor(world, plane, save); return { plane, plan, flights: flightsBetween(plan, legs, start, end).map((f) => { const c = hired.get(keyOf(plane.id, f.n, weekday(f.day))); return c ? { ...f, contract: c.ref } : f; }) }; });
}
// A normal week on one route, with this plan for one aircraft beside the other aircraft's running weeks. Luck is averaged out. The player's other airlines are compared with the plan, not with the week it replaces (sim/systems/sisters.js).
// The plan counts as one of the airline's weeks, because freight is shared by every flight on the route. Without it, each planned flight would get what a single one does.
// Several routes of one week at once, so the week and the people who change planes in it are worked out once and not again for each.
export const forecasts = (world, save, plan, ids, now) => { const { aircraft, legs, fares } = plan, next = { ...planned(save, plan), timetables: [...save.timetables.filter((t) => t.aircraft !== aircraft), { aircraft, legs }] }; const all = layOut(world, next, weeksWith(next, aircraft, legs), now); return ids.map((id) => forecastOn(world, next, all, fares[id], id, now, false, fares)); };
export const forecast = (world, save, plan, id, now) => forecasts(world, save, plan, [id], now)[0];
// One way on one route on one weekday of the week in all: its flights, what they cost and how many people want each.
// Kept for as long as that week is, because the forecast of each route and the people who change planes both need it.
const dayKept = new WeakMap();
export function oneDay(world, save, all, route, ends, i, now, real) {
  if (!dayKept.has(all)) dayKept.set(all, new Map()); const known = dayKept.get(all), key = `${ends} ${i} ${real}`; if (!known.has(key) || known.get(key).route !== route) known.set(key, { route, day: dayFor(world, save, all, route, ends, i, now, real) }); return known.get(key).day;
}
function dayFor(world, save, all, route, [from, to], i, now, real) {
  const id = routeId(from, to), monday = refMonday(now), start = momentOf(monday, 0, homeZone(world, save)), day = WEEK[i], list = !route ? [] : all.filter((x) => !x.plan.craft.freight).flatMap(({ plan, plane, flights }) => flights.filter((f) => f.from === from && f.to === to && !f.contract && weekday(f.day) === day).map((f) => ({ ...f, plan, plane }))), date = list[0]?.day ?? monday + i;
  const fares = list.map((f) => (real ? fareFor(world, save, route, from, date, f.n) : numberFare(world, save, route, from, day, f.n, start))), that = marketAt(world, save, from, to, list[0]?.leavesAt ?? start, date, !real), usual = that.fare(airportOf(world, from), start), served = new Map(list.map((f) => [f.plane, effectOn(world, save, f.plan.craft, ...id.split('-')).fare]));
  const sways = list.map((f) => swayOf(world, save, { from, to, day: date, at: f.leavesAt, craft: f.plan.craft })), rows = list.map((f, k) => cabinsOn(world, save, f.plan.craft, id, fares[k], sways[k].pay, f.n));
  const mine = list.map((f, k) => ({ times: sways[k].times, cabins: rows[k], leaves: localAt(f.leavesAt, f.zones[0]).minutes, lands: localAt(f.landsAt, f.zones[1]).minutes, fare: fares[k], pay: served.get(f.plane) + sways[k].pay, seats: f.plan.craft.seats, hours: f.hours })), beside = hiredOn(world, save, from, to, date);
  return { list, rows, mine, beside, market: that, usual, share: shareOut(world, that, usual, day, [...mine, ...beside]) };
}
// Who changes planes in the week in all: { trips, on, hired }, with on by flight number and weekday, and hired the flights others make for this airline, which people change to and from as well. Weeks repeat, so Sunday's flights meet Monday's. fares are for routes that are only planned.
export function weekJoins(world, save, all, fares, now, real = false) {
  const monday = refMonday(now), away = new Set(hiredWays(world, save, monday, monday + WEEK.length)), pairs = [...new Set([...all.filter((x) => !x.plan.craft.freight).flatMap(({ flights }) => flights.map((f) => `${f.from}-${f.to}`)), ...away])].map((x) => x.split('-')), none = { trips: [], on: new Map(), hired: [], shared: [] }, sharing = partnersAt(world, save, now), shared = WEEK.flatMap((_, i) => sharedOn(world, save, sharing, monday + i, !real)); if (!canChange([...pairs, ...shared.map((f) => [f.from, f.to])])) return none;
  const days = new Map(), of = (from, to, i) => { const key = `${from}-${to}-${i}`; if (!days.has(key)) { const id = routeId(from, to), route = fares[id] ?? save.routes.find((r) => r.id === id); days.set(key, route || away.has(`${from}-${to}`) ? oneDay(world, save, all, route, [from, to], i, now, real) : null); } return days.get(key); };
  const base = [], left = new Map(); for (const [a, b] of pairs) for (const i of WEEK.keys()) { const d = of(a, b, i); d?.list.forEach((f, k) => { const key = `${f.n}-${weekday(f.day)}`; left.set(key, Object.fromEntries(d.rows[k].map((c) => [c.id, c.seats - likelySold(world, c.seats, d.share.by[k][c.id])]))); base.push({ ...d.mine[k], id: key, from: f.from, to: f.to, km: f.km, abroad: f.abroad, day: f.day, leavesAt: f.leavesAt, landsAt: f.landsAt }); }); d?.beside.forEach((f, k) => { const id = `${f.n}-${weekday(f.day)}`; left.set(id, Object.fromEntries(f.cabins.map((c) => [c.id, c.seats - Math.min(c.seats, d.share.by[d.mine.length + k][c.id])]))); base.push({ ...f, id }); }); }
  const later = (list) => list.map((f) => ({ ...f, day: f.day + WEEK.length, leavesAt: f.leavesAt + WEEK.length * DAY, landsAt: f.landsAt + WEEK.length * DAY })), next = later(base), partners = sharing.map((p) => { const firsts = shared.filter((f) => f.shared === p.id); return { ...p, flights: [...firsts, ...later(firsts)], firsts, deal: dealBy(() => p.shares) }; }).filter((p) => p.firsts.length);
  return { hired: base.filter((f) => f.hired), shared, ...joinUp(world, airportOf(world, save.airline.home).country, { hold: holdMargin(world, save), flights: [...base, ...next], firsts: base, partners, room: (f) => left.get(f.id), straight: (a, b, first) => { const i = weekday(first.day), d = of(a, b, WEEK.indexOf(i)); if (d) return { ...d, mine: [...d.mine, ...d.beside] }; const market = marketAt(world, save, a, b, first.leavesAt, first.day, !real); return { mine: [], market, usual: market.fare(airportOf(world, a), first.leavesAt) }; } }) };
}
const joined = new WeakMap(), joinsIn = (world, save, all, fares, now, real) => { if (!joined.has(all)) joined.set(all, weekJoins(world, save, all, fares, now, real)); return joined.get(all); };
// The airline's flights that one flight number meets in a normal week: { before, after }, for those people come from and those they go on to, busiest first.
// Each is { n, ref, from, to, days, people, wait, short }, with ref for a flight made under a contract: the weekdays our flight meets it, people a week who change, the shortest wait in minutes, and how many minutes too short it is when nobody can change. planned is a week that hasn't started yet, and day asks for one weekday only.
export function meetings(world, save, n, now, { planned = null, day = null } = {}) {
  const weeks = planned ? weeksWith(save, planned.aircraft, planned.legs) : save.timetables.map((t) => ({ plane: placed(save, t.aircraft), legs: t.legs })), all = layOut(world, save, weeks, now), { trips, hired, shared } = weekJoins(world, save, all, planned?.fares ?? {}, now), { nearMissMinutes, longestHours } = world.connections, week = WEEK.length * DAY;
  const own = all.filter((x) => !x.plan.craft.freight).flatMap((x) => x.flights).filter((f) => !f.contract), flights = [...own, ...hired.map((f) => ({ ...f, n: save.agreements.numbers?.[f.hired]?.[f.number] ?? f.number })), ...shared.map((f) => ({ ...f, n: f.number }))], mine = own.filter((f) => f.n === n && (day === null || weekday(f.day) === day)), id = (f) => (f.hired || f.shared ? f.id : `${f.n}-${weekday(f.day)}`), people = new Map(), out = { before: new Map(), after: new Map() };
  for (const t of trips) t.way.slice(1).forEach((f, i) => { const key = `${t.way[i].id} ${f.id}`; people.set(key, (people.get(key) ?? 0) + t.people); });
  for (const f of mine) for (const x of flights) for (const [side, one, two] of [['before', x, f], ['after', f, x]]) {
    if (one.to !== two.from || one.from === two.to) continue;
    // The one that leaves next after ours lands, or lands last before ours leaves, whichever week it is in.
    const gap = two.leavesAt - one.landsAt, need = changeMs(world, one, two), wait = gap - Math.floor((gap - need + nearMissMinutes * MINUTE) / week) * week, short = wait < need ? Math.ceil((need - wait) / MINUTE) : 0; if (wait > longestHours * HOUR) continue;
    const some = short ? 0 : people.get(`${id(one)} ${id(two)}`) ?? 0; if (!short && !some) continue;
    const key = `${x.n}${short ? ' short' : ''}`, row = out[side].get(key) ?? { n: x.n, ...(x.hired && { ref: x.hired }), ...(x.shared && { shared: x.shared }), from: x.from, to: x.to, days: [], people: 0, wait: Infinity, short: 0 }; row.days.push(weekday(f.day)); row.people += some; row.wait = Math.min(row.wait, wait / MINUTE); row.short = Math.max(row.short, short); out[side].set(key, row);
  }
  // A flight that is too close on some days and fine on others is only listed once, for the days that work.
  const list = (rows) => [...rows.values()].filter((r) => !r.short || !rows.has(String(r.n))).sort((a, b) => b.people - a.people || a.short - b.short || a.n - b.n || 0); return { before: list(out.before), after: list(out.after) };
}
// What each codeshare does in a normal week, by its ref: { trips, people, wanted, full, ours, earned, paid }, with trips by the two ends, busiest first. wanted is how many would go if there were seats for all of them, and full says whose flights turn most of the others away, ours or theirs, when that is more than codeshares.json fewSeats percent of them. ours is this airline's part of the fares, earned the commission it keeps on the partner's part and paid what the partner keeps on ours.
const usualWeek = (world, save, now) => layOut(world, save, save.timetables.map((t) => ({ plane: placed(save, t.aircraft), legs: t.legs })), now), togetherIn = (world, save, now) => weekJoins(world, save, usualWeek(world, save, now), {}, now).trips.filter((t) => t.partner);
export function shareWeeks(world, save, now) {
  const out = new Map(); for (const t of togetherIn(world, save, now)) {
    const x = out.get(t.ref) ?? out.set(t.ref, { by: new Map(), people: 0, wanted: 0, ours: 0, earned: 0, paid: 0, lost: { ours: 0, theirs: 0 } }).get(t.ref); for (const key of ['people', 'ours', 'earned', 'paid']) x[key] += t[key]; x.wanted += t.want; if (t.tight) x.lost[t.tight.shared ? 'theirs' : 'ours'] += t.want - t.people;
    const from = t.way[0].from, to = t.way.at(-1).to, key = `${from} ${to}`, y = x.by.get(key) ?? x.by.set(key, { from, to, via: [...new Set(t.way.slice(1).map((f) => f.from))], sold: !t.way[0].shared, people: 0, wanted: 0 }).get(key); y.people += t.people; y.wanted += t.want;
  }
  return new Map([...out].map(([ref, { by, lost, ...x }]) => [ref, { ...x, full: 100 * (lost.ours + lost.theirs) > world.codeshares.fewSeats * x.wanted ? (lost.ours >= lost.theirs ? 'ours' : 'theirs') : null, trips: [...by.values()].sort((a, b) => b.people - a.people || b.wanted - a.wanted) }]));
}
export const shareWeek = (world, save, ref, now) => shareWeeks(world, save, now).get(ref) ?? NONE;
export const NONE = { trips: [], people: 0, wanted: 0, full: null, ours: 0, earned: 0, paid: 0 };
// The routes a codeshare with one airline could be for, best first: [{ route, theirs }]. They are the ones on trips the two could sell together if they shared everything, by what those bring this airline.
export function routesToShare(world, save, to, now) {
  const { me } = save.living, worth = new Map(), credit = (theirs, routes, money, wanted) => { if (routes.size === 1) { const [route] = routes, key = `${route} ${theirs}`, x = worth.get(key) ?? { route, theirs, money: 0, wanted: 0 }; x.money += money; x.wanted += wanted; worth.set(key, x); } };
  for (const t of togetherIn(world, asIfShared(save, me, to, wholeTerms(world.partnerships.commission.standard)), now)) if (t.ref === AS_IF) for (const theirs of [true, false]) credit(theirs, new Set(t.way.filter((f) => Boolean(f.shared) === theirs).map((f) => routeId(f.from, f.to))), t.ours + t.earned - t.paid, t.want);
  return [...worth.values()].sort((a, b) => b.money - a.money || b.wanted - a.wanted || (a.route < b.route ? -1 : 1)).map(({ route, theirs }) => ({ route, theirs }));
}
// The partner's own flights in one running codeshare, in a normal week: [{ n, from, to, days, leaves, lands, meets }]. meets is whether anybody could change between it and a flight of ours.
export function sharedFlights(world, save, c, now) {
  const me = save.living.me, id = partnerIn(c, me), p = partnersAt(world, save, now).find((x) => x.id === id), share = p?.shares.find((x) => x.ref === c.ref); if (!share || (share.route !== null && !theyFly(c, me))) return [];
  const monday = refMonday(now), week = WEEK.length * DAY, own = usualWeek(world, save, now).filter((x) => !x.plan.craft.freight).flatMap((x) => x.flights).filter((f) => !f.contract), rows = new Map(), fits = (one, two) => { if (one.to !== two.from || one.from === two.to) return false; const need = changeMs(world, one, two), gap = two.leavesAt - one.landsAt; return gap - Math.floor((gap - need) / week) * week <= world.connections.longestHours * HOUR; };
  for (const f of WEEK.flatMap((_, i) => sharedOn(world, save, [p], monday + i, true))) if (f.flier === id && shareFor(p.shares, true, routeId(f.from, f.to)) === share) { const x = rows.get(f.flown) ?? rows.set(f.flown, { n: f.flown, from: f.from, to: f.to, days: [], leaves: f.leaves, lands: f.lands, meets: false }).get(f.flown); x.days.push(weekday(f.day)); x.meets ||= own.some((o) => fits(o, f) || fits(f, o)); }
  return [...rows.values()].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.leaves - b.leaves));
}
// real is for the dates themselves, with their holidays, their time of year and any special fares, instead of a normal week.
function forecastOn(world, save, all, route, id, now, real = false, planned = {}) {
  const [a, b] = id.split('-'), monday = refMonday(now), start = momentOf(monday, 0, homeZone(world, save)), market = marketAt(world, save, a, b, start, monday, !real);
  const mine = all.flatMap(({ plan, plane, flights }) => flights.filter((f) => routeId(f.from, f.to) === id).map((f) => ({ ...f, plan, plane })));
  const flightsBy = {}, sums = { leases: 0 }, made = {}, into = (all, more) => { for (const [kind, x] of Object.entries(more)) all[kind] = (all[kind] ?? 0) + x; }, days = Object.fromEntries(WEEK.map((d) => [d, { flights: 0, seats: 0, sold: 0, asked: 0 }])), served = new Map(mine.map((f) => [f.plane, effectOn(world, save, f.plan.craft, a, b)])); const joins = joinsIn(world, save, all, planned, now, real); let sold = 0, us = 0, them = 0, fixed = 0, changing = 0; const cabins = {};
  for (const from of [a, b]) for (const [i, day] of WEEK.entries()) {
    const to = from === a ? b : a, { list, rows, share } = oneDay(world, save, all, route, [from, to], i, now, real);
    us += share.us; them += share.them;
    list.forEach((f, i) => {
      const { craft } = f.plan, by = Object.fromEntries(rows[i].map((c) => [c.id, likelySold(world, c.seats, share.by[i][c.id])])), last = rows[i].at(-1), all_ = joins.on.get(`${f.n}-${day}`), kept = Object.entries(all_?.out ?? {}).map(([id, n]) => { by[id] = Math.max(0, by[id] - n); }), more = new Map(rows[i].map((c) => { const join = all_?.by ? all_.by[c.id] : c === last ? all_ : undefined, n = join ? Math.min(join.want, c.seats - by[c.id]) : 0; return [c.id, { n, sales: n ? n * join.each : 0 }]; })), tickets = (c) => (by[c.id] - more.get(c.id).n) * c.fare + more.get(c.id).sales;
      for (const [id, x] of more) { by[id] += x.n; changing += x.n; } const people = add(Object.values(by), (x) => x), one = { plane: f.plane, craft, number: f.n, from, to, km: f.km, abroad: f.abroad, hours: f.hours, leavesAt: f.leavesAt, day: f.day, by };
      for (const c of rows[i]) { const all = (cabins[c.id] ??= { seats: 0, sold: 0, asked: 0, tickets: 0 }); all.seats += c.seats; all.asked += share.asked[i] * c.share; all.sold += by[c.id]; all.tickets += tickets(c); }
      const full = flightMoney(world, save, one, people, add(rows[i], tickets)), empty = flightMoney(world, save, one, 0, 0), d = days[day];
      into(made, full.made); into(sums, full.spent); const by_ = (flightsBy[f.n] ??= { flights: 0, sold: 0, seats: 0, profit: 0 }); by_.flights += 1; by_.sold += people; by_.seats += craft.seats; by_.profit += total(full.made) - total(full.spent); sold += people; fixed += total(empty.spent) - total(empty.made); d.flights += 1; d.seats += craft.seats; d.sold += people; d.asked += share.asked[i];
    });
  }
  // Flights with freight only, or for another player's airline: no passengers of its own, but everything else a flight makes and costs.
  let freightWorth = 0; for (const f of mine) if (f.plan.craft.freight || f.contract) {
    const { made: brings, spent } = flightMoney(world, save, { plane: f.plane, craft: f.plan.craft, number: f.n, from: f.from, to: f.to, km: f.km, abroad: f.abroad, hours: f.hours, leavesAt: f.leavesAt, day: f.day, by: {}, ...(f.contract && { contract: f.contract }) }, 0, 0); into(made, brings); into(sums, spent); fixed += total(spent) - total(brings); if (!f.contract) freightWorth += total(brings) - (spent.ground ?? 0); else { const by_ = (flightsBy[f.n] ??= { flights: 0, sold: 0, seats: 0, profit: 0 }); by_.flights += 1; by_.profit += total(brings) - total(spent); } days[weekday(f.day)].flights += 1;
  }
  // An aircraft's rent is shared by its flying hours, and an airport's bill by the routes that use it.
  const hours = (list) => add(list, (f) => f.hours);
  for (const { plane, flights } of all) if (flights.length) sums.leases += (plane.weekly * hours(flights.filter((f) => routeId(f.from, f.to) === id))) / hours(flights);
  const routesAt = (iata) => new Set(all.flatMap(({ flights }) => flights).filter((f) => f.from === iata || f.to === iata).map((f) => routeId(f.from, f.to))).size, bills = mine.length ? add([a, b], (c) => airportWeekly(world, airportOf(world, c)) / Math.max(1, routesAt(c))) : 0;
  into(sums, { airports: bills }); fixed += bills + sums.leases;
  const seats = add(mine, (f) => (f.contract ? 0 : f.plan.craft.seats)), earned = total(made), perHead = sold ? (earned - (total(sums) - fixed)) / sold : 0, profit = earned - total(sums), swing = seats * world.demand.forecastSwing * perHead, loads = freightWorth * world.demand.forecastSwing;
  const seated = mine.filter((f) => !f.plan.craft.freight && !f.contract), good = seated.length ? add(seated, (f) => leavingAppeal(world, localAt(f.leavesAt, f.zones[0]).minutes)) / seated.length / world.demand.rivals.usualTimes : 1, usualBoth = add([a, b], (c) => market.fare(airportOf(world, c), start)) / 2, askBoth = add(route.fares, (v) => v) / 2, pay = seated.length ? add(seated, (f) => served.get(f.plane).fare) / seated.length : 0;
  return { flightsBy, flights: mine.length, sold, changing, seats, load: seats ? sold / seats : 0, days, cabins, market, made, sums, profit, low: profit - swing - loads, high: profit + Math.min(swing, (seats - sold) * perHead) + loads, even: perHead > 0 && seats ? fixed / perHead / seats : null,
    share: us + them ? us / (us + them) : 0, timeEffect: good, fareEffect: (usualBoth / askBoth) ** world.appeal.farePower, serviceEffect: (askBoth / Math.max(askBoth - pay, askBoth * world.demand.leastFeltShare)) ** world.appeal.farePower };
}

// The routes the airline flies, each with its flights a week and the aircraft on it.
export const flownRoutes = (save) => save.routes.flatMap((route) => {
  const on = save.timetables.map((t) => ({ aircraft: t.aircraft, flights: add(t.legs.filter((x) => routeId(x.from, x.to) === route.id), (x) => x.days.length) })).filter((x) => x.flights);
  return on.length ? [{ route, flights: add(on, (x) => x.flights), planes: on.sort((x, y) => y.flights - x.flights).map((x) => placed(save, x.aircraft)) }] : [];
});
// What the running weeks make on each route in a normal week, or in the whole week after now if it is a real one.
export function weekByRoute(world, save, now, real) { const all = layOut(world, save, save.timetables.map((t) => ({ plane: placed(save, t.aircraft), legs: t.legs })), now); return flownRoutes(save).map((x) => ({ ...x, week: forecastOn(world, save, all, x.route, x.route.id, now, real) })); }
export const weekProfit = (world, save, now, real) => add(weekByRoute(world, save, now, real), (x) => x.week.profit);
// Fares moved by as much as people will now pay more or less, for routes whose service changes. Never outside what a fare may be.
export function matchedFares(world, save, service, now) {
  const next = { ...save, service }, moved = {}, { lowestPercent, highestPercent } = world.fares;
  for (const { route, planes } of flownRoutes(save)) {
    const crafts = planes.map((plane) => planFor(world, plane, save).craft), by = add(crafts, (c) => effectOn(world, next, c, ...route.ends).fare - effectOn(world, save, c, ...route.ends).fare) / crafts.length;
    const market = marketOf(world, ...route.ends), fares = route.fares.map((v, i) => { const usual = market.fare(airportOf(world, route.ends[i]), now); return Math.min(Math.max(v, Math.round((usual * highestPercent) / 100)), Math.max(Math.min(v, Math.round((usual * lowestPercent) / 100)), Math.round(v + by))); });
    if (fares.some((v, i) => v !== route.fares[i])) moved[route.id] = { ends: route.ends, fares };
  }
  return moved;
}
// What a normal week would be like with another service, before it is saved. by is how much more or less the airline makes.
export function tryService(world, save, service, now, match) {
  const weeks = servedWeeks(world, save, { ...save, service }, now), fares = match ? matchedFares(world, save, service, now) : {}; if (weeks.problem) return { ...weeks, fares, by: null };
  return { fares, by: weekProfit(world, settledWith(world, save, { ...save, service, timetables: weeks.timetables, routes: save.routes.map((r) => ({ ...r, ...fares[r.id] })) }), now) - weekProfit(world, save, now) };
}

// How a route really did over the last few days, from flights that have landed: the same whole days the dashboard shows. Without an id it is the flights that carried nobody.
export function routeResults(save, id, now, days, zone) {
  const shown = new Set(daysBefore(now, zone, days)), list = save.flights.filter((f) => f.route === id && f.landed && shown.has(dayOf(f.landsAt, zone))), seats = add(list, (f) => f.seats);
  return { flights: list.length, profit: add(list, (f) => f.profit), sold: add(list, (f) => f.sold), load: seats ? add(list, (f) => f.sold) / seats : null };
}

// What one route did in each of the last weeks, oldest first. A week is seven whole days, and the last one ends today. Older flights are kept as one line a day, so this reaches back as far as the airline does. spent is null where an older save didn't keep what a day cost, and joined is how many of those sold were only changing planes.
export function routeWeeks(save, id, now, weeks) {
  const today = Math.floor(now / DAY), list = Array.from({ length: weeks }, (_, i) => ({ from: today + 1 - (weeks - i) * WEEK.length, flights: 0, seats: 0, sold: 0, joined: 0, late: 0, sales: 0, profit: 0, spent: 0 }));
  const put = (day, x) => { const w = list[weeks - 1 - Math.floor((today - day) / WEEK.length)]; if (w && day <= today) for (const key of ['flights', 'seats', 'sold', 'joined', 'late', 'sales', 'profit']) w[key] += x[key] ?? 0; if (w && day <= today) w.spent = w.spent === null || x.spent === undefined ? null : w.spent + x.spent; };
  for (const d of save.days) if (d.route === id) put(Math.floor(d.at / DAY), d); for (const f of save.flights) if (f.landed && f.route === id) put(Math.floor(f.landsAt / DAY), { ...f, flights: 1, late: 0, spent: spentOn(f) });
  return list;
}
// Those weeks as one, with what each passenger and each seat brought in for every kilometre, so short and long routes can be compared.
export function routeTotals(weeks, km) {
  const sum = (key) => add(weeks, (w) => w[key]), [flights, seats, sold, sales, profit] = ['flights', 'seats', 'sold', 'sales', 'profit'].map(sum); return { flights, seats, sold, sales, profit, load: seats ? sold / seats : null, perPassengerKm: sold ? sales / (sold * km) : null, perSeatKm: seats ? sales / (seats * km) : null };
}

// How many people fly between two airports in the week from a day, with its holidays and its time of year.
export const peopleIn = (world, save, id, from) => add(WEEK.map((_, i) => from + i), (day) => marketAt(world, save, ...id.split('-'), day * DAY, day).peopleAWeek) / WEEK.length;
// Everyone who flies a route, this airline first: flights a week, the share of the seats beside the share of the passengers, and what each cabin costs. week is this airline's own forecast, or null if it has none.
export function whoCarries(world, save, id, week, fares, now) {
  const ends = id.split('-'), [a] = ends, usual = marketOf(world, ...ends).fare(airportOf(world, a), now), last = world.cabin.classes.at(-1).id, share = week?.share ?? 0;
  const mine = week?.flights ? [{ airline: save.airline, own: true, flights: week.flights, seats: week.seats, passengers: share, cabins: Object.fromEntries(world.cabin.classes.filter((c) => week.cabins[c.id]?.seats).map((c) => [c.id, cabinFare(world, save, id, c.id, fares[0])])) }] : [];
  const others = airlinesOn(world, save, id, localAt(now, homeZone(world, save)).day).map((r) => {
    const airline = airlineOf(world, r.airline), kinds = cabinOf(world, airline, r.type)?.design.cabins.map((c) => c.class) ?? [last];
    return { airline, own: false, flights: 2 * r.flights, seats: 2 * r.flights * r.seats, passengers: (1 - share) * r.share, cabins: Object.fromEntries([...new Set(kinds)].map((kind) => [kind, Math.round(usual * r.fareTimes * usualTimes(world, kind, ...ends))])) };
  });
  // The player's other airlines, and what is left for the computer airlines, by how strongly each pulls people.
  const there = save.sisters?.others.filter((s) => s.routes[id]) ?? [], pulls = there.map((s) => pullOf(world, s.routes[id], a, usual)), alone = marketToday(world, save, ...ends).rivalFlightsAWeek, every = alone + add(pulls, (v) => v);
  const yours = there.map(({ routes: { [id]: x }, ...airline }, i) => ({ airline, own: false, yours: true, flights: x.flights, seats: x.seats, passengers: ((1 - share) * pulls[i]) / every, cabins: x.cabins ?? { [last]: x.fares[a] } }));
  for (const x of there.length ? others : []) x.passengers *= alone / every; const all = [...mine, ...[...yours, ...others].sort((x, y) => y.passengers - x.passengers)], seats = add(all, (x) => x.seats);
  return all.map((x) => ({ ...x, room: seats ? x.seats / seats : 0 }));
}

// The minutes between a landing and the aircraft's next flight, and what they are used for.
export const groundAfter = (plan, f, next) => { const work = plan.ground(f, next), gap = (next.leavesAt - f.landsAt) / MINUTE; return { ...work, gap, short: gap < work.minutes, spare: gap - work.minutes - f.leg.extra }; };

// The seats an aircraft sells in a week with one trip there and back every day.
export const dailySeats = (craft) => 2 * craft.seats * WEEK.length;
// Places an aircraft could fly to from here, with the most passengers first. quiet means too few people for it to fill up.
// find is which figures to go by: today's unless said otherwise.
export function placesFrom(world, save, craft, from, most, find = marketToday) {
  const here = airportOf(world, from), home = airportOf(world, save.airline.home).country, hasRoom = (limit) => limit.allowed && (limit.unlimited || limit.left + limit.over >= usedBy(limit, craft, 1));
  return world.airports.filter((a) => a !== here && longEnough(a, craft) && hasRoom(limitNow(world, save, limitFor(world, home, here, a)))).map((a) => ({ a, market: find(world, save, from, a.iata) })).filter((x) => x.market.km <= craft.rangeKm).sort((x, y) => y.market.peopleAWeek - x.market.peopleAWeek).slice(0, most).map((x) => ({ ...x, quiet: x.market.peopleAWeek < dailySeats(craft) * world.flying.quiet.seatsTimes }));
}
// Where a new route could go from an airport, with no aircraft chosen: every place at least one of them could fly to, with the most passengers first.
// can is which of the aircraft could: runways long enough at both ends, close enough, and room left under the flying rights.
export function destinationsFrom(world, save, crafts, from) {
  const here = airportOf(world, from), home = airportOf(world, save.airline.home).country, list = [];
  for (const a of world.airports) {
    if (a === here) continue;
    const limit = limitNow(world, save, limitFor(world, home, here, a)); if (!limit.allowed) continue;
    const { km } = marketOf(world, from, a.iata), can = crafts.filter((craft) => km <= craft.rangeKm && longEnough(here, craft) && longEnough(a, craft) && (limit.unlimited || limit.left + limit.over >= usedBy(limit, craft, 1)));
    if (can.length) list.push({ a, can, able: can.length, market: marketToday(world, save, from, a.iata) });
  }
  return list.sort((x, y) => y.market.peopleAWeek - x.market.peopleAWeek);
}
// Which of those places to show. suits is 'all' for places every aircraft could fly to, or the name of one kind; the rest are a country, the most km, and yes or no for rivals, a night ban and slots.
export function choosePlaces(world, list, crafts, { suits, country, upTo, rivals, ban, slots }) {
  const is = (want, has) => !want || has === (want === 'yes'), bans = new Set(world.curfews.curfews.map((c) => c.iata)), full = new Set(world.slots.airports.map((x) => x.iata));
  return list.filter(({ a, can, market }) => (!suits || (suits === 'all' ? can.length === crafts.length : can.some((c) => c.name === suits))) && (!country || a.country === country) && (!upTo || market.km <= Number(upTo)) && is(rivals, rivalFlights(market) > 0) && is(ban, bans.has(a.iata)) && is(slots, full.has(a.iata)));
}
// The aircraft a player can try a route with: their own, or a few they could start with while they have none. plan is how each one flies.
export function aircraftToTry(world, save) {
  const held = (save.market?.list ?? []).filter((x) => x.held?.airline === YOU), planes = save.fleet.length ? save.fleet.map((a) => [String(a.id), a, a.registration]) : held.length ? held.map((x) => [x.type, x]) : firstPlanes(world).map((p) => [p.type, p]);
  return planes.map(([id, plane, letters]) => { const plan = planFor(world, plane, save); return { id, name: letters ? `${letters}, ${plan.craft.name}` : plan.craft.name, craft: plan.craft, plan }; });
}
