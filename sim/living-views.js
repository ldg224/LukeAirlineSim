// What the pages and the other parts of the game ask about the airlines that run themselves. The answers have the shapes sim/airlines.js gives, so whoever asks needn't know which world they are in.
import { DAY, MINUTE, WEEK, localAt, mondayOf, offsetAt, weekday } from './clock.js';
import { howItGoes } from './boards.js';
import { boxRoom, boxesADay, needsSlot } from './slots.js';
import { airportOf, routeId } from './demand.js';
import { flightOn, kindOf, routeCalled, routesOf } from './living-costs.js';
import { paintsOf } from './living-paint.js';
import { legsOf, reallyFlown } from './players.js';
import { soldBrand, wornByTheirs } from './regional-brands.js';
import { contractsOf, isOn } from './contract-flights.js';
import { WAYS, YOU, inShared, dayOf, fareOf, momentOn, routeOfTrip, skiesOf, yourFlights } from './living-skies.js';

const add = (list, value) => { let sum = 0; for (const x of list) sum += value(x); return sum; };
// Kept while nobody's flights or fares change.
const kept = new WeakMap();
function keep(world, save, name, make) { const skies = skiesOf(world, save), known = kept.get(skies), now = known?.changes === skies.changes ? known : { changes: skies.changes, all: new Map() }; if (now !== known) kept.set(skies, now); if (!now.all.has(name)) now.all.set(name, make(skies)); return now.all.get(name); }

// Who flies one route: [{ airline, route, type, flights, seats, fareTimes, share, passengers }], one way for a week. type is the aircraft it uses most there, and seats is how many it has on an average flight.
export const onRoute = (world, save, id) => keep(world, save, `on ${id}`, (skies) => {
  const r = routeCalled(world, id), here = r && skies.on.get(r.n); if (!here) return []; // A real player's card says how strongly its flights draw people. The others are split by how often they fly.
  const weight = (x) => x.pull ?? x.flights, all = add(here.values(), weight);
  // Guests (living.guests) count in the shares, and aren't among the airlines asked about.
  return [...here.values()].filter((row) => save.living.airlines[row.id]).map((row) => {
    const kinds = [...row.kinds.values()].sort((a, b) => b.flights - a.flights), seats = Math.round(add(kinds, (k) => k.flights * k.kind.seats) / row.flights), { filled } = save.living.airlines[row.id].routes[id], flights = row.flights / WAYS;
    return { airline: row.id, route: id, type: kinds[0].kind.type, flights, seats, fareTimes: fareOf(save.living, row.id, r) / 100, share: all ? weight(row) / all : 0, passengers: Math.round((flights * seats * (filled ?? 0)) / 100) };
  }).sort((a, b) => b.flights - a.flights || (a.airline < b.airline ? -1 : 1));
});
// Every airline's routes this week.
export const wholeWeek = (world, save) => keep(world, save, 'week', (skies) => {
  const routes = new Map(), airlines = new Map(Object.keys(save.living.airlines).map((id) => [id, []])); for (const n of [...skies.on.keys()].sort((a, b) => a - b)) { const { id } = routesOf(world).routes[n], list = onRoute(world, save, id); routes.set(id, list); for (const x of list) airlines.get(x.airline).push(x); }
  return { week: mondayOf(save.living.day) / WEEK.length, routes, airlines, sales: new Map([...airlines.keys()].map((id) => [id, 0])) };
});
// The aircraft an airline has, by type.
export function fleetNow(save, id) { const by = new Map(); const there = save.living.airlines[id]; for (const { type } of [...(there?.planes ?? []), ...(there?.freight ?? [])]) by.set(type, (by.get(type) ?? 0) + 1); return [...by].map(([type, aircraft]) => ({ type, aircraft })).sort((a, b) => b.aircraft - a.aircraft || (a.type < b.type ? -1 : 1)); }
// Routes opened and closed in the week before a day.
export function changesNow(world, save, day) {
  const lately = save.living.moves.filter((m) => m.day > day - WEEK.length && m.day <= day), of = (kind) => lately.filter((m) => m.kind === kind).map((m) => ({ airline: m.airline, route: m.route, type: m.type, ...(onRoute(world, save, m.route).find((x) => x.airline === m.airline) ?? { flights: 0 }) }));
  return { opened: of('opened'), closed: of('left'), sales: [] };
}

