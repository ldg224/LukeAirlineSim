// The other airlines: which routes each one flies this week, how often, with what and for how much. All of it is worked out from the data, the save's seed
// and the date, so nothing about them is kept in the save. Between them they fly as many flights as the real airlines do.
import { changesNow, fleetNow, flightsNow, flightsThatDay, onRoute, wholeWeek } from './living-views.js';
import { distanceKm, flightHours } from './geo.js';
import { DAY, MINUTE, WEEK, minutesOf, mondayOf, offsetAt, weekday } from './clock.js';
import { airportOf, isAbroad, leavingAppeal, marketFor, rivalFlights, routeId, yearlyPassengers } from './demand.js';
import { chance } from './chance.js';
import { typeRange } from './range.js';

const add = (list, value) => list.reduce((total, x) => total + value(x), 0);
const once = (build) => { const made = new WeakMap(); return (world) => { if (!made.has(world.airlines)) made.set(world.airlines, build(world)); return made.get(world.airlines); }; };
const stepOf = (list, km) => list.find((x) => km <= x.upToKm).times;

export const airlinesIn = (world) => world.airlines.airlines;
// An airline that is gone can still be named.
const byId = once((world) => new Map([...world.airlines.gone ?? [], ...airlinesIn(world)].map((x) => [x.id, x])));
export const airlineOf = (world, id) => byId(world).get(id);
// Which airline has a two or three-letter code, or null if it is free. A new airline can't take one that another has.
const byCode = once((world) => new Map(airlinesIn(world).flatMap((x) => [[x.iata, x], [x.icao, x]])));
export const whoHasCode = (world, code) => byCode(world).get(String(code ?? '').trim().toUpperCase()) ?? null;
const types = once((world) => new Map(world.aircraftTypes.types.map((t) => [t.id, t])));
export const typeOf = (world, id) => types(world).get(id);
// How many seats an airline fits in one of its aircraft.
export const seatsIn = (world, airline, type) => Math.round(type.typicalSeats + world.airlines.kinds[airline.kind].packed * (type.mostSeats - type.typicalSeats));
const runwayAt = (airport) => Math.max(0, ...airport.runways.map((r) => r.lengthM ?? 0));

// Every pair of airports somebody might fly between today.
const flownToday = once((world) => {
  const ids = new Set([...world.routes.routes, ...world.routesOverseas.routes].map((r) => routeId(...r.between))), home = world.airportTraffic.country, list = world.airports;
  for (const pair of [...world.flownToday.pairs, ...world.overseasFlownToday.pairs]) ids.add(routeId(...pair));
  list.forEach((a, i) => { for (const b of list.slice(i + 1)) if ((a.country !== home || b.country !== home) && !isAbroad(world, a, b)) ids.add(routeId(a.iata, b.iata)); });
  return [...ids];
});

// The aircraft an airline would use: of those that reach and can land at both ends, the one closest to the size the route needs.
function bestType(world, airline, km, runwayM, seats) {
  const { rangeSpareTimes, longRoute } = world.airlines.rules, able = airline.types.map((id) => typeOf(world, id)).filter((t) => typeRange(world, t, seatsIn(world, airline, t)) >= km * rangeSpareTimes), big = able.filter((t) => t.body === longRoute.body);
  const reach = km > longRoute.aboveKm && big.length ? big : able, land = reach.filter((t) => t.runwayM <= runwayM);
  const off = (t) => Math.abs(Math.log(seatsIn(world, airline, t) / seats));
  return land.length ? { type: land.reduce((best, t) => (off(t) < off(best) ? t : best)), lands: true } : reach.length ? { type: reach.reduce((best, t) => (t.runwayM < best.runwayM ? t : best)), lands: false } : null;
}

