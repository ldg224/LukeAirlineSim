// May this aircraft fly this route, what is wrong with a planned week, and what the week is likely to earn.
import { MINUTE, DAY, WEEK, weekday, localAt, momentOf } from './clock.js';
import { airportOf, routeId, shareOut, leavingAppeal, likelySold } from './demand.js';
import { flightCosts, salesPerPassenger, airportWeekly, total } from './costs.js';
import { effectOn } from './service.js';
import { check, flightsBetween, refMonday } from './timetable.js';
import { limitFor, usedBy } from './rights.js';
import { planFor, marketOf, fareOn, startOf, longEnough, homeZone } from './live.js';

const add = (list, value) => list.reduce((sum, x) => sum + value(x), 0);
const placed = (save, id) => save.fleet.find((a) => a.id === id);

// The checks shown at the top of a route. ok is null when nobody has recorded the answer.
export function routeChecks(world, save, craft, from, to) {
  const [a, b] = [from, to].map((c) => airportOf(world, c)), { km } = marketOf(world, from, to), home = airportOf(world, save.airline.home), limit = limitFor(world, home.country, a, b);
  const strip = (x) => (x.runways.length ? longEnough(x, craft) : null), short = [a, b].find((x) => strip(x) === false), unknown = [a, b].find((x) => strip(x) === null), shut = [a, b].map((x) => world.curfews.curfews.find((c) => c.iata === x.iata)).filter(Boolean);
  return { limit, range: { ok: km <= craft.rangeKm, over: km - craft.rangeKm }, runway: { ok: short ? false : unknown ? null : true, at: short ?? unknown ?? null }, curfews: shut, rights: { ok: limit.allowed } };
}

// Can the aircraft get to this route from where it is parked, by flying there empty?
export const canReach = (world, craft, at, ends) => ends.some((x) => x === at || marketOf(world, at, x).km <= craft.rangeKm);

// Out-and-back flights a week under one limit, across every aircraft. If the two directions differ, the larger counts.
function rightsUsed(world, save, weeks) {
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
export function rightsLeft(world, save, aircraft, legs, limit) { const g = rightsUsed(world, save, weeksWith(save, aircraft, legs)).get(limit.group); return limit.left - (g?.used ?? 0); }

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
  for (const g of rightsUsed(world, save, weeksWith(save, aircraft, legs)).values()) if (g.used > g.limit.left + g.limit.over) list.push({ kind: 'limit', limit: g.limit, over: g.used - g.limit.left, routes: [...g.routes] });
  list.push(...check(plan, legs, now));
  if (!list.length && legs.some((x) => x.days.length)) { const start = startOf(world, save, plane, legs, now); if (start.problem) list.push({ kind: 'start', ...start }); }
  return list;
}

// A normal week on one route, with this plan for one aircraft beside the other aircraft's running weeks. Luck is averaged out.
export function forecast(world, save, { aircraft, legs, fares }, id, now) {
  const [a, b] = id.split('-'), market = marketOf(world, a, b), route = fares[id], zone = homeZone(world, save), monday = refMonday(now), start = momentOf(monday, 0, zone), end = momentOf(monday + WEEK.length, 0, zone);
  const all = weeksWith(save, aircraft, legs).map(({ plane, legs: own }) => ({ plane, plan: planFor(world, plane, save), flights: flightsBetween(planFor(world, plane, save), own, start, end) })), mine = all.flatMap(({ plan, plane, flights }) => flights.filter((f) => routeId(f.from, f.to) === id).map((f) => ({ ...f, plan, plane })));
  const sums = { fuel: 0, airports: 0, crew: 0, upkeep: 0, selling: 0, service: 0, rent: 0 }, days = Object.fromEntries(WEEK.map((d) => [d, { seats: 0, sold: 0, out: true }])), served = new Map(mine.map((f) => [f.plane, effectOn(world, save, f.plan.craft, a, b)])); let sold = 0, sales = 0, extras = 0, freight = 0, us = 0, them = 0, fixed = 0;
  for (const from of [a, b]) for (const day of WEEK) {
    const list = mine.filter((f) => f.from === from && weekday(f.day) === day), fare = fareOn(route, from, day), usual = market.fare(airportOf(world, from), start);
    const share = shareOut(world, market, usual, day, list.map((f) => ({ leaves: localAt(f.leavesAt, f.zones[0]).minutes, lands: localAt(f.landsAt, f.zones[1]).minutes, fare, pay: served.get(f.plane).fare, seats: f.plan.craft.seats, hours: f.hours })));
    us += share.us; them += share.them;
    list.forEach((f, i) => {
      const people = likelySold(world, f.plan.craft.seats, share.want[i]), costs = flightCosts(world, f.plan.craft, { ...f.plan.trip(f.from, f.to), leavesAt: f.leavesAt }, people), empty = flightCosts(world, f.plan.craft, { ...f.plan.trip(f.from, f.to), leavesAt: f.leavesAt }, 0);
      sold += people; sales += people * salesPerPassenger(world, f.plan.craft, fare); fixed += total(empty); for (const k of Object.keys(costs)) sums[k] += costs[k];
      const e = served.get(f.plane), d = days[day]; extras += people * (e.sold + e.fees); freight += people * world.fares.freight.perPassenger; sums.service += people * (e.food + e.other); d.seats += f.plan.craft.seats; d.sold += people; d.out = d.out && share.want[i] >= f.plan.craft.seats;
    });
  }
  // An aircraft's rent is shared by its flying hours, and an airport's bill by the routes that use it.
  const hours = (list) => add(list, (f) => f.hours);
  for (const { plane, flights } of all) if (flights.length) sums.rent += (plane.weekly * hours(flights.filter((f) => routeId(f.from, f.to) === id))) / hours(flights);
  const routesAt = (iata) => new Set(all.flatMap(({ flights }) => flights).filter((f) => f.from === iata || f.to === iata).map((f) => routeId(f.from, f.to))).size, bills = mine.length ? add([a, b], (c) => airportWeekly(world, airportOf(world, c)) / Math.max(1, routesAt(c))) : 0;
  sums.airports += bills; fixed += bills + sums.rent;
  const seats = add(mine, (f) => f.plan.craft.seats), earned = sales + extras + freight, perHead = sold ? (earned - (total(sums) - fixed)) / sold : 0, profit = earned - total(sums), swing = seats * world.demand.forecastSwing * perHead;
  const good = mine.length ? add(mine, (f) => leavingAppeal(world, localAt(f.leavesAt, f.zones[0]).minutes)) / mine.length / world.demand.rivals.usualTimes : 1, usualBoth = add([a, b], (c) => market.fare(airportOf(world, c), start)) / 2, askBoth = add(route.fares, (v) => v) / 2, pay = mine.length ? add(mine, (f) => served.get(f.plane).fare) / mine.length : 0;
  return { flights: mine.length, sold, seats, load: seats ? sold / seats : 0, days, sales, extras, freight, sums, profit, low: profit - swing, high: profit + Math.min(swing, (seats - sold) * perHead), even: perHead > 0 && seats ? fixed / perHead / seats : null,
    share: us + them ? us / (us + them) : 0, timeEffect: good, fareEffect: (usualBoth / askBoth) ** world.appeal.farePower, serviceEffect: (askBoth / Math.max(askBoth - pay, askBoth * world.demand.leastFeltShare)) ** world.appeal.farePower };
}

