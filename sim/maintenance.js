// Checks and what they cost, where they can be done, faults, hangars and engines. Every figure is in data/maintenance.json.
import { wearTimes } from './cabin-care.js';
import { chance } from './chance.js';
import { curve, find } from './cabin.js';
import { airportOf } from './demand.js';
import { craftOf, typeFacts, typeOf } from './fleet.js';
import { perKg } from './fuel.js';
import { fuelFor } from './ground.js';
import { distanceKm } from './geo.js';
import { marketOf, setWorth, stateOf, yearMs } from './aircraft-market.js';
import { airlineOf } from './airlines.js';
import { firstSet } from './engines.js';
const HOUR = 60 * 60 * 1000, DAY = 24 * HOUR;
export const KINDS = ['big', 'medium', 'small'], ENGINES = 'engines';
const between = ([from, to], share) => from + (to - from) * share, luck = (world, save, key) => chance(`${save.seed}:maintenance:${key}`, world.chance);
export const recordOf = (save, plane) => save.maintenance.planes[plane.id], ownRule = (world, save, key, plane) => (plane ? save.maintenance.families?.[familyOfType(world, typeOf(world, plane))]?.[key] : undefined);
// The rule an aircraft follows: its family's own, or else the airline's.
export const ruleOf = (world, save, key, plane = null) => find(world.maintenance[key], ownRule(world, save, key, plane) ?? save.maintenance.rules[key]);

// A medium or big check needs a hangar bay for all its days, so the player books it. It waits in stay until the day it starts, and is job from then on. Small ones go straight into job.
export const needsBay = (world, kind) => world.maintenance.stays.checks.includes(kind);
export const workOf = (r) => [r?.job, r?.stay].filter(Boolean);
export const stayOf = (world, r) => workOf(r).find((job) => needsBay(world, job.kind)) ?? null;

// Engines are inspected as part of the small check, or apart from it on an aircraft where the player asks for that. An inspection goes by the small check's rules: the same hours, places and airport rules.
export const kindsOf = (world, save, plane) => (recordOf(save, plane)?.apart ? [...KINDS, world.maintenance.engines.inspection.id] : KINDS);
export const goesLike = (world, kind) => (kind === world.maintenance.engines.inspection.id ? 'small' : kind);
export const checkNamed = (world, kind) => { const { checks, engines } = world.maintenance; return checks[kind] ?? (kind === engines.inspection.id ? engines.inspection : kind === ENGINES ? { ...engines.visit, name: engines.visit.job } : null); };
// What part of a small check's time and price is left when the inspection is done apart from it.
function partOf(world, save, plane, kind) {
  const { id, checkTakes, takes, share } = world.maintenance.engines.inspection; if (!recordOf(save, plane)?.apart) return { time: 1, price: 1 };
  return kind === id ? { time: takes, price: share } : kind === 'small' ? { time: checkTakes, price: 1 - share } : { time: 1, price: 1 };
}
export const hoursFor = (world, save, plane, kind) => world.maintenance.limits[bodyOf(world, plane)][goesLike(world, kind)].takesHours * partOf(world, save, plane, kind).time;