// Who could fly one route, best first, before anything changes with time. Null if nobody does. Worked out when it is first asked for: a player's flights only ever need their own routes.
const asked = once(() => new Map());
function couldFly(world, id) {
  const known = asked(world); if (!known.has(id)) known.set(id, workOut(world, id)); return known.get(id);
}
function workOut(world, id) {
  const { rules } = world.airlines, ends = id.split('-').map((x) => airportOf(world, x));
  if (!ends.every(Boolean) || !yearlyPassengers(world, ...ends).flown) return null;
  const market = marketFor(world, ...ends), km = distanceKm(...ends, world.astronomy), flights = rivalFlights(market) / 2, runwayM = Math.min(...ends.map(runwayAt));
  const seats = market.peopleAWeek / market.rivalFlightsAWeek / (market.seatsFilled ?? world.rightsEstimates.loadFactor), places = rules.airlinesOnRoute.find((x) => market.rivalFlightsAWeek <= x.upToFlightsAWeek).airlines;
  // Less than one flight a week is nobody.
  if (!flights) return null;
  const all = airlinesIn(world).filter((x) => ends.some((e) => x.nations.includes(e.country)) && (market.abroad || ends.every((e) => x.nations.includes(e.country)))).map((airline) => {
    const best = bestType(world, airline, km, runwayM, seats); if (!best) return null;
    const [more, less] = ends.map((e) => airline.bases[e.iata] ?? rules.otherAirport).sort((x, y) => y - x), fitted = seatsIn(world, airline, best.type), size = Math.min(fitted, seats) / Math.max(fitted, seats);
    const luck = rules.luck.from + (rules.luck.until - rules.luck.from) * chance(`${airline.id}:${id}`, world.chance);
    return { airline, ...best, fitted, score: (more + rules.secondEnd * less) * (ends.some((e) => e.iata === airline.home) ? rules.homeTimes : 1) * size ** rules.sizePower * stepOf(rules.suits[airline.kind], km) * luck };
  }).filter(Boolean), able = all.some((x) => x.lands) ? all.filter((x) => x.lands) : all;
  return able.length ? { id, ends, km, market, flights, places, able: able.sort((x, y) => y.score - x.score).slice(0, places + 1) } : null;
}
// The same for every route anybody flies. Slower, so only for pages about the whole world.
const wanted = once((world) => flownToday(world).map((id) => couldFly(world, id)).filter(Boolean));

// Whole flights a week, shared out so they still add up.
function wholeFlights(total, shares) {
  const all = add(shares, (x) => x), exact = shares.map((x) => (total * x) / all), whole = exact.map(Math.floor), order = exact.map((x, i) => i).sort((a, b) => exact[b] - whole[b] - exact[a] + whole[a] || a - b);
  for (let left = total - add(whole, (x) => x), i = 0; left > 0; left--, i++) whole[order[i]]++;
  return whole;
}

export const weekNumber = (day) => mondayOf(day) / WEEK.length;
// How keen an airline is on a route in one week. It moves slowly from one mood to the next.
function mood(world, save, airline, id, week) {
  const { changeWeeks, changeTimes } = world.airlines.rules, at = week / changeWeeks, from = Math.floor(at), feel = (n) => 1 + changeTimes * (2 * chance(`${save.seed}:${airline}:${id}:${n}`, world.chance) - 1);
  return feel(from) + (feel(from + 1) - feel(from)) * (at - from);
}

// What has been worked out for the last few weeks asked about, because flights and pages ask often.
const kept = new WeakMap();
function weekAt(world, save, week) {
  const mine = kept.get(world.airlines) ?? kept.set(world.airlines, { weeks: new Map(), last: null }).get(world.airlines), { weeks, last } = mine;
  if (last?.week === week && last.seed === save.seed) return last;
  const key = `${save.seed}:${week}`;
  if (!weeks.has(key)) { if (weeks.size >= world.airlines.rules.weeksKept) weeks.delete(weeks.keys().next().value); weeks.set(key, { seed: save.seed, week, routes: new Map(), sales: new Map(), pulls: new Map(), times: new Map(), whole: null }); }
  return (mine.last = weeks.get(key));
}

// The percentage off everything an airline sells in one week, or 0.
export function saleOf(world, save, id, week) {
  if (save.living) return 0;
  const { sales } = weekAt(world, save, week);
  if (!sales.has(id)) { const { chance: odds, percentOff: { from, until }, stepPercent } = world.airlines.rules.sales, luck = (what) => chance(`${save.seed}:${what}:${id}:${week}`, world.chance); sales.set(id, luck('sale') < odds[airlineOf(world, id).kind] ? from + stepPercent * Math.floor(luck('off') * ((until - from) / stepPercent + 1)) : 0); }
  return sales.get(id);
}

