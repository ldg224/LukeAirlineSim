// What a passenger finds between two airports on one day: flights straight there and with changes, what each costs, the seats left, and how many people take it.
import { DAY, HOUR, MINUTE, WEEK, localAt, momentOf, weekday } from './clock.js';
import { airlineOf, airlinesOn, flightsOnDate, typeOf, weekOf } from './airlines.js';
import { airportOf, isAbroad, leavingAppeal, routeId } from './demand.js';
import { bookedBy, hiredOn, hiredSales, marketAt } from './live.js';
import { outlook } from './network.js';
import { cabinOf } from './rival-planes.js';
import { usualTimes } from './service.js';
import { distanceKm } from './geo.js';
import { fareInTrip, mixedWays, tripsFrom } from './connections.js';
import { dealsFor, partnersOn, sharedOn } from './codeshares.js';
import { typeOf as typeFlown } from './fleet.js';
import { idOf } from './systems/sisters.js';
import { hiredWays } from './contract-flights.js';

const add = (list, value) => list.reduce((n, x) => n + value(x), 0);
// How many of a flight's passengers have booked this long before it leaves.
function bookedShare({ bookings: { curve } }, hours) {
  const i = curve.findIndex((p) => p.hoursToGo <= hours); if (i < 1) return curve.at(i).share;
  const [a, b] = [curve[i - 1], curve[i]]; return a.share + ((b.share - a.share) * (a.hoursToGo - hours)) / (a.hoursToGo - b.hoursToGo);
}
// The cabins one of the other airlines sells on an aircraft, from the front, each with its share of the seats. They are the ones drawn on the airline's own page. Where nobody has drawn that aircraft, it is all Economy.
const layouts = new WeakMap();
export function cabinsSold(world, airline, type) {
  if (!layouts.has(world.airlines)) layouts.set(world.airlines, new Map()); const known = layouts.get(world.airlines), key = `${airline.id} ${type.id}`;
  if (!known.has(key)) {
    const drawn = cabinOf(world, airline, type.id), seats = new Map(); drawn?.plan.cabins.forEach((c, i) => { const kind = drawn.design.cabins[i].class; seats.set(kind, (seats.get(kind) ?? 0) + c.seats); });
    known.set(key, drawn ? world.cabin.classes.filter((c) => seats.get(c.id)).map((c) => ({ id: c.id, share: seats.get(c.id) / drawn.plan.seats })) : [{ id: world.cabin.classes.at(-1).id, share: 1 }]);
  }
  return known.get(key);
}

// The other airlines' flights one way on one day, with the fare for each cabin. A flight made for another airline is on that one's ticket, with flier for who flies it. The ones made for this airline have null, as its own do.
function theirs(world, save, from, to, day) {
  const zone = airportOf(world, from).zone, id = routeId(from, to), economy = world.cabin.classes.at(-1).id;
  const list = flightsOnDate(world, save, id, day).filter((f) => f.from === from && f.seats); if (!list.length) return [];
  const market = marketAt(world, save, from, to, momentOf(day, list[0].leaves, zone), day), flown = new Map(airlinesOn(world, save, id, day).map((x) => [x.airline, x]));
  return list.map((f) => {
    const airline = airlineOf(world, f.airline), leavesAt = momentOf(day, f.leaves, zone), fare = market.fare(airportOf(world, from), leavesAt) * f.fareTimes, seller = f.for ?? f.airline, x = flown.get(seller) ?? { passengers: 0, flights: 1 }, cabins = cabinsSold(world, airline, typeOf(world, f.type));
    const fares = Object.fromEntries(cabins.map(({ id: kind }) => [kind, Math.round(kind === economy ? fare : fare * usualTimes(world, kind, from, to))]));
    return { airline: seller === save.living?.me ? null : seller, ...(f.for && { flier: f.airline, for: f.for, ref: f.ref }), ...(f.brand !== undefined && { brand: f.brand }), n: f.n, number: f.number, from, to, leavesAt, landsAt: leavesAt + f.minutes * MINUTE, type: f.type, seats: f.seats, cabins, fares, pull: (x.passengers / x.flights) * leavingAppeal(world, f.leaves) };
  });
}
// The player's flights, or those of another of their airlines, with airline as its id.
function mine(world, save, from, to, day, airline = null) {
  const zone = airportOf(world, from).zone, economy = world.cabin.classes.at(-1).id;
  return save.flights.filter((f) => f.from === from && f.to === to && f.seats && localAt(f.plannedLeavesAt, zone).day === day).map((f) => {
    const plane = save.fleet.find((a) => a.id === f.aircraft), type = plane && typeFlown(world, plane), brand = airline ? undefined : save.regionalBrands?.aircraft[f.aircraft];
    return { id: f.id, airline, n: f.number, ...(brand !== undefined && { brand }), number: `${save.airline.iata}${f.number}`, from, to, leavesAt: f.plannedLeavesAt, landsAt: f.plannedLandsAt, type, seats: f.seats, fares: f.cabins ? Object.fromEntries(f.cabins.map((c) => [c.id, c.fare])) : { [economy]: f.each ?? f.fare }, people: outlook(world, save, f).sold, flight: f };
  });
}