// ---- Times ----
// One day of every aircraft an airline has on a route, with its flight numbers: a trip there and back takes two, in the order they leave.
const dayFor = (world, save, id, plane, day) => keep(world, save, `day ${plane.registration} ${offsetsOn(world, plane, day)}`, () => dayOf(world, save, id, plane, day));
// Clocks go forward and back, so a day is worked out again when the difference between an aircraft's airports changes.
const offsetsOn = (world, plane, day) => [plane.base, ...plane.trips.map((t) => t.to)].map((x) => offsetAt(momentOn(day), airportOf(world, x).zone) / MINUTE).join();
function legsOn(world, save, id, route, day) {
  const there = save.living.airlines[id], legs = there.planes.filter((p) => p.trips.some((t) => routeOfTrip(world, p, t).id === route)).flatMap((p) => dayFor(world, save, id, p, day)).filter((x) => x.route === route), firsts = legs.filter((_, i) => !(i % WAYS)).map((leg, i) => [leg, legs[i * WAYS + 1]]).sort(([a], [b]) => a.leaves - b.leaves || (a.plane.registration < b.plane.registration ? -1 : 1));
  return firsts.flatMap((pair, i) => pair.map((leg, back) => ({ ...leg, n: there.routes[route].number + i * WAYS + back })));
}
const codeOf = (world, id) => world.airlines.airlines.find((x) => x.id === id).iata;
// The week's flights on one route, both ways. leaves and lands are minutes on the clocks of the two places, counted from midnight where it starts.
export const flightsNow = (world, save, route, day) => (inShared(save) ? playersOn(world, save, route, day) : selfRun(world, save, route, day));
// A player's flights have days of their own. Each is asked for on the first of its days in the week.
function playersOn(world, save, route, day) {
  const monday = mondayOf(day); const there = new Map(onRoute(world, save, route).map((x) => [x.airline, x.fareTimes])); return Object.entries(save.living.airlines).flatMap(([airline, a]) => a.planes.flatMap((plane) => { const seen = new Map(); if (!plane.legs.some((x) => routeId(x.from, x.to) === route)) return []; for (const [i, d] of WEEK.entries()) for (const x of legsOf(world, airline, codeOf(world, airline), plane, monday + i)) if (x.route === route) { const key = `${x.number} ${x.for ?? ''}`; if (seen.has(key)) seen.get(key).days.push(d); else seen.set(key, { ...x, days: [d] }); } return [...seen.values()].map((x) => [x, x.for && x.for === save.living.me ? fareTimesOn(world, save, route, day, x.for) : there.get(x.for ?? airline)]).filter(([, fareTimes]) => fareTimes !== undefined).map(([{ plane: p, airline: who, route: __, ...x }, fareTimes]) => ({ airline: who, ...x, registration: p.registration, type: p.type, seats: x.seats ?? kindOf(world, p).seats, fareTimes })); })).sort((a, b) => a.leaves - b.leaves || (a.number < b.number ? -1 : 1));
}
const selfRun = (world, save, route, day) => onRoute(world, save, route).flatMap(({ airline, fareTimes }) => legsOn(world, save, airline, route, day).map(({ plane, n, from, to, leaves, lands, minutes }) => ({ airline, number: `${codeOf(world, airline)}${n}`, registration: plane.registration, from, to, leaves, lands, minutes, type: plane.type, seats: kindOf(world, plane).seats, fareTimes, days: WEEK }))).sort((a, b) => a.leaves - b.leaves || (a.number < b.number ? -1 : 1));
// One route on one day, with only what is really flown then, freighters too. In a world of real players a flight says how late it is, and one that isn't flown isn't there.
// Flights others make for this airline have the fares it asks (yourFlights has them all together).
const fareTimesOn = (world, save, route, day, who) => (who === save.living.me && contractsOf(world, save).some((c) => isOn(c, route)) ? (yourFlights(world, save, day).get(routeCalled(world, route)?.n)?.percent ?? 100) / 100 : onRoute(world, save, route).find((y) => y.airline === who)?.fareTimes ?? 1);
export const flightsThatDay = (world, save, route, day) => (inShared(save) ? reallyFlown(world, save, day, day).filter((x) => x.route === route && x.late !== null && (x.seats || x.freight)).map((x) => ({ ...x, fareTimes: fareTimesOn(world, save, route, day, x.for ?? x.airline) })) : flightsNow(world, save, route, day).filter((x) => x.days.includes(weekday(day))));
// The other players' freighters in a normal week at one airport, in the shape flightsNow gives.
export const freightersAt = (world, save, iata, day) => Object.entries(save.living?.airlines ?? {}).flatMap(([id, a]) => (a.freight ?? []).flatMap((p) => { const seen = new Set(), monday = mondayOf(day); return WEEK.flatMap((_, i) => legsOf(world, id, codeOf(world, id), p, monday + i)).filter((x) => (x.from === iata || x.to === iata) && !seen.has(x.n) && seen.add(x.n)).map(({ plane: _, route: __, ...x }) => ({ ...x, type: p.type, registration: p.registration, seats: 0, freight: true })); }));
// Every turn on the ground at one airport: [{ airline, registration, type, arrives, leaves }]. arrives is null for the first flight of an aircraft's day and leaves for its last.
export function timesAt(world, save, iata, day) {
  const all = [];
  for (const [airline, a] of Object.entries(save.living.airlines)) for (const plane of a.planes) {
    if (!plane.legs && plane.base !== iata && !plane.trips.some((t) => t.to === iata)) continue; const legs = plane.legs ? reallyFlown(world, save, day, day, airline).filter((x) => x.plane === plane && x.late !== null) : numbered(world, save, airline, plane, day);
    legs.forEach((leg, i) => { const before = legs[i - 1], turn = (x, end) => x && { number: x.number, [end]: x[end], at: end === 'from' ? x.lands : x.leaves };
      if (leg.from === iata) all.push({ airline, registration: plane.registration, type: plane.type, arrives: before ? turn(before, 'from') : null, leaves: turn(leg, 'to') }); if (i === legs.length - 1 && leg.to === iata) all.push({ airline, registration: plane.registration, type: plane.type, arrives: turn(leg, 'from'), leaves: null }); });
  }
  return all;
}
// How many slots the other airlines use in each half hour of a day at one airport. They fly the same every day. Where more would like a time than there is room for, the last of them have the nearest one with room.
export const slotsTaken = (world, save, iata) => keep(world, save, `slots ${iata}`, () => {
  const count = boxesADay(world), all = Array(count).fill(0), rooms = all.map((_, box) => boxRoom(world, iata, box)), round = 24 * 60, add1 = (at) => { all[Math.floor((((at % round) + round) % round) / world.slots.boxMinutes)] += 1; };
  // Players don't fly the same every day, so theirs is an average one.
  if (inShared(save)) { const monday = mondayOf(save.living.day); for (const [id, a] of Object.entries(save.living.airlines)) for (const plane of [...a.planes, ...(a.freight ?? [])]) for (let i = 0; i < WEEK.length && plane.legs.length; i++) for (const leg of legsOf(world, id, '', plane, monday + i)) for (const [end, at] of [[leg.from, leg.leaves], [leg.to, leg.lands]]) if (end === iata && needsSlot(world, iata, routeCalled(world, leg.route).abroad)) add1(at); for (let box = 0; box < count; box++) all[box] = Math.ceil(all[box] / WEEK.length); }
  else for (const [id, a] of Object.entries(save.living.airlines)) for (const plane of a.planes) { if (!plane.trips.length || (plane.base !== iata && !plane.trips.some((t) => t.to === iata))) continue; for (const leg of dayFor(world, save, id, plane, save.living.day)) { if (leg.from !== iata && leg.to !== iata) continue; if (needsSlot(world, iata, routeCalled(world, leg.route).abroad)) add1(leg.from === iata ? leg.leaves : leg.lands); } }
  for (let box = 0; box < count; box++) for (let away = 1; away < count && all[box] > rooms[box]; away++) for (const to of [box - away, box + away]) { const moves = Math.min(all[box] - rooms[box], (rooms[to] ?? 0) - (all[to] ?? 0)); if (moves > 0) { all[to] += moves; all[box] -= moves; } }
  return all;
});
// One aircraft's own day, with its numbers.
const numbered = (world, save, id, plane, day) => dayFor(world, save, id, plane, day).map((leg, i, legs) => { const same = legsOn(world, save, id, leg.route, day).filter((x) => x.plane === plane), at = legs.slice(0, i).filter((x) => x.route === leg.route).length; return { ...leg, number: `${codeOf(world, id)}${same[at].n}` }; });