// A used aircraft arrives part way through the time between its checks, and a new one at the start.
export function newRecord(world, save, plane, at) {
  const { limits, startsUsed } = world.maintenance, limit = limits[bodyOf(world, plane)], fresh = plane.built !== undefined && at - plane.built < DAY;
  const last = (kind) => { const share = fresh ? 0 : startsUsed.share * luck(world, save, `${plane.id}:${kind}`), l = limit[kind]; return { at: Math.round(at - share * l.days * DAY), hours: -share * l.hours, cycles: -share * l.cycles }; };
  return { hours: 0, cycles: 0, small: last('small'), medium: last('medium'), job: null, set: firstSet(world, save, plane, stateOf(world, plane, at).built, at) };
}
export const bodyOf = (world, plane) => typeFacts(world, typeOf(world, plane)).body;
// How much of the time until each check is used: 1 is the day it must be done.
export function sharesOf(world, save, plane, at) {
  const r = recordOf(save, plane), limit = world.maintenance.limits[bodyOf(world, plane)], used = (kind) => { const l = limit[kind], x = r[kind]; return Math.max((r.hours - x.hours) / l.hours, (r.cycles - x.cycles) / l.cycles, (at - x.at) / DAY / l.days); };
  const { checkedAt, checkDue } = stateOf(world, plane, at); return { small: used('small'), medium: used('medium'), big: (at - checkedAt) / (checkDue - checkedAt), ...(r.apart ? { [world.maintenance.engines.inspection.id]: Math.max((r.hours - r.inspect.hours) / limit.small.hours, (r.cycles - r.inspect.cycles) / limit.small.cycles, (at - r.inspect.at) / DAY / limit.small.days) } : {}) };
}
// About when a check must be done, going by the hours and flights of its week. week is { hours, cycles }.
export function dueAt(world, save, plane, kind, at, week) {
  if (kind === 'big') return stateOf(world, plane, at).checkDue;
  const r = recordOf(save, plane), like = goesLike(world, kind), l = world.maintenance.limits[bodyOf(world, plane)][like], x = kind === like ? r[kind] : r.inspect, days = (left, each) => (each > 0 ? Math.max(0, left) / (each / world.leases.rentEveryDays) : Infinity);
  return at + DAY * Math.min(days(l.hours - (r.hours - x.hours), week.hours), days(l.cycles - (r.cycles - x.cycles), week.cycles), l.days - (at - x.at) / DAY);
}
// How good an aircraft is: its age and big check, less what it has lost since its other checks.
export function healthOf(world, save, plane, at) {
  const base = stateOf(world, plane, at).condition, shares = sharesOf(world, save, plane, at), { wear, limits } = world.maintenance, times = ruleOf(world, save, 'care', plane).wear * wearTimes(world, save, plane), r = recordOf(save, plane);
  // What a used aircraft had worn before it joined is in its condition already, so only the wear since counts until its first check.
  const since = (kind) => Math.max(0, shares[kind] - Math.max(0, -r[kind].hours) / limits[bodyOf(world, plane)][kind].hours);
  return Math.max(world.orders.wear.worst, base - times * (wear.small * since('small') + wear.medium * since('medium')));
}
export const faultChance = (world, health) => curve(world.maintenance.faults.chance, health);
// The fault a flight has, if it has one. The same flight always has the same one.
export function faultOn(world, save, plane, flight) {
  const { faults } = world.maintenance, key = `${flight.id}:fault${flight.instead ? ':spare' : ''}`; if (luck(world, save, key) >= faultChance(world, healthOf(world, save, plane, flight.plannedLeavesAt))) return null;
  let at = luck(world, save, `${key}:kind`); const kind = faults.kinds.find((k) => { if (at < k.share) return true; at -= k.share; return false; }) ?? faults.kinds[0]; return { minutes: Math.round(between(kind.minutes, luck(world, save, `${key}:long`))), grounds: Boolean(kind.grounds) };
}