// Flights others make for this airline, with how many people each is likely to have.
function hired(world, save, from, to, day, list) {
  const some = list.filter((f) => !f.airline); if (!some.length) return []; const sold = hiredSales(world, save, [[from, to]], day).filter((x) => x.from === from);
  return some.map((f) => { const same = sold.filter((x) => x.ref === f.ref); return { ...f, people: same.length ? Math.min(f.seats, add(same, (x) => x.people) / same.length) : 0 }; });
}
// Every flight straight there that day. others are the saves of the player's other airlines. people is how many are likely to be on board, and share is that part of everyone flying the route that day.
export function straightThere(world, save, from, to, day, now, others = []) {
  const economy = world.cabin.classes.at(-1).id, found = theirs(world, save, from, to, day), own = [...mine(world, save, from, to, day), ...others.flatMap((s) => mine(world, s, from, to, day, idOf(s))), ...hired(world, save, from, to, day, found)], rivals = found.filter((f) => f.airline), pull = add(rivals, (f) => f.pull); if (!own.length && !rivals.length) return [];
  const market = marketAt(world, save, from, to, momentOf(day, 0, airportOf(world, from).zone), day), all = (market.peopleAWeek / 2 / WEEK.length) * world.demand.weekdayTimes[weekday(day)], left = Math.max(0, all - add(own, (f) => f.people));
  const list = [...own, ...rivals.map((f) => ({ ...f, people: Math.min(f.seats, (left * f.pull) / pull) }))], total = add(list, (f) => f.people);
  // left is the seats still free in each cabin. The other airlines' cabins are taken to fill evenly.
  const free = ({ flight, ...f }) => {
    if (!flight) { const open = Math.max(0, f.seats - f.people * bookedShare(world, (f.leavesAt - now) / HOUR)); return Object.fromEntries(f.cabins.map((c) => [c.id, Math.round(open * c.share)])); }
    const booked = bookedBy(world, flight, now); return flight.cabins ? Object.fromEntries(flight.cabins.map((c) => [c.id, Math.max(0, c.seats - (booked.by?.[c.id] ?? 0))])) : { [economy]: Math.max(0, f.seats - booked.sold) };
  };
  return list.map((f) => { const { pull: _, flight: __, cabins: ___, ...rest } = f; return { ...rest, legs: [rest], share: total ? f.people / total : 0, left: free(f) }; });
}