function routeOf(world, save, id, week) {
  const { rules } = world.airlines, r = couldFly(world, id); if (!r) return [];
  const keen = r.able.map((x) => ({ ...x, now: x.score * mood(world, save, x.airline.id, id, week) })).sort((x, y) => y.now - x.now).slice(0, r.places), flights = wholeFlights(r.flights, keen.map((x) => x.now ** rules.sharePower));
  const flying = keen.map((x, i) => ({ ...x, flights: flights[i] })).filter((x) => x.flights > 0).map(({ airline, type, fitted, flights: n }) => {
    const fareTimes = (airline.farePercent + rules.routeFareEitherWayPercent * (2 * chance(`fare:${airline.id}:${id}`, world.chance) - 1)) / 100 * (1 - saleOf(world, save, airline.id, week) / 100);
    return { airline: airline.id, route: id, type: type.id, flights: n, seats: fitted, fareTimes, pull: n * fitted * fareTimes ** -rules.fareMattersPower * airline.quality ** rules.qualityMattersPower };
  });
  const pull = add(flying, (x) => x.pull), people = r.market.peopleAWeek / 2, total = add(flying, (x) => x.flights);
  return flying.map(({ pull: mine, ...x }) => ({ ...x, share: x.flights / total, passengers: Math.round(Math.min((people * mine) / pull, x.flights * x.seats * rules.mostFull)) }));
}

// Who flies one route in the week a day falls in. Quick enough for every flight to ask. flights, seats and passengers are for one direction in one week.
export function airlinesOn(world, save, id, day) {
  if (save.living) return onRoute(world, save, id);
  const week = weekNumber(day), { routes } = weekAt(world, save, week);
  if (!routes.has(id)) routes.set(id, routeOf(world, save, id, week));
  return routes.get(id);
}
// How much a route's sales pull people away in one week, as a share of the usual fare. A sale makes the other airlines cheaper than people are used to. It is measured
// against a usual week, which has some sales in it too, so over time it takes nothing away.
export function salePull(world, save, id, day) {
  if (save.living) return 0;
  const week = weekNumber(day), { pulls } = weekAt(world, save, week);
  if (!pulls.has(id)) { const { chance: odds, percentOff, feltTimes } = world.airlines.rules.sales, usual = (percentOff.from + percentOff.until) / 2; pulls.set(id, feltTimes * add(airlinesOn(world, save, id, day), (x) => x.share * (saleOf(world, save, x.airline, week) - odds[airlineOf(world, x.airline).kind] * usual)) / 100); }
  return pulls.get(id);
}
// Every airline's routes that week. This is the whole world, so only pages use it.
export function weekOf(world, save, day) {
  if (save.living) return wholeWeek(world, save);
  const week = weekNumber(day), found = weekAt(world, save, week); if (found.whole) return found.whole;
  const routes = new Map(), airlines = new Map(airlinesIn(world).map((x) => [x.id, []]));
  for (const { id } of wanted(world)) { const list = airlinesOn(world, save, id, day); routes.set(id, list); for (const x of list) airlines.get(x.airline).push(x); }
  return (found.whole = { week, routes, airlines, sales: new Map(airlinesIn(world).map((x) => [x.id, saleOf(world, save, x.id, week)])) });
}

export const networkOf = (world, save, id, day) => weekOf(world, save, day).airlines.get(id) ?? [];
export const airlinesAt = (world, save, iata, day) => [...weekOf(world, save, day).airlines].map(([airline, list]) => ({ airline, routes: list.filter((x) => x.route.split('-').includes(iata)) })).filter((x) => x.routes.length).map((x) => ({ ...x, flights: add(x.routes, (r) => r.flights) })).sort((a, b) => b.flights - a.flights);

// How many of each aircraft an airline needs to fly its week.
export function fleetOf(world, save, id, day) {
  if (save.living) return fleetNow(save, id);
  const { aircraftWeek, spareTimes } = world.airlines.rules, hours = new Map();
  for (const x of networkOf(world, save, id, day)) { const type = typeOf(world, x.type), [a, b] = x.route.split('-').map((c) => airportOf(world, c)); hours.set(x.type, (hours.get(x.type) ?? 0) + 2 * x.flights * (flightHours(distanceKm(a, b, world.astronomy), type, world.flying) + aircraftWeek[type.body].turnHours)); }
  return [...hours].map(([type, sum]) => ({ type, aircraft: Math.ceil((sum * spareTimes) / aircraftWeek[typeOf(world, type).body].hours) })).sort((a, b) => b.aircraft - a.aircraft);
}