// What an hour of flying costs in upkeep, everything counted. A freighter is the same airframe, so it goes by the seats its type usually has.
export function hourlyUpkeep(world, craft) { const { flightCosts: costs, economy } = world; return (costs.upkeepPerHour + costs.upkeepPerSeatHour * (craft.freight ? craft.typicalSeats : craft.seats)) * economy.costTimes.upkeep * (craft.engineUpkeep ?? 1); }
export function checkCost(world, save, plane, kind, at) {
  const { shares, limits, ageing } = world.maintenance, body = bodyOf(world, plane), like = goesLike(world, kind), { years } = stateOf(world, plane, at), old = Math.min(Math.max(years - ageing.from, 0), ageing.until - ageing.from);
  const hours = kind === 'big' ? world.orders.heavyCheck[body] * world.orders.used.hoursAYear[body] : limits[body][like].hours; return hourlyUpkeep(world, craftOf(world, plane)) * shares[like] * hours * partOf(world, save, plane, kind).price * (1 + ageing.eachYear * old) * ruleOf(world, save, 'care', plane).cost;
}
export const hangarOf = (world, h) => ({ ...world.maintenance.hangars[h.kind], ...h });
// How many bays of a workshop other airlines are using on a day.
export function busyBays(world, save, shop, at) {
  const { share, days, usualAircraft } = world.maintenance.busy, flying = save.living ? Math.min(1, Object.values(save.living.airlines).reduce((n, x) => n + x.planes.length, 0) / usualAircraft) : 1;
  return Math.min(shop.bays, Math.floor(shop.bays * flying * between(share, luck(world, save, `${shop.id}:${Math.floor(at / DAY / days)}`))));
}
// Workshops and the hangars other airlines rent bays in. A place is reserved the same way at both.
// Every workshop, then the other airlines' hangars, each called after its airline.
const shops = new WeakMap();
export function shopsOf(world) { const { workshops, airlineHangars } = world.maintenance; if (!shops.has(world)) shops.set(world, [...workshops, ...airlineHangars.map((x) => ({ ...x, name: `${airlineOf(world, x.airline).name} ${x.hangar}` }))]); return shops.get(world); }
// The most the player will pay for one check, or null. A family's own limit comes before the airline's.
export const EVERY = 'every';
export const limitOf = (world, save, plane, kind) => { const { limits = {} } = save.maintenance; return limits[familyOfType(world, typeOf(world, plane))]?.[kind] ?? limits[EVERY]?.[kind] ?? null; };
const placeKind = (p) => (p.own ? 'own' : p.contract ? 'held' : p.callOut ? 'callOut' : 'shop');
// Why a check isn't booked by itself at a place: the airport's rule or the spending limit. null is fine. The player can still book it by hand.
export function barredBy(world, save, plane, kind, from, place) {
  const own = save.maintenance.airports?.[from] ?? {}, { airportChecks, airportWho } = world.maintenance, like = goesLike(world, kind), limit = limitOf(world, save, plane, kind);
  if (own.checks && !find(airportChecks, own.checks).checks.includes(like)) return 'airport'; if (own.who && !find(airportWho, own.who).places.includes(placeKind(place))) return 'airport'; return limit !== null && place.cost > limit ? 'limit' : null;
}
const contractAt = (save, shop) => save.maintenance.contracts.find((c) => c.shop === shop.id);
export const jobsAt = (save, place, from, until) => Object.values(save.maintenance.planes).flatMap(workOf).filter((job) => job.place === place && job.startsAt < until && job.until > from);
// The most of the player's aircraft that are at a place at the same moment, between two times. That can only go up when one arrives.
export function mostAt(save, place, from, until) { const jobs = jobsAt(save, place, from, until); return Math.max(0, ...[from, ...jobs.map((job) => job.startsAt).filter((x) => x > from)].map((x) => jobs.filter((job) => job.startsAt <= x && job.until > x).length)); }