// The player's own trips with changes, by the same rules the game sells them (sim/connections.js), also on flights others make for this airline. Only the last cabin of each flight is sold on them, at one price.
// Trips with a partner on the same ticket come too, with airline as the one that sells it.
function mineWithChanges(world, save, from, to, day, now, airline = null) {
  const dayOf = (f) => localAt(f.leavesAt, airportOf(world, f.from).zone).day, economy = world.cabin.classes.at(-1).id, rows = new Map();
  const flights = save.flights.filter((f) => f.seats && !f.left).map((f) => ({ ...f, leavesAt: f.plannedLeavesAt, landsAt: f.plannedLandsAt }));
  for (const way of hiredWays(world, save, day - 1, day + WEEK.length)) for (let d = day - 1; d <= day + 2; d++) flights.push(...hiredOn(world, save, ...way.split('-'), d).filter((f) => f.leavesAt > now)); if (!flights.length) return [];
  const here = airportOf(world, save.airline.home).country, firsts = (list) => list.filter((f) => f.from === from && dayOf(f) === day), shared = []; if (!airline && save.codeshares?.list.length) for (let d = day - 1; d <= day + 2; d++) shared.push(...sharedOn(world, save, partnersOn(world, save, d), d).filter((f) => f.leavesAt > now));
  const joint = [...new Set(shared.map((f) => f.shared))].flatMap((id) => { const its = shared.filter((f) => f.shared === id); return mixedWays(world, [here, airportOf(world, airlineOf(world, id).home).country], flights.map((f) => ({ ...f, day: dayOf(f) })), its, firsts(flights).map((f) => ({ ...f, day: dayOf(f) })), firsts(its), dealsFor(world, save, id)); });
  const legOf = (f) => { const key = `${f.from} ${f.to} ${dayOf(f)}`; if (!rows.has(key)) rows.set(key, straightThere(world, save, f.from, f.to, dayOf(f), now)); return rows.get(key).find((x) => (f.shared ? x.airline === f.shared && (x.flier ?? x.airline) === f.flier && x.n === f.flown && x.leavesAt === f.leavesAt : f.hired ? x.ref === f.hired && x.leavesAt === f.leavesAt : x.id === f.id)); };
  return [...tripsFrom(world, here, flights, firsts(flights)), ...joint].filter((way) => way.length > 1 && way.at(-1).to === to).map((way) => [way, way.map(legOf)]).filter(([, legs]) => legs.every(Boolean)).map(([way, legs]) => {
    const kinds = way.map((f) => f.cabins?.at(-1).id ?? economy), kind = kinds.includes(economy) ? economy : kinds[0];
    return { airline: way[0].shared ?? airline, ...(way.some((f) => f.shared) && { joint: true }), legs, number: legs[0].number, from, to, leavesAt: way[0].leavesAt, landsAt: way.at(-1).landsAt, waits: way.slice(1).map((f, i) => f.leavesAt - way[i].landsAt), left: { [kind]: Math.min(...legs.map((x, i) => x.left[kinds[i]] ?? Object.values(x.left).at(-1))) }, share: null, fares: { [kind]: Math.round(add(way, (f) => fareInTrip(world, f, f.cabins?.at(-1).fare ?? f.each ?? f.fare))) } };
  });
}
// One change of plane, on one of the other airlines all the way. People don't change onto another airline's ticket, or go far out of their way.
export function withAChange(world, save, from, to, day, now, others = []) {
  const { change } = world.flightSearch, [a, b] = [airportOf(world, from), airportOf(world, to)], direct = distanceKm(a, b, world.astronomy), found = [], sold = new Map();
  const on = (x, y, d) => { const key = `${x}-${y}-${d}`; if (!sold.has(key)) sold.set(key, straightThere(world, save, x, y, d, now, others)); return sold.get(key); };
  for (const [airline, routes] of weekOf(world, save, day).airlines) {
    const other = (end) => new Set(routes.map((x) => x.route.split('-')).filter((x) => x.includes(end)).map((x) => x[1 - x.indexOf(end)])), onward = other(to);
    for (const via of other(from)) {
      const v = airportOf(world, via); if (via === to || !onward.has(via) || distanceKm(a, v, world.astronomy) + distanceKm(v, b, world.astronomy) > direct * change.mostKmTimes + change.mostExtraKm) continue;
      const wait = change[isAbroad(world, a, v) || isAbroad(world, v, b) ? 'abroadMinutes' : 'homeMinutes'] * MINUTE, next = [day, day + 1].flatMap((d) => on(via, to, d)).filter((f) => f.airline === airline).sort((x, y) => x.leavesAt - y.leavesAt);
      for (const first of on(from, via, day)) {
        if (first.airline !== airline) continue;
        const then = next.find((f) => f.leavesAt >= first.landsAt + wait); if (!then || then.leavesAt - first.landsAt > change.longestWaitMinutes * MINUTE) continue;
        const least = (p, q) => (p === undefined || q === undefined ? undefined : Math.min(p, q)), kinds = Object.keys(first.fares).filter((k) => then.fares[k]);
        found.push({ airline, legs: [first, then], number: first.number, from, to, leavesAt: first.leavesAt, landsAt: then.landsAt, waits: [then.leavesAt - first.landsAt], left: Object.fromEntries(kinds.map((k) => [k, least(first.left[k], then.left[k])])), share: null, fares: Object.fromEntries(kinds.map((k) => [k, Math.round((first.fares[k] + then.fares[k]) * change.fareTimes)])) });
      }
    }
  }
  // Leaving earlier only to land no sooner, on the same airline, is no use to anyone.
  return found.filter((x) => !found.some((y) => y !== x && y.airline === x.airline && y.leavesAt >= x.leavesAt && y.landsAt <= x.landsAt && (y.leavesAt > x.leavesAt || y.landsAt < x.landsAt)));
}