// What changed since the week before: routes opened and closed, and sales.
export function changesIn(world, save, day) {
  if (save.living) return changesNow(world, save, day);
  const now = weekOf(world, save, day), before = weekOf(world, save, day - WEEK.length), only = (a, b) => [...a.airlines].flatMap(([id, list]) => { const there = new Set(b.airlines.get(id).map((x) => x.route)); return list.filter((x) => !there.has(x.route)); });
  return { opened: only(now, before), closed: only(before, now), sales: [...now.sales].filter(([, off]) => off).map(([airline, percentOff]) => ({ airline, percentOff })) };
}

// Flight numbers never change: each airline numbers every route it might ever fly, longest first, with room for all the flights there.
const numbers = once((world) => {
  const next = new Map(), first = new Map();
  for (const r of [...wanted(world)].sort((a, b) => b.km - a.km || (a.id < b.id ? -1 : 1))) for (const { airline } of r.able) { const n = next.get(airline.id) ?? world.airlines.rules.firstNumber; first.set(`${airline.id}:${r.id}`, n); next.set(airline.id, n + 2 * Math.ceil(r.flights / WEEK.length)); }
  return first;
});

// Times of day for some flights, spread so more of them leave when people like to leave.
const dayParts = once(() => new Map());
function partsOf(world, from, until) {
  const known = dayParts(world), key = `${from}-${until}`, step = world.flying.stepMinutes;
  if (!known.has(key)) { const times = Array.from({ length: Math.max(1, Math.floor((until - from) / step) + 1) }, (_, i) => from + i * step), weigh = times.map((t) => leavingAppeal(world, t)); known.set(key, { times, weigh, all: add(weigh, (x) => x) }); }
  return known.get(key);
}
function spread(world, count, from, until, luck) {
  const { times, weigh, all } = partsOf(world, from, until);
  return Array.from({ length: count }, (_, i) => { let left = ((i + luck) / count) * all, at = 0; while (at < times.length - 1 && left >= weigh[at]) left -= weigh[at++]; return times[at]; });
}

// Which days a flight goes: every day, or a few days spread over the week.
const daysOf = (times) => WEEK.filter((_, d) => Math.floor(((d + 1) * times) / WEEK.length) > Math.floor((d * times) / WEEK.length));

// The week's flights on one route, both ways. leaves and lands are minutes on the clocks of the two places, counted from midnight where it starts, and minutes is how long it takes.
// The flights of one route on one date.
export const flightsOnDate = (world, save, id, day) => (save.living ? flightsThatDay(world, save, id, day) : flightsOn(world, save, id, day).filter((f) => f.days.includes(weekday(day))));
export function flightsOn(world, save, id, day) {
  if (save.living) return flightsNow(world, save, id, day);
  const { times } = weekAt(world, save, weekNumber(day)); if (!times.has(id)) times.set(id, timesOn(world, save, id, day)); return times.get(id);
}
function timesOn(world, save, id, day) {
  const { rules } = world.airlines, pair = id.split('-').map((x) => airportOf(world, x)), km = distanceKm(...pair, world.astronomy), step = world.flying.stepMinutes, noon = (mondayOf(day) + 1 / 2) * DAY;
  return airlinesOn(world, save, id, day).flatMap((x) => {
    const airline = airlineOf(world, x.airline), hours = flightHours(km, typeOf(world, x.type), world.flying), minutes = Math.ceil((hours * 60) / step) * step, first = numbers(world).get(`${x.airline}:${id}`), long = hours > rules.overnightAboveHours;
    const base = (e) => airline.bases[e.iata] ?? 0, ends = base(pair[1]) > base(pair[0]) ? [pair[1], pair[0]] : pair, count = Math.ceil(x.flights / WEEK.length), window = long ? rules.overnight : rules.day;
    return [ends, [ends[1], ends[0]]].flatMap(([from, to], back) => {
      const ahead = (offsetAt(noon, to.zone) - offsetAt(noon, from.zone)) / MINUTE, opens = minutesOf(window.from), shuts = minutesOf(window.until), until = long ? shuts : Math.max(opens, Math.min(shuts, minutesOf(window.landBy) - minutes - ahead));
      return spread(world, count, opens, until, chance(`times:${x.airline}:${id}:${back}`, world.chance)).map((leaves, i) => ({
        airline: x.airline, number: `${airline.iata}${first + 2 * i + back}`, from: from.iata, to: to.iata, leaves, lands: leaves + minutes + ahead, minutes, type: x.type, seats: x.seats, fareTimes: x.fareTimes, days: daysOf(Math.min(WEEK.length, x.flights - i * WEEK.length)),
      }));
    });
  }).sort((a, b) => a.leaves - b.leaves);
}