// Every aircraft of an airline and where it is at a moment: { registration, type, builtAt, hours, at, flight, next }. flight is the one it is on, and next the one after, each { number, from, to, type, leavesAt, landsAt }.
export function planesAt(world, save, id, now) {
  const offset = (iata) => offsetAt(now, airportOf(world, iata).zone);
  // A late flight never leaves before the aircraft is back from the one before, and a trip whose first flight is cancelled isn't flown at all.
  const flownOn = (plane, day) => { const legs = numbered(world, save, id, plane, day), late = legs.map((leg) => howItGoes(world, save, { ...leg, days: WEEK }, day)); return legs.flatMap((leg, i) => { const first = i - (i % WAYS); return late.slice(first, first + WAYS).includes(null) ? [] : [{ number: leg.number, from: leg.from, to: leg.to, type: plane.type, leavesAt: day * DAY + (leg.leaves + late[i]) * MINUTE - offset(leg.from), minutes: leg.minutes }]; }); };
  if (inShared(save)) {
    const day = Math.floor(now / DAY), all = new Map(), as = (f) => f && { number: f.number, from: f.from, to: f.to, type: f.type, leavesAt: f.outAt, landsAt: f.inAt };
    for (const f of reallyFlown(world, save, day - 2, day + 2, id)) if (f.late !== null) all.set(f.plane, [...(all.get(f.plane) ?? []), f]);
    return [...save.living.airlines[id].planes, ...(save.living.airlines[id].freight ?? [])].map((plane) => { const brand = wornByTheirs(world, save, id, plane), flights = (all.get(plane) ?? []).sort((a, b) => a.outAt - b.outAt), at = flights.findLastIndex((f) => f.outAt <= now), last = flights[at]; return { registration: plane.registration, type: plane.type, builtAt: plane.built, hours: plane.hours, at: last?.to ?? plane.at, flight: last && last.inAt > now ? as(last) : null, next: as(flights[at + 1]) ?? null, ...(brand && { brand, sold: Boolean(soldBrand(world, save, id, plane)) }), ...(plane.wears !== undefined && { wears: plane.wears }), ...(plane.freighter && { freighter: true }) }; });
  }
  const paints = paintsOf(world, save, id);
  return save.living.airlines[id].planes.map((plane) => {
    const today = plane.base ? localAt(now, airportOf(world, plane.base).zone).day : 0, flights = []; if (plane.trips.length) for (let day = Math.max(today - 1, plane.readyAt); day <= today + 1; day++) for (const { minutes, ...f } of flownOn(plane, day)) { const leavesAt = Math.max(f.leavesAt, flights.at(-1)?.landsAt ?? 0); flights.push({ ...f, leavesAt, landsAt: leavesAt + minutes * MINUTE }); }
    const at = flights.findLastIndex((f) => f.leavesAt <= now), last = flights[at], flight = last && last.landsAt > now ? last : null;
    return { registration: plane.registration, type: plane.type, builtAt: plane.built, hours: plane.hours, at: last?.to ?? plane.base ?? plane.at ?? null, flight, next: flights[at + 1] ?? null, paint: paints.get(plane.registration) };
  });
}

// ---- The race ----
// Monday's table: [{ airline, place, was, aircraft, people, profit }], best first. was is the place a week before, or null.
export function tableOf(world, save) { const [before, now] = [undefined, ...(save.living?.table ?? [])].slice(-2); return (now?.places ?? []).map((x, i) => { const was = before ? before.places.findIndex((y) => y.airline === x.airline) : -1; return { ...x, place: i + 1, was: was < 0 ? null : was + 1 }; }); }
// What the others did on the routes the player flies, newest first, since a day.
export function movesOn(world, save, since = -Infinity) { if (!save.living) return []; const mine = new Set([...yourFlights(world, save, save.living.day).keys()].map((n) => routesOf(world).routes[n].id)); return save.living.moves.filter((m) => m.day >= since && mine.has(m.route)).reverse(); }
export { YOU };