// What a trip feels like it costs: the fare, the hours it takes and the bother of changing.
const felt = (world, trip) => trip.fare + (world.flightSearch.best.anHour * (trip.landsAt - trip.leavesAt)) / HOUR + world.flightSearch.best.aChange * (trip.legs.length - 1);
export const SORTS = { best: (world) => (a, b) => felt(world, a) - felt(world, b), cheapest: () => (a, b) => a.fare - b.fare, fastest: () => (a, b) => a.landsAt - a.leavesAt - (b.landsAt - b.leavesAt), earliest: () => (a, b) => a.leavesAt - b.leavesAt, fewest: (world) => (a, b) => a.legs.length - b.legs.length || felt(world, a) - felt(world, b) };
// Asks for whichever cabin is cheapest with enough seats.
export const ANY = 'any';
const cabinFor = (x, cabin, people) => { if (cabin !== ANY) return cabin; const kinds = Object.keys(x.fares).sort((a, b) => x.fares[a] - x.fares[b]); return kinds.find((k) => !(x.left[k] < people)) ?? kinds[0]; };
// The trips still to leave that sell this cabin, best first. soldOut counts the ones without enough seats left.
export function tripsFor(world, save, { from, to, day, cabin, people, sort, straight, full }, now, others = []) {
  if (from === to) return { list: [], soldOut: 0 };
  const all = [...straightThere(world, save, from, to, day, now, others), ...(straight ? [] : [...mineWithChanges(world, save, from, to, day, now), ...others.flatMap((s) => mineWithChanges(world, s, from, to, day, now, idOf(s))), ...withAChange(world, save, from, to, day, now, others)])].map((x) => ({ ...x, kind: cabinFor(x, cabin, people) })).filter((x) => x.leavesAt > now && x.fares[x.kind]).map((x) => ({ ...x, fare: x.fares[x.kind], left: x.left[x.kind], leftIn: x.left, full: x.left[x.kind] < people }));
  return { list: all.filter((x) => full || !x.full).sort((a, b) => SORTS[sort](world)(a, b) || a.leavesAt - b.leavesAt), soldOut: all.filter((x) => x.full).length };
}
// The last day there are tickets for.
export const lastDay = (world, now, zone) => localAt(now + world.bookings.openDaysAhead * DAY, zone).day;
