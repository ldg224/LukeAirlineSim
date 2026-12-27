// When a used aircraft could first fly for the airline from home, and which ones make a good first aircraft. The rules are "first" in data/orders.json.
import { HOUR, MINUTE } from './clock.js';
import { usedOn, usedTerms, yearMs } from './aircraft-market.js';
import { airportOf, routeId } from './demand.js';
import { distanceKm, flightHours } from './geo.js';
import { airlineFares, emptyWay, longEnough, marketOf, planFor } from './live.js';
import { forecast, placesFrom } from './routes.js';
import { planeFrom } from './systems/orders.js';
import { fillWeek, openFrom } from './timetable.js';

// The soonest a used aircraft could leave home with passengers, if it were taken now: { at, way }, or null when it can't get there or its runway is too short.
// way is how it gets there with nobody on board, and is null when it is there already. A week that starts from home begins by the same rules (startOf in sim/live.js).
export function readyFrom(world, save, x, home, now, refit = null) {
  const plane = { ...planeFrom(x), at: x.at, ...(refit && { cabin: refit.design }) }, plan = planFor(world, plane, save), spot = airportOf(world, home), clock = Math.max(now, save.advancedTo), leaves = Math.max(clock, refit?.readyAt ?? 0), earliest = Math.max(clock + world.flying.noticeMinutes * MINUTE, leaves); if (!longEnough(spot, plan.craft)) return null;
  const way = x.at === home ? null : emptyWay(world, save, plane, home, { earliest: leaves, fuelAt: clock }), last = way?.legs.at(-1); if (!way && x.at !== home) return null;
  // Departures are on the planner's steps, so the time given is the first step it could take.
  const step = world.flying.stepMinutes * MINUTE, soonest = way ? Math.max(earliest, way.landsAt + plan.ground(last, { from: home, to: last.from }).minutes * MINUTE) : earliest;
  return { way, at: openFrom(world, { from: spot, to: spot, abroad: false, ms: 0 }, Math.ceil(soonest / step) * step) };
}

// Which places to try goes by how busy a route usually is, not by how few have come back since the reset: the forecast then says what each would really make.
const usual = (world, save, from, to) => marketOf(world, from, to);

// The most a used aircraft could make in a full week on one of the busiest routes from home, before its rent: { to, profit }, or null when it can fill none.
export function bestWeek(world, save, x, now) {
  const { first: { triedPlaces, busyPlaces } } = world.orders, home = save.airline.home, plane = { ...planeFrom(x), id: save.nextAircraftId, at: home, weekly: 0, deposit: 0 }, mine = { ...save, fleet: [...save.fleet, plane] }, plan = planFor(world, plane, mine); if (!longEnough(airportOf(world, home), plan.craft)) return null;
  const list = placesFrom(world, save, plan.craft, home, triedPlaces, usual).filter((p) => !p.quiet).slice(0, busyPlaces).map(({ a }) => { const ends = [home, a.iata], id = routeId(...ends); return { to: a.iata, profit: forecast(world, mine, { aircraft: plane.id, legs: fillWeek(plan, ...ends, [], now), fares: { [id]: { ends, fares: airlineFares(world, mine, ends, now) } } }, id, now).profit }; });
  return list.sort((a, b) => b.profit - a.profit)[0] ?? null;
}

// An airline that has never had an aircraft.
export const neverFlown = (save) => !save.fleet.length && !save.orders.taken.length && !save.milestones.route;

const best = { soonest: (a, b) => a.ready.at - b.ready.at || a.term.weekly - b.term.weekly, rent: (a, b) => a.term.weekly - b.term.weekly, condition: (a, b) => b.x.condition - a.x.condition, newest: (a, b) => a.x.years - b.x.years };
// A few good first aircraft from the ones listed now, or from a list of them, each of another type and each the best of those that suit in one way: [{ x, ready, term, why }].
export function goodFirst(world, save, now, list = usedOn(world, save, now), most = world.orders.first.show) {
  const { first: rules, used, leaseUsed } = world.orders, home = save.airline.home, spot = airportOf(world, home), places = new Map();
  const fills = (x) => { if (!places.has(x.type)) places.set(x.type, placesFrom(world, save, planFor(world, planeFrom(x), save).craft, home, rules.triedPlaces, usual).filter((p) => !p.quiet)); return places.get(x.type).length >= rules.busyPlaces; };
  // Would a full week to the busiest place make money, with this one in the fleet?
  const earns = ({ x, term }) => { const [{ a }] = places.get(x.type), ends = [home, a.iata], id = routeId(...ends), plane = { ...planeFrom(x), id: save.nextAircraftId, at: home, weekly: term.weekly, deposit: term.deposit }, mine = { ...save, fleet: [plane] }; return forecast(world, mine, { aircraft: plane.id, legs: fillWeek(planFor(world, plane, mine), ...ends, [], now), fares: { [id]: { ends, fares: airlineFares(world, mine, ends, now) } } }, id, now).profit > 0; };
  const seats = (x) => planFor(world, planeFrom(x), save).craft.seats, suits = list.map((x) => { const terms = usedTerms(world, x); return { x, term: terms.find((t) => t.years === leaseUsed.usual) ?? terms.at(-1) }; }).filter(({ x, term }) => rules.bodies.includes(x.facts.body) && x.condition >= rules.condition && term.deposit <= save.cash * rules.cashShare && x.checkDue - now >= used.checkSoonYears * yearMs(world) && longEnough(spot, x.facts) && seats(x) >= rules.seats);
  // Finding the way home takes longer than the rest, so an aircraft too far away to be here in time is left out first.
  const once = (work) => { const known = new Map(); return (y, key = y) => { if (!known.has(key)) known.set(key, work(y)); return known.get(key); }; }, readyOf = once((x) => readyFrom(world, save, x, home, now)), sums = once(earns), worth = (y) => sums(y, y.x.id), away = (x) => flightHours(distanceKm(airportOf(world, x.at), spot, world.astronomy), x.facts, world.flying);
  const pick = (hours) => { const near = suits.filter(({ x }) => (x.at === home || away(x) <= hours) && fills(x)).map((y) => ({ ...y, ready: readyOf(y.x) })).filter((y) => y.ready && y.ready.at <= now + hours * HOUR), few = []; for (const why of rules.reasons) { if (few.length >= most) break; const top = [...near].sort(best[why]).find((y) => worth(y)); if (top && !few.some((y) => y.x.type === top.x.type)) few.push({ ...top, why }); } return few; };
  let few = []; for (const hours of rules.readyHours) { few = pick(hours); if (few.length >= most) break; } return few;
}