// Every place that can do a check for an aircraft standing at one airport: the cost with the trip there and back, and how long it is away.
export function placesFor(world, save, plane, kind, from, at) {
  const rules = world.maintenance, craft = craftOf(world, plane), body = bodyOf(world, plane), here = airportOf(world, from), base = checkCost(world, save, plane, kind, at), takes = hoursFor(world, save, plane, kind) * HOUR, like = goesLike(world, kind);
  const away = (iata) => { const km = distanceKm(here, airportOf(world, iata), world.astronomy); return { km, cost: km ? 2 * fuelFor(world, craft, km) * perKg(world, at) * world.economy.costTimes.fuel * rules.ferry.costTimes : 0, ms: km ? 2 * (km / craft.cruiseKmh + Math.ceil(km / craft.rangeKm) * rules.ferry.extraHours) * HOUR : 0 }; };
  const make = (id, name, iata, price, times, more) => { const trip = away(iata), ms = Math.round(takes * times + trip.ms); return { id, name, iata, km: trip.km, cost: Math.round(base * price + trip.cost), trip: Math.round(trip.cost), ms, free: true, ...more(ms) }; }, reach = (x) => x.km <= Math.min(rules.ferry.farthestKm, needsBay(world, kind) ? Infinity : craft.rangeKm);
  const own = save.maintenance.hangars.map((h) => hangarOf(world, h)).filter((h) => h.readyAt <= at && h.checks.includes(like) && h.body === body).map((h) => make(`hangar-${h.id}`, h.name, h.iata, rules.hangars.price, 1, (ms) => ({ own: true, free: mostAt(save, `hangar-${h.id}`, at, at + ms) < h.bays })));
  const shops = shopsOf(world).filter((w) => w.bodies.includes(body) && (like === 'small' || w.heavy) && (!w.airline || contractAt(save, w))).map((w) => { const c = contractAt(save, w), mine = (ms) => mostAt(save, w.id, at, at + ms); return make(w.id, w.name, w.iata, w.price * (c ? rules.contract.priceTimes : 1), w.takes, (ms) => ({ contract: Boolean(c), free: mine(ms) < (c?.bays ?? 0) || (!w.airline && busyBays(world, save, w, at) + Math.max(0, mine(ms) - (c?.bays ?? 0)) < w.bays) })); });
  const out = needsBay(world, kind) ? [] : [make('call-out', rules.callOut.name, from, rules.callOut.price[like], rules.callOut.takes[like], () => ({ callOut: true }))];
  return [...own.filter(reach), ...shops.filter(reach), ...out];
}

// Finds the best time and place for a check. stops are where the aircraft stands and between which times: [{ at: airport, from, until }], the last one open ended.
// A check that fits between two flights is best. A long one starts after the last flight already on sale, so nobody's booking is lost. only picks one place. strict keeps to the airports' rules and the spending limit.
export function planCheck(world, save, plane, kind, stops, soldUntil, only = null, strict = !only) {
  const quick = ruleOf(world, save, 'prefer', plane).id === 'quick', all = stops.flatMap((s) => placesFor(world, save, plane, kind, s.at, s.from).filter((p) => p.free && (!only || p.id === only) && !(strict && barredBy(world, save, plane, kind, s.at, p))).map((p) => ({ ...p, stop: s, fits: s.from + p.ms <= s.until }))), better = (a, b) => (quick ? a.ms - b.ms || a.cost - b.cost : a.cost - b.cost || a.ms - b.ms) || a.stop.from - b.stop.from;
  const best = all.filter((p) => p.fits).sort(better)[0] ?? all.filter((p) => p.stop.from >= soldUntil).sort(better)[0] ?? null; if (!best) return null;
  const startsAt = best.stop.from, until = startsAt + best.ms, resumesAt = best.fits ? until : (stops.find((s) => s.at === best.stop.at && s.until >= until)?.until ?? until);
  return { kind, place: best.id, name: best.name, iata: best.iata, cost: best.cost, startsAt, until, resumesAt };
}
// Is this flight inside a check that was planned before it went on sale? It starts again from where the aircraft was left.
// The same for a night when its engines are changed.
export const isInCheck = (save, plane, flight) => { const r = save.maintenance?.planes[plane.id]; return [...workOf(r), r?.visit].some((job) => job && flight.leavesAt >= job.startsAt && flight.leavesAt < job.resumesAt); };

// Engines.
export const makesFor = (world, plane) => marketOf(world, typeOf(world, plane)).engines;
export const enginePrice = (world, type) => setWorth(world, type, 0);
export const familyOfType = (world, type) => find(world.aircraftTypes.types, type).family;
export { yearMs };