// The routes the airline flies, each with one of the aircraft on it.
export const flownRoutes = (save) => save.routes.flatMap((r) => { const t = save.timetables.find((x) => x.legs.some((leg) => leg.days.length && routeId(leg.from, leg.to) === r.id)); return t ? [{ route: r, timetable: t }] : []; });
// What the running weeks make altogether in a normal week. only narrows it down to some routes.
export function weekProfit(world, save, now, only = () => true) {
  const fares = Object.fromEntries(save.routes.map((r) => [r.id, r]));
  return add(flownRoutes(save).filter(({ route }) => only(route.id)), ({ route, timetable }) => forecast(world, save, { aircraft: timetable.aircraft, legs: timetable.legs, fares }, route.id, now).profit);
}
// Fares moved by as much as people will now pay more or less, for routes whose service changes. Never outside what a fare may be.
export function matchedFares(world, save, service, now) {
  const next = { ...save, service }, moved = {}, { lowestPercent, highestPercent } = world.fares;
  for (const { route } of flownRoutes(save)) {
    const crafts = save.timetables.filter((t) => t.legs.some((x) => routeId(x.from, x.to) === route.id)).map((t) => planFor(world, placed(save, t.aircraft), save).craft), by = add(crafts, (c) => effectOn(world, next, c, ...route.ends).fare - effectOn(world, save, c, ...route.ends).fare) / crafts.length;
    const market = marketOf(world, ...route.ends), fares = route.fares.map((v, i) => { const usual = market.fare(airportOf(world, route.ends[i]), now); return Math.min(Math.max(v, Math.round((usual * highestPercent) / 100)), Math.max(Math.min(v, Math.round((usual * lowestPercent) / 100)), Math.round(v + by))); });
    if (fares.some((v, i) => v !== route.fares[i])) moved[route.id] = { ends: route.ends, fares };
  }
  return moved;
}

// How a route really did over the last few days, from flights that have landed.
export function routeResults(save, id, now, days) {
  const list = save.flights.filter((f) => f.route === id && f.landed && f.landsAt > now - days * DAY), seats = add(list, (f) => f.seats);
  return { flights: list.length, profit: add(list, (f) => f.profit), sold: add(list, (f) => f.sold), load: seats ? add(list, (f) => f.sold) / seats : null };
}

// The minutes between a landing and the aircraft's next flight, and what they are used for.
export const groundAfter = (plan, f, next) => { const work = plan.ground(f, next), gap = (next.leavesAt - f.landsAt) / MINUTE; return { ...work, gap, short: gap < work.minutes, spare: gap - work.minutes - f.leg.extra }; };

// The seats an aircraft sells in a week with one trip there and back every day.
export const dailySeats = (craft) => 2 * craft.seats * WEEK.length;
// Places an aircraft could fly to from here, with the most passengers first. quiet means too few people for it to fill up.
export function placesFrom(world, save, craft, from, most) {
  const here = airportOf(world, from), home = airportOf(world, save.airline.home).country, hasRoom = (limit) => limit.allowed && (limit.unlimited || limit.left + limit.over >= usedBy(limit, craft, 1));
  return world.airports.filter((a) => a !== here && longEnough(a, craft) && hasRoom(limitFor(world, home, here, a))).map((a) => ({ a, market: marketOf(world, from, a.iata) })).filter((x) => x.market.km <= craft.rangeKm).sort((x, y) => y.market.peopleAWeek - x.market.peopleAWeek).slice(0, most).map((x) => ({ ...x, quiet: x.market.peopleAWeek < dailySeats(craft) * world.flying.quiet.seatsTimes }));
}
